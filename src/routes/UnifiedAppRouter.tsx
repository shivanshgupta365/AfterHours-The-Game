import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import QRCode from 'qrcode';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  ExternalLink,
  Gauge,
  HeartPulse,
  Leaf,
  LockKeyhole,
  Map,
  Radio,
  Send,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Users,
  Wrench,
  Zap,
} from 'lucide-react';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/900.css';
import '@fontsource/space-grotesk/400.css';
import '@fontsource/space-grotesk/700.css';
import {
  AdSlot,
  BrandLockup,
  CommunityChatPanel,
  ConsentControl,
  resetConsentChoice,
  ThemeToggle,
  type CommunityMessage,
  type ThemePreference,
} from '../components';
import { applySignalRole } from '../lib/appearance';
import { authMessage } from '../lib/supabase';
import './unified-routes.css';

export type CivicRole = 'architect' | 'cultivator' | 'engineer' | 'operator' | 'medic';

export interface CitySessionView {
  id: string;
  label: string;
  occupancy: number;
  capacity: number;
  state: 'available' | 'full' | 'offline';
}

export interface PublicOperatorProfileView {
  slug: string;
  callsign: string;
  role: string;
  character: string;
  sessionLabel: string;
  homeLabel: string;
  legacy: number;
  online?: boolean;
}

export interface AdminMetricView {
  id: string;
  label: string;
  value: string;
  progress?: number;
}

export interface ClaimRequest {
  role: CivicRole;
  shift: string;
  grid: string;
  pressure: string;
}

interface PreferenceBridge {
  themePreference?: ThemePreference;
  guideStep?: number;
  guideCompleted?: boolean;
  onThemePreferenceChange?: (preference: ThemePreference) => void;
  onGuideProgress?: (step: number, completed: boolean) => void;
}

const PreferenceContext = createContext<PreferenceBridge>({});

function SignalAppearanceSync() {
  const location = useLocation();
  useEffect(() => {
    applySignalRole(location.search);
  }, [location.search]);
  return null;
}

interface RoleDefinition {
  id: CivicRole;
  title: string;
  verb: string;
  system: string;
  description: string;
  Icon: typeof Wrench;
}

const ROLES: readonly RoleDefinition[] = [
  {
    id: 'architect',
    title: 'Architect',
    verb: 'Build',
    system: 'Materials / infrastructure',
    description: 'Turn materials into capacity before the city outgrows itself.',
    Icon: Map,
  },
  {
    id: 'cultivator',
    title: 'Cultivator',
    verb: 'Grow',
    system: 'Water / food',
    description: 'Route scarce water into food reserves the whole city can trust.',
    Icon: Leaf,
  },
  {
    id: 'engineer',
    title: 'Systems Engineer',
    verb: 'Repair',
    system: 'Tech / maintenance',
    description: 'Find weak links early and repair infrastructure before it fails.',
    Icon: Wrench,
  },
  {
    id: 'operator',
    title: 'Grid Operator',
    verb: 'Power',
    system: 'Energy / routing',
    description: 'Route the last clean watts to the district that needs them most.',
    Icon: Zap,
  },
  {
    id: 'medic',
    title: 'Civic Medic',
    verb: 'Care',
    system: 'Supply / stability',
    description: 'Keep shortages from becoming a city-wide collapse.',
    Icon: HeartPulse,
  },
] as const;

const PREMIUM_CHARACTERS = [
  ['Retrofit Architect', '+10% shelter capacity', '−10% reactor starting integrity'],
  ['Night-Garden Cultivator', '+10% food output', '−10% power action output'],
  ['Relay Engineer', '+10% repair strength', '+10% exchange cooldown'],
  ['Storm Operator', '+10% power routing', '−10% food action output'],
  ['Field Medic', '+10% stability defense', '−10% repair strength'],
] as const;

function campaignLink(path: string, role: CivicRole) {
  const incoming = new URLSearchParams(window.location.search);
  incoming.set('role', role);
  if (!incoming.has('utm_source')) incoming.set('utm_source', 'unified_web');
  return `${path}?${incoming.toString()}`;
}

function safeInternalPath(value: string | null, fallback = '/lobby') {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  try {
    const parsed = new URL(value, window.location.origin);
    return parsed.origin === window.location.origin ? `${parsed.pathname}${parsed.search}${parsed.hash}` : fallback;
  } catch {
    return fallback;
  }
}

function MarketingHeader() {
  const preferences = useContext(PreferenceContext);
  return (
    <header className="v2-site-header">
      <BrandLockup subtitle="Five roles · one living city" />
      <nav aria-label="Primary navigation">
        <Link to="/poster">Signal poster</Link>
        <Link to="/guide" target="_blank" rel="noreferrer">Field guide</Link>
        <Link to="/store">Characters</Link>
      </nav>
      <div>
        <ThemeToggle
          compact
          preference={preferences.themePreference}
          onPreferenceChange={preferences.onThemePreferenceChange}
        />
        <Link className="v2-nav-cta" to="/poster">Start shift</Link>
      </div>
    </header>
  );
}

function RouteFooter() {
  return (
    <footer className="v2-site-footer">
      <BrandLockup compact subtitle="The city stays awake" />
      <nav aria-label="Policies and operations">
        <Link to="/guide">Guide</Link>
        <Link to="/store">Store</Link>
        <Link to="/privacy">Privacy</Link>
        <Link to="/terms">Terms</Link>
        <Link to="/moderation">Safety</Link>
      </nav>
      <small>Browser game · persistent civic simulation</small>
    </footer>
  );
}

function LandingPage({ ad }: { ad?: ReactNode }) {
  const [role, setRole] = useState<CivicRole>(() => {
    const candidate = new URLSearchParams(window.location.search).get('role');
    return ROLES.some(item => item.id === candidate) ? (candidate as CivicRole) : 'architect';
  });
  const selected = ROLES.find(item => item.id === role) ?? ROLES[0];
  const RoleIcon = selected.Icon;

  return (
    <div className="v2-route v2-landing">
      <MarketingHeader />
      <main>
        <section className="v2-hero" aria-labelledby="landing-title">
          <div className="v2-hero-copy">
            <p className="v2-eyebrow"><Radio size={14} /> Founding city signal · online</p>
            <h1 id="landing-title">The city is <strong>still awake.</strong></h1>
            <p>Pick a civic role. Share the load. Keep one persistent city alive through the longest night.</p>
            <div className="v2-actions">
              <Link className="v2-button is-primary" to={campaignLink('/poster', role)}>
                Enter as {selected.title} <ArrowRight size={17} />
              </Link>
              <Link className="v2-button" to={campaignLink('/poster', role)}>Tune the city signal</Link>
            </div>
            <ul className="v2-promise-list" aria-label="Product facts">
              <li><strong>05</strong><span>persistent sessions</span></li>
              <li><strong>50</strong><span>concurrent operators</span></li>
              <li><strong>19</strong><span>districts per city</span></li>
            </ul>
          </div>
          <figure className="v2-hero-visual">
            <img src="/brand/afterhours-og-card.svg" alt="Afterhours night-city campaign artwork" />
            <figcaption><span>Live co-op city survival</span><b>One useful move changes the whole night.</b></figcaption>
          </figure>
        </section>

        <section className="v2-role-section" aria-labelledby="role-heading">
          <header>
            <p className="v2-eyebrow">Choose your problem</p>
            <h2 id="role-heading">Who are you when the grid goes dark?</h2>
          </header>
          <div className="v2-role-layout">
            <div className="v2-role-tabs" role="tablist" aria-label="Civic roles">
              {ROLES.map(item => {
                const Icon = item.Icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={item.id === role}
                    onClick={() => setRole(item.id)}
                  >
                    <Icon size={19} />
                    <span>{item.title}</span>
                    <small>{item.verb}</small>
                  </button>
                );
              })}
            </div>
            <article className="v2-role-detail" role="tabpanel">
              <RoleIcon size={38} aria-hidden="true" />
              <p>{selected.system}</p>
              <h3>{selected.title}</h3>
              <span>{selected.description}</span>
              <Link className="v2-button is-primary" to={campaignLink('/poster', role)}>
                Claim this shift <ArrowRight size={17} />
              </Link>
            </article>
          </div>
        </section>

        <section className="v2-flow" aria-labelledby="flow-heading">
          <header><p className="v2-eyebrow">One continuous workflow</p><h2 id="flow-heading">From street signal to live district.</h2></header>
          <ol>
            {[
              ['01', 'Tune the poster', 'Choose a role and generate a claim signal.'],
              ['02', 'Verify your account', 'Secure the operator and keep progress across devices.'],
              ['03', 'Enter a session', 'Auto-fill a city or use an invite to stay with friends.'],
              ['04', 'Make the move', 'Build, trade, repair, and return to real consequences.'],
            ].map(([number, title, copy]) => (
              <li key={number}><b>{number}</b><strong>{title}</strong><span>{copy}</span></li>
            ))}
          </ol>
        </section>
        <AdSlot placement="landing" providerReady={Boolean(ad)}>{ad}</AdSlot>
      </main>
      <RouteFooter />
      <ConsentControl />
    </div>
  );
}

function QrSignal({ value, label }: { value: string; label: string }) {
  const [source, setSource] = useState('');
  useEffect(() => {
    let cancelled = false;
    void QRCode.toDataURL(value, {
      width: 420,
      margin: 3,
      errorCorrectionLevel: 'H',
      color: { dark: '#07100c', light: '#f4f3e9' },
    }).then(url => {
      if (!cancelled) setSource(url);
    });
    return () => { cancelled = true; };
  }, [value]);
  return source ? <img className="v2-qr" src={source} alt={label} /> : <span className="v2-qr-loading">Encoding signal…</span>;
}

function PosterPage({ onIssueClaim }: { onIssueClaim?: (request: ClaimRequest) => Promise<string> }) {
  const [search] = useSearchParams();
  const initialRole = search.get('role');
  const [role, setRole] = useState<CivicRole>(ROLES.some(item => item.id === initialRole) ? initialRole as CivicRole : 'architect');
  const [shift, setShift] = useState(search.get('shift') ?? 'dusk');
  const [grid, setGrid] = useState(search.get('grid') ?? 'stable');
  const [pressure, setPressure] = useState(search.get('pressure') ?? 'critical');
  const [claimUrl, setClaimUrl] = useState('');
  const [claimPending, setClaimPending] = useState(false);
  const [claimError, setClaimError] = useState('');
  const selected = ROLES.find(item => item.id === role) ?? ROLES[0];

  useEffect(() => {
    setClaimUrl('');
    setClaimError('');
  }, [role, shift, grid, pressure]);

  async function issueClaim() {
    if (!onIssueClaim || claimPending) return;
    setClaimPending(true);
    setClaimError('');
    try {
      const issued = new URL(
        await onIssueClaim({ role, shift, grid, pressure }),
        window.location.origin,
      );
      for (const [key, value] of search.entries()) {
        if (!issued.searchParams.has(key)) issued.searchParams.set(key, value);
      }
      setClaimUrl(issued.toString());
    } catch (error) {
      setClaimError(error instanceof Error ? error.message : 'The claim signal could not be issued.');
    } finally {
      setClaimPending(false);
    }
  }

  return (
    <div className="v2-route v2-poster-route">
      <MarketingHeader />
      <main className="v2-poster-stage">
        <section className="v2-poster-copy">
          <p className="v2-eyebrow">Live co-op city survival</p>
          <h1>The city is <strong>still awake.</strong></h1>
          <p>Five roles. One city. Terrible timing.</p>
          <dl>
            <div><dt>Shift</dt><dd>{shift}</dd></div>
            <div><dt>Grid</dt><dd>{grid}</dd></div>
            <div><dt>Pressure</dt><dd>{pressure}</dd></div>
          </dl>
        </section>
        <section className="v2-signal-studio" aria-labelledby="signal-studio-title">
          <header>
            <div><p className="v2-eyebrow">Role signal lab</p><h2 id="signal-studio-title">{selected.title} signal</h2></div>
            <span>15 minute claim window</span>
          </header>
          <div className="v2-signal-content">
            {claimUrl ? (
              <QrSignal value={claimUrl} label={`Signed QR claim signal for ${selected.title}`} />
            ) : (
              <div className="v2-qr-locked">
                <LockKeyhole size={32} aria-hidden="true" />
                <span>Signed signal not issued</span>
              </div>
            )}
            <div>
              <p>{selected.system}</p>
              <h3>{selected.description}</h3>
              <button className="v2-button is-primary" type="button" disabled={!onIssueClaim || claimPending} onClick={() => void issueClaim()}>{claimPending ? 'Issuing…' : 'Issue signed claim'} <ArrowRight size={17} /></button>
              {claimUrl ? <a className="v2-signal-link" href={claimUrl}>Open claim route <ExternalLink size={14} /></a> : null}
              <small>{onIssueClaim ? 'The claim is signed by the server and can be consumed once.' : 'Claim issuing is unavailable until the authenticated SpacetimeDB reducer is connected.'}</small>
              {claimError ? <span className="v2-inline-error" role="alert">{claimError}</span> : null}
            </div>
          </div>
          <div className="v2-role-pills" role="group" aria-label="Choose QR character">
            {ROLES.map(item => <button key={item.id} type="button" aria-pressed={role === item.id} onClick={() => setRole(item.id)}>{item.title}</button>)}
          </div>
        </section>
        <section className="v2-poster-controls" aria-label="Tune the city state">
          <StateControl label="Shift" value={shift} values={['dusk', 'deep', 'dawn']} onChange={setShift} />
          <StateControl label="Grid" value={grid} values={['strained', 'stable', 'surplus']} onChange={setGrid} />
          <StateControl label="Pressure" value={pressure} values={['watch', 'critical', 'cascade']} onChange={setPressure} />
        </section>
      </main>
    </div>
  );
}

function StateControl({ label, value, values, onChange }: { label: string; value: string; values: string[]; onChange: (value: string) => void }) {
  return <fieldset><legend>{label}</legend>{values.map(item => <label key={item}><input type="radio" name={label} value={item} checked={value === item} onChange={() => onChange(item)} /><span>{item}</span></label>)}</fieldset>;
}

const GUIDE_CHAPTERS = [
  ['Read the city', 'Start with food, grid, stability, and the next pulse. Those four signals tell you what the shared city needs now.', Gauge],
  ['Choose a district', 'Select a lit district on the city map. Its card shows structure, integrity, pulse position, and available capacity.', Map],
  ['Commit one move', 'Every operator has a civic move. Check the resource cost before committing it to the shared world.', Zap],
  ['Use the exchange', 'If your reserves do not fit the problem, open Operative Reserves or the City Market without leaving the map.', ShoppingBag],
  ['Coordinate safely', 'Global chat is gated to verified operators. Keep dispatches useful, report abuse, and never share private account details.', Users],
  ['Return to consequences', 'The world continues after you leave. Your return briefing explains what changed and where help is needed.', Clock3],
] as const;

function GuidePage() {
  const preferences = useContext(PreferenceContext);
  const [step, setStep] = useState(() => Math.min(
    GUIDE_CHAPTERS.length - 1,
    Math.max(0, preferences.guideStep ?? 0),
  ));
  useEffect(() => {
    if (preferences.guideStep === undefined) return;
    setStep(Math.min(GUIDE_CHAPTERS.length - 1, Math.max(0, preferences.guideStep)));
  }, [preferences.guideStep]);
  const [title, copy, Icon] = GUIDE_CHAPTERS[step];
  const progress = ((step + 1) / GUIDE_CHAPTERS.length) * 100;
  function moveTo(nextStep: number) {
    const next = Math.min(GUIDE_CHAPTERS.length - 1, Math.max(0, nextStep));
    setStep(next);
    preferences.onGuideProgress?.(next, next === GUIDE_CHAPTERS.length - 1);
  }
  return (
    <div className="v2-route v2-guide-route">
      <MarketingHeader />
      <main className="v2-guide-shell">
        <aside>
          <p className="v2-eyebrow">Operator field guide</p>
          <h1>Keep one city alive.</h1>
          <nav aria-label="Guide chapters">
            {GUIDE_CHAPTERS.map(([chapter], index) => <button key={chapter} type="button" aria-current={index === step ? 'step' : undefined} onClick={() => moveTo(index)}><span>{String(index + 1).padStart(2, '0')}</span>{chapter}</button>)}
          </nav>
        </aside>
        <article className="v2-guide-chapter">
          <div className="v2-guide-progress"><span>Chapter {step + 1} of {GUIDE_CHAPTERS.length}</span><i><b style={{ width: `${progress}%` }} /></i></div>
          <Icon size={54} aria-hidden="true" />
          <p className="v2-eyebrow">First shift protocol</p>
          <h2>{title}</h2>
          <p>{copy}</p>
          <div className="v2-guide-actions">
            <button type="button" disabled={step === 0} onClick={() => moveTo(step - 1)}><ChevronLeft size={17} /> Previous</button>
            {step === GUIDE_CHAPTERS.length - 1 ? <Link className="v2-button is-primary" to="/lobby">Enter lobby <ArrowRight size={17} /></Link> : <button className="is-primary" type="button" onClick={() => moveTo(step + 1)}>Next <ChevronRight size={17} /></button>}
          </div>
        </article>
      </main>
    </div>
  );
}

function LobbyPage({
  sessions,
  messages,
  chatVerified,
  onSendChat,
  onReportChat,
  onJoinSession,
  admissionStatus,
  ad,
}: {
  sessions: readonly CitySessionView[];
  messages: readonly CommunityMessage[];
  chatVerified: boolean;
  onSendChat?: (message: string) => void;
  onReportChat?: (messageId: string) => void;
  onJoinSession?: (inviteCode?: string) => void;
  admissionStatus?: 'assigned' | 'queued' | 'requesting';
  ad?: ReactNode;
}) {
  const [invite, setInvite] = useState('');
  const totalOccupancy = sessions.reduce((total, session) => total + session.occupancy, 0);
  const totalCapacity = sessions.reduce((total, session) => total + session.capacity, 0);
  return (
    <div className="v2-route">
      <MarketingHeader />
      <main className="v2-lobby-shell">
        <header className="v2-page-heading"><p className="v2-eyebrow">Shift control</p><h1>Choose how you enter the city.</h1><span>Automatic assignment protects capacity. Invite codes keep crews together.</span></header>
        <section className="v2-lobby-grid">
          <div className="v2-session-board">
            <header><div><small>Persistent sessions</small><h2>Five cities · ten operators each</h2></div><span><Radio size={13} /> {sessions.length ? `${totalOccupancy} / ${totalCapacity} online` : 'Live occupancy unavailable'}</span></header>
            <ol>
              {sessions.length ? sessions.map(session => <li key={session.id}><b>{session.label}</b><span>{session.occupancy} / {session.capacity} operators</span><i><em style={{ width: `${session.capacity ? Math.min(100, (session.occupancy / session.capacity) * 100) : 0}%` }} /></i><small>{session.state === 'offline' ? 'Temporarily offline' : session.state === 'full' ? 'Full · queue available' : `${Math.max(0, session.capacity - session.occupancy)} spaces available`}</small></li>) : <li className="is-empty"><b>Session feed</b><span>Waiting for an authenticated room subscription.</span></li>}
            </ol>
            <div className="v2-lobby-actions"><button className="v2-button is-primary" type="button" disabled={!onJoinSession || !sessions.length || admissionStatus === 'requesting'} onClick={() => onJoinSession?.()}>{admissionStatus === 'requesting' ? 'Requesting a city…' : 'Auto-fill least-full city'} <ArrowRight size={17} /></button><form onSubmit={event => { event.preventDefault(); if (invite.trim() && onJoinSession) onJoinSession(invite.trim()); }}><label htmlFor="invite-code">Crew invite</label><input id="invite-code" value={invite} minLength={24} maxLength={256} autoComplete="off" placeholder="Paste secure invite token" onChange={event => setInvite(event.target.value)} /><button type="submit" disabled={invite.trim().length < 24 || !onJoinSession || admissionStatus === 'requesting'}>Join crew</button></form>{admissionStatus === 'queued' ? <p className="v2-lobby-queue" role="status">All five cities are full. Your place in the admission queue is active; this page will move you into the game when a slot opens.</p> : null}</div>
          </div>
          <CommunityChatPanel verified={chatVerified} messages={messages} onSend={onSendChat} onReport={onReportChat} />
        </section>
        <AdSlot placement="lobby" providerReady={Boolean(ad)}>{ad}</AdSlot>
      </main>
      <ConsentControl />
    </div>
  );
}

function LoginPage({ onRequestMagicLink }: { onRequestMagicLink?: (email: string, next: string, role: string) => Promise<void> }) {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const [email, setEmail] = useState(() => {
    try {
      return window.sessionStorage.getItem('afterhours.pending-email.v2') ?? '';
    } catch {
      return '';
    }
  });
  const role = search.get('role') ?? 'architect';
  const destination = safeInternalPath(search.get('next'));
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [cooldown, setCooldown] = useState(() => {
    try {
      const until = Number(window.localStorage.getItem('afterhours.auth-cooldown.v2'));
      return Number.isFinite(until) ? Math.max(0, Math.ceil((until - Date.now()) / 1_000)) : 0;
    } catch {
      return 0;
    }
  });
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => setCooldown(value => Math.max(0, value - 1)), 1_000);
    return () => window.clearInterval(timer);
  }, [cooldown]);
  function beginCooldown() {
    setCooldown(60);
    try {
      window.localStorage.setItem('afterhours.auth-cooldown.v2', String(Date.now() + 60_000));
    } catch {
      // Server rate limits remain authoritative when local storage is disabled.
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!email.trim() || !onRequestMagicLink || pending || cooldown > 0) return;
    setPending(true);
    setError('');
    try {
      await onRequestMagicLink(email.trim(), destination, role);
      setSent(true);
      beginCooldown();
    } catch (requestError) {
      const message = authMessage(requestError);
      setError(message);
      if (message.includes('one minute')) beginCooldown();
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="v2-route v2-auth-route"><MarketingHeader /><main className="v2-auth-card"><LockKeyhole size={32} /><p className="v2-eyebrow">Verified operator access</p><h1>Secure your night shift.</h1><p>Accounts protect your city progress, character claims, personal QR, and room preference across devices.</p>{sent ? <div className="v2-auth-success" role="status"><Check size={20} /><div><strong>Check your email</strong><span>Open the newest confirmation link. It returns here and continues to {destination}.</span></div></div> : <form onSubmit={submit}><label htmlFor="operator-email">Email address</label><input id="operator-email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="operator@example.com" /><button className="v2-button is-primary" type="submit" disabled={!onRequestMagicLink || pending || cooldown > 0}>{pending ? 'Sending…' : cooldown > 0 ? `Retry in ${cooldown}s` : onRequestMagicLink ? 'Send secure link' : 'Authentication unavailable'} <Send size={17} /></button>{error ? <span className="v2-inline-error" role="alert">{error}</span> : null}</form>}<dl><div><dt>Selected role</dt><dd>{role}</dd></div><div><dt>Next stop</dt><dd>{destination}</dd></div></dl><button className="v2-text-button" type="button" onClick={() => navigate(-1)}><ChevronLeft size={16} /> Back</button></main></div>
  );
}

function AuthCallbackPage() {
  const [search] = useSearchParams();
  const error = search.get('error_description') ?? search.get('error');
  const role = ROLES.some(item => item.id === search.get('role')) ? search.get('role')! : 'architect';
  const next = safeInternalPath(search.get('next'));
  const retry = `/login?${new URLSearchParams({ role, next }).toString()}`;
  const detail = error ? authMessage(new Error(error)) : 'The secure account handoff is unavailable. Return to the city and request a fresh link.';
  return <div className="v2-route v2-status-route"><main><BrandLockup /><div className="is-error"><LockKeyhole size={34} /><p className="v2-eyebrow">Account handoff</p><h1>The signal was not accepted.</h1><p>{detail}</p><div className="v2-status-actions"><Link className="v2-button is-primary" to={retry}>Request a fresh link</Link><Link className="v2-button" to="/">Return to the city</Link></div></div></main></div>;
}

function ClaimPage({
  authenticated,
  onRedeemClaim,
}: {
  authenticated: boolean;
  onRedeemClaim?: (token: string) => Promise<void>;
}) {
  const { token = '' } = useParams();
  const location = useLocation();
  const [search] = useSearchParams();
  const role = ROLES.find(item => item.id === search.get('role')) ?? ROLES[0];
  const [pending, setPending] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState('');
  async function redeem() {
    if (!token || token === 'issue' || !onRedeemClaim || pending) return;
    setPending(true);
    setError('');
    try {
      await onRedeemClaim(token);
      setComplete(true);
    } catch (claimError) {
      setError(claimError instanceof Error ? claimError.message : 'The claim could not be redeemed.');
    } finally {
      setPending(false);
    }
  }
  const next = encodeURIComponent(`${location.pathname}${location.search}`);
  return <div className="v2-route v2-status-route"><MarketingHeader /><main><div><ShieldCheck size={38} /><p className="v2-eyebrow">Character claim</p><h1>{complete ? 'Character synchronized.' : `${role.title} is waiting.`}</h1><p>{complete ? 'This one-use signal has been consumed and your operator profile is ready.' : token === 'issue' ? 'No signed claim exists yet. Return to the poster and ask the server to issue one.' : 'This signal will be verified and consumed once. Expired or replayed tokens fail closed.'}</p>{complete ? <Link className="v2-button is-primary" to="/lobby">Continue to lobby <ArrowRight size={17} /></Link> : !authenticated ? <Link className="v2-button is-primary" to={`/login?role=${role.id}&next=${next}`}>Sign in to claim <ArrowRight size={17} /></Link> : <button className="v2-button is-primary" type="button" disabled={!onRedeemClaim || token === 'issue' || pending} onClick={() => void redeem()}>{pending ? 'Verifying…' : onRedeemClaim ? 'Verify and claim' : 'Claim service unavailable'} <ArrowRight size={17} /></button>}{error ? <span className="v2-inline-error" role="alert">{error}</span> : null}<small>Token fragment: {token.slice(0, 8) || 'missing'}</small></div></main></div>;
}

function StorePage({ onCheckout }: { onCheckout?: (productId: string) => Promise<void> }) {
  const [pendingProduct, setPendingProduct] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  async function checkout(productId: string) {
    if (!onCheckout || pendingProduct) return;
    setPendingProduct(productId);
    setCheckoutError('');
    try {
      await onCheckout(productId);
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : 'Dodo checkout could not be created.');
    } finally {
      setPendingProduct('');
    }
  }
  return (
    <div className="v2-route"><MarketingHeader /><main className="v2-store-shell"><header className="v2-page-heading"><p className="v2-eyebrow">Character exchange</p><h1>Different tools. Equal total power.</h1><span>Premium operators create new decisions, never stronger accounts. Every advantage carries a matching trade-off.</span></header><section className="v2-store-grid">{PREMIUM_CHARACTERS.map(([name, strength, tradeoff], index) => { const productId = `character-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`; return <article key={name}><div><span>PX-{String(index + 1).padStart(2, '0')}</span><ShoppingBag size={20} /></div><h2>{name}</h2><dl><div className="is-positive"><dt>Capability</dt><dd>{strength}</dd></div><div className="is-negative"><dt>Trade-off</dt><dd>{tradeoff}</dd></div></dl><footer><strong>$2.99</strong><button type="button" disabled={!onCheckout || Boolean(pendingProduct)} onClick={() => void checkout(productId)}>{pendingProduct === productId ? 'Opening Dodo…' : onCheckout ? 'Buy with Dodo' : 'Checkout unavailable'}</button></footer></article>; })}</section><aside className="v2-bundle"><div><Sparkles size={24} /><span><strong>Night Crew Pack</strong><small>All five premium sidegrades</small></span></div><b>$9.99</b><button className="v2-button is-primary" type="button" disabled={!onCheckout || Boolean(pendingProduct)} onClick={() => void checkout('character-night-crew-pack')}>{pendingProduct === 'character-night-crew-pack' ? 'Opening Dodo…' : onCheckout ? 'Buy pack with Dodo' : 'Checkout unavailable'}</button></aside>{checkoutError ? <p className="v2-inline-error" role="alert">{checkoutError}</p> : null}</main><RouteFooter /></div>
  );
}

function PublicProfilePage({ profiles }: { profiles: readonly PublicOperatorProfileView[] }) {
  const { slug = 'night-operator' } = useParams();
  const profile = profiles.find(item => item.slug === slug);
  const url = window.location.href;
  const [copied, setCopied] = useState(false);
  async function share() { if (navigator.share) await navigator.share({ title: `${slug} · Afterhours`, url }); else { await navigator.clipboard.writeText(url); setCopied(true); } }
  if (!profile || profile.slug !== slug) {
    return <div className="v2-route v2-status-route"><MarketingHeader /><main><div><Radio size={36} /><p className="v2-eyebrow">Public operator signal</p><h1>Profile unavailable.</h1><p>No privacy-safe profile row was returned for this operator slug.</p><Link className="v2-button" to="/">Return home</Link></div></main></div>;
  }
  const statusLabel = profile.online === undefined ? 'Status private' : profile.online ? 'Active' : 'Off duty';
  return <div className="v2-route v2-profile-route"><MarketingHeader /><main><section className="v2-public-profile"><header><img src="/brand/afterhours-mark.svg" alt="" /><span><small>Public operator signal</small><strong>{profile.callsign}</strong></span><i><Radio size={13} /> {statusLabel}</i></header><div className="v2-profile-body"><div><p className="v2-eyebrow">Identity synchronized</p><h1>{profile.role} · {profile.sessionLabel}</h1><dl><div><dt>Character</dt><dd>{profile.character}</dd></div><div><dt>Home</dt><dd>{profile.homeLabel}</dd></div><div><dt>Legacy</dt><dd>{profile.legacy}</dd></div><div><dt>Shift status</dt><dd>{statusLabel}</dd></div></dl><button className="v2-button" type="button" onClick={() => void share()}><Share2 size={17} /> {copied ? 'Link copied' : 'Share operator'}</button></div><div className="v2-personal-qr"><QrSignal value={url} label={`Public profile QR for ${profile.callsign}`} /><span>Personal operator QR</span></div></div><footer><ShieldCheck size={16} /> Public profiles never expose email, payment data, or full identity keys.</footer></section></main></div>;
}

export function AdminAnalyticsPreview({ metrics = [] }: { metrics?: readonly AdminMetricView[] }) {
  return <section className="v2-admin-analytics"><header><div><p className="v2-eyebrow">Built-in analytics</p><h2>City operations at a glance</h2></div><span><BarChart3 size={16} /> Privacy-safe aggregates</span></header>{metrics.length ? <><dl>{metrics.map(metric => <div key={metric.id}><dt>{metric.label}</dt><dd>{metric.value}</dd><i><b style={{ width: `${Math.max(0, Math.min(100, metric.progress ?? 0))}%` }} /></i></div>)}</dl><div className="v2-chart" aria-label="Current aggregate comparison">{metrics.map(metric => <span key={metric.id} style={{ height: `${Math.max(2, Math.min(100, metric.progress ?? 2))}%` }} />)}</div></> : <p className="v2-admin-empty">Analytics remain hidden until an authorized aggregate subscription is active.</p>}</section>;
}

function AdminShellPage({ metrics }: { metrics?: readonly AdminMetricView[] }) {
  return <div className="v2-route"><MarketingHeader /><main className="v2-admin-shell"><header className="v2-page-heading"><p className="v2-eyebrow">Restricted operations</p><h1>Admin command board.</h1><span>Production access requires one of two verified administrator emails and the server-side password challenge.</span></header><AdminAnalyticsPreview metrics={metrics} /><div className="v2-admin-gate"><LockKeyhole size={28} /><div><strong>Protected controls remain locked</strong><span>Authenticate through the verified administrator flow to moderate players, chat, payments, and room health.</span></div><Link className="v2-button" to="/login?next=/admin">Verify administrator</Link></div></main></div>;
}

const POLICY_CONTENT = {
  privacy: {
    eyebrow: 'Privacy notice',
    title: 'Only collect what keeps the city running.',
    summary: 'Afterhours separates account identity, gameplay state, public profile fields, aggregate analytics, and payment records by purpose and access level.',
    sections: [
      ['What we process', 'Verified email and authentication claims secure your account. SpacetimeDB stores your operator, room, character, progress, inventory, chat, moderation, and game events. Dodo handles checkout details; Afterhours stores only the references needed to verify entitlements and refunds.'],
      ['Public profile boundary', 'A shared operator page may show your callsign, character, civic role, session label, home district, legacy score, and duty status. It never shows your email, full identity key, payment identifiers, or private moderation data.'],
      ['Retention and control', 'Global chat is retained for seven days unless it is attached to an active safety review. You can restrict optional analytics and advertising below, and request account deletion from the in-product support channel.'],
    ],
  },
  terms: {
    eyebrow: 'Terms of use',
    title: 'Play fair. Keep the shared city playable.',
    summary: 'By using Afterhours you agree to protect your account, follow the community rules, and avoid disrupting the service or other operators.',
    sections: [
      ['Accounts and access', 'Use an email address you control. Do not sell, share, automate, or impersonate accounts. Players must meet the minimum age required in their country and have guardian consent where required.'],
      ['Game integrity', 'Do not exploit defects, evade rate limits, scrape private information, harass players, or interfere with rooms, reducers, payments, or moderation tools. Report security and gameplay issues through the in-product support channel.'],
      ['Service changes', 'Persistent worlds may be repaired, migrated, rolled back, or reset to protect integrity. Material changes to paid entitlements or these terms will be communicated before they take effect where practicable.'],
    ],
  },
  refund: {
    eyebrow: 'Refund policy',
    title: 'Character purchases stay transparent.',
    summary: 'Premium characters are balanced sidegrades. Checkout is processed by Dodo Payments and never increases account power, score multipliers, or City Credit earnings.',
    sections: [
      ['Requesting help', 'Use the purchase support link supplied with your Dodo receipt and include the payment reference. Do not post payment references in global chat or on a public operator profile.'],
      ['Refund outcome', 'Approved refunds, reversals, and chargebacks revoke the related premium entitlement. Your free characters and earned game progress remain available unless the account is separately restricted for safety or fraud.'],
      ['Local rights', 'Nothing in this policy removes mandatory consumer rights that apply in your country. Eligibility and timing are evaluated against those rights and the condition of the digital entitlement.'],
    ],
  },
  moderation: {
    eyebrow: 'Community safety',
    title: 'Useful dispatches. Human consequences.',
    summary: 'Global chat is for coordination across the five city sessions. It is gated, rate limited, reportable, and reviewed under consistent safety rules.',
    sections: [
      ['Not allowed', 'Threats, targeted harassment, hate, sexual exploitation, doxxing, scams, spam, malicious links, impersonation, and attempts to evade moderation are not allowed. Chat launches without links or uploads.'],
      ['How enforcement works', 'Deterministic filters and rate limits handle clear abuse. Suspicious messages may be quarantined for review. Administrators can remove messages, mute accounts, restrict access, and preserve evidence needed for an active appeal.'],
      ['Reports and appeals', 'Use the report control on the specific message. False or retaliatory reporting can itself be restricted. Account holders can appeal through in-product support with the moderation event reference.'],
    ],
  },
} as const;

function PolicyPage({ kind }: { kind: keyof typeof POLICY_CONTENT }) {
  const policy = POLICY_CONTENT[kind];
  return (
    <div className="v2-route">
      <MarketingHeader />
      <main className="v2-policy-shell">
        <header className="v2-page-heading">
          <p className="v2-eyebrow">{policy.eyebrow}</p>
          <h1>{policy.title}</h1>
          <span>{policy.summary}</span>
          <small>Product policy · updated 8 September 2026</small>
        </header>
        <div className="v2-policy-grid">
          {policy.sections.map(([title, copy], index) => <section key={title}><b>{String(index + 1).padStart(2, '0')}</b><div><h2>{title}</h2><p>{copy}</p></div></section>)}
        </div>
        {kind === 'privacy' ? <aside className="v2-policy-choice"><ShieldCheck size={22} /><div><strong>Privacy choices</strong><span>Clear the saved choice to show the consent control again on the landing page and lobby.</span></div><button type="button" onClick={resetConsentChoice}>Review consent again</button></aside> : null}
      </main>
      <RouteFooter />
    </div>
  );
}

function RequireAccount({ authenticated, children }: { authenticated: boolean; children: ReactNode }) {
  const location = useLocation();
  if (authenticated) return children;
  const destination = `${location.pathname}${location.search}${location.hash}`;
  return <Navigate replace to={`/login?next=${encodeURIComponent(destination)}`} />;
}

function GameUnavailable() { return <div className="v2-route v2-status-route"><main><div className="is-error"><Activity size={36} /><p className="v2-eyebrow">Live simulation unavailable</p><h1>Game runtime is not mounted.</h1><p>This route fails closed until the authenticated SpacetimeDB game element is supplied to the unified router.</p><Link className="v2-button" to="/lobby"><ChevronLeft size={17} /> Return to lobby</Link></div></main></div>; }

function NotFoundPage() { const location = useLocation(); return <div className="v2-route v2-status-route"><main><div><CircleHelp size={36} /><p className="v2-eyebrow">Unknown district</p><h1>This route is off the city map.</h1><p>{location.pathname} does not match an active Afterhours surface.</p><Link className="v2-button is-primary" to="/">Return to the signal</Link></div></main></div>; }

export interface UnifiedAppRouterProps {
  game?: ReactNode;
  admin?: ReactNode;
  authCallback?: ReactNode;
  authenticated?: boolean;
  sessions?: readonly CitySessionView[];
  chatMessages?: readonly CommunityMessage[];
  chatVerified?: boolean;
  publicProfiles?: readonly PublicOperatorProfileView[];
  adminMetrics?: readonly AdminMetricView[];
  landingAd?: ReactNode;
  lobbyAd?: ReactNode;
  onRequestMagicLink?: (email: string, next: string, role: string) => Promise<void>;
  onIssueClaim?: (request: ClaimRequest) => Promise<string>;
  onRedeemClaim?: (token: string) => Promise<void>;
  onJoinSession?: (inviteCode?: string) => void;
  admissionStatus?: 'assigned' | 'queued' | 'requesting';
  onSendChat?: (message: string) => void;
  onReportChat?: (messageId: string) => void;
  onCheckout?: (productId: string) => Promise<void>;
  themePreference?: ThemePreference;
  guideStep?: number;
  guideCompleted?: boolean;
  onThemePreferenceChange?: (preference: ThemePreference) => void;
  onGuideProgress?: (step: number, completed: boolean) => void;
}

export function UnifiedAppRouter({
  game,
  admin,
  authCallback,
  authenticated = false,
  sessions = [],
  chatMessages = [],
  chatVerified = false,
  publicProfiles = [],
  adminMetrics = [],
  landingAd,
  lobbyAd,
  onRequestMagicLink,
  onIssueClaim,
  onRedeemClaim,
  onJoinSession,
  admissionStatus,
  onSendChat,
  onReportChat,
  onCheckout,
  themePreference,
  guideStep,
  guideCompleted,
  onThemePreferenceChange,
  onGuideProgress,
}: UnifiedAppRouterProps) {
  return (
    <PreferenceContext.Provider value={{ themePreference, guideStep, guideCompleted, onThemePreferenceChange, onGuideProgress }}>
      <BrowserRouter>
        <SignalAppearanceSync />
        <Routes>
        <Route path="/" element={<LandingPage ad={landingAd} />} />
        <Route path="/poster" element={<PosterPage onIssueClaim={onIssueClaim} />} />
        <Route path="/login" element={<LoginPage onRequestMagicLink={onRequestMagicLink} />} />
        <Route path="/auth/callback" element={authCallback ?? <AuthCallbackPage />} />
        <Route path="/guide" element={<GuidePage />} />
        <Route path="/lobby" element={<RequireAccount authenticated={authenticated}><LobbyPage sessions={sessions} messages={chatMessages} chatVerified={chatVerified} onSendChat={onSendChat} onReportChat={onReportChat} onJoinSession={onJoinSession} admissionStatus={admissionStatus} ad={lobbyAd} /></RequireAccount>} />
        <Route path="/game" element={<RequireAccount authenticated={authenticated}>{game ?? <GameUnavailable />}</RequireAccount>} />
        <Route path="/claim/:token" element={<ClaimPage authenticated={authenticated} onRedeemClaim={onRedeemClaim} />} />
        <Route path="/operator/:slug" element={<PublicProfilePage profiles={publicProfiles} />} />
        <Route path="/store" element={<StorePage onCheckout={onCheckout} />} />
        <Route path="/admin" element={<RequireAccount authenticated={authenticated}>{admin ?? <AdminShellPage metrics={adminMetrics} />}</RequireAccount>} />
        <Route path="/privacy" element={<PolicyPage kind="privacy" />} />
        <Route path="/terms" element={<PolicyPage kind="terms" />} />
        <Route path="/refund" element={<PolicyPage kind="refund" />} />
        <Route path="/moderation" element={<PolicyPage kind="moderation" />} />
        <Route path="/play" element={<Navigate replace to="/game" />} />
        <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </PreferenceContext.Provider>
  );
}
