# I ❤️ SEO

A standalone deployable page and serverless API.

When you submit a target URL, the backend will:

1. Fetch the page title, meta description, first H1, and final URL
2. Call DataForSEO `keywords_for_site/live`
3. Call DataForSEO `search_intent/live`
4. Merge live search volume, CPC, competition, and search intent

## Files

- `index.html`: standalone frontend page
- `styles.css`: page styles
- `app.js`: frontend behavior
- `api/analyze.js`: serverless backend endpoint
- `vercel.json`: Vercel deployment config
- `.env.example`: environment variable template

## Environment variables

Copy `.env.example` and set:

- `DATAFORSEO_LOGIN`
- `DATAFORSEO_PASSWORD`
- `DATAFORSEO_BASE_URL`

## Recommended deployment

Deploy `keyword-intel-tool` as its own Vercel project:

1. Import the `keyword-intel-tool` directory as a separate project
2. Add the DataForSEO credentials as project env vars
3. Deploy
4. Open the root page and use the built-in form

The frontend calls the same-origin endpoint at `/api/analyze`.

If you open `index.html` directly from disk, the page has no backend by default and live analysis will fail unless you enter a deployed API base URL in the form.

## Deploy to Vercel

Files used:

- `vercel.json`
- `api/analyze.js`
- `index.html`

Checklist:

1. Create a new Vercel project from the `keyword-intel-tool` directory.
2. Set the project root to `keyword-intel-tool`.
3. In Project Settings -> Environment Variables, add:
   - `DATAFORSEO_LOGIN`
   - `DATAFORSEO_PASSWORD`
   - `DATAFORSEO_BASE_URL=https://api.dataforseo.com/v3`
4. Deploy the project.
5. Open `https://your-project.vercel.app/api/analyze` and confirm it returns JSON.
6. Open the root page and submit a URL.

Notes:

- The static files in the project root are served directly by Vercel.
- The serverless endpoint is handled by `api/analyze.js`.

Official docs used:

- Vercel Functions: https://vercel.com/docs/functions/
- Node.js runtime: https://vercel.com/docs/functions/runtimes/node-js
- Node.js versions: https://vercel.com/docs/functions/runtimes/node-js/node-js-versions

## Deploy to Cloudflare Workers

Files used:

- `wrangler.jsonc`
- `cloudflare/worker.js`
- `public/index.html`
- `public/app.js`
- `public/styles.css`

Checklist:

1. Create a new Cloudflare Workers project from the `keyword-intel-tool` directory.
2. Install dependencies so Wrangler is available.
3. Add Worker secrets:
   - `DATAFORSEO_LOGIN`
   - `DATAFORSEO_PASSWORD`
4. Optionally keep or override `DATAFORSEO_BASE_URL`.
5. Deploy with Wrangler or Cloudflare Git integration.
6. Open `https://your-worker-subdomain.workers.dev/api/analyze` and confirm it returns JSON.
7. Open the root page and submit a URL.

Notes:

- `wrangler.jsonc` uses the current Workers static assets model with `assets.directory`.
- The Worker handles `/api/analyze` and forwards all other requests to `env.ASSETS.fetch(request)`.

Official docs used:

- Wrangler configuration: https://developers.cloudflare.com/workers/wrangler/configuration/
- Static assets get started: https://developers.cloudflare.com/workers/static-assets/get-started/
- Assets binding: https://developers.cloudflare.com/workers/static-assets/binding/
- Workers Fetch API: https://developers.cloudflare.com/workers/runtime-apis/fetch/

## API input

`POST /api/analyze`

```json
{
  "url": "https://example.com/product-page",
  "targetType": "page",
  "limit": 30,
  "locationName": "United States",
  "languageName": "English"
}
```

## Notes

- This is a page-level keyword entry tool, not a Google Search Console replacement
- Search Intent enrichment only runs for languages supported by DataForSEO
- Some pages block crawling; the page snapshot may be empty while keyword data can still return
