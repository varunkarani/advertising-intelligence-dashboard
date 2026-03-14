# Advertising Intelligence Command Center - V1

This is a GitHub Pages friendly front-end starter for a shareable advertising news command center.

## What is included
- 11 modules
- responsive dark UI
- watchlists with local persistence
- executive + operator + hybrid views
- source transparency panel
- drawer-based story drill-downs
- export for executive pulse stories

## Important reality check
Most reputable news publishers and platform announcement pages do **not** allow direct browser-side fetching from a static GitHub Pages site because of CORS and anti-bot restrictions.

That means this V1 is designed in two layers:
1. **UI that works immediately**
2. **Live data layer that works fully once you add a tiny feed proxy**

## Current V1 behavior
- It attempts live fetching through the proxy URL in `config.js`
- If that fails, it falls back to high-quality mock stories so the UI still works

## Production recommendation
Replace the `rssProxyBase` value in `config.js` with your own lightweight Cloudflare Worker or Netlify Function that fetches and normalizes public feeds/pages server-side.

## Files
- `index.html`
- `styles.css`
- `config.js`
- `app.js`

## Deploy to GitHub Pages
1. Create a new GitHub repo
2. Upload all 4 files to the root
3. Commit to `main`
4. In repo settings, enable GitHub Pages from the `main` branch root
5. Open the published URL

## Best next upgrade
Add a serverless feed adapter so each source is normalized into a consistent JSON schema.
That is the difference between a nice prototype and a daily-use intelligence product.
