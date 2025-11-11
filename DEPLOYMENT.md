# Vercel deployment notes

If you saw a 404 like:

  404: NOT_FOUND
  Code: NOT_FOUND
  ID: kix1::...

when deploying to Vercel, it's because Vercel didn't find a route matching your request. This repository now includes serverless handlers under `api/` and a `vercel.json` routing file to ensure `/proxy` and `/health` are served by functions.

Steps to fix on Vercel:

1. Commit and push these changes (this repo contains `api/proxy.js`, `api/health.js`, and `vercel.json`).
2. In the Vercel dashboard, re-deploy the project or trigger a redeploy from your Git provider.
3. After deploy, open `https://<your-vercel-domain>/` to access the UI. Use the UI to call `/proxy?url=https://example.com` or call `/health`.

Notes:
- Vercel serves functions from `api/` (or frameworks like Next.js). A plain `server.js` Express app won't be automatically used by Vercel's static+functions hosting model.
- Ensure `package.json` specifies Node 18+ (this repo already uses Node >=18) so that the built-in fetch works.
- Publicly exposing an open proxy is a security risk; restrict access before making it public.
