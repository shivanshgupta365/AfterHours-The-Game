import { RESOURCE_CODES, type ResourceAmount } from './types';

export interface InventoryPanelProps {
  resources: ResourceAmount[];
  compact?: boolean;
  title?: string;
}

function formatDelta(delta: number) {
  if (delta === 0) return 'No change';
  return `${delta > 0 ? '+' : ''}${delta}`;
}

export function InventoryPanel({
  resources,
  compact = false,
  title = 'Your reserves',
}: InventoryPanelProps) {
  return (
    <section className={`ah-panel ah-inventory${compact ? ' is-compact' : ''}`} aria-labelledby="inventory-title">
      <div className="ah-panel-heading">
        <div>
          <p className="ah-kicker">Personal cache</p>
          <h2 id="inventory-title">{title}</h2>
        </div>
        <span className="ah-panel-index">INV</span>
      </div>

      <ul className="ah-resource-list">
        {resources.map(resource => {
          const capacity = resource.capacity ? Math.max(1, resource.capacity) : undefined;
          const fill = capacity ? Math.min(100, (resource.amount / capacity) * 100) : undefined;

          return (
            <li className={`ah-resource is-${resource.kind}`} key={resource.kind}>
              <span className="ah-resource-code" aria-hidden="true">
                {RESOURCE_CODES[resource.kind]}
              </span>
              <span className="ah-resource-name">{resource.label}</span>
              <strong>{resource.amount.toLocaleString()}</strong>
              {resource.delta !== undefined ? (
                <small className={resource.delta > 0 ? 'is-gain' : resource.delta < 0 ? 'is-loss' : ''}>
                  {formatDelta(resource.delta)}
                </small>
              ) : null}
              {fill !== undefined ? (
                <span className="ah-resource-meter" aria-label={`${Math.round(fill)} percent of capacity`}>
                  <i style={{ width: `${fill}%` }} />
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
