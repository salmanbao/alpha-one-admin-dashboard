"use client";

/**
 * M1 — Shared schema-driven config form controls.
 *
 * Supports all 9 declarative BYOK field types:
 *  - text, secret (with eye toggle + fingerprint preview), url, number
 *  - select, multiselect (toggleable pills)
 *  - boolean (Switch)
 *  - textarea (monospace PEM / SAML XML / JSON with inline JSON validation)
 *  - readonly_copy (read-only monospace + 1-click Copy + optional Rotate)
 */

import { useState } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LabelWithHelp } from "@/components/platform/contextual-help";
import { toast } from "@/hooks/use-toast";
import {
  generateHmacSigningSecret,
  maskSecretFingerprint,
  validateProviderConfig,
} from "@pfaas/platform-core";
import { Check, Copy, Eye, EyeOff, RotateCcw } from "lucide-react";
import type { ConfigField, ConnectorDefinition } from "./types";

/** Field-key → inline error message. Empty object = valid. */
export type FieldErrors = Record<string, string>;

/**
 * Validate form values against a definition's config schema using the
 * shared `@pfaas/platform-core` validator.
 */
export function validateConfig(
  def: ConnectorDefinition | undefined,
  values: Record<string, string>,
): FieldErrors {
  if (!def) return {};
  return validateProviderConfig(def.fields, values);
}

/** One schema field → labeled control with inline error. */
export function ConfigFieldControl({
  field,
  value,
  error,
  onChange,
  idPrefix = "cfg",
  allowRegenerate,
}: {
  field: ConfigField;
  value: string;
  error?: string;
  onChange: (value: string) => void;
  idPrefix?: string;
  allowRegenerate?: boolean;
}) {
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const id = `${idPrefix}-${field.key}`;

  const handleCopy = async () => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast({ title: "Copied to clipboard", description: `${field.label} copied.` });
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast({
        title: "Copy failed",
        description: "Clipboard access denied by browser.",
        variant: "destructive",
      });
    }
  };

  if (field.type === "boolean") {
    const checked = value === "true" || (value === "" && field.defaultValue === "true");
    return (
      <div className="flex items-start justify-between gap-3 rounded-md border bg-card/60 px-3 py-2.5">
        <div className="min-w-0 space-y-0.5">
          <Label htmlFor={id} className="text-xs font-medium text-foreground">
            {field.label}
          </Label>
          {field.help ? (
            <p className="text-[11px] text-muted-foreground">{field.help}</p>
          ) : null}
        </div>
        <Switch
          id={id}
          checked={checked}
          onCheckedChange={(v) => onChange(v ? "true" : "false")}
          aria-label={field.label}
        />
      </div>
    );
  }

  const label = (
    <div className="flex items-center justify-between gap-2">
      <Label htmlFor={id} className="text-xs font-medium">
        {field.help ? (
          <LabelWithHelp help={field.help}>{field.label}</LabelWithHelp>
        ) : (
          <>
            {field.label}
            {field.required ? (
              <span className="ms-1 text-destructive" aria-hidden="true">
                *
              </span>
            ) : null}
          </>
        )}
      </Label>
      {field.secret && value.trim().length > 0 ? (
        <Badge
          variant="outline"
          className="font-mono text-[10px] tabular-nums text-muted-foreground"
        >
          {maskSecretFingerprint(value)}
        </Badge>
      ) : null}
    </div>
  );

  if (field.type === "multiselect") {
    const selected = new Set(
      value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    );
    const toggleItem = (optVal: string) => {
      const next = new Set(selected);
      if (next.has(optVal)) next.delete(optVal);
      else next.add(optVal);
      onChange(Array.from(next).join(","));
    };
    return (
      <div className="space-y-1.5">
        {label}
        <div className="flex flex-wrap gap-1.5 rounded-md border bg-card/50 p-2">
          {(field.options ?? []).map((o) => {
            const active = selected.has(o.value);
            return (
              <button
                key={o.value}
                type="button"
                onClick={() => toggleItem(o.value)}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                {active ? <Check className="h-3 w-3" /> : null}
                {o.label}
              </button>
            );
          })}
        </div>
        {error ? (
          <p role="alert" className="text-[11px] font-medium text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  if (field.type === "readonly_copy") {
    const displayVal = field.secret && !revealed && value ? maskSecretFingerprint(value) : value;
    return (
      <div className="space-y-1.5">
        {label}
        <div className="flex items-center gap-1.5">
          <Input
            id={id}
            readOnly
            value={displayVal}
            placeholder={field.placeholder}
            className="bg-muted/40 font-mono text-xs"
          />
          {field.secret ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="shrink-0"
              onClick={() => setRevealed((v) => !v)}
              aria-label={revealed ? `Hide ${field.label}` : `Show ${field.label}`}
            >
              {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="shrink-0"
            onClick={() => void handleCopy()}
            disabled={!value}
            aria-label={`Copy ${field.label}`}
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          </Button>
          {allowRegenerate ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="shrink-0"
              onClick={() => {
                const rotated = generateHmacSigningSecret(field.key);
                onChange(rotated);
                toast({
                  title: "Signing secret rotated",
                  description: `New fingerprint: ${maskSecretFingerprint(rotated)}`,
                });
              }}
              aria-label={`Regenerate ${field.label}`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
        {error ? (
          <p role="alert" className="text-[11px] font-medium text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  if (field.type === "textarea") {
    let jsonStatus: "empty" | "valid" | "invalid" = "empty";
    if (field.json && value.trim()) {
      try {
        JSON.parse(value);
        jsonStatus = "valid";
      } catch {
        jsonStatus = "invalid";
      }
    }
    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          {label}
          {field.json && jsonStatus !== "empty" ? (
            <span
              className={`text-[10px] font-medium ${
                jsonStatus === "valid"
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-destructive"
              }`}
            >
              {jsonStatus === "valid" ? "Valid JSON" : "Invalid JSON"}
            </span>
          ) : null}
        </div>
        <Textarea
          id={id}
          rows={4}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.placeholder}
          className="font-mono text-xs"
          aria-invalid={!!error}
        />
        {error ? (
          <p role="alert" className="text-[11px] font-medium text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {label}
      {field.type === "select" ? (
        <Select value={value} onValueChange={onChange}>
          <SelectTrigger id={id} className="w-full" aria-invalid={!!error}>
            <SelectValue placeholder={field.placeholder ?? "Select an option"} />
          </SelectTrigger>
          <SelectContent>
            {(field.options ?? []).map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : field.secret || field.type === "secret" ? (
        <div className="flex gap-1.5">
          <Input
            id={id}
            type={revealed ? "text" : "password"}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.placeholder}
            className="font-mono text-xs"
            aria-invalid={!!error}
            autoComplete="off"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="shrink-0"
            onClick={() => setRevealed((v) => !v)}
            aria-label={revealed ? `Hide ${field.label}` : `Show ${field.label}`}
          >
            {revealed ? (
              <EyeOff className="h-3.5 w-3.5" />
            ) : (
              <Eye className="h-3.5 w-3.5" />
            )}
          </Button>
        </div>
      ) : (
        <Input
          id={id}
          type={field.type === "number" ? "number" : field.type === "url" ? "url" : "text"}
          inputMode={field.type === "number" ? "numeric" : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.placeholder}
          className="font-mono text-xs"
          aria-invalid={!!error}
          autoComplete="off"
        />
      )}
      {error ? (
        <p role="alert" className="text-[11px] font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
