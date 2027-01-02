import s from '../screens/Tournament.module.css';

/** Una opción entre varias, con su explicación. */
export function Choice<T extends string>(props: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className={s.choice} role="radiogroup" aria-label={props.label}>
      <p className={s.choiceLabel}>{props.label}</p>
      {props.options.map((o) => (
        <button key={o.value} role="radio" aria-checked={o.value === props.value} className={s.option} onClick={() => props.onChange(o.value)}>
          <span className={s.radio} aria-hidden="true" />
          {o.label}
        </button>
      ))}
    </div>
  );
}
