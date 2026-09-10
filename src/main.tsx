import { StrictMode, useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Session } from '@supabase/supabase-js';
import { SpacetimeDBProvider } from 'spacetimedb/react';
import { ProductRuntime } from './ProductRuntime';
import { DbConnection, type ErrorContext } from './module_bindings';
import { captureClientError } from './lib/observability';
import { applyStoredAppearance } from './lib/appearance';
import { getVerifiedSession, supabase } from './lib/supabase';
import { readStoredToken, storeToken } from './session';

const HOST = import.meta.env.VITE_SPACETIMEDB_HOST ?? 'ws://localhost:3000';
const DB_NAME = import.meta.env.VITE_SPACETIMEDB_DB_NAME ?? 'afterhours';

applyStoredAppearance();

function Root() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    void getVerifiedSession()
      .then(nextSession => {
        if (active) setSession(nextSession);
      })
      .catch(error => {
        captureClientError('auth', 'session_bootstrap_failed', error);
        if (active) setSession(null);
      });

    const { data } = supabase?.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession?.user.email_confirmed_at ? nextSession : null);
    }) ?? { data: { subscription: null } };

    return () => {
      active = false;
      data.subscription?.unsubscribe();
    };
  }, []);

  const acceptSession = useCallback((nextSession: Session) => {
    setSession(nextSession);
  }, []);

  const connectionBuilder = useMemo(() => {
    const suppliedToken = session?.access_token ?? readStoredToken() ?? undefined;
    return DbConnection.builder()
      .withUri(HOST)
      .withDatabaseName(DB_NAME)
      .withToken(suppliedToken)
      .onConnect((_connection, _identity, token) => {
        if (!session && token && !storeToken(token)) {
          captureClientError(
            'connection',
            'anonymous_token_storage_unavailable',
            new Error('Persistent browser storage is unavailable.'),
          );
        }
      })
      .onDisconnect(() => undefined)
      .onConnectError((_context: ErrorContext, error: Error) => {
        captureClientError('connection', 'spacetime_connect_failed', error);
      });
  }, [session]);

  if (session === undefined) {
    return (
      <main className="boot-screen" aria-live="polite">
        <span>Synchronizing AfterHours…</span>
      </main>
    );
  }

  return (
    <SpacetimeDBProvider
      key={session?.access_token ?? 'legacy-anonymous'}
      connectionBuilder={connectionBuilder}
    >
      <ProductRuntime session={session} onSession={acceptSession} />
    </SpacetimeDBProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
