import { firstHeader, type ApiRequest } from './http.js';

export interface VerifiedAccount {
  accessToken: string;
  accountId: string;
  email: string;
}

interface SupabaseUserResponse {
  id?: string;
  email?: string;
  email_confirmed_at?: string | null;
}

export async function requireVerifiedAccount(
  request: ApiRequest,
): Promise<VerifiedAccount> {
  const auth = firstHeader(request.headers, 'authorization');
  const match = auth?.match(/^Bearer\s+(.+)$/i);
  if (!match) throw new Error('AUTH_REQUIRED');

  const projectUrl = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const publishableKey =
    process.env.SUPABASE_PUBLISHABLE_KEY ??
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!projectUrl || !publishableKey) throw new Error('AUTH_NOT_CONFIGURED');

  const result = await fetch(`${projectUrl.replace(/\/$/, '')}/auth/v1/user`, {
    headers: {
      apikey: publishableKey,
      authorization: `Bearer ${match[1]}`,
    },
    signal: AbortSignal.timeout(8_000),
  });
  if (!result.ok) throw new Error('AUTH_INVALID');

  const user = (await result.json()) as SupabaseUserResponse;
  if (!user.id || !user.email || !user.email_confirmed_at) {
    throw new Error('VERIFIED_EMAIL_REQUIRED');
  }

  return {
    accessToken: match[1],
    accountId: user.id,
    email: user.email,
  };
}
