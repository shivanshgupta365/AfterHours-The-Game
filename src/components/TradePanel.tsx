import type { FormEvent } from 'react';
import {
  RESOURCE_CODES,
  RESOURCE_LABELS,
  TRADE_RESOURCE_KINDS,
  type ResourceAmount,
  type ResourceKind,
  type TradeDraft,
  type TradeOfferView,
} from './types';

export interface TradePanelProps {
  offers: TradeOfferView[];
  inventory: ResourceAmount[];
  draft: TradeDraft;
  onDraftChange: (draft: TradeDraft) => void;
  onCreateOffer: () => void;
  onAcceptOffer: (offer: TradeOfferView) => void;
  onCancelOffer?: (offer: TradeOfferView) => void;
  disabled?: boolean;
  pendingOfferId?: string;
  rejection?: string;
}

const resourceKinds: readonly ResourceKind[] = TRADE_RESOURCE_KINDS;

function inventoryAmount(inventory: ResourceAmount[], kind: ResourceKind) {
  return inventory.find(item => item.kind === kind)?.amount ?? 0;
}

export function TradePanel({
  offers,
  inventory,
  draft,
  onDraftChange,
  onCreateOffer,
  onAcceptOffer,
  onCancelOffer,
  disabled = false,
  pendingOfferId,
  rejection,
}: TradePanelProps) {
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!disabled) onCreateOffer();
  };

  const updateDraft = (side: 'offering' | 'requesting', field: 'resource' | 'amount', value: string) => {
    const current = draft[side];
    const next = field === 'amount'
      ? { ...current, amount: Math.max(1, Number(value) || 1) }
      : { ...current, resource: value as ResourceKind };
    onDraftChange({ ...draft, [side]: next });
  };

  return (
    <section className="ah-panel ah-trade-panel" aria-labelledby="trade-title">
      <div className="ah-panel-heading">
        <div>
          <p className="ah-kicker">Player-to-player · server escrow</p>
          <h2 id="trade-title">Operator exchange</h2>
        </div>
        <span className="ah-panel-index">P2P</span>
      </div>

      {rejection ? (
        <p className="ah-operation-feedback is-error" role="alert">{rejection}</p>
      ) : null}

      <form className="ah-trade-form" onSubmit={handleSubmit}>
        <fieldset disabled={disabled}>
          <legend>Post a resource exchange</legend>
          <div className="ah-trade-leg">
            <label htmlFor="trade-offer-amount">You send</label>
            <div>
              <input
                id="trade-offer-amount"
                type="number"
                min="1"
                max={Math.min(20, inventoryAmount(inventory, draft.offering.resource))}
                value={draft.offering.amount}
                onChange={event => updateDraft('offering', 'amount', event.target.value)}
                aria-label="Amount to send"
              />
              <select
                value={draft.offering.resource}
                onChange={event => updateDraft('offering', 'resource', event.target.value)}
                aria-label="Resource to send"
              >
                {resourceKinds.map(kind => <option value={kind} key={kind}>{RESOURCE_LABELS[kind]}</option>)}
              </select>
            </div>
            <small>{inventoryAmount(inventory, draft.offering.resource)} available</small>
          </div>

          <span className="ah-trade-swap" aria-hidden="true">⇅</span>

          <div className="ah-trade-leg">
            <label htmlFor="trade-request-amount">You receive</label>
            <div>
              <input
                id="trade-request-amount"
                type="number"
                min="1"
                max="20"
                value={draft.requesting.amount}
                onChange={event => updateDraft('requesting', 'amount', event.target.value)}
                aria-label="Amount requested"
              />
              <select
                value={draft.requesting.resource}
                onChange={event => updateDraft('requesting', 'resource', event.target.value)}
                aria-label="Resource requested"
              >
                {resourceKinds.map(kind => <option value={kind} key={kind}>{RESOURCE_LABELS[kind]}</option>)}
              </select>
            </div>
          </div>

          <button
            className="ah-secondary-button"
            type="submit"
            disabled={
              disabled ||
              draft.offering.resource === draft.requesting.resource ||
              draft.offering.amount > inventoryAmount(inventory, draft.offering.resource)
            }
          >
            Lock resources &amp; post offer
          </button>
        </fieldset>
      </form>

      <div className="ah-offer-heading">
        <h3>Open offers</h3>
        <span>{offers.length} active</span>
      </div>

      {offers.length ? (
        <ul className="ah-offer-list">
          {offers.map(offer => {
            const pending = pendingOfferId === offer.id;
            return (
              <li key={offer.id}>
                <div className="ah-offer-owner">
                  <span aria-hidden="true">{offer.proposer.slice(0, 2).toUpperCase()}</span>
                  <div><strong>{offer.proposer}</strong><small>{offer.expiresLabel}</small></div>
                </div>
                <div className="ah-offer-equation" aria-label={`${offer.offering.amount} ${RESOURCE_LABELS[offer.offering.resource]} for ${offer.requesting.amount} ${RESOURCE_LABELS[offer.requesting.resource]}`}>
                  <b className={`is-${offer.offering.resource}`}>{offer.offering.amount} {RESOURCE_CODES[offer.offering.resource]}</b>
                  <span aria-hidden="true">→</span>
                  <b className={`is-${offer.requesting.resource}`}>{offer.requesting.amount} {RESOURCE_CODES[offer.requesting.resource]}</b>
                </div>
                {offer.isMine ? (
                  onCancelOffer ? (
                    <button
                      type="button"
                      className="ah-offer-accept"
                      disabled={disabled || pending}
                      onClick={() => onCancelOffer(offer)}
                    >
                      {pending ? 'Cancelling…' : 'Cancel'}
                    </button>
                  ) : <span className="ah-own-offer">Your offer</span>
                ) : (
                  <button
                    type="button"
                    className="ah-offer-accept"
                    disabled={disabled || !offer.canAccept || pending}
                    onClick={() => onAcceptOffer(offer)}
                  >
                    {pending ? 'Accepting…' : 'Accept'}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="ah-no-offers">No exchanges are open. Set the first price of the night.</p>
      )}
    </section>
  );
}
