// Small labelled form controls for the admin app (contracts/13 §6: denser than the customer screens,
// same tokens/font). `components/ui` has no inputs, so these live in components/admin.
'use client';

import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type AdminFieldProps = {
  label: string;
  /** Short hint under the label. */
  hint?: string;
  /** Vietnamese error, shown under the control. */
  error?: string | undefined;
  htmlFor?: string;
  className?: string;
  children: ReactNode;
};

export function AdminField({ label, hint, error, htmlFor, className, children }: AdminFieldProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={htmlFor} className="text-small font-medium text-muted">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-small text-muted/80">{hint}</p>}
      {error && (
        <p role="alert" className="text-small text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export type AdminTextInputProps = {
  id?: string;
  value: string;
  onChange(value: string): void;
  placeholder?: string;
  disabled?: boolean;
  maxLength?: number;
  type?: 'text' | 'number';
  inputMode?: 'numeric' | 'text';
  className?: string;
  'aria-label'?: string;
  onBlur?(): void;
};

export function AdminTextInput({
  id,
  value,
  onChange,
  placeholder,
  disabled,
  maxLength,
  type = 'text',
  inputMode,
  className,
  ...rest
}: AdminTextInputProps) {
  return (
    <input
      id={id}
      type={type}
      className={cn('field', className)}
      value={value}
      maxLength={maxLength}
      placeholder={placeholder}
      disabled={disabled}
      inputMode={inputMode}
      onChange={(event) => onChange(event.target.value)}
      {...rest}
    />
  );
}

export type AdminTextareaProps = {
  id?: string;
  value: string;
  onChange(value: string): void;
  rows?: number;
  placeholder?: string;
  disabled?: boolean;
  maxLength?: number;
  /** Monospace for markdown / JSON / agent prompt. */
  mono?: boolean;
  className?: string;
  'aria-label'?: string;
};

export function AdminTextarea({
  id,
  value,
  onChange,
  rows = 4,
  placeholder,
  disabled,
  maxLength,
  mono = false,
  className,
  ...rest
}: AdminTextareaProps) {
  return (
    <textarea
      id={id}
      className={cn('field resize-y', mono && 'font-mono text-small leading-relaxed', className)}
      rows={rows}
      value={value}
      maxLength={maxLength}
      placeholder={placeholder}
      disabled={disabled}
      spellCheck={mono ? false : undefined}
      onChange={(event) => onChange(event.target.value)}
      {...rest}
    />
  );
}

export type AdminSelectOption = { value: string; label: string; disabled?: boolean };

export type AdminSelectProps = {
  id?: string;
  value: string;
  options: readonly AdminSelectOption[];
  onChange(value: string): void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  'aria-label'?: string;
};

export function AdminSelect({
  id,
  value,
  options,
  onChange,
  disabled,
  placeholder,
  className,
  ...rest
}: AdminSelectProps) {
  return (
    <select
      id={id}
      className={cn('field appearance-none', className)}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      {...rest}
    >
      {placeholder !== undefined && (
        <option value="" disabled>
          {placeholder}
        </option>
      )}
      {options.map((option) => (
        <option key={option.value} value={option.value} disabled={option.disabled}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export type AdminCheckboxProps = {
  label: string;
  checked: boolean;
  onChange(checked: boolean): void;
  disabled?: boolean;
  id?: string;
};

export function AdminCheckbox({ label, checked, onChange, disabled, id }: AdminCheckboxProps) {
  const generated = useId();
  const inputId = id ?? generated;
  return (
    <label
      htmlFor={inputId}
      className={cn(
        'inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-body text-text',
        disabled && 'cursor-not-allowed opacity-60',
      )}
    >
      <input
        id={inputId}
        type="checkbox"
        className="size-4 accent-primary"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}

/** Section heading inside an editor card ("1 · Thông tin"). */
export function AdminSectionHeader({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 className="text-card-title font-bold text-text">{title}</h2>
        {hint && <p className="text-small text-muted">{hint}</p>}
      </div>
      {action}
    </div>
  );
}
