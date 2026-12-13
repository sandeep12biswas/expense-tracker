import { AlertCircle, ChevronDown } from 'lucide-react';
import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { cx } from './cx';

interface FieldFrameProps {
  label: string;
  /** Validation message, shown under the control with an icon (never colour alone). */
  error?: string;
  hint?: ReactNode;
}

const control =
  'h-12 w-full rounded-field border border-border-strong bg-surface px-3 text-[15px] font-medium text-ink placeholder:text-ink-3 aria-[invalid=true]:border-negative';

function Frame({
  id,
  label,
  error,
  hint,
  children,
}: FieldFrameProps & { id: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-xs font-semibold text-ink-3">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-msg`} className="m-0 flex items-center gap-1 text-xs text-negative">
          <AlertCircle aria-hidden="true" size={14} />
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-msg`} className="m-0 text-xs text-ink-3">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export type FieldProps = FieldFrameProps & InputHTMLAttributes<HTMLInputElement>;

/** Text input with a label above and an error below (04-ui-design §4 Field): 48 px, radius 12. */
export function Field({ label, error, hint, id, className, ...input }: FieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <Frame id={inputId} label={label} error={error} hint={hint}>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${inputId}-msg` : undefined}
        className={cx(control, className)}
        {...input}
      />
    </Frame>
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

export type SelectFieldProps = FieldFrameProps &
  SelectHTMLAttributes<HTMLSelectElement> & { options: readonly SelectOption[] };

/** Select with the same frame as Field. */
export function SelectField({
  label,
  error,
  hint,
  id,
  options,
  className,
  ...select
}: SelectFieldProps) {
  const autoId = useId();
  const selectId = id ?? autoId;
  return (
    <Frame id={selectId} label={label} error={error} hint={hint}>
      {/* appearance-none + our own chevron: same look in every browser, drawn with tokens. */}
      <div className="relative">
        <select
          id={selectId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${selectId}-msg` : undefined}
          className={cx(control, 'cursor-pointer appearance-none pr-10', className)}
          {...select}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          size={18}
          className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink-2"
        />
      </div>
    </Frame>
  );
}
