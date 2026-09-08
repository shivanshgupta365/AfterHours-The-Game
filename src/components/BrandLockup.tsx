export interface BrandLockupProps {
  compact?: boolean;
  href?: string;
  subtitle?: string;
}

export function BrandLockup({
  compact = false,
  href = '/',
  subtitle = 'Living Night City',
}: BrandLockupProps) {
  return (
    <a
      className={`ah-brand${compact ? ' is-compact' : ''}`}
      href={href}
      aria-label="Afterhours home"
    >
      <img src="/brand/afterhours-mark.svg" alt="" width="42" height="42" />
      <span>
        <strong>Afterhours</strong>
        <small>{subtitle}</small>
      </span>
    </a>
  );
}
