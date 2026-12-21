"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useUiPreferences } from "@/lib/use-ui-preferences";
import {
  getActiveAccount,
  useTraderStore,
  type TraderAccount,
} from "@/lib/trader-store";

export function formatUsd(value: number, signed = false): string {
  const abs = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (signed && value > 0) return `+$${abs}`;
  if (value < 0) return `-$${abs}`;
  return `$${abs}`;
}

export function phaseLabel(phase: TraderAccount["phase"]): string {
  switch (phase) {
    case "funded":
      return "Funded Live";
    case "phase_2":
      return "Phase 2";
    case "phase_1":
      return "Phase 1";
    case "competition":
      return "Competition";
    case "provisioning":
      return "Provisioning";
    case "breached":
      return "Breached";
    case "locked":
      return "Locked";
  }
}

export function getUtcRolloverCountdownLabel(now = new Date()): string {
  const target = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 22, 0, 0));
  if (now.getTime() >= target.getTime()) {
    target.setUTCDate(target.getUTCDate() + 1);
  }
  const diffMins = Math.max(0, Math.round((target.getTime() - now.getTime()) / 60000));
  const hrs = Math.floor(diffMins / 60);
  const mins = diffMins % 60;
  return `${hrs}h ${String(mins).padStart(2, "0")}m`;
}

function subscribeRolloverClock(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const id = window.setInterval(onStoreChange, 30_000);
  return () => window.clearInterval(id);
}

export function useUtcRolloverCountdown(): string {
  return useSyncExternalStore(
    subscribeRolloverClock,
    () => getUtcRolloverCountdownLabel(new Date()),
    () => "22:00 UTC",
  );
}

export function AccountPhaseBadge({ phase }: { phase: TraderAccount["phase"] }) {
  const styles: Record<TraderAccount["phase"], string> = {
    funded: "text-emerald-700 dark:text-emerald-400",
    phase_2: "text-primary",
    phase_1: "text-amber-700 dark:text-amber-400",
    competition: "text-indigo-700 dark:text-indigo-400",
    provisioning: "text-sky-700 dark:text-sky-400",
    breached: "text-destructive",
    locked: "text-muted-foreground",
  };
  return (
    <span className={cn("inline-flex items-center text-xs font-semibold whitespace-nowrap", styles[phase])}>
      {phaseLabel(phase)}
    </span>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  badge,
  breadcrumbs,
}: {
  title: string;
  description: string;
  actions?: React.ReactNode;
  badge?: React.ReactNode;
  breadcrumbs?: Array<{ label: string; href?: string }>;
}) {
  const { translateCopy } = useUiPreferences();
  const localizedTitle = translateCopy(title);

  return (
    <div className="flex flex-col gap-3 pb-1 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-1">
        {breadcrumbs && breadcrumbs.length > 0 ? (
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {breadcrumbs.map((crumb, idx) => (
              <span key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-1.5">
                {idx > 0 ? <span aria-hidden="true">/</span> : null}
                {crumb.href ? (
                  <Link href={crumb.href} className="hover:text-foreground hover:underline">
                    {translateCopy(crumb.label)}
                  </Link>
                ) : (
                  <span className="font-medium text-foreground">{translateCopy(crumb.label)}</span>
                )}
              </span>
            ))}
          </nav>
        ) : null}
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground text-balance">
            {localizedTitle}
          </h1>
          {badge}
        </div>
        <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      ) : null}
    </div>
  );
}

export function AccountContextBar({
  showSwitch: _showSwitch = true,
  showEquity = true,
}: {
  showSwitch?: boolean;
  showEquity?: boolean;
}) {
  const store = useTraderStore();
  const { t } = useUiPreferences();
  const active = getActiveAccount(store);
  const netReturnPct = Number(
    (((active.equity - active.startingBalance) / active.startingBalance) * 100).toFixed(2),
  );

  return (
    <div className="flex flex-col gap-2 border-y border-border/60 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <AccountPhaseBadge phase={active.phase} />
        <span aria-hidden="true" className="text-muted-foreground/60">
          ·
        </span>
        <span className="font-medium text-foreground">{active.label}</span>
        <span className="font-mono text-muted-foreground">{active.id}</span>
        <span aria-hidden="true" className="hidden text-muted-foreground/60 sm:inline">
          ·
        </span>
        <span className="text-muted-foreground">
          {active.platform} · {active.server} · Login #{active.loginId} · 1:{active.leverage}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        {showEquity ? (
          <div className="flex items-baseline gap-1.5">
            <span className="text-muted-foreground">{t("kpi.equity", "Equity")}</span>
            <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
              {formatUsd(active.equity)}
            </span>
            <span
              className={cn(
                "font-mono font-medium tabular-nums",
                netReturnPct >= 0
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-destructive",
              )}
            >
              ({netReturnPct >= 0 ? "+" : ""}
              {netReturnPct}%)
            </span>
          </div>
        ) : null}
        <Link
          href={`/account-detail?id=${active.id}`}
          className="font-medium text-primary whitespace-nowrap hover:underline"
        >
          {t("action.inspect_account", "Inspect account")} →
        </Link>
      </div>
    </div>
  );
}

export function KpiMetricCard({
  label,
  value,
  hint,
  tone = "default",
  icon,
  className,
}: {
  label: string;
  value: string;
  hint: string;
  tone?: "default" | "positive" | "warning" | "danger";
  icon?: React.ReactNode;
  className?: string;
}) {
  const toneClass =
    tone === "positive"
      ? "text-emerald-700 dark:text-emerald-400"
      : tone === "warning"
        ? "text-amber-700 dark:text-amber-400"
        : tone === "danger"
          ? "text-destructive"
          : "text-foreground";

  return (
    <Card className={cn("border-border/80", className)}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
        <CardDescription className="text-xs font-medium tracking-tight text-muted-foreground">
          {label}
        </CardDescription>
        {icon ? <span className="text-muted-foreground">{icon}</span> : null}
      </CardHeader>
      <CardContent>
        <div className={cn("font-serif text-2xl font-semibold tabular-nums", toneClass)}>
          {value}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

export function EmptySectionCard({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <Card className="border-dashed">
      <CardHeader className="text-center">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      {action ? <CardContent className="flex justify-center pt-0">{action}</CardContent> : null}
    </Card>
  );
}
