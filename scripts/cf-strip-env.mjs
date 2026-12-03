// OpenNext copies .env, .env.production and .env.local into the worker as
// .open-next/cloudflare/next-env.mjs. That suits `npm run cf:preview`, but a
// laptop deploy would ship DB_PASS and friends inside the worker script. Blank
// the file before deploying so values come only from Wrangler vars and secrets.
import fs from "node:fs";

const envFile = ".open-next/cloudflare/next-env.mjs";

if (!fs.existsSync(envFile)) {
  console.error(`${envFile} not found; run the OpenNext build first.`);
  process.exit(1);
}

fs.writeFileSync(
  envFile,
  ["production", "development", "test"].map((mode) => `export const ${mode} = {};\n`).join("")
);
console.log(`Cleared baked-in .env values from ${envFile}`);
