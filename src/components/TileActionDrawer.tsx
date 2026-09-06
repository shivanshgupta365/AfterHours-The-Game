import { RESOURCE_CODES, type HexTileView, type TileAction } from './types';

export interface TileActionDrawerProps {
  tile?: HexTileView;
  actions: TileAction[];
  pendingActionId?: string;
  rejection?: string;
  onAction: (action: TileAction, tile: HexTileView) => void;
  onClose?: () => void;
}

export function TileActionDrawer({
  tile,
  actions,
  pendingActionId,
  rejection,
  onAction,
  onClose,
}: TileActionDrawerProps) {
  if (!tile) {
    return (
      <aside className="ah-panel ah-action-drawer is-empty" aria-label="District actions">
        <span className="ah-empty-reticle" aria-hidden="true" />
        <p className="ah-kicker">Command channel</p>
        <h2>Select a district</h2>
        <p>Choose any sector on the city grid to inspect its condition and available actions.</p>
      </aside>
    );
  }

  return (
    <aside className="ah-panel ah-action-drawer" aria-labelledby="action-drawer-title">
      <div className="ah-drawer-topline">
        <span className={`ah-sector-resource is-${tile.resource}`}>
          {RESOURCE_CODES[tile.resource]}
        </span>
        <div>
          <p className="ah-kicker">Sector {tile.q >= 0 ? '+' : ''}{tile.q} / {tile.r >= 0 ? '+' : ''}{tile.r}</p>
          <h2 id="action-drawer-title">{tile.label}</h2>
        </div>
        {onClose ? (
          <button className="ah-icon-button" type="button" onClick={onClose} aria-label="Close district actions">
            ×
          </button>
        ) : null}
      </div>

      <dl className="ah-tile-facts">
        <div><dt>District</dt><dd>{tile.district}</dd></div>
        <div><dt>Pulse</dt><dd>Roll {tile.pulseNumber}</dd></div>
        <div><dt>Stewards</dt><dd>{tile.occupants ?? 0} {(tile.occupants ?? 0) === 1 ? 'home assignment' : 'home assignments'}</dd></div>
        <div>
          <dt>Asset capacity</dt>
          <dd>
            {tile.resource === 'civic'
              ? 'Protected core'
              : `${tile.structureCount}/${tile.structureCapacity} · ${tile.building ?? 'Open site'}`}
          </dd>
        </div>
      </dl>

      {tile.buildingHealth !== undefined ? (
        <div className="ah-building-condition">
          <div><span>Asset integrity</span><strong>{tile.buildingHealth}%</strong></div>
          <span className="ah-condition-track"><i style={{ width: `${Math.max(0, Math.min(100, tile.buildingHealth))}%` }} /></span>
        </div>
      ) : null}

      {tile.alert ? <p className="ah-tile-alert" role="status"><b>Active notice</b>{tile.alert}</p> : null}
      {rejection ? <p className="ah-operation-feedback is-error" role="alert">{rejection}</p> : null}

      <div className="ah-action-stack" aria-label={`Actions for ${tile.label}`}>
        {actions.length ? actions.map(action => {
          const pending = pendingActionId === action.id;
          return (
            <button
              className={`ah-action-button${action.tone === 'urgent' ? ' is-urgent' : ''}`}
              type="button"
              key={action.id}
              onClick={() => onAction(action, tile)}
              disabled={action.disabled || Boolean(pendingActionId)}
              aria-busy={pending}
              title={action.disabledReason}
            >
              <span>
                <strong>{pending ? 'Committing…' : action.label}</strong>
                <small>{action.disabled && action.disabledReason ? action.disabledReason : action.description}</small>
              </span>
              {action.cost?.length ? (
                <span className="ah-action-cost" aria-label="Action cost">
                  {action.cost.map(cost => (
                    <i key={cost.kind}>{cost.amount} {RESOURCE_CODES[cost.kind]}</i>
                  ))}
                </span>
              ) : (
                <b aria-hidden="true">↗</b>
              )}
            </button>
          );
        }) : <p className="ah-no-actions">No civic action is available for this sector.</p>}
      </div>
    </aside>
  );
}
