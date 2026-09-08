import { useEffect, useState } from 'react';
import { CircleHelp, X } from 'lucide-react';

export interface HintControlProps {
  remaining: number;
  nextRefillLabel?: string;
  hint?: string;
  disabled?: boolean;
  onUse?: () => void;
}

export function HintControl({
  remaining,
  nextRefillLabel,
  hint,
  disabled = false,
  onUse,
}: HintControlProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);

  return (
    <div className="ah-hint-control">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="operator-hint-card"
        onClick={() => setOpen(value => !value)}
      >
        <CircleHelp size={17} aria-hidden="true" />
        <span>Hint</span>
        <b>{remaining}/3</b>
      </button>
      {open ? (
        <div
          className="ah-hint-card"
          id="operator-hint-card"
          role="dialog"
          aria-label="Operator hint"
        >
          <header>
            <div>
              <small>New operator support</small>
              <strong>{remaining ? 'One useful signal' : 'Signal recharging'}</strong>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close hint">
              <X size={16} />
            </button>
          </header>
          <p>
            {hint ??
              'Read the active objective first, then select a lit district whose resource matches the highlighted action cost.'}
          </p>
          <footer>
            <span>
              {remaining
                ? `${remaining} ${remaining === 1 ? 'charge' : 'charges'} ready`
                : nextRefillLabel ?? 'Next charge in less than one hour'}
            </span>
            <button
              type="button"
              disabled={disabled || remaining === 0 || !onUse}
              onClick={() => {
                onUse?.();
                setOpen(false);
              }}
            >
              Use hint
            </button>
          </footer>
        </div>
      ) : null}
    </div>
  );
}
