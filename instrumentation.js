// SENTRY_SERVER_ENABLED is inlined by next.config.js ('false' on Cloudflare
// builds), so webpack removes these imports from the Cloudflare worker.
export async function register() {
  if (process.env.SENTRY_SERVER_ENABLED !== 'false') {
    if (process.env.NEXT_RUNTIME === 'nodejs') {
      await import('./sentry.server.config');
    }

    if (process.env.NEXT_RUNTIME === 'edge') {
      await import('./sentry.edge.config');
    }
  }
}

export async function onRequestError(...args) {
  if (process.env.SENTRY_SERVER_ENABLED !== 'false') {
    const { captureRequestError } = await import('@sentry/nextjs');
    return captureRequestError(...args);
  }
  // Cloudflare: Workers Logs (observability in wrangler.jsonc) keeps this.
  console.error('Request error:', args[0]);
}
