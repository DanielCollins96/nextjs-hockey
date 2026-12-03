# Hosting on Cloudflare Workers (OpenNext)

The site builds as a Cloudflare Worker with [OpenNext](https://opennext.js.org/cloudflare).
The Vercel build is unchanged: everything Cloudflare-specific is gated behind
`BUILD_TARGET=cloudflare`, which only the `cf:*` scripts set.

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
4. Point hocke.ca at it: Workers & Pages → nextjs-hockey → Settings → Domains & Routes →
   Add custom domain. The hocke.ca DNS zone must be on Cloudflare for this.

Instead of deploying from a laptop you can connect the GitHub repo in the dashboard
(Workers Builds) with build command `npm run cf:build` and deploy command
`npx opennextjs-cloudflare deploy`.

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
  `aws-amplify` umbrella package, which pulled every AWS category into the worker.
- **Worker size:** about 2.6 MiB compressed. The Free plan allows 3 MiB and Paid allows 10 MiB.
  Check with `npx wrangler deploy --dry-run --outdir /tmp/cf-dry` after adding big dependencies.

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
