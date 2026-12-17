import { useEffect, useState } from 'react';
import { formatNumber, parseQuantity, round } from '../../domain/format.ts';
import { portionsFor } from '../../domain/scaling.ts';

/** A number box that only reports values greater than zero. */
function Amount({ value, onChange, label, suffix }: { value: number; onChange: (n: number) => void; label: string; suffix?: string }) {
  const [text, setText] = useState(String(round(value, 2)));
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setText(String(round(value, 2)));
  }, [value, editing]);
  return (
    <span className="inline-flex items-center gap-1">
      <input
        aria-label={label}
        className="field !w-16 text-center"
        inputMode="decimal"
        value={text}
        onFocus={(e) => { setEditing(true); e.target.select(); }}
        onBlur={() => setEditing(false)}
        onChange={(e) => {
          setText(e.target.value);
          const n = parseQuantity(e.target.value);
          if (n !== null && n > 0 && n <= 10000) onChange(n);
        }}
      />
      {suffix && <span className="text-muted">{suffix}</span>}
    </span>
  );
}

export function Scaler({ portions, multiplier, onChange }: { portions: number; multiplier: number; onChange: (m: number) => void }) {
  const current = portionsFor(portions, multiplier);
  const step = (delta: number) => {
    const next = round(current + delta, 2);
    if (next > 0) onChange(next / portions);
  };
  const stepper = 'h-8 w-8 rounded-lg border border-line bg-surface font-semibold hover:bg-soft';
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span className="inline-flex items-center gap-1.5">
        <button type="button" className={stepper} aria-label="One portion fewer" onClick={() => step(-1)}>−</button>
        <Amount label="Portions" value={current} onChange={(n) => onChange(n / portions)} />
        <button type="button" className={stepper} aria-label="One portion more" onClick={() => step(1)}>+</button>
        <span className="text-muted">portions</span>
      </span>
      <Amount label="Multiplier" value={multiplier} onChange={onChange} suffix="×" />
      {Math.abs(multiplier - 1) > 0.001 && (
        <button type="button" className="text-accent underline" onClick={() => onChange(1)}>Reset to {formatNumber(portions)}</button>
      )}
    </div>
  );
}
