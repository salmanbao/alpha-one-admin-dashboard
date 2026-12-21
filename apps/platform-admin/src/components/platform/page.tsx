"use client";

/**
 * PFaaS Platform — Page primitives
 *
 * Spec section 41, 42. Standardized Page / PageHeader / PageToolbar /
 * PageContent + EntityHeader / EntityTabs for detail pages.
 */

import { cn } from "@/lib/utils";
import type { ReactNode } from "react";
import { PlatformPageSkeleton } from "@/components/platform/page-skeleton";

export function Page({
  children,
  className,
  loading,
  skeletonVariant = "table",
}: {
  children: ReactNode;
  className?: string;
  loading?: boolean;
  skeletonVariant?: "overview" | "table" | "cards" | "analytics";
}) {
  return (
    <div className={cn("flex flex-col gap-4 p-4 md:p-6", className)}>
      {loading ? <PlatformPageSkeleton variant={skeletonVariant} /> : children}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  icon: Icon,
  actions,
  term,
  breadcrumbs,
}: {
  title: string;
  description?: string;
  icon?: React.ComponentType<{ className?: string }>;
  actions?: ReactNode;
  term?: string;
  breadcrumbs?: Array<{ label: string; onClick?: () => void }>;
}) {
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div className="flex items-start gap-3">
        {Icon ? (
          <div className="rounded-lg border bg-muted p-2">
            <Icon className="h-5 w-5 text-foreground" />
          </div>
        ) : null}
        <div>
          {breadcrumbs && breadcrumbs.length > 0 ? (
            <nav aria-label="Breadcrumb" className="mb-1 flex items-center gap-1.5 text-xs text-muted-foreground">
              {breadcrumbs.map((crumb, idx) => (
                <span key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-1.5">
                  {idx > 0 ? <span aria-hidden="true">/</span> : null}
                  {crumb.onClick ? (
                    <button
                      type="button"
                      onClick={crumb.onClick}
                      className="transition-colors hover:text-foreground"
                    >
                      {crumb.label}
                    </button>
                  ) : (
                    <span className="font-medium text-foreground">{crumb.label}</span>
                  )}
                </span>
              ))}
            </nav>
          ) : null}
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            {title}
          </h1>
          {description ? (
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          ) : null}
          {term ? (
            <p className="mt-0.5 text-xs text-muted-foreground/70">{term}</p>
          ) : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function PageToolbar({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
      {children}
    </div>
  );
}

export function PageContent({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex flex-col gap-4", className)}>{children}</div>;
}

export function EntityHeader({
  title,
  subtitle,
  avatar,
  badges,
  actions,
}: {
  title: string;
  subtitle?: string;
  avatar?: ReactNode;
  badges?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div className="flex items-center gap-3">
        {avatar}
        <div>
          <h2 className="text-lg font-semibold text-foreground">{title}</h2>
          {subtitle ? (
            <p className="text-sm text-muted-foreground">{subtitle}</p>
          ) : null}
        </div>
        {badges ? <div className="flex flex-wrap gap-2">{badges}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

/* Stat / metric card (spec section 24 — Metric category) */
export function MetricCard({
  label,
  value,
  delta,
  deltaLabel,
  icon: Icon,
  tone = "default",
  onClick,
  href,
  className,
}: {
  label: string;
  value: string | number;
  delta?: number;
  deltaLabel?: string;
  icon?: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  tone?: "default" | "positive" | "negative" | "warning";
  onClick?: () => void;
  href?: string;
  className?: string;
}) {
  const toneColor =
    tone === "positive"
      ? "#15803d"
      : tone === "negative"
        ? "#b91c1c"
        : tone === "warning"
          ? "#b45309"
          : "var(--brand-primary)";
  const deltaClass = delta === undefined ? "" : delta >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400";
  const isInteractive = Boolean(onClick || href);
  const sharedClass = cn(
    "group flex w-full flex-col justify-between rounded-lg border border-border/80 bg-card p-4 text-start transition-colors",
    isInteractive && "cursor-pointer hover:border-primary/40 hover:bg-muted/30",
    className,
  );

  const inner = (
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium text-muted-foreground">
          {label}
        </p>
        <p className="mt-1.5 text-2xl font-semibold tracking-tight text-foreground tabular-nums">
          {value}
        </p>
        {delta !== undefined || deltaLabel ? (
          <div className="mt-1.5 flex items-center gap-1.5 text-xs">
            {delta !== undefined ? (
              <span className={`inline-flex items-center gap-0.5 font-medium tabular-nums ${deltaClass}`}>
                {delta >= 0 ? "+" : "-"}{Math.abs(delta)}%
              </span>
            ) : null}
            {deltaLabel ? (
              <span className="truncate text-muted-foreground">{deltaLabel}</span>
            ) : null}
          </div>
        ) : null}
      </div>
      {Icon ? (
        <div className="shrink-0 rounded-md bg-muted/60 p-2 transition-colors group-hover:bg-muted">
          <Icon className="h-4 w-4" style={{ color: toneColor }} />
        </div>
      ) : null}
    </div>
  );

  if (href) {
    return (
      <a href={href} onClick={onClick} className={sharedClass}>
        {inner}
      </a>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={sharedClass}>
        {inner}
      </button>
    );
  }
  return <div className={sharedClass}>{inner}</div>;
}

