import { useId, type InputHTMLAttributes } from 'react';
import { cn } from '../lib/utils';
import { FOCUS_RING, INK, type Surface } from './surface';

export type TextFieldProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'onChange' | 'value' | 'size'
> & {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  surface?: Surface;
};

export const FIELD_BOX: Record<Surface, string> = {
  page: 'bg-line text-ink border-ink',
  table: 'bg-table text-line border-line',
};

export function TextField({
  label,
  value,
  onChange,
  error,
  surface = 'page',
  className,
  id,
  ...rest
}: TextFieldProps) {
  const generated = useId();
  const inputId = id ?? generated;
  const errorId = `${inputId}-error`;
  return (
    <div className={cn('font-text flex w-full min-w-0 flex-col gap-1', INK[surface].split(' ')[0])}>
      <label htmlFor={inputId} className="text-body font-semibold break-words">
        {label}
      </label>
      <input
        {...rest}
        id={inputId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={cn(
          'text-lead min-h-touch w-full min-w-0 rounded-control border-2 px-3 py-2 disabled:cursor-not-allowed disabled:opacity-60',
          FIELD_BOX[surface],
          FOCUS_RING[surface],
          className,
        )}
      />
      {error ? (
        <p id={errorId} className="text-body break-words">
          {error}
        </p>
      ) : null}
    </div>
  );
}
