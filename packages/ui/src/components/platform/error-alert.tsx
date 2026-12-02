"use client";

import type { ReactNode } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "../ui/button";
import { cn } from "../../lib/utils";

export type ErrorAlertTone =
  | "default"
  | "danger"
  | "error"
  | "warning"
  | "info"
  | "success"
  | "muted";

const TONE_CONTAINER_CLASS: Record<ErrorAlertTone, string> = {
  danger: "border-destructive/40 bg-destructive/10",
  error: "border-destructive/40 bg-destructive/10",
  warning: "border-amber-500/40 bg-amber-500/10",
  info: "border-teal-500/40 bg-teal-500/10",
  success: "border-emerald-500/40 bg-emerald-500/10",
  default: "border-border bg-muted/40",
  muted: "border-border bg-muted/30",
};

const TONE_ICON_CLASS: Record<ErrorAlertTone, string> = {
  danger: "text-destructive",
  error: "text-destructive",
  warning: "text-amber-600 dark:text-amber-400",
  info: "text-teal-600 dark:text-teal-400",
  success: "text-emerald-600 dark:text-emerald-400",
  default: "text-foreground",
  muted: "text-muted-foreground",
};

export function ErrorAlert({
  title,
  description,
  onRetry,
  tone = "danger",
  className,
  children,
}: {
  title: string;
  description?: string;
  onRetry?: () => void;
  tone?: ErrorAlertTone;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm",
        TONE_CONTAINER_CLASS[tone],
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className={cn("mt-0.5 h-4 w-4 shrink-0", TONE_ICON_CLASS[tone])} />
        <div>
          <p className="font-medium text-foreground">{title}</p>
          {description ? (
            <p className="text-xs text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {children}
      </div>
      {onRetry ? (
        <Button size="sm" variant="outline" onClick={onRetry}>
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          Retry
        </Button>
      ) : null}
    </div>
  );
}
