const SITE_ORIGIN = "https://xiyejing.github.io";
const VIEW_COUNTER = "views";

function responseHeaders(origin) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    Vary: "Origin",
  });

  if (origin === SITE_ORIGIN) {
    headers.set("Access-Control-Allow-Origin", SITE_ORIGIN);
    headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type");
    headers.set("Access-Control-Max-Age", "86400");
  }

  return headers;
}

function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: responseHeaders(origin),
  });
}

async function visitorHash(id) {
  const bytes = new TextEncoder().encode(`yejing-visitor-v1:${id}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (value) =>
    value.toString(16).padStart(2, "0"),
  ).join("");
}

function countryCode(request) {
  const value = request.cf?.country;
  if (typeof value !== "string") return null;

  const code = value.toUpperCase();
  return /^[A-Z]{2}$/.test(code) && code !== "XX" && code !== "T1"
    ? code
    : null;
}

async function readStats(db) {
  const [visitorRow, viewRow, countryResult] = await Promise.all([
    db.prepare("SELECT COUNT(*) AS total FROM visitors").first(),
    db
      .prepare("SELECT value FROM counters WHERE name = ?")
      .bind(VIEW_COUNTER)
      .first(),
    db
      .prepare(
        "SELECT country, COUNT(*) AS visitors FROM visitors WHERE country IS NOT NULL GROUP BY country ORDER BY visitors DESC",
      )
      .all(),
  ]);

  return {
    visitors: Number(visitorRow?.total ?? 0),
    views: Number(viewRow?.value ?? 0),
    countries: (countryResult.results ?? []).map((row) => ({
      country: row.country,
      visitors: Number(row.visitors),
    })),
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");

    if (origin && origin !== SITE_ORIGIN) {
      return json({ error: "origin_not_allowed" }, 403, origin);
    }

    if (request.method === "OPTIONS") {
      if (origin !== SITE_ORIGIN) {
        return json({ error: "origin_not_allowed" }, 403, origin);
      }

      return new Response(null, {
        status: 204,
        headers: responseHeaders(origin),
      });
    }

    const pathname = new URL(request.url).pathname.replace(/\/+$/, "") || "/";

    try {
      if (request.method === "GET" && pathname === "/stats") {
        return json(await readStats(env.DB), 200, origin);
      }

      if (request.method === "POST" && pathname === "/visit") {
        if (request.headers.get("Sec-GPC") === "1" || request.headers.get("DNT") === "1") {
          return json(await readStats(env.DB), 200, origin);
        }

        const contentType = request.headers.get("Content-Type") ?? "";
        const declaredLength = Number(request.headers.get("Content-Length") ?? 0);
        if (!contentType.toLowerCase().startsWith("application/json")) {
          return json({ error: "json_required" }, 415, origin);
        }
        if (declaredLength > 256) {
          return json({ error: "request_too_large" }, 413, origin);
        }

        const rawBody = await request.text();
        if (rawBody.length > 256) {
          return json({ error: "request_too_large" }, 413, origin);
        }

        let body;
        try {
          body = JSON.parse(rawBody);
        } catch {
          return json({ error: "invalid_json" }, 400, origin);
        }

        if (
          typeof body?.id !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.id)
        ) {
          return json({ error: "invalid_visitor_id" }, 400, origin);
        }

        const hash = await visitorHash(body.id);
        const country = countryCode(request);

        await env.DB.batch([
          env.DB.prepare(
            "INSERT OR IGNORE INTO visitors (visitor_hash, country) VALUES (?, ?)",
          ).bind(hash, country),
          env.DB.prepare(
            "UPDATE counters SET value = value + 1 WHERE name = ?",
          ).bind(VIEW_COUNTER),
        ]);

        return json(await readStats(env.DB), 200, origin);
      }

      return json({ error: "not_found" }, 404, origin);
    } catch {
      return json({ error: "statistics_unavailable" }, 503, origin);
    }
  },
};
