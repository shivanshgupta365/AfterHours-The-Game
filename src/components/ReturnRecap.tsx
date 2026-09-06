import { RESOURCE_CODES, type ReturnRecapData } from './types';

export interface ReturnRecapProps {
  recap: ReturnRecapData | null;
  onClose: () => void;
  onInspectEvent?: (eventId: string) => void;
}

function signed(value: number) {
  return `${value > 0 ? '+' : ''}${value.toLocaleString()}`;
}

export function ReturnRecap({ recap, onClose, onInspectEvent }: ReturnRecapProps) {
  if (!recap) return null;

  return (
    <div className="ah-recap-overlay" role="presentation">
      <section
        className="ah-recap"
        role="dialog"
        aria-modal="true"
        aria-labelledby="recap-title"
        aria-describedby="recap-description"
      >
        <div className="ah-recap-masthead">
          <div>
            <p className="ah-eyebrow">Return transmission · {recap.awayFor} offline</p>
            <h2 id="recap-title">While you were gone</h2>
          </div>
          <button className="ah-icon-button" type="button" onClick={onClose} aria-label="Close return summary">
            ×
          </button>
        </div>

        <p className="ah-recap-headline" id="recap-description">{recap.headline}</p>

        <div className="ah-recap-numbers">
          <article>
            <span>Population shift</span>
            <strong className={recap.populationDelta >= 0 ? 'is-positive' : 'is-negative'}>
              {signed(recap.populationDelta)}
            </strong>
            <small>residents</small>
          </article>
          <article>
            <span>World pulses</span>
            <strong>{recap.pulseCount}</strong>
            <small>resolved</small>
          </article>
          <article>
            <span>Your production</span>
            <div className="ah-recap-resources">
              {recap.resourcesGained.length ? recap.resourcesGained.map(resource => (
                <b className={`is-${resource.kind}`} key={resource.kind}>
                  +{resource.amount} <small>{RESOURCE_CODES[resource.kind]}</small>
                </b>
              )) : <span className="ah-recap-none">No cache change</span>}
            </div>
          </article>
        </div>

        <div className="ah-recap-events">
          <div className="ah-offer-heading">
            <h3>Material changes</h3>
            <span>{recap.events.length} recorded</span>
          </div>
          {recap.events.length ? (
            <ol>
              {recap.events.map(event => (
                <li key={event.id}>
                  <span className={`ah-recap-event-mark is-${event.kind}`} aria-hidden="true" />
                  <div><strong>{event.title}</strong><p>{event.detail}</p></div>
                  {onInspectEvent ? (
                    <button type="button" onClick={() => onInspectEvent(event.id)} aria-label={`Inspect ${event.title}`}>↗</button>
                  ) : <time>{event.timeLabel}</time>}
                </li>
              ))}
            </ol>
          ) : <p className="ah-no-offers">No material events were recorded during this absence.</p>}
        </div>

        <button className="ah-primary-button" type="button" onClick={onClose}>
          <span>Return to command</span><b aria-hidden="true">→</b>
        </button>
      </section>
    </div>
  );
}
