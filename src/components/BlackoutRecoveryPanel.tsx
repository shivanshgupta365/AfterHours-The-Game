import {
  RESOURCE_CODES,
  type BlackoutRecoveryView,
  type ResourceAmount,
} from './types';

export interface BlackoutRecoveryPanelProps {
  blackout: BlackoutRecoveryView;
  inventory: readonly ResourceAmount[];
  canAct: boolean;
  pendingResource?: 'energy' | 'tech';
  rejection?: string;
  onContribute: (resource: 'energy' | 'tech', amount: number) => void;
}

function holding(inventory: readonly ResourceAmount[], resource: 'energy' | 'tech') {
  return inventory.find(item => item.kind === resource)?.amount ?? 0;
}

export function BlackoutRecoveryPanel({
  blackout,
  inventory,
  canAct,
  pendingResource,
  rejection,
  onContribute,
}: BlackoutRecoveryPanelProps) {
  const requirements = [
    {
      resource: 'energy' as const,
      contributed: blackout.energyContributed,
      required: blackout.energyRequired,
    },
    {
      resource: 'tech' as const,
      contributed: blackout.techContributed,
      required: blackout.techRequired,
    },
  ];

  return (
    <section className="ah-blackout-recovery" aria-labelledby="blackout-recovery-title">
      <div className="ah-blackout-recovery-heading">
        <div>
          <p>Shared emergency response</p>
          <h3 id="blackout-recovery-title">Restore {blackout.district}</h3>
        </div>
        <span>{blackout.expiresLabel}</span>
      </div>
      <p className="ah-blackout-impact">
        {RESOURCE_CODES[blackout.resource]} production is offline and City Market scarcity pricing is active.
      </p>
      <div className="ah-blackout-requirements">
        {requirements.map(item => {
          const remaining = Math.max(0, item.required - item.contributed);
          const available = holding(inventory, item.resource);
          const contributionAmount = Math.min(remaining, available);
          const pending = pendingResource === item.resource;
          return (
            <div key={item.resource}>
              <span>
                <b>{RESOURCE_CODES[item.resource]}</b>
                <strong>{item.contributed} / {item.required}</strong>
              </span>
              <span className="ah-blackout-meter" aria-label={`${item.contributed} of ${item.required} ${item.resource} contributed`}>
                <i style={{ width: `${Math.min(100, item.required ? (item.contributed / item.required) * 100 : 100)}%` }} />
              </span>
              <button
                type="button"
                disabled={
                  Boolean(pendingResource) ||
                  !canAct ||
                  remaining === 0 ||
                  available === 0
                }
                aria-busy={pending}
                onClick={() => onContribute(item.resource, contributionAmount)}
              >
                {pending
                  ? 'Contributing…'
                  : !canAct
                    ? 'Move already committed'
                    : remaining === 0
                      ? 'Requirement met'
                      : available
                        ? `Contribute ${contributionAmount} · ${available} held`
                        : `Need ${RESOURCE_CODES[item.resource]}`}
              </button>
            </div>
          );
        })}
      </div>
      <footer>
        <span>{blackout.contributorCount} {blackout.contributorCount === 1 ? 'operator' : 'operators'} contributing</span>
        <span>Sequence {blackout.sequence}</span>
      </footer>
      {rejection ? <p className="ah-operation-feedback is-error" role="alert">{rejection}</p> : null}
    </section>
  );
}
