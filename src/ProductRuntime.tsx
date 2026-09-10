import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Check, LoaderCircle, ShieldAlert } from 'lucide-react';
import { useReducer, useSpacetimeDB, useTable } from 'spacetimedb/react';
import type { Session } from '@supabase/supabase-js';
import { reducers, tables } from './module_bindings';
import {
  UnifiedAppRouter,
  type AdminMetricView,
  type CitySessionView,
  type ClaimRequest,
  type PublicOperatorProfileView,
} from './routes';
import type { CommunityMessage, ThemePreference } from './components';
import { AdSensePlacement } from './components';
import { featureFlags } from './lib/featureFlags';
import {
  completeAuthCallback,
  consumeAuthReturnPath,
  getVerifiedSession,
  authMessage,
  signInWithMagicLink,
  supabase,
} from './lib/supabase';
import { captureClientError } from './lib/observability';

const App = lazy(() => import('./App'));
const AdminPage = lazy(() => import('./AdminPage'));

function RuntimeLoading({ label }: { label: string }) {
  return (
    <main className="boot-screen" aria-live="polite">
      <span>{label}</span>
    </main>
  );
}

const ACCOUNT_LINK_KEY = 'afterhours.account-link.v2';

const ROLE_TO_CHARACTER: Record<ClaimRequest['role'], string> = {
  architect: 'architect',
  cultivator: 'cultivator',
  engineer: 'systems-engineer',
  operator: 'grid-operator',
  medic: 'civic-medic',
};

function randomToken(bytes = 32): string {
  const buffer = new Uint8Array(bytes);
  window.crypto.getRandomValues(buffer);
  return btoa(String.fromCharCode(...buffer))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function labelFromKey(value: string): string {
  return value
    .split('-')
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function relativeTime(date: Date): string {
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1_000));
  if (seconds < 10) return 'now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.floor(minutes / 60)}h ago`;
}

function AuthCallbackController({
  onSession,
}: {
  onSession: (session: Session) => void;
}) {
  const started = useRef(false);
  const [error, setError] = useState('');
  const callbackParams = new URLSearchParams(window.location.search);
  const callbackRole = callbackParams.get('role') ?? 'architect';
  const callbackNext = callbackParams.get('next') ?? '/lobby';
  const retryParams = new URLSearchParams({ role: callbackRole, next: callbackNext });
  const retryHref = `/login?${retryParams.toString()}`;

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void completeAuthCallback()
      .then(session => {
        onSession(session);
        const destination = consumeAuthReturnPath(callbackNext);
        window.location.replace(destination);
      })
      .catch(callbackError => {
        captureClientError('auth', 'callback_failed', callbackError);
        setError(authMessage(callbackError));
      });
  }, [onSession]);

  return (
    <div className="v2-route v2-status-route">
      <main>
        <div className={error ? 'is-error' : ''}>
          {error ? <ShieldAlert size={36} /> : <LoaderCircle className="v2-spinner" size={36} />}
          <p className="v2-eyebrow">Account handoff</p>
          <h1>{error ? 'The signal was not accepted.' : 'Synchronizing your operator.'}</h1>
          <p>{error || 'Verifying the email session and restoring your next route.'}</p>
          {error ? <div className="v2-status-actions"><a className="v2-button is-primary" href={retryHref}>Request a fresh link</a><a className="v2-button" href="/">Return to the city</a></div> : <span role="status"><Check size={15} /> Secure callback in progress</span>}
        </div>
      </main>
    </div>
  );
}

export function ProductRuntime({
  session,
  onSession,
}: {
  session: Session | null;
  onSession: (session: Session) => void;
}) {
  const spacetime = useSpacetimeDB();
  const [sessionRows] = useTable(tables.mySessionStatus);
  const [chatRows] = useTable(tables.myChatFeed);
  const [profiles] = useTable(tables.publicOperatorProfile);
  const [myProfiles] = useTable(tables.myPublicOperatorProfile);
  const [characterDefinitions] = useTable(tables.characterDefinition);
  const [adminAnalytics] = useTable(tables.adminAnalytics);
  const [players] = useTable(tables.mySessionPlayers);
  const [accountPreferences] = useTable(tables.myAccountPreferences);
  const [joinRequested, setJoinRequested] = useState(false);
  const [admissionRequestResolved, setAdmissionRequestResolved] = useState(false);
  const [admissionBaseline, setAdmissionBaseline] = useState<string>();

  const issueQrClaim = useReducer(reducers.issueQrClaim);
  const redeemQrClaim = useReducer(reducers.redeemQrClaim);
  const requestSessionAdmission = useReducer(reducers.requestSessionAdmission);
  const sendChatMessage = useReducer(reducers.sendChatMessage);
  const reportChatMessage = useReducer(reducers.reportChatMessage);
  const createAccountLink = useReducer(reducers.createAccountLink);
  const linkAccount = useReducer(reducers.linkAccount);
  const leaveWorld = useReducer(reducers.leaveWorld);
  const updateAccountPreferences = useReducer(reducers.updateAccountPreferences);
  const linking = useRef(false);

  const authenticated = Boolean(session?.user.email_confirmed_at);
  const identityHex = spacetime.identity?.toHexString();

  useEffect(() => {
    if (!authenticated || !spacetime.isActive || linking.current) return;
    let token: string | null = null;
    try {
      token = window.sessionStorage.getItem(ACCOUNT_LINK_KEY);
    } catch {
      return;
    }
    if (!token) return;
    linking.current = true;
    void linkAccount({ token })
      .then(() => {
        try {
          window.sessionStorage.removeItem(ACCOUNT_LINK_KEY);
        } catch {
          // A disabled session store only prevents the one-time migration assist.
        }
      })
      .catch(error => captureClientError('auth', 'legacy_link_failed', error))
      .finally(() => {
        linking.current = false;
      });
  }, [authenticated, linkAccount, spacetime.isActive]);

  const sessions = useMemo<CitySessionView[]>(
    () =>
      [...sessionRows]
        .sort((left, right) => left.id - right.id)
        .map(row => ({
          id: String(row.id),
          label: row.label,
          occupancy: row.onlineCount,
          capacity: row.capacity,
          state:
            row.status !== 'open'
              ? 'offline'
              : row.onlineCount >= row.capacity
                ? 'full'
                : 'available',
        })),
    [sessionRows],
  );

  const messages = useMemo<CommunityMessage[]>(
    () =>
      [...chatRows]
        .sort((left, right) => (left.id < right.id ? -1 : 1))
        .slice(-100)
        .map(row => ({
          id: row.id.toString(),
          author: row.displayName,
          role: `Night Shift ${String(row.sessionId).padStart(2, '0')}`,
          body: row.content,
          timeLabel: relativeTime(row.createdAt.toDate()),
          isMine: myProfiles[0]?.slug === row.authorSlug,
        })),
    [chatRows, myProfiles],
  );

  const characterNames = useMemo(
    () => new Map(characterDefinitions.map(row => [row.key, row.displayName])),
    [characterDefinitions],
  );

  const publicProfiles = useMemo<PublicOperatorProfileView[]>(
    () =>
      profiles.map(row => ({
        slug: row.slug,
        callsign: row.displayName,
        role: labelFromKey(row.role),
        character: characterNames.get(row.characterKey) ?? labelFromKey(row.characterKey),
        sessionLabel: `Night Shift ${String(row.sessionId).padStart(2, '0')}`,
        homeLabel: 'Location private',
        legacy: row.legacy,
      })),
    [characterNames, profiles],
  );

  const metrics = useMemo<AdminMetricView[]>(() => {
    const rows = [...adminAnalytics]
      .sort((left, right) => (left.updatedAt.toDate() > right.updatedAt.toDate() ? -1 : 1))
      .slice(0, 8);
    const largest = rows.reduce((max, row) => Math.max(max, Number(row.count)), 1);
    return rows.map(row => ({
      id: row.key,
      label: labelFromKey(row.metric),
      value: Number(row.value || row.count).toLocaleString(),
      progress: Math.max(4, (Number(row.count) / largest) * 100),
    }));
  }, [adminAnalytics]);

  const joinedPlayer = players.find(row => row.identity.toHexString() === identityHex);
  const preferredSession = sessionRows.find(row => row.preferred);
  const admitted = preferredSession?.admissionStatus === 'assigned';
  const chatVerified = authenticated && admitted && myProfiles.length > 0;
  const adsenseClient = import.meta.env.VITE_ADSENSE_CLIENT?.trim();
  const landingAdSlot = import.meta.env.VITE_ADSENSE_LANDING_SLOT?.trim();
  const lobbyAdSlot = import.meta.env.VITE_ADSENSE_LOBBY_SLOT?.trim();
  const savedPreferences = accountPreferences[0];
  const themePreference: ThemePreference | undefined =
    savedPreferences?.theme === 'dark' ||
    savedPreferences?.theme === 'light' ||
    savedPreferences?.theme === 'system'
      ? savedPreferences.theme
      : undefined;

  function saveAccountPreferences(
    patch: Partial<{
      theme: ThemePreference;
      guideStep: number;
      guideCompleted: boolean;
      roomPreference: number;
    }>,
  ) {
    if (!authenticated) return;
    void updateAccountPreferences({
      theme: patch.theme ?? themePreference ?? 'system',
      guideStep: patch.guideStep ?? savedPreferences?.guideStep ?? 0,
      guideCompleted: patch.guideCompleted ?? savedPreferences?.guideCompleted ?? false,
      roomPreference: patch.roomPreference ?? savedPreferences?.roomPreference ?? 0,
    }).catch(error => captureClientError('reducer', 'account_preferences_failed', error));
  }

  useEffect(() => {
    const observedVersion = preferredSession?.admissionUpdatedAt?.microsSinceUnixEpoch.toString();
    if (
      !joinRequested ||
      !admissionRequestResolved ||
      !admitted ||
      !observedVersion ||
      observedVersion === admissionBaseline
    ) return;
    window.location.assign('/game');
  }, [admissionBaseline, admissionRequestResolved, admitted, joinRequested, preferredSession?.admissionUpdatedAt]);

  async function requestMagicLink(email: string, next: string, role: string) {
    if (spacetime.isActive && joinedPlayer && !session) {
      const token = randomToken();
      try {
        if (joinedPlayer.online) await leaveWorld();
        await createAccountLink({ token });
        window.sessionStorage.setItem(ACCOUNT_LINK_KEY, token);
      } catch (error) {
        captureClientError('auth', 'legacy_link_prepare_failed', error);
      }
    }
    const { error } = await signInWithMagicLink(email, next, role);
    if (error) throw error;
  }

  async function issueClaim(request: ClaimRequest): Promise<string> {
    const token = randomToken();
    await issueQrClaim({
      token,
      characterKey: ROLE_TO_CHARACTER[request.role],
    });
    const claimUrl = new URL(`/claim/${encodeURIComponent(token)}`, window.location.origin);
    claimUrl.searchParams.set('role', request.role);
    claimUrl.searchParams.set('shift', request.shift);
    claimUrl.searchParams.set('grid', request.grid);
    claimUrl.searchParams.set('pressure', request.pressure);
    return claimUrl.toString();
  }

  async function checkout(productKey: string): Promise<void> {
    const verified = await getVerifiedSession();
    if (!verified) throw new Error('Sign in with a verified email before checkout.');
    const result = await fetch('/api/dodo/checkout', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${verified.access_token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ productKey }),
    });
    const body = (await result.json()) as { checkoutUrl?: string; error?: string };
    if (!result.ok || !body.checkoutUrl) {
      throw new Error(body.error ?? 'Dodo checkout is unavailable.');
    }
    const target = new URL(body.checkoutUrl);
    if (target.protocol !== 'https:') throw new Error('Checkout returned an unsafe URL.');
    window.location.assign(target.toString());
  }

  async function deleteAccount(): Promise<void> {
    const verified = await getVerifiedSession();
    if (!verified) throw new Error('A verified session is required.');
    const result = await fetch('/api/account/delete', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${verified.access_token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ confirmation: 'DELETE' }),
    });
    const body = (await result.json()) as { error?: string };
    if (!result.ok) throw new Error(body.error ?? 'Account deletion failed.');
    await supabase?.auth.signOut({ scope: 'local' });
    window.location.assign('/');
  }

  function joinSession(inviteCode?: string) {
    setJoinRequested(true);
    setAdmissionRequestResolved(false);
    setAdmissionBaseline(
      preferredSession?.admissionUpdatedAt?.microsSinceUnixEpoch.toString(),
    );
    void requestSessionAdmission({ inviteToken: inviteCode ?? '' })
      .then(() => setAdmissionRequestResolved(true))
      .catch(error => {
        setJoinRequested(false);
        setAdmissionRequestResolved(false);
        captureClientError('reducer', 'session_admission_failed', error);
      });
  }

  return (
    <UnifiedAppRouter
      authenticated={authenticated}
      game={
        <Suspense fallback={<RuntimeLoading label="Loading city simulation…" />}>
          <App
            authenticated={authenticated}
            onDeleteAccount={deleteAccount}
            themePreference={themePreference}
            onThemePreferenceChange={preference =>
              saveAccountPreferences({ theme: preference })
            }
            roomPreference={savedPreferences?.roomPreference ?? 0}
            onRoomPreferenceChange={roomPreference =>
              saveAccountPreferences({ roomPreference })
            }
          />
        </Suspense>
      }
      admin={
        <Suspense fallback={<RuntimeLoading label="Loading protected operations…" />}>
          <AdminPage metrics={metrics} />
        </Suspense>
      }
      authCallback={<AuthCallbackController onSession={onSession} />}
      sessions={sessions}
      chatMessages={messages}
      chatVerified={chatVerified}
      publicProfiles={publicProfiles}
      adminMetrics={metrics}
      landingAd={
        featureFlags.ads && adsenseClient && landingAdSlot
          ? <AdSensePlacement client={adsenseClient} slot={landingAdSlot} />
          : undefined
      }
      lobbyAd={
        featureFlags.ads && adsenseClient && lobbyAdSlot
          ? <AdSensePlacement client={adsenseClient} slot={lobbyAdSlot} />
          : undefined
      }
      onRequestMagicLink={requestMagicLink}
      onIssueClaim={issueClaim}
      onRedeemClaim={token => redeemQrClaim({ token })}
      onJoinSession={joinSession}
      admissionStatus={
        joinRequested && admissionRequestResolved && preferredSession?.admissionStatus === 'queued'
          ? 'queued'
          : joinRequested && (!admissionRequestResolved || !admitted)
            ? 'requesting'
            : admitted
              ? 'assigned'
              : undefined
      }
      onSendChat={content => {
        void sendChatMessage({ content }).catch(error =>
          captureClientError('reducer', 'chat_send_failed', error),
        );
      }}
      onReportChat={messageId => {
        void reportChatMessage({
          messageId: BigInt(messageId),
          reason: 'unsafe_or_abusive',
        }).catch(error =>
          captureClientError('reducer', 'chat_report_failed', error),
        );
      }}
      onCheckout={
        authenticated && featureFlags.dodoCheckout ? checkout : undefined
      }
      themePreference={themePreference}
      guideStep={savedPreferences?.guideStep}
      guideCompleted={savedPreferences?.guideCompleted}
      onThemePreferenceChange={preference =>
        saveAccountPreferences({ theme: preference })
      }
      onGuideProgress={(guideStep, guideCompleted) =>
        saveAccountPreferences({ guideStep, guideCompleted })
      }
    />
  );
}
