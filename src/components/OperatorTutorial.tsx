import { useEffect, useRef, type KeyboardEvent } from 'react';
import {
  Building2,
  Clock3,
  Dices,
  Handshake,
  History,
  Map,
  ShieldAlert,
  Zap,
  type LucideIcon,
} from 'lucide-react';

interface TutorialStep {
  eyebrow: string;
  title: string;
  description: string;
  points: readonly string[];
  Icon: LucideIcon;
}

const TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    eyebrow: 'Explore the boroughs',
    title: 'Read the shared city map',
    description:
      'Every hex is a live district in the same persistent city. Your home beacon marks the sector assigned to your operator.',
    points: [
      'Click a district to select it and read its resource, pulse number, structures and condition.',
      'Press E to switch between the full tactical map and a close inspection. Use +/− or Cmd/Ctrl +/− to zoom.',
    ],
    Icon: Map,
  },
  {
    eyebrow: 'Plan each shift',
    title: 'Spend one civic move',
    description:
      'Building, repairs and emergency contributions commit your civic move. The server restores it on the next 10-minute world tick.',
    points: [
      'Open District actions to see what the selected sector currently allows.',
      'Selecting districts, inspecting the map and trading do not consume your civic move.',
    ],
    Icon: Clock3,
  },
  {
    eyebrow: 'Establish a foothold',
    title: 'Build with shared resources',
    description:
      'Start at your home sector with a Shelter. It costs 2 MAT + 1 WTR and raises the city population cap by 25.',
    points: [
      'Farms support food, Reactors support power, Medbays protect residents and Defenses stabilize districts.',
      'Open Operator reserves at any time to check MAT, WTR, TEC, ENG and SUP holdings.',
    ],
    Icon: Building2,
  },
  {
    eyebrow: 'Follow production',
    title: 'Watch the 12-minute 2d6 pulse',
    description:
      'Every 12 minutes the server rolls two six-sided dice. The total is compared with the Pulse number printed on each district.',
    points: [
      'If the roll matches your home district, its listed resource is added to your reserves.',
      'The result is shared, authoritative and applied to the same city state for every connected operator.',
    ],
    Icon: Dices,
  },
  {
    eyebrow: 'Keep reserves moving',
    title: 'Use the Market or escrow',
    description:
      'You begin with 50 City Credits. City Market trades immediately at server-set prices, while Operator exchange lets players set their own resource terms.',
    points: [
      'Market buy and sell prices can rise during regional scarcity, so check the spread before committing.',
      'P2P offers lock the offered resources in SpacetimeDB escrow and settle both sides atomically.',
    ],
    Icon: Handshake,
  },
  {
    eyebrow: 'Respond together',
    title: 'Recover a blackout in 15 minutes',
    description:
      'A regional blackout disables affected districts and activates scarcity pricing. The city has a shared 15-minute recovery window.',
    points: [
      'Select an affected district, open District actions and contribute toward the shared 4 ENG + 2 TEC requirement.',
      'Every contribution persists for the team. Recovery contributions consume a civic move.',
    ],
    Icon: Zap,
  },
  {
    eyebrow: 'Survive the night shift',
    title: 'How a solo shift is lost',
    description:
      'There is no separate health bar or private game over. When you play alone, you lose the shared Night Shift if Residents or Stability reaches zero on a 10-minute world tick.',
    points: [
      'Running out of Food or Power causes resident loss and drains Stability; an active blackout increases the Stability loss.',
      'At zero Residents or zero Stability, the city begins a fresh Night Shift. Your operator, City Credits, reserves, buildings and long-term progress remain yours.',
    ],
    Icon: ShieldAlert,
  },
  {
    eyebrow: 'Return to a living world',
    title: 'Your shift persists',
    description:
      'SpacetimeDB keeps your operator, inventory, buildings, trades and city events authoritative after you leave.',
    points: [
      'Return with the same browser and site URL to resume the same anonymous identity automatically.',
      'After time away, the return recap summarizes pulses and important city changes before command resumes.',
    ],
    Icon: History,
  },
];

export const OPERATOR_TUTORIAL_STEP_COUNT = TUTORIAL_STEPS.length;

export interface OperatorTutorialProps {
  open: boolean;
  step: number;
  onStepChange: (step: number) => void;
  onSkip: () => void;
  onStart: () => void;
}

export function OperatorTutorial({
  open,
  step,
  onStepChange,
  onSkip,
  onStart,
}: OperatorTutorialProps) {
  const dialogRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const priorFocusRef = useRef<HTMLElement | null>(null);
  const safeStep = Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, step));
  const activeStep = TUTORIAL_STEPS[safeStep];
  const isLastStep = safeStep === TUTORIAL_STEPS.length - 1;
  const progress = ((safeStep + 1) / TUTORIAL_STEPS.length) * 100;

  useEffect(() => {
    if (!open) return;
    priorFocusRef.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.requestAnimationFrame(() => headingRef.current?.focus());
    return () => {
      document.body.style.overflow = previousOverflow;
      priorFocusRef.current?.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    if (open) headingRef.current?.focus({ preventScroll: true });
  }, [open, safeStep]);

  if (!open) return null;

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onSkip();
      return;
    }
    if (event.key !== 'Tab') return;

    const focusable = Array.from(
      dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      ) ?? [],
    );
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const focusIsOutsideTabOrder = !focusable.includes(
      document.activeElement as HTMLElement,
    );
    if (event.shiftKey && (document.activeElement === first || focusIsOutsideTabOrder)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || focusIsOutsideTabOrder)) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="ah-tutorial-overlay" role="presentation">
      <section
        className="ah-tutorial"
        role="dialog"
        aria-modal="true"
        aria-labelledby="operator-tutorial-title"
        aria-describedby="operator-tutorial-description"
        ref={dialogRef}
        onKeyDown={handleKeyDown}
      >
        <header className="ah-tutorial-header">
          <div>
            <p>Operator field guide</p>
            <strong>First night orientation</strong>
          </div>
          <button type="button" onClick={onSkip}>Skip guide</button>
        </header>

        <div className="ah-tutorial-progress-copy">
          <span>Step {safeStep + 1} of {TUTORIAL_STEPS.length}</span>
          <span>{Math.round(progress)}% complete</span>
        </div>
        <div
          className="ah-tutorial-progress"
          role="progressbar"
          aria-label="Tutorial progress"
          aria-valuemin={1}
          aria-valuemax={TUTORIAL_STEPS.length}
          aria-valuenow={safeStep + 1}
        >
          <i style={{ width: `${progress}%` }} />
        </div>

        <article className="ah-tutorial-step" aria-live="polite">
          <div className="ah-tutorial-step-icon" aria-hidden="true">
            <activeStep.Icon size={30} aria-hidden />
            <span>{String(safeStep + 1).padStart(2, '0')}</span>
          </div>
          <div>
            <p className="ah-tutorial-eyebrow">{activeStep.eyebrow}</p>
            <h2 id="operator-tutorial-title" ref={headingRef} tabIndex={-1}>
              {activeStep.title}
            </h2>
            <p id="operator-tutorial-description" className="ah-tutorial-description">
              {activeStep.description}
            </p>
            <ul>
              {activeStep.points.map(point => <li key={point}>{point}</li>)}
            </ul>
          </div>
        </article>

        <footer className="ah-tutorial-actions">
          <button
            className="is-secondary"
            type="button"
            disabled={safeStep === 0}
            onClick={() => onStepChange(safeStep - 1)}
          >
            Back
          </button>
          <span aria-hidden="true">
            {TUTORIAL_STEPS.map((tutorialStep, index) => (
              <i className={index <= safeStep ? 'is-complete' : ''} key={tutorialStep.title} />
            ))}
          </span>
          <button
            className="is-primary"
            type="button"
            onClick={() => {
              if (isLastStep) onStart();
              else onStepChange(safeStep + 1);
            }}
          >
            {isLastStep ? 'Start playing' : 'Next'}
          </button>
        </footer>
      </section>
    </div>
  );
}
