import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
const AUTH_RETURN_KEY = 'afterhours.auth-return.v2';

function safeReturnPath(value: string, fallback = '/lobby'): string {
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return fallback;
  }
  try {
    const parsed = new URL(value, window.location.origin);
    return parsed.origin === window.location.origin
      ? `${parsed.pathname}${parsed.search}${parsed.hash}`
      : fallback;
  } catch {
    return fallback;
  }
}

export const isSupabaseConfigured = Boolean(
  supabaseUrl && supabasePublishableKey,
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabasePublishableKey!, {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
        persistSession: true,
      },
    })
  : null;

export async function getVerifiedSession(): Promise<Session | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.user.email_confirmed_at) return null;
  return data.session;
}

export async function signInWithPassword(email: string, password: string) {
  if (!supabase) throw new Error('Supabase Auth is not configured.');
  return supabase.auth.signInWithPassword({ email: email.trim(), password });
}

export async function signInWithMagicLink(
  email: string,
  next = '/lobby',
  role = 'operator',
) {
  if (!supabase) throw new Error('Supabase Auth is not configured.');
  const returnPath = safeReturnPath(next);
  try {
    window.sessionStorage.setItem(AUTH_RETURN_KEY, returnPath);
  } catch {
    // The callback still falls back to /lobby when storage is unavailable.
  }
  const callback = new URL('/auth/callback', window.location.origin);
  callback.searchParams.set('role', role.slice(0, 32));
  return supabase.auth.signInWithOtp({
    email: email.trim(),
    options: {
      emailRedirectTo: callback.toString(),
      shouldCreateUser: true,
    },
  });
}

export async function completeAuthCallback(): Promise<Session> {
  if (!supabase) throw new Error('Supabase Auth is not configured.');
  const code = new URLSearchParams(window.location.search).get('code');
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.session?.user.email_confirmed_at) {
      throw error ?? new Error('Verified email is required.');
    }
    return data.session;
  }
  const session = await getVerifiedSession();
  if (!session) throw new Error('The authentication callback did not contain a verified session.');
  return session;
}

export function consumeAuthReturnPath(): string {
  try {
    const value = window.sessionStorage.getItem(AUTH_RETURN_KEY) ?? '';
    window.sessionStorage.removeItem(AUTH_RETURN_KEY);
    return safeReturnPath(value);
  } catch {
    return '/lobby';
  }
}

export async function signUpWithPassword(email: string, password: string) {
  if (!supabase) throw new Error('Supabase Auth is not configured.');
  return supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      emailRedirectTo: `${window.location.origin}/auth/callback`,
    },
  });
}

export async function signOutAccount() {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}
