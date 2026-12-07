# Hosting on Cloudflare Workers (OpenNext)

hocke.ca runs as a Cloudflare Worker built with [OpenNext](https://opennext.js.org/cloudflare).
Every push to `main` deploys to production through GitHub Actions
(`.github/workflows/cloudflare.yml`), and every pull request runs the same build as a check.
See [Automatic deploys](#automatic-deploys).

The Vercel build is kept as a fallback and is unchanged: everything Cloudflare-specific is
gated behind `BUILD_TARGET=cloudflare`, which only the `cf:*` scripts set. See
[Going back to Vercel](#going-back-to-vercel).

## Commands

```bash
npm run cf:build     # next build + OpenNext bundle into .open-next/
npm run cf:preview   # build, then run the worker locally in workerd (http://localhost:8787)
npm run cf:deploy    # build, strip baked-in .env values, deploy to Cloudflare
```

`npm run dev` is still the day-to-day dev server.

## First deploy

1. `npx wrangler login`
2. Set the variables the server reads. Production pages read from the CloudFront
   read models, so the database is not needed:
   ```bash
   npx wrangler secret put READ_MODEL_BASE_URL
   npx wrangler secret put READ_MODEL_S3_BUCKET
   npx wrangler secret put READ_MODEL_S3_PREFIX
   ```
   For the forum and GIF picker, copy these from the Vercel project settings too:
   `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `FORUM_ENV`, `FORUM_GRAPHQL_API_ID`,
   `GIPHY_API_KEY`, `TENOR_API_KEY`.
3. `npm run cf:deploy`. The site is then live at `https://nextjs-hockey.<subdomain>.workers.dev`.
4. The `routes` block in `wrangler.jsonc` attaches `hocke.ca` and `www.hocke.ca` as custom
   domains on every deploy, so the site goes live on them straight away. The hocke.ca DNS
   zone must be on Cloudflare, and any existing A/CNAME records for those names deleted first.

## Automatic deploys

`.github/workflows/cloudflare.yml` runs `npm run cf:build` on pull requests and
`npm run cf:deploy` on every push to `main` (merges included, Dependabot's too). You can also
start a deploy by hand from the Actions tab (Cloudflare → Run workflow).

It needs two repository secrets (GitHub → Settings → Secrets and variables → Actions):

- `CLOUDFLARE_ACCOUNT_ID`: shown by `npx wrangler whoami`.
- `CLOUDFLARE_API_TOKEN`: create one at dash.cloudflare.com → My Profile → API Tokens →
  Create Token → "Edit Cloudflare Workers" template, limited to this account and the
  hocke.ca zone.

The workflow only builds and uploads the worker. Runtime secrets (`READ_MODEL_*`, AWS keys)
stay on the worker, set with `wrangler secret put`, and survive deploys. CI has no `.env`
files, so nothing from them gets baked in.

`npm run cf:deploy` from a laptop still works for a one-off deploy, but the next push to
`main` replaces it with whatever `main` holds.

## Why things are set up this way

- **Static files** are served through the `ASSETS` binding in `wrangler.jsonc`. An earlier
  attempt used the legacy `[site]` bucket, which is why JS and CSS never loaded there.
  Static asset requests are free and don't count towards the Workers request limit.
- **`.env` files:** OpenNext copies `.env`, `.env.production` and `.env.local` into the worker.
  `cf:deploy` runs `scripts/cf-strip-env.mjs` first so secrets like `DB_PASS` never ship
  inside the script. Set real values with `wrangler secret put` instead.
- **Sentry:** browser error reporting and the `/monitoring` tunnel work as before. The Node
  server SDK is left out of Cloudflare builds: it mostly doesn't run under workerd and
  added about 3 MB. Server errors show up in Workers Logs (observability is on).
- **Amplify** is imported from `@aws-amplify/core`, `/auth` and `/api` instead of the
  `aws-amplify` umbrella package, which pulled every AWS category into the worker. In the
  browser it isn't part of `_app`: pages that need it import `lib/amplify-client.js`, and
  code on every page calls `loadAmplify()` from `lib/amplify.js`.
- **Worker size:** about 2.6 MiB compressed. The Free plan allows 3 MiB and Paid allows 10 MiB.
  Check with `npx wrangler deploy --dry-run --outdir /tmp/cf-dry` after adding big dependencies.

## Edge page cache

Cloudflare doesn't cache what a Worker returns, so `wrangler.jsonc` points `main` at
`cloudflare/worker.js`, which wraps OpenNext's worker and caches pages itself with the
Cache API. It follows the `Cache-Control` each page sets through `lib/http-cache.js`:
fresh for `s-maxage`, then served stale while it re-renders for `stale-while-revalidate`.
Responses carry `x-edge-cache: HIT | STALE | MISS | BYPASS`.

- Cache entries are keyed by the deploy's version id, so a deploy starts with an empty cache.
- `/games` also keys on the `hocke_tz` cookie, since it picks "today" from it.
- Each Cloudflare data center keeps its own copy. Nothing is cached on `*.workers.dev`.
- To turn it off without a deploy, set the worker variable `EDGE_PAGE_CACHE` to `off`.

## Postgres (optional)

Nothing in production needs Postgres while the read models are up; `lib/queries.js` is
only reached on read-model fallbacks. If you want that fallback on Cloudflare, use
Hyperdrive. Workers can't open TLS straight to Supabase because its certificates come
from Supabase's own CA, and Workers sockets only trust public CAs.

```bash
npx wrangler hyperdrive create hockey-db --connection-string="postgres://USER:PASSWORD@aws-0-ca-central-1.pooler.supabase.com:5432/postgres"
```

Paste the returned id into the commented `hyperdrive` block in `wrangler.jsonc` and
uncomment it. `lib/db.js` uses the binding automatically. To exercise it in
`cf:preview`, export `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` with the
same URL plus `?sslmode=disable`, for the same CA reason.

## Limits to watch

- **CPU time:** the Free plan allows 10 ms of CPU per request. Server-rendering the big
  tables (team pages, draft years, fantasy, seasons) may go over that, which shows up as
  error 1102 "Worker exceeded resource limits". Local preview does not enforce this, so
  check Workers Logs after the first deploy. Workers Paid ($5/month) raises the limit.
- **Requests:** the Free plan allows 100,000 worker requests a day. HTML pages, `_next/data`
  JSON, API routes and `/monitoring` count; `/_next/static` and `public/` files don't.

## Keeping request counts down

- Content links use `<Link prefetch={false}>`. Only the main nav in `components/header.js`
  keeps viewport prefetch.
- The sitemap lists players with 100+ games (`MIN_SITEMAP_GAMES` in `lib/player-data.js`)
  and only the latest fantasy season, and leaves out the draft-by-team pages. Pages not in
  the sitemap still work; crawlers just find them through links.

## Going back to Vercel

Nothing needs to change in the code: a normal `npm run build` (what Vercel runs) leaves
`BUILD_TARGET` unset, so server-side Sentry and Vercel cron monitors stay on.

1. Make sure the Vercel project still has its environment variables, then deploy `main`.
2. Remove the hocke.ca and www.hocke.ca custom domains from the worker (Workers & Pages →
   nextjs-hockey → Settings → Domains & Routes) and delete the `routes` block from
   `wrangler.jsonc`, or the next `cf:deploy` attaches them again.
3. Point the DNS records back at Vercel as its domain settings describe.
