import { useEffect, useState, type ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';

export type ConsentChoice = 'accepted' | 'essential';

const CONSENT_KEY = 'afterhours-consent';
const CONSENT_EVENT = 'afterhours:consent';

function readConsent(): ConsentChoice | undefined {
  const value = window.localStorage.getItem(CONSENT_KEY);
  return value === 'accepted' || value === 'essential' ? value : undefined;
}

function publishConsent(value: ConsentChoice) {
  window.localStorage.setItem(CONSENT_KEY, value);
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: value }));
}

export interface AdSlotProps {
  placement: 'landing' | 'lobby';
  providerReady?: boolean;
  children?: ReactNode;
}

export function AdSlot({ placement, providerReady = false, children }: AdSlotProps) {
  const [consent, setConsent] = useState<ConsentChoice | undefined>(readConsent);
  useEffect(() => {
    const update = (event: Event) => setConsent((event as CustomEvent<ConsentChoice>).detail);
    window.addEventListener(CONSENT_EVENT, update);
    return () => window.removeEventListener(CONSENT_EVENT, update);
  }, []);
  if (consent !== 'accepted' || !providerReady || !children) return null;
  return <aside className="v2-ad-slot" data-ad-placement={placement} aria-label="Advertisement"><small>Sponsored city signal</small>{children}</aside>;
}

export function ConsentControl() {
  const [choice, setChoice] = useState<ConsentChoice | undefined>(readConsent);
  if (choice) return null;

  function choose(next: ConsentChoice) {
    publishConsent(next);
    setChoice(next);
  }

  return (
    <aside className="v2-consent" aria-labelledby="consent-title">
      <ShieldCheck size={21} aria-hidden="true" />
      <div>
        <strong id="consent-title">Your night. Your privacy.</strong>
        <span>Essential storage keeps your session. Optional consent enables aggregate analytics and landing or lobby sponsor slots. The live game never shows ads.</span>
        <a href="/privacy">Read the privacy notice</a>
      </div>
      <div>
        <button type="button" onClick={() => choose('essential')}>Essential only</button>
        <button className="is-primary" type="button" onClick={() => choose('accepted')}>Allow optional</button>
      </div>
    </aside>
  );
}

export function resetConsentChoice() {
  window.localStorage.removeItem(CONSENT_KEY);
  window.location.reload();
}
