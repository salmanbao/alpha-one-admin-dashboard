"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  getActiveAccount,
  setActiveAccountId,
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
    case "provisioning":
      return "Provisioning";
    case "breached":
      return "Breached";
    case "locked":
      return "Locked";
  }
}

export function AccountPhaseBadge({ phase }: { phase: TraderAccount["phase"] }) {
  const styles: Record<TraderAccount["phase"], string> = {
    funded: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    phase_2: "border-primary/30 bg-primary/10 text-primary",
    phase_1: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    provisioning: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
    breached: "border-destructive/30 bg-destructive/10 text-destructive",
    locked: "border-border bg-muted text-muted-foreground",
  };
  return (
    <Badge variant="outline" className={cn("font-medium", styles[phase])}>
      {phaseLabel(phase)}
    </Badge>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  badge,
}: {
  title: string;
  description: string;
  actions?: React.ReactNode;
  badge?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 border-b border-border/70 pb-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {title}
          </h1>
          {badge}
        </div>
        <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function AccountContextBar({ showSwitch = true }: { showSwitch?: boolean }) {
  const store = useTraderStore();
  const active = getActiveAccount(store);
  const netReturnPct = Number(
    (((active.equity - active.startingBalance) / active.startingBalance) * 100).toFixed(2),
  );

  return (
    <Card className="border-border/80 bg-card/80">
      <CardContent className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <AccountPhaseBadge phase={active.phase} />
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <span>{active.label}</span>
              <span className="font-mono text-xs text-muted-foreground">({active.id})</span>
            </div>
            <p className="text-xs text-muted-foreground">
              {active.platform} · {active.server} · Login #{active.loginId} · 1:{active.leverage}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Equity</div>
            <div className="font-mono text-sm font-semibold tabular-nums text-foreground">
              {formatUsd(active.equity)}{" "}
              <span
                className={cn(
                  "text-xs",
                  netReturnPct >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive",
                )}
              >
                ({netReturnPct >= 0 ? "+" : ""}
                {netReturnPct}%)
              </span>
            </div>
          </div>
          {showSwitch ? (
            <Select value={active.id} onValueChange={setActiveAccountId}>
              <SelectTrigger className="h-9 w-52 bg-background text-xs">
                <SelectValue placeholder="Switch account" />
              </SelectTrigger>
              <SelectContent>
                {store.accounts.map((acc) => (
                  <SelectItem key={acc.id} value={acc.id}>
                    {acc.id} — {acc.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Link
              href={`/account-detail?id=${active.id}`}
              className="text-xs font-medium text-primary hover:underline"
            >
              View account detail
            </Link>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function KpiMetricCard({
  label,
  value,
  hint,
  tone = "default",
  icon,
}: {
  label: string;
  value: string;
  hint: string;
  tone?: "default" | "positive" | "warning" | "danger";
  icon?: React.ReactNode;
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
    <Card className="border-border/80">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
        <CardDescription className="text-xs font-medium uppercase tracking-wide">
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
