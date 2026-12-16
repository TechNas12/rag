"use client";

import { useId, useState, type ComponentProps, type ReactNode } from "react";

type ButtonProps = ComponentProps<"button"> & { quiet?: boolean };

/** For a link that looks like a button, too. */
export const buttonLook = (quiet = false) =>
  `inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl px-5 font-medium transition active:scale-[.98] disabled:opacity-60 ${
    quiet
      ? "border border-edge bg-white/5 hover:border-ink hover:bg-white/10"
      : "bg-linear-to-b from-[#b9d0b7] to-[#93af92] text-on-sage shadow-[inset_0_1px_0_rgb(255_255_255/0.5),0_8px_24px_-8px_rgb(163_187_162/0.55)] hover:brightness-110"
  }`;

export function Button({ quiet, className = "", ...props }: ButtonProps) {
  return <button type="button" className={`${buttonLook(quiet)} ${className}`} {...props} />;
}

const BOX =
  "w-full rounded-xl border border-edge bg-field/80 px-3.5 transition-colors hover:border-muted aria-invalid:border-alert";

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

/** Copies text, and says so. `blocked` is what to do when the browser won't allow it. */
export function CopyButton({
  text,
  blocked,
  quiet,
  children,
}: {
  text: string;
  blocked: string;
  quiet?: boolean;
  children: ReactNode;
}) {
  const [note, setNote] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setNote("Copied");
    } catch {
      setNote(blocked);
    }
  }

  return (
    <>
      <Button quiet={quiet} onClick={copy}>
        {children}
      </Button>
      <span role="status" className="ml-4">
        {note}
      </span>
    </>
  );
}

type Choice = { title: string; text: string; art: ReactNode };

/** A few options side by side, each with a small picture of what it does. */
export function Choices({
  label,
  name,
  defaultValue,
  options,
}: {
  label: string;
  name: string;
  defaultValue?: string;
  options: Record<string, Choice>;
}) {
  return (
    <fieldset className="mb-7">
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div className="grid gap-3 sm:grid-cols-3">
        {Object.entries(options).map(([value, { title, text, art }]) => (
          <label
            key={value}
            className="group flex cursor-pointer items-center gap-4 rounded-2xl border border-line bg-black/30 p-4 transition hover:border-edge has-checked:border-sage has-checked:bg-sage/10 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-sage sm:block"
          >
            <input type="radio" name={name} value={value} defaultChecked={value === defaultValue} className="sr-only" />
            <span
              aria-hidden
              className="block w-24 shrink-0 text-edge transition-colors group-has-checked:text-sage sm:mb-3 sm:w-full"
            >
              {art}
            </span>
            <span>
              <span className="block font-medium">{title}</span>
              <span className="block text-sm text-muted">{text}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** For a control that shows only an icon. Its name goes in `aria-label` and `title`. */
export const iconLook =
  "grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-muted transition hover:bg-white/10 hover:text-ink disabled:opacity-60";

function TrashIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 5.5h13M8 5.5V3.5h4v2M5 5.5l.8 11h8.4l.8-11M8.3 8.8l.3 4.8M11.7 8.8l-.3 4.8" />
    </svg>
  );
}

/** Asks once more, in place, before something is deleted. */
export function DeleteButton({
  what,
  consequence,
  confirm = "Delete for good",
  icon,
  disabled,
  onDelete,
}: {
  what: string;
  consequence: string;
  confirm?: string;
  icon?: boolean | "circle"; // shows a bin instead of the word
  disabled?: boolean;
  onDelete: () => void;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking && icon) {
    return (
      <button
        type="button"
        title="Delete"
        aria-label={`Delete ${what}`}
        disabled={disabled}
        onClick={() => setAsking(true)}
        className={
          icon === "circle"
            ? "group grid size-11 shrink-0 place-items-center rounded-full text-muted hover:text-alert"
            : `${iconLook} hover:text-alert`
        }
      >
        {icon === "circle" ? (
          // The circle is small, but the area to press stays large.
          <span className="grid size-8 place-items-center rounded-full bg-white/10 transition-colors group-hover:bg-white/20">
            <TrashIcon className="size-4" />
          </span>
        ) : (
          <TrashIcon />
        )}
      </button>
    );
  }
  if (!asking) {
    return (
      <Button quiet disabled={disabled} aria-label={`Delete ${what}`} onClick={() => setAsking(true)}>
        Delete
      </Button>
    );
  }
  return (
    <div role="group" aria-label={`Delete ${what}?`} className="w-full rounded-2xl border border-line bg-black/40 p-5">
      <p className="mb-4">
        Delete {what}? {consequence}
      </p>
      <div className="flex gap-3">
        <Button autoFocus disabled={disabled} onClick={() => setAsking(false)}>
          Keep
        </Button>
        <Button quiet disabled={disabled} onClick={onDelete}>
          {confirm}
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
