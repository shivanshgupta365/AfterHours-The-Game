import type { WorldEventView } from './types';

export interface EventFeedProps {
  events: WorldEventView[];
  maxItems?: number;
  title?: string;
  live?: boolean;
}

const eventCodes: Record<WorldEventView['kind'], string> = {
  build: 'BLD',
  repair: 'RPR',
  trade: 'TRD',
  pulse: 'PLS',
  blackout: 'OUT',
  arrival: 'ARR',
  system: 'SYS',
  feed: 'FED',
  power: 'PWR',
  defend: 'DEF',
  sabotage: 'SAB',
};

export function EventFeed({
  events,
  maxItems = 8,
  title = 'City dispatch',
  live = true,
}: EventFeedProps) {
  const visibleEvents = events.slice(0, Math.max(0, maxItems));

  return (
    <section className="ah-panel ah-event-feed" aria-labelledby="event-feed-title">
      <div className="ah-panel-heading">
        <div>
          <p className="ah-kicker">Authoritative event log</p>
          <h2 id="event-feed-title">{title}</h2>
        </div>
        <span className={`ah-live-label${live ? ' is-live' : ''}`}><i /> {live ? 'Live' : 'Paused'}</span>
      </div>

      {visibleEvents.length ? (
        <ol className="ah-event-list" aria-live={live ? 'polite' : 'off'}>
          {visibleEvents.map(event => (
            <li className={`is-${event.kind}`} key={event.id}>
              <span className="ah-event-code" aria-hidden="true">{eventCodes[event.kind]}</span>
              <div>
                <div className="ah-event-titleline">
                  <strong>{event.title}</strong>
                  <time>{event.timeLabel}</time>
                </div>
                <p>{event.detail}</p>
                {event.district ? <small>{event.district}</small> : null}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <div className="ah-feed-empty">
          <span aria-hidden="true">···</span>
          <p>The dispatch channel is quiet.</p>
        </div>
      )}
    </section>
  );
}
