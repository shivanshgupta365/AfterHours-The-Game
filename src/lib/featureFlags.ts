function enabled(value: string | undefined, fallback = false) {
  if (value == null || value === '') return fallback;
  return value.toLowerCase() === 'true';
}

export const featureFlags = Object.freeze({
  requireAccount: enabled(import.meta.env.VITE_REQUIRE_ACCOUNT),
  dodoCheckout: enabled(import.meta.env.VITE_ENABLE_DODO_CHECKOUT),
  ads: enabled(import.meta.env.VITE_ENABLE_ADS),
  geminiModeration: enabled(import.meta.env.VITE_ENABLE_GEMINI_MODERATION),
});

export type FeatureFlags = typeof featureFlags;
