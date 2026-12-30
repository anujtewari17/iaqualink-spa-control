# Cloudflare rollout for spa.anujtewari.net

Keep the existing guest URL, password and admin key. Turnstile limits automation.
A person who passes Turnstile and knows the shared password can still use it remotely.
The four-hour browser check is separate from equipment session timers.

## Before release

1. Keep the old deployment running. In Cloudflare, check the active edge certificate for spa.anujtewari.net and GitHub Pages HTTPS certificate. Proxy only the existing spa CNAME, keeping its GitHub target. Use Full (strict) TLS for this host. Confirm the existing site loads over HTTPS. Leave other hosts alone.
2. Create a Managed Turnstile widget restricted to spa.anujtewari.net. The public SITE_KEY is in wrangler.toml. Store the private key as TURNSTILE_SECRET. Generate two independent random 32-byte values (64 hex characters each) in a password manager for COOKIE_SECRET and ORIGIN_SECRET. Never commit these values. Render and the Worker share only ORIGIN_SECRET.
3. From cloudflare/ run `npx wrangler@4 deploy` with the authenticated account for anujtewari.net. If not already saved in the dashboard, set the three secrets TURNSTILE_SECRET, COOKIE_SECRET and ORIGIN_SECRET via `npx wrangler@4 secret put NAME` for each name above. Until configured, the new API returns 503. The previous frontend still calls Render directly. Check that GET /api/verification returns verified false and the correct public site key. Ensure no cache rule overrides no-store on /api/*.
4. Configure ORIGIN_SECRET on the Render backend running the old version before deploying any backend change. Keep health checks on /health. Confirm GitHub Pages and Render can release independently. Pause automatic backend deployment during cutover if necessary.
5. Publish the updated docs/ frontend first. Test the existing invitation in a fresh browser and the admin page without starting a session or sending commands. Verify browser checks complete and status requests go through the spa hostname. Refresh open tablets. The old backend remains reachable directly during this short transition.
6. Deploy the protected backend immediately afterward. Confirm /health works, direct unauthenticated GET /api/status on Render returns 403, and the site still loads status or asks to start a session. No equipment commands are needed. Check Cloudflare events for false positives. Configure an alert for Worker errors and check Render health.

If the frontend check fails before cutover, restore the prior Pages build. After origin enforcement, keep the guard in place and restore a working Worker version or fix its configuration. If the guard has no secret on Render the API returns 503 while scheduled shutdown jobs continue. Use the local equipment panel during an outage.

## Local verification

Run `node cloudflare/security.test.mjs` from the repository root with Node 22 or newer.
In frontend/ run `npm ci && npm run build`. Production builds always use the same-origin API. Vite development uses VITE_BACKEND_URL and a local backend.
In cloudflare/ run `npx wrangler@4 deploy --dry-run`.
