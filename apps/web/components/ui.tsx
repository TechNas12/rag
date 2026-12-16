"use client";

import { useId, type ComponentProps, type ReactNode } from "react";

type ButtonProps = ComponentProps<"button"> & { quiet?: boolean };

export function Button({ quiet, className = "", ...props }: ButtonProps) {
  const look = quiet
    ? "border border-edge hover:border-ink"
    : "bg-sage text-on-sage hover:brightness-110";
  return (
    <button
      type="button"
      className={`min-h-11 rounded-lg px-5 font-medium transition active:scale-[.98] disabled:opacity-60 ${look} ${className}`}
      {...props}
    />
  );
}

type FieldProps = ComponentProps<"input"> & {
  label: string;
  name: string;
  hint?: string;
  error?: string;
};

export function Field({ label, hint, error, ...props }: FieldProps) {
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className="mb-5">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        required
        aria-invalid={error ? true : undefined}
        aria-describedby={described || undefined}
        className="h-12 w-full rounded-lg border border-edge bg-field px-3.5 aria-invalid:border-alert"
        {...props}
      />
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

export function NewPasswordField(props: Omit<FieldProps, "type">) {
  return (
    <Field
      type="password"
      autoComplete="new-password"
      minLength={10}
      maxLength={128}
      hint="At least 10 characters."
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
