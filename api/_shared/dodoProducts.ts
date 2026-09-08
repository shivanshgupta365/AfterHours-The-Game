export type ProductKey =
  | 'character-retrofit-architect'
  | 'character-night-garden-cultivator'
  | 'character-relay-engineer'
  | 'character-storm-operator'
  | 'character-field-medic'
  | 'character-night-crew-pack';

export type BackendProductKey =
  | 'character:retrofit-architect'
  | 'character:night-garden-cultivator'
  | 'character:relay-engineer'
  | 'character:storm-operator'
  | 'character:field-medic'
  | 'bundle:premium-five';

export interface DodoCatalogItem {
  currency: 'USD';
  envName: string;
  expectedAmountMinor: number;
  backendKey: BackendProductKey;
  productKey: ProductKey;
}

const CATALOG: Record<ProductKey, DodoCatalogItem> = {
  'character-retrofit-architect': {
    currency: 'USD',
    envName: 'DODO_PRODUCT_RETROFIT_ARCHITECT',
    expectedAmountMinor: 299,
    backendKey: 'character:retrofit-architect',
    productKey: 'character-retrofit-architect',
  },
  'character-night-garden-cultivator': {
    currency: 'USD',
    envName: 'DODO_PRODUCT_NIGHT_GARDENER',
    expectedAmountMinor: 299,
    backendKey: 'character:night-garden-cultivator',
    productKey: 'character-night-garden-cultivator',
  },
  'character-relay-engineer': {
    currency: 'USD',
    envName: 'DODO_PRODUCT_RELAY_ENGINEER',
    expectedAmountMinor: 299,
    backendKey: 'character:relay-engineer',
    productKey: 'character-relay-engineer',
  },
  'character-storm-operator': {
    currency: 'USD',
    envName: 'DODO_PRODUCT_STORM_OPERATOR',
    expectedAmountMinor: 299,
    backendKey: 'character:storm-operator',
    productKey: 'character-storm-operator',
  },
  'character-field-medic': {
    currency: 'USD',
    envName: 'DODO_PRODUCT_FIELD_MEDIC',
    expectedAmountMinor: 299,
    backendKey: 'character:field-medic',
    productKey: 'character-field-medic',
  },
  'character-night-crew-pack': {
    currency: 'USD',
    envName: 'DODO_PRODUCT_CHARACTER_PACK',
    expectedAmountMinor: 999,
    backendKey: 'bundle:premium-five',
    productKey: 'character-night-crew-pack',
  },
};

export function catalogItem(input: unknown): DodoCatalogItem {
  if (typeof input !== 'string') {
    throw new Error('PRODUCT_NOT_FOUND');
  }
  if (input in CATALOG) return CATALOG[input as ProductKey];
  const item = Object.values(CATALOG).find(entry => entry.backendKey === input);
  if (!item) throw new Error('PRODUCT_NOT_FOUND');
  return item;
}

export function configuredProduct(item: DodoCatalogItem): string {
  const productId = process.env[item.envName]?.trim();
  if (!productId) throw new Error('CHECKOUT_NOT_CONFIGURED');
  return productId;
}
