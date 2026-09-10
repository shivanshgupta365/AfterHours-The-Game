import {
  createClient,
  type EmailOtpType,
  type Session,
  type SupabaseClient,
} from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
const AUTH_RETURN_KEY = 'afterhours.auth-return.v2';
const PENDING_EMAIL_KEY = 'afterhours.pending-email.v2';
const PENDING_ROLE_KEY = 'afterhours.pending-role.v2';
const EMAIL_OTP_TYPES = new Set<EmailOtpType>([
  'email',
  'invite',
  'magiclink',
  'recovery',
  'signup',
]);
let authCallbackPromise: Promise<Session> | null = null;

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
        // The callback controller performs exactly one PKCE exchange. Automatic
        // detection plus an explicit exchange consumes the verifier twice.
        detectSessionInUrl: false,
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
  callback.searchParams.set('next', returnPath);
  return supabase.auth.signInWithOtp({
    email: email.trim(),
    options: {
      emailRedirectTo: callback.toString(),
      shouldCreateUser: true,
    },
  });
}

async function performAuthCallback(): Promise<Session> {
  if (!supabase) throw new Error('Supabase Auth is not configured.');
  const params = new URLSearchParams(window.location.search);
  const callbackError = params.get('error_description') ?? params.get('error');
  if (callbackError) throw new Error(callbackError);

  const tokenHash = params.get('token_hash');
  const requestedType = params.get('type') as EmailOtpType | null;
  if (tokenHash && requestedType && EMAIL_OTP_TYPES.has(requestedType)) {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: requestedType,
    });
    if (error || !data.session?.user.email_confirmed_at) {
      throw error ?? new Error('Verified email is required.');
    }
    return data.session;
  }

  const code = params.get('code');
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

export function completeAuthCallback(): Promise<Session> {
  if (!authCallbackPromise) {
    authCallbackPromise = performAuthCallback().catch(error => {
      authCallbackPromise = null;
      throw error;
    });
  }
  return authCallbackPromise;
}

export function authMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const normalized = message.toLowerCase();
  if (normalized.includes('code verifier') || normalized.includes('pkce')) {
    return 'This confirmation link could not be matched to its sign-in request. Return to the city in this browser and request one fresh link.';
  }
  if (normalized.includes('rate limit') || normalized.includes('too many')) {
    return 'A secure link was requested too recently. Check your newest email, or wait one minute before trying again.';
  }
  if (normalized.includes('expired') || normalized.includes('invalid')) {
    return 'This confirmation link has expired or was already used. Request one fresh link from the city.';
  }
  return 'The secure email handoff could not be completed. Return to the city and request a fresh link.';
}

export function consumeAuthReturnPath(fallback = '/lobby'): string {
  try {
    const value = window.sessionStorage.getItem(AUTH_RETURN_KEY) ?? '';
    window.sessionStorage.removeItem(AUTH_RETURN_KEY);
    window.sessionStorage.removeItem(PENDING_EMAIL_KEY);
    window.sessionStorage.removeItem(PENDING_ROLE_KEY);
    return safeReturnPath(fallback, safeReturnPath(value));
  } catch {
    return safeReturnPath(fallback);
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
