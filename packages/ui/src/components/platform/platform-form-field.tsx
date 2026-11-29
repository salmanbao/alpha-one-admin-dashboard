"use client";

import { useCallback, useState } from "react";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";
import { cn } from "../../lib/utils";

export function useFormValidation<T extends Record<string, (value: string) => string>>(
  validators: T,
) {
  type K = keyof T & string;
  const [errors, setErrors] = useState<Partial<Record<K, string>>>({});
  const [touched, setTouched] = useState<Partial<Record<K, boolean>>>({});

  const validateOne = useCallback(
    (key: K, value: string): string => {
      const fn = validators[key];
      return fn ? fn(value) : "";
    },
    [validators],
  );

  const validateAll = useCallback(
    (values: Record<K, string>): boolean => {
      const nextErrors: Partial<Record<K, string>> = {};
      const nextTouched: Partial<Record<K, boolean>> = {};
      let ok = true;
      (Object.keys(validators) as K[]).forEach((key) => {
        nextTouched[key] = true;
        const msg = validateOne(key, values[key] ?? "");
        if (msg) {
          ok = false;
          nextErrors[key] = msg;
        }
      });
      setTouched((prev) => ({ ...prev, ...nextTouched }));
      setErrors(nextErrors);
      return ok;
    },
    [validators, validateOne],
  );

  const field = useCallback(
    (key: K, currentValue: string, setter: (next: string) => void) => ({
      onChange: (next: string) => {
        setter(next);
        if (touched[key]) {
          const msg = validateOne(key, next);
          setErrors((prev) => ({ ...prev, [key]: msg || undefined }));
        }
      },
      onBlur: () => {
        setTouched((prev) => ({ ...prev, [key]: true }));
        const msg = validateOne(key, currentValue);
        setErrors((prev) => ({ ...prev, [key]: msg || undefined }));
      },
      error: touched[key] ? errors[key] : undefined,
    }),
    [errors, touched, validateOne],
  );

  const reset = useCallback(() => {
    setErrors({});
    setTouched({});
  }, []);

  return { errors, validateAll, field, reset };
}

export function FormField({
  id,
  label,
  value,
  onChange,
  onBlur,
  type = "text",
  required,
  placeholder,
  maxLength,
  showCount,
  error,
  helpText,
  autoComplete,
  autoFocus,
  disabled,
  className,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  type?: string;
  required?: boolean;
  placeholder?: string;
  maxLength?: number;
  showCount?: boolean;
  error?: string;
  helpText?: string;
  autoComplete?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id} className="text-xs font-medium">
          {label}
          {required ? <span className="ml-0.5 text-destructive">*</span> : null}
        </Label>
        {showCount && maxLength ? (
          <span className="text-[11px] tabular-nums text-muted-foreground">
            {value.length}/{maxLength}
          </span>
        ) : null}
      </div>
      <Input
        id={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        placeholder={placeholder}
        maxLength={maxLength}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-describedby={
          error ? `${id}-error` : helpText ? `${id}-help` : undefined
        }
        className={cn(
          error && "border-destructive focus-visible:ring-destructive",
          className,
        )}
      />
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : helpText ? (
        <p id={`${id}-help`} className="text-[11px] text-muted-foreground">
          {helpText}
        </p>
      ) : null}
    </div>
  );
}

export function FormTextArea({
  id,
  label,
  value,
  onChange,
  onBlur,
  required,
  placeholder,
  rows,
  maxLength,
  counter,
  helpText,
  error,
  disabled,
  className,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  required?: boolean;
  placeholder?: string;
  rows?: number;
  maxLength?: number;
  counter?: { count: number; min?: number; max?: number };
  helpText?: string;
  error?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id} className="text-xs font-medium">
          {label}
          {required ? <span className="ml-0.5 text-destructive">*</span> : null}
        </Label>
        {counter ? (
          <span className="text-[11px] tabular-nums text-muted-foreground">
            {counter.count}
            {counter.min ? `/${counter.min} min` : ""}
            {counter.max ? `/${counter.max}` : ""}
          </span>
        ) : null}
      </div>
      <Textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        placeholder={placeholder}
        rows={rows}
        maxLength={maxLength}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-describedby={
          error ? `${id}-error` : helpText ? `${id}-help` : undefined
        }
        className={cn(
          error && "border-destructive focus-visible:ring-destructive",
          className,
        )}
      />
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : helpText ? (
        <p id={`${id}-help`} className="text-[11px] text-muted-foreground">
          {helpText}
        </p>
      ) : null}
    </div>
  );
}
