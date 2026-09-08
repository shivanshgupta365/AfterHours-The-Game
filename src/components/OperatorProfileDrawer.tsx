import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  Activity,
  AlertTriangle,
  Cross,
  EyeOff,
  Hexagon,
  LogOut,
  RadioTower,
  Trash2,
  Waves,
} from 'lucide-react';
import QRCode from 'qrcode';
import {
  type OperatorEconomyView,
  type OperatorCrest,
  type OperatorProfile,
} from './types';

export interface OperatorProfileDrawerProps {
  open: boolean;
  profile: OperatorProfile;
  homeTileId: number;
  economy?: OperatorEconomyView;
  saving?: boolean;
  leaving?: boolean;
  error?: string;
  leaveError?: string;
  activeCharacterKey?: string;
  characterOptions?: readonly CharacterProfileOption[];
  profileUrl?: string;
  profileSlug?: string;
  roomPreference?: number;
  onChange: (profile: OperatorProfile) => void;
  onCharacterChange?: (characterKey: string) => void;
  onProfileSlugChange?: (slug: string) => void;
  onRoomPreferenceChange?: (sessionId: number) => void;
  onUnpublishProfile?: () => Promise<void>;
  onSave: () => void;
  onCancel: () => void;
  onLeave: () => void;
  onDeleteAccount?: () => Promise<void>;
}

export interface CharacterProfileOption {
  key: string;
  label: string;
  role: string;
  premium: boolean;
  boon: string;
  tradeoff: string;
}

const crestOptions: Array<{
  value: OperatorCrest;
  label: string;
  Icon: typeof Hexagon;
}> = [
  { value: 'hex', label: 'Hex', Icon: Hexagon },
  { value: 'aid', label: 'Aid', Icon: Cross },
  { value: 'arc', label: 'Arc', Icon: Waves },
];

export function OperatorProfileDrawer({
  open,
  profile,
  homeTileId,
  economy,
  saving = false,
  leaving = false,
  error,
  leaveError,
  activeCharacterKey,
  characterOptions = [],
  profileUrl,
  profileSlug = '',
  roomPreference = 0,
  onChange,
  onCharacterChange,
  onProfileSlugChange,
  onRoomPreferenceChange,
  onUnpublishProfile,
  onSave,
  onCancel,
  onLeave,
  onDeleteAccount,
}: OperatorProfileDrawerProps) {
  const [confirmLeave, setConfirmLeave] = useState(false);
  const leaveDialogRef = useRef<HTMLDivElement>(null);
  const leaveTriggerRef = useRef<HTMLButtonElement>(null);
  const [profileQr, setProfileQr] = useState('');
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!profileUrl) {
      setProfileQr('');
      return;
    }
    void QRCode.toDataURL(profileUrl, {
      width: 176,
      margin: 1,
      color: { dark: '#101316', light: '#e6ff57' },
      errorCorrectionLevel: 'M',
    }).then(source => {
      if (!cancelled) setProfileQr(source);
    });
    return () => {
      cancelled = true;
    };
  }, [profileUrl]);

  useEffect(() => {
    if (!open) setConfirmLeave(false);
  }, [open]);

  useEffect(() => {
    if (!confirmLeave) return;
    return () => leaveTriggerRef.current?.focus({ preventScroll: true });
  }, [confirmLeave]);

  const handleLeaveDialogKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && !leaving) {
      event.preventDefault();
      setConfirmLeave(false);
      return;
    }
    if (event.key !== 'Tab') return;
    const buttons = Array.from(
      leaveDialogRef.current?.querySelectorAll<HTMLButtonElement>(
        'button:not(:disabled)',
      ) ?? [],
    );
    if (!buttons.length) return;
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  if (!open) return null;

  return (
    <section
      className="ah-profile-drawer"
      id="operator-profile-drawer"
      aria-label="Personalize operator"
    >
      <div className="ah-profile-drawer-intro">
        <RadioTower size={17} aria-hidden="true" />
        <div>
          <strong>Operator signal</strong>
          <span>
            Changes appear on your suit, district beacon, and city roster.
          </span>
        </div>
      </div>

      <label className="ah-profile-field" htmlFor="operator-callsign">
        <span>Callsign</span>
        <input
          id="operator-callsign"
          type="text"
          minLength={2}
          maxLength={20}
          disabled={saving || leaving || confirmLeave}
          value={profile.callsign}
          onChange={event =>
            onChange({ ...profile, callsign: event.target.value })
          }
        />
      </label>

      <label className="ah-profile-field" htmlFor="operator-profile-slug">
        <span>Public signal name</span>
        <input
          id="operator-profile-slug"
          type="text"
          minLength={3}
          maxLength={32}
          pattern="[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?"
          disabled={saving || leaving || confirmLeave}
          value={profileSlug}
          onChange={event => onProfileSlugChange?.(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
          aria-describedby="operator-profile-slug-help"
        />
        <small id="operator-profile-slug-help">Used only in your permanent privacy-safe profile URL.</small>
      </label>

      <label className="ah-profile-field" htmlFor="operator-character">
        <span>Character · role synchronized</span>
        <select
          id="operator-character"
          value={activeCharacterKey}
          disabled={saving || leaving || confirmLeave}
          onChange={event => onCharacterChange?.(event.target.value)}
        >
          {characterOptions.map(character => (
            <option key={character.key} value={character.key}>
              {character.label} · {character.role}
            </option>
          ))}
        </select>
      </label>

      <label className="ah-profile-field" htmlFor="operator-room-preference">
        <span>Preferred future room</span>
        <select
          id="operator-room-preference"
          value={roomPreference}
          disabled={saving || leaving || confirmLeave || !onRoomPreferenceChange}
          onChange={event => onRoomPreferenceChange?.(Number(event.target.value))}
        >
          <option value={0}>Automatic · least full</option>
          {Array.from({ length: 5 }, (_, index) => (
            <option key={index + 1} value={index + 1}>Night Shift {String(index + 1).padStart(2, '0')}</option>
          ))}
        </select>
      </label>

      {characterOptions.find(character => character.key === activeCharacterKey) ? (
        <dl className="ah-profile-character-impact">
          <div>
            <dt>Capability</dt>
            <dd>{characterOptions.find(character => character.key === activeCharacterKey)!.boon}</dd>
          </div>
          <div>
            <dt>Trade-off</dt>
            <dd>{characterOptions.find(character => character.key === activeCharacterKey)!.tradeoff}</dd>
          </div>
        </dl>
      ) : null}

      <label className="ah-profile-field" htmlFor="operator-color">
        <span>Suit signal</span>
        <span className="ah-color-control">
          <input
            id="operator-color"
            type="color"
            value={profile.suitColor}
            disabled={saving || leaving || confirmLeave}
            onChange={event =>
              onChange({ ...profile, suitColor: event.target.value })
            }
          />
          <b>{profile.suitColor.toUpperCase()}</b>
        </span>
      </label>

      <fieldset className="ah-crest-options" disabled={saving || leaving || confirmLeave}>
        <legend>Crest</legend>
        <div>
          {crestOptions.map(({ value, label, Icon }) => (
            <label key={value}>
              <input
                type="radio"
                name="operator-crest"
                value={value}
                checked={profile.crest === value}
                onChange={() => onChange({ ...profile, crest: value })}
              />
              <span>
                <Icon size={14} aria-hidden="true" />
                {label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="ah-profile-drawer-meta">
        <Activity size={14} aria-hidden="true" />
        <span>Home beacon · Sector {String(homeTileId).padStart(2, '0')}</span>
      </div>

      {profileUrl ? (
        <div className="ah-profile-public-signal">
          <a className="ah-profile-personal-qr" href={profileUrl} target="_blank" rel="noreferrer">
            {profileQr ? <img src={profileQr} alt={`Personal QR for ${profile.callsign}`} /> : null}
            <span><strong>Personal operator QR</strong><small>Open your privacy-safe public profile</small></span>
          </a>
          {onUnpublishProfile ? (
            <button type="button" onClick={() => void onUnpublishProfile()} disabled={saving || leaving}>
              <EyeOff size={13} aria-hidden="true" /> Unpublish public signal
            </button>
          ) : null}
        </div>
      ) : null}

      {economy ? (
        <dl className="ah-profile-economy-grid" aria-label="Operator standing">
          <div><dt>City Credits</dt><dd>{economy.credits.toLocaleString()} CR</dd></div>
          <div><dt>Legacy</dt><dd>{economy.legacy}</dd></div>
          <div><dt>Reputation</dt><dd>{economy.reputation}</dd></div>
          <div className={economy.heat >= 80 ? 'is-critical' : ''}><dt>Heat</dt><dd>{economy.heat} / 100</dd></div>
          {economy.protectionLabel ? <div className="is-wide"><dt>Safety window</dt><dd>{economy.protectionLabel}</dd></div> : null}
        </dl>
      ) : null}

      <div className="ah-profile-drawer-actions">
        <button
          className="is-danger"
          type="button"
          ref={leaveTriggerRef}
          onClick={() => setConfirmLeave(true)}
          disabled={saving || leaving || confirmLeave}
        >
          <LogOut size={13} aria-hidden="true" /> Leave game
        </button>
        <button type="button" onClick={onCancel} disabled={saving || leaving || confirmLeave}>
          Cancel
        </button>
        <button
          className="is-primary"
          type="button"
          onClick={onSave}
          disabled={saving || leaving || confirmLeave || profile.callsign.trim().length < 2}
        >
          {saving ? 'Synchronizing…' : 'Save operator'}
        </button>
      </div>
      {error ? <p className="ah-profile-error">{error}</p> : null}
      {confirmLeave ? (
        <div
          className="ah-profile-leave-confirm"
          role="alertdialog"
          aria-labelledby="leave-game-title"
          aria-describedby="leave-game-description"
          ref={leaveDialogRef}
          onKeyDown={handleLeaveDialogKeyDown}
        >
          <AlertTriangle size={18} aria-hidden="true" />
          <div>
            <strong id="leave-game-title">Leave this game?</strong>
            <span id="leave-game-description">
              Your server slot will be released. Your operator, City Credits, reserves,
              buildings and long-term progress stay saved for your return.
            </span>
            {leaveError ? <p role="alert">{leaveError}</p> : null}
          </div>
          <div>
            <button
              type="button"
              onClick={() => setConfirmLeave(false)}
              disabled={leaving}
              autoFocus
            >
              Stay
            </button>
            <button
              className="is-danger"
              type="button"
              onClick={onLeave}
              disabled={leaving}
            >
              {leaving ? 'Leaving…' : 'Leave and exit'}
            </button>
          </div>
        </div>
      ) : null}

      {onDeleteAccount ? (
        <details className="ah-profile-delete-account">
          <summary><Trash2 size={13} aria-hidden="true" /> Delete account data</summary>
          <p>This permanently removes your account, profile, chat, and personal game state. Required payment evidence is retained in restricted records.</p>
          <label htmlFor="delete-account-confirmation">Type DELETE to confirm</label>
          <div>
            <input
              id="delete-account-confirmation"
              value={deleteConfirmation}
              autoComplete="off"
              disabled={deletePending}
              onChange={event => setDeleteConfirmation(event.target.value)}
            />
            <button
              type="button"
              className="is-danger"
              disabled={deletePending || deleteConfirmation !== 'DELETE'}
              onClick={() => {
                setDeletePending(true);
                setDeleteError('');
                void onDeleteAccount()
                  .catch(accountError => {
                    setDeleteError(accountError instanceof Error ? accountError.message : String(accountError));
                    setDeletePending(false);
                  });
              }}
            >
              {deletePending ? 'Deleting…' : 'Delete permanently'}
            </button>
          </div>
          {deleteError ? <span role="alert">{deleteError}</span> : null}
        </details>
      ) : null}
    </section>
  );
}
