"use client";

import * as React from "react";
import { Inbox, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useUiPreferences } from "@/lib/use-ui-preferences";

/**
 * Reusable Trader Portal page loading skeleton for consistent perceived performance.
 */
export function TraderPageSkeleton({
  variant = "default",
  kpiCount,
  rows,
  className,
}: {
  variant?: "default" | "dashboard" | "analytics" | "table" | "cards" | "terminal";
  kpiCount?: number;
  rows?: number;
  className?: string;
}) {
  const resolvedKpis = kpiCount ?? (variant === "terminal" ? 2 : 4);
  const resolvedRows = rows ?? (variant === "cards" ? 3 : 5);
  return (
    <div
      aria-busy="true"
      aria-label="Loading workspace"
      className={cn("space-y-5", className)}
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-9 w-36" />
      </div>
      {resolvedKpis > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: resolvedKpis }).map((_, idx) => (
            <Skeleton key={idx} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : null}
      {variant === "analytics" || variant === "terminal" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-60 rounded-xl" />
          <Skeleton className="h-60 rounded-xl" />
        </div>
      ) : null}
      <div className="space-y-2.5 rounded-xl border border-border/70 p-4">
        {Array.from({ length: resolvedRows }).map((_, idx) => (
          <Skeleton key={idx} className="h-10 w-full rounded-lg" />
        ))}
      </div>
    </div>
  );
}

/**
 * Reusable Trader Portal empty state with localized fallback copy and optional CTA.
 */
export function TraderEmptyState({
  title,
  description,
  icon,
  action,
  className,
}: {
  title?: string;
  description?: string;
  icon?: React.ReactNode | React.ComponentType<{ className?: string }>;
  action?: React.ReactNode;
  className?: string;
}) {
  const { t } = useUiPreferences();
  const renderIcon = () => {
    if (!icon) return <Inbox className="h-5 w-5" />;
    if (React.isValidElement(icon)) return icon;
    if (
      typeof icon === "function" ||
      (typeof icon === "object" && icon !== null && "$$typeof" in (icon as unknown as Record<string, unknown>))
    ) {
      const IconComp = icon as React.ComponentType<{ className?: string }>;
      return <IconComp className="h-5 w-5" />;
    }
    return icon;
  };
  return (
    <Card className={cn("border-dashed border-border/80 bg-muted/15", className)}>
      <CardContent className="flex flex-col items-center justify-center gap-2.5 py-10 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-muted text-muted-foreground">
          {renderIcon()}
        </div>
        <h3 className="text-sm font-semibold text-foreground">
          {title ?? t("state.empty_default_title", "No records match the current filter")}
        </h3>
        <p className="max-w-md text-xs leading-relaxed text-muted-foreground">
          {description ??
            t("state.empty_default_desc", "Adjust filters or switch accounts to view activity.")}
        </p>
        {action ? <div className="mt-2 flex flex-wrap items-center justify-center gap-2">{action}</div> : null}
      </CardContent>
    </Card>
  );
}

/**
 * Accessible, RTL-safe slide-over detail drawer for inspecting trades, positions,
 * payouts, risk rules, or option contracts without leaving the active workspace.
 */
export function TraderDetailDrawer({
  open,
  onOpenChange,
  onClose,
  title,
  subtitle,
  children,
  footer,
}: {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  onClose?: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const { t } = useUiPreferences();

  const handleClose = React.useCallback(() => {
    onOpenChange?.(false);
    onClose?.();
  }, [onOpenChange, onClose]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, handleClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={typeof title === "string" ? title : "Detail inspector"}
      onClick={handleClose}
    >
      <div
        className="flex h-full w-full max-w-md flex-col border-s border-border bg-background shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0 text-start">
            <h2 className="truncate text-base font-semibold text-foreground">{title}</h2>
            {subtitle ? (
              <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
            ) : null}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
            onClick={handleClose}
            aria-label={t("action.close_drawer", "Close drawer")}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">{children}</div>
        {footer ? (
          <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
