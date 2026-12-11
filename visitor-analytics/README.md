# Visitor statistics backend

This Cloudflare Worker implements the API expected by the V40 visitor page:

- `POST /visit` records one page load and creates a unique browser record on first use.
- `GET /stats` returns `{ visitors, views, countries }` for the visitor page and map.

The browser creates a random UUID in local storage. The Worker stores only its SHA-256 hash and the first country code reported by Cloudflare. It does not store raw IP addresses, timestamps, user-agent strings, referrers, or page URLs. Browsers with Do Not Track or Global Privacy Control enabled are not recorded.

## Free Cloudflare setup

Cloudflare Workers and D1 have free plans. Current published limits include 100,000 Worker requests per day and, for D1, 5 million rows read per day, 100,000 rows written per day, and 5 GB of storage. Free-plan operations stop returning data after their daily limits are reached; there is no need to enable a paid plan for this project. See the [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) pages for current limits.

1. Install Node.js. If Wrangler is not installed, run `npm install --global wrangler`.
2. From this directory, run `wrangler login` and complete Cloudflare's sign-in in your browser.
3. Create the database with `wrangler d1 create yejing-visitor-stats`.
4. Copy the returned database ID into `database_id` in `wrangler.toml`.
5. Apply the schema with `wrangler d1 migrations apply yejing-visitor-stats --remote`.
6. Deploy the Worker with `wrangler deploy` and copy the `workers.dev` URL printed by Wrangler.
7. In the website's `index.html`, set `window.YEJING_VISITOR_API` to that URL, then push the website to GitHub Pages.

Do not put Cloudflare API tokens, account credentials, or visitor data in this repository. Wrangler's interactive login keeps its credentials outside the source files.

## Counting details

“Visitors” means distinct browser IDs stored in local storage, not verified people. The map groups those browsers by the country of their first recorded visit. Clearing local storage or using another browser/device creates another ID. Country is approximate; no precise location is collected.
