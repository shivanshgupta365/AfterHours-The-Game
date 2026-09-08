import { useEffect, useRef } from 'react';

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, never>>;
  }
}

export interface AdSensePlacementProps {
  client: string;
  slot: string;
}

export function AdSensePlacement({ client, slot }: AdSensePlacementProps) {
  const requested = useRef(false);

  useEffect(() => {
    if (requested.current) return;
    requested.current = true;
    let script = document.querySelector<HTMLScriptElement>(
      'script[data-afterhours-adsense="true"]',
    );
    if (!script) {
      script = document.createElement('script');
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.dataset.afterhoursAdsense = 'true';
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
      document.head.appendChild(script);
    }
    const requestAd = () => {
      try {
        (window.adsbygoogle ??= []).push({});
      } catch {
        // An unavailable provider leaves the containing slot collapsed/empty.
      }
    };
    if (script.dataset.loaded === 'true') requestAd();
    else script.addEventListener('load', () => {
      script!.dataset.loaded = 'true';
      requestAd();
    }, { once: true });
  }, [client]);

  return (
    <ins
      className="adsbygoogle"
      style={{ display: 'block' }}
      data-ad-client={client}
      data-ad-slot={slot}
      data-ad-format="auto"
      data-full-width-responsive="true"
    />
  );
}
