export interface FirstShiftObjectiveProps {
  step: number;
  title: string;
  detail: string;
  reward: string;
  urgent?: boolean;
}

export function FirstShiftObjective({
  step,
  title,
  detail,
  reward,
  urgent = false,
}: FirstShiftObjectiveProps) {
  return (
    <article className={`ah-first-shift${urgent ? ' is-urgent' : ''}`}>
      <div className="ah-shift-heading">
        <p>{urgent ? 'Active response' : 'First shift'}</p>
        <b>{String(Math.min(step, 3)).padStart(2, '0')} / 03</b>
      </div>
      <h2>{title}</h2>
      <p>{detail}</p>
      <div className="ah-shift-progress" aria-label={`Step ${step} of 3`}>
        <strong>{reward}</strong>
        <span className="ah-shift-track" aria-hidden="true">
          {[1, 2, 3].map(item => (
            <i className={item <= step ? 'is-active' : ''} key={item} />
          ))}
        </span>
      </div>
    </article>
  );
}
