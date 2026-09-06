import { ChevronRight } from 'lucide-react';
import {
  RESOURCE_CODES,
  type HexTileView,
  type ResourceAmount,
  type TileAction,
} from './types';

export interface CommandDeckProps {
  tile?: HexTileView;
  action?: TileAction;
  inventory: readonly ResourceAmount[];
  actionCount: number;
  canAct: boolean;
  pendingActionId?: string;
  onAction: (action: TileAction, tile: HexTileView) => void;
  onOpenInventory: () => void;
  onOpenActions: () => void;
}

export interface MobilePrimaryActionProps {
  tile?: HexTileView;
  action?: TileAction;
  pendingActionId?: string;
  onAction: (action: TileAction, tile: HexTileView) => void;
}

export function MobilePrimaryAction({
  tile,
  action,
  pendingActionId,
  onAction,
}: MobilePrimaryActionProps) {
  const pending = Boolean(action && pendingActionId === action.id);
  return (
    <button
      className="ah-mobile-primary"
      type="button"
      disabled={!tile || !action || action.disabled || pending}
      aria-busy={pending}
      onClick={() => {
        if (tile && action) onAction(action, tile);
      }}
    >
      <span>
        <small>{action?.tone === 'urgent' ? 'Priority response' : 'Primary action'}</small>
        <strong>{pending ? 'Committing…' : action?.label ?? 'No action available'}</strong>
      </span>
      {action?.disabledReason ? (
        <span className="ah-mobile-primary-reason">{action.disabledReason}</span>
      ) : action?.cost?.length ? (
        <span className="ah-command-cost">
          {action.cost.map(item => (
            <b key={item.kind}>
              {item.amount} {RESOURCE_CODES[item.kind]}
            </b>
          ))}
        </span>
      ) : (
        <ChevronRight size={18} aria-hidden="true" />
      )}
    </button>
  );
}

export function CommandDeck({
  tile,
  action,
  inventory,
  actionCount,
  canAct,
  pendingActionId,
  onAction,
  onOpenInventory,
  onOpenActions,
}: CommandDeckProps) {
  const pending = Boolean(action && pendingActionId === action.id);
  return (
    <section className="ah-command-deck" aria-label="Current civic command">
      <div className="ah-command-state">
        <div>
          <p>{canAct ? 'Civic move ready' : 'Move committed'}</p>
          <strong>
            {canAct
              ? `Sector ${tile ? String(tile.id).padStart(2, '0') : '—'} · ${tile?.building ?? 'open permit'}`
              : 'Refreshes on the next 10-minute world tick'}
          </strong>
        </div>
      </div>

      <button
        className="ah-command-primary"
        type="button"
        disabled={!tile || !action || action.disabled || pending}
        aria-busy={pending}
        onClick={() => {
          if (tile && action) onAction(action, tile);
        }}
      >
        <span className="ah-command-index" aria-hidden="true">
          01
        </span>
        <span className={`ah-command-copy${action?.disabled ? ' is-disabled' : ''}`}>
          <strong>
            {pending ? 'Committing…' : action?.label ?? 'No action available'}
          </strong>
          {action?.disabledReason ? (
            <small>{action.disabledReason}</small>
          ) : action?.cost?.length ? (
            <span className="ah-command-cost">
              {action.cost.map(item => (
                <b key={item.kind}>
                  {item.amount} {RESOURCE_CODES[item.kind]}
                </b>
              ))}
              {action.id === 'build:shelter' ? <b>+25 CAP</b> : null}
            </span>
          ) : (
            <small>{action?.description ?? 'Select another district'}</small>
          )}
        </span>
      </button>

      <button
        className="ah-command-secondary"
        type="button"
        onClick={onOpenActions}
      >
        <span className="ah-command-index" aria-hidden="true">
          D
        </span>
        <span className="ah-command-copy">
          <strong>District actions</strong>
          <small>{actionCount} available for this district</small>
        </span>
      </button>

      <button
        className="ah-command-secondary"
        type="button"
        onClick={onOpenInventory}
        aria-label="Open full inventory"
      >
        <span className="ah-command-index" aria-hidden="true">
          R
        </span>
        <span className="ah-command-copy">
          <strong>Operator reserves</strong>
          <span className="ah-reserve-mini" aria-hidden="true">
            {inventory.map(resource => (
              <b className={`is-${resource.kind}`} key={resource.kind}>
                <i>{RESOURCE_CODES[resource.kind]}</i> {resource.amount}
              </b>
            ))}
          </span>
        </span>
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </section>
  );
}
