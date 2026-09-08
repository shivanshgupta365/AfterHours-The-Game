import { useState } from 'react';
import {
  RESOURCE_CODES,
  RESOURCE_LABELS,
  type MarketPriceView,
  type ResourceAmount,
  type ResourceKind,
} from './types';

export interface CityMarketPanelProps {
  prices: readonly MarketPriceView[];
  inventory: readonly ResourceAmount[];
  credits: number;
  pendingOperationId?: string;
  rejection?: string;
  onBuy: (resource: ResourceKind, amount: number) => void;
  onSell: (resource: ResourceKind, amount: number) => void;
}

function inventoryAmount(inventory: readonly ResourceAmount[], resource: ResourceKind) {
  return inventory.find(item => item.kind === resource)?.amount ?? 0;
}

export function CityMarketPanel({
  prices,
  inventory,
  credits,
  pendingOperationId,
  rejection,
  onBuy,
  onSell,
}: CityMarketPanelProps) {
  const [amount, setAmount] = useState(1);

  return (
    <section className="ah-panel ah-city-market" aria-labelledby="city-market-title">
      <div className="ah-panel-heading">
        <div>
          <p className="ah-kicker">Server-priced reserve exchange</p>
          <h2 id="city-market-title">City Market</h2>
        </div>
        <span className="ah-credit-balance" aria-label={`${credits.toLocaleString()} City Credits available`}>
          <small>City Credits</small>
          <b>{credits.toLocaleString()} CR</b>
        </span>
      </div>

      <div className="ah-market-amount">
        <label htmlFor="city-market-amount">Units</label>
        <input
          id="city-market-amount"
          type="number"
          min="1"
          max="20"
          inputMode="numeric"
          value={amount}
          onChange={event =>
            setAmount(Math.max(1, Math.min(20, Number(event.target.value) || 1)))
          }
        />
        <span>Prices and settlement are authoritative.</span>
      </div>

      {rejection ? (
        <p className="ah-operation-feedback is-error" role="alert">{rejection}</p>
      ) : null}

      {prices.length ? (
        <ul className="ah-market-price-list">
          {prices.map(price => {
            const buyId = `market-buy:${price.resource}`;
            const sellId = `market-sell:${price.resource}`;
            const buying = pendingOperationId === buyId;
            const selling = pendingOperationId === sellId;
            const buyTotal = price.buyPrice * amount;
            const sellTotal = price.sellPrice * amount;
            const holding = inventoryAmount(inventory, price.resource);
            const busy = Boolean(pendingOperationId);

            return (
              <li className={price.scarcityActive ? 'is-scarce' : ''} key={price.resource}>
                <div className={`ah-market-resource is-${price.resource}`}>
                  <span>{RESOURCE_CODES[price.resource]}</span>
                  <div>
                    <strong>{RESOURCE_LABELS[price.resource]}</strong>
                    <small>
                      {holding} held
                      {price.scarcityActive ? ' · scarcity pricing' : ' · standard spread'}
                    </small>
                  </div>
                </div>
                <div className="ah-market-prices">
                  <span>
                    <small>Buy</small>
                    <b>{price.buyPrice.toLocaleString()} CR</b>
                  </span>
                  <span>
                    <small>Sell</small>
                    <b>{price.sellPrice.toLocaleString()} CR</b>
                  </span>
                </div>
                <div className="ah-market-controls">
                  <button
                    type="button"
                    disabled={busy || credits < buyTotal}
                    aria-busy={buying}
                    title={credits < buyTotal ? `Requires ${buyTotal.toLocaleString()} City Credits` : undefined}
                    onClick={() => onBuy(price.resource, amount)}
                  >
                    {buying ? 'Buying…' : `Buy · ${buyTotal.toLocaleString()} CR`}
                  </button>
                  <button
                    type="button"
                    disabled={busy || holding < amount}
                    aria-busy={selling}
                    title={holding < amount ? `Requires ${amount} ${RESOURCE_CODES[price.resource]}` : undefined}
                    onClick={() => onSell(price.resource, amount)}
                  >
                    {selling ? 'Selling…' : `Sell · ${sellTotal.toLocaleString()} CR`}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="ah-no-offers">Waiting for authoritative market prices.</p>
      )}
    </section>
  );
}
