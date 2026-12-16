"use client";

import { useId, useState, type ComponentProps, type ReactNode } from "react";

type ButtonProps = ComponentProps<"button"> & { quiet?: boolean };

/** For a link that looks like a button, too. */
export const buttonLook = (quiet = false) =>
  `inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg px-5 font-medium transition active:scale-[.98] disabled:opacity-60 ${
    quiet ? "border border-edge hover:border-ink" : "bg-sage text-on-sage hover:brightness-110"
  }`;

export function Button({ quiet, className = "", ...props }: ButtonProps) {
  return <button type="button" className={`${buttonLook(quiet)} ${className}`} {...props} />;
}

const BOX = "w-full rounded-lg border border-edge bg-field px-3.5 aria-invalid:border-alert";

type Tied = { id: string; "aria-invalid"?: true; "aria-describedby"?: string };
type Wording = { label: string; hint?: ReactNode; error?: string };

/** A label above one control, with its hint and error tied to it for screen readers. */
function Labelled({
  label,
  hint,
  error,
  children,
}: Wording & { children: (tied: Tied) => ReactNode }) {
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className="mb-5">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": described || undefined,
      })}
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm text-alert">
          {error}
        </p>
      )}
    </div>
  );
}

type FieldProps = ComponentProps<"input"> & Wording & { name?: string };

export function Field({ label, hint, error, className = "", ...props }: FieldProps) {
  return (
    <Labelled label={label} hint={hint} error={error}>
      {(tied) => <input {...tied} required className={`h-12 ${BOX} ${className}`} {...props} />}
    </Labelled>
  );
}

export function TextArea({ label, hint, error, ...props }: ComponentProps<"textarea"> & Wording) {
  return (
    <Labelled label={label} hint={hint} error={error}>
      {(tied) => <textarea {...tied} rows={4} className={`block py-3 ${BOX}`} {...props} />}
    </Labelled>
  );
}

type SelectProps = ComponentProps<"select"> & Wording & { options: Record<string, string> };

export function Select({ label, hint, error, options, ...props }: SelectProps) {
  return (
    <Labelled label={label} hint={hint} error={error}>
      {(tied) => (
        <select {...tied} className={`h-12 ${BOX}`} {...props}>
          {Object.entries(options).map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      )}
    </Labelled>
  );
}

export function Checkbox({ label, hint, ...props }: ComponentProps<"input"> & Wording) {
  const id = useId();
  return (
    <div className="mb-3 flex gap-3">
      <input
        id={id}
        type="checkbox"
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="mt-2.5 size-5 shrink-0 accent-sage"
        {...props}
      />
      <div>
        <label htmlFor={id} className="block py-2">
          {label}
        </label>
        {hint && (
          <p id={`${id}-hint`} className="-mt-1.5 text-sm text-muted">
            {hint}
          </p>
        )}
      </div>
    </div>
  );
}

/** Asks once more, in place, before something is deleted. */
export function DeleteButton({
  what,
  consequence,
  disabled,
  onDelete,
}: {
  what: string;
  consequence: string;
  disabled?: boolean;
  onDelete: () => void;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button quiet disabled={disabled} aria-label={`Delete ${what}`} onClick={() => setAsking(true)}>
        Delete
      </Button>
    );
  }
  return (
    <div role="group" aria-label={`Delete ${what}?`} className="w-full rounded-lg bg-field p-5">
      <p className="mb-4">
        Delete {what}? {consequence}
      </p>
      <div className="flex gap-3">
        <Button autoFocus disabled={disabled} onClick={() => setAsking(false)}>
          Keep
        </Button>
        <Button quiet disabled={disabled} onClick={onDelete}>
          Delete for good
        </Button>
      </div>
    </div>
  );
}

export function NewPasswordField(props: Omit<FieldProps, "type">) {
  return (
    <Field
      type="password"
      autoComplete="new-password"
      minLength={8}
      maxLength={128}
      hint="At least 8 characters."
      {...props}
    />
  );
}

export function FormError({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="mb-5 text-alert">
      {children}
    </p>
  );
}
