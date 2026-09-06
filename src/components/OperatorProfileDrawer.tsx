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
  Hexagon,
  LogOut,
  RadioTower,
  Waves,
} from 'lucide-react';
import {
  OPERATOR_ROLES,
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
  onChange: (profile: OperatorProfile) => void;
  onSave: () => void;
  onCancel: () => void;
  onLeave: () => void;
}

const roleLabels: Record<OperatorProfile['role'], string> = {
  gridkeeper: 'Gridkeeper',
  builder: 'Builder',
  quartermaster: 'Quartermaster',
  medic: 'Medic',
  watch: 'Night Watch',
};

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
  onChange,
  onSave,
  onCancel,
  onLeave,
}: OperatorProfileDrawerProps) {
  const [confirmLeave, setConfirmLeave] = useState(false);
  const leaveDialogRef = useRef<HTMLDivElement>(null);
  const leaveTriggerRef = useRef<HTMLButtonElement>(null);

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

      <label className="ah-profile-field" htmlFor="operator-role">
        <span>Civic role</span>
        <select
          id="operator-role"
          value={profile.role}
          disabled={saving || leaving || confirmLeave}
          onChange={event =>
            onChange({
              ...profile,
              role: event.target.value as OperatorProfile['role'],
            })
          }
        >
          {OPERATOR_ROLES.map(role => (
            <option key={role} value={role}>
              {roleLabels[role]}
            </option>
          ))}
        </select>
      </label>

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

      {economy ? (
        <dl className="ah-profile-economy-grid" aria-label="Operator standing">
          <div><dt>USD balance</dt><dd>${economy.credits.toLocaleString()}</dd></div>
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
              Your server slot will be released. Your operator, USD, reserves,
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
    </section>
  );
}
