import { json, type ApiRequest, type ApiResponse } from './_shared/http.js';

export default function health(request: ApiRequest, response: ApiResponse): void {
  if (request.method !== 'GET') {
    response.setHeader('allow', 'GET');
    json(response, 405, { error: 'METHOD_NOT_ALLOWED' });
    return;
  }

  const authConfigured = Boolean(
    (process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL) &&
      (process.env.SUPABASE_PUBLISHABLE_KEY ??
        process.env.VITE_SUPABASE_PUBLISHABLE_KEY),
  );
  const spacetimeConfigured = Boolean(
    process.env.SPACETIMEDB_HOST ?? process.env.VITE_SPACETIMEDB_HOST,
  );
  const paymentsConfigured = Boolean(
    process.env.DODO_PAYMENTS_API_KEY &&
      process.env.DODO_PAYMENTS_WEBHOOK_KEY &&
      process.env.DODO_SPACETIME_INTEGRATION_PROOF,
  );

  json(response, 200, {
    status: authConfigured && spacetimeConfigured ? 'ready' : 'degraded',
    release:
      process.env.VERCEL_GIT_COMMIT_SHA ??
      process.env.VERCEL_DEPLOYMENT_ID ??
      'development',
    checks: {
      auth: authConfigured,
      payments: paymentsConfigured,
      spacetime: spacetimeConfigured,
    },
  });
}
