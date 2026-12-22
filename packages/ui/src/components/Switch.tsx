/** 52 x 32 in a 44 px target. Green when on, edge when off; pass `hint` so the state is also in words. */
export function SwitchRow({
  label,
  hint,
  on,
  onChange,
  disabled = false,
}: {
  label: string;
  hint: string;
  on: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="fb-switchrow">
      <span>
        <span className="fb-menu__label">{label}</span>
        <span className="fb-muted fb-menu__hint">{hint}</span>
      </span>
      <button type="button" role="switch" className="fb-switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}>
        <span className="fb-switch__track">
          <span className="fb-switch__knob" />
        </span>
      </button>
    </div>
  );
}
