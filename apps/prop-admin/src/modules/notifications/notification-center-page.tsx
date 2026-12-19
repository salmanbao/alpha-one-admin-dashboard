"use client";

/**
 * PFaaS Platform — Notification Center (Role-Scoped)
 *
 * Consolidated, permission-scoped view of firm notifications, live queue alerts
 * (breaches, payouts, KYC holds, support tickets), and triggered price alerts.
 * Matches the Topbar Notification Inbox so every role sees only relevant items
 * with one-click deep links into permitted queues.
 */

import { useState, useMemo } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bell,
  BellRing,
  Brain,
  CheckCheck,
  CheckSquare,
  Filter,
  MessageSquare,
  Settings as SettingsIcon,
  ShieldAlert,
  Target,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { moduleRegistry } from "@/lib/platform/module-registry";
import { hasPermission } from "@/lib/platform/permission-engine";
import {
  getTenantBreaches,
  getTenantKyc,
  getTenantPayouts,
  getTenantTickets,
} from "@/lib/platform/mock-data";
import {
  classifyPropNotificationCategory,
  getInboxCategoriesForUser,
  isNotificationAllowedForUser,
  resolvePayoutDestinationForUser,
  type PropInboxCategory,
} from "@/lib/platform/prop-role-workspace";
import { usePriceAlerts } from "@/components/platform/price-alerts";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/platform/status";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

const moduleIcon: Record<string, React.ComponentType<{ className?: string }>> = {
  payouts: Wallet,
  risk: ShieldAlert,
  kyc: Users,
  support: MessageSquare,
  settings: SettingsIcon,
  ai: Brain,
  challenges: Target,
};

const moduleLabelMap: Record<string, string> = {
  payouts: "Payouts",
  risk: "Risk",
  kyc: "KYC",
  support: "Support",
  settings: "Settings",
  ai: "AI Insights",
  challenges: "Challenges",
  trading: "Trading",
  platform: "System",
};

type CenterFilter = "all" | "unread" | "alerts" | Exclude<PropInboxCategory, "all">;

interface CenterItem {
  id: string;
  type: "notification" | "live" | "alert";
  title: string;
  message: string;
  timestamp: number;
  read: boolean;
  severity: "info" | "success" | "warning" | "critical";
  module?: string;
  category: Exclude<PropInboxCategory, "all">;
  actionLabel?: string;
  actionHref?: string;
}

export function NotificationCenterPage() {
  const { notifications, markRead, markAllRead, runtime, tenant, user, navigate } = usePlatform();
  const { alerts, clearTriggered } = usePriceAlerts({});

  const [filter, setFilter] = useState<CenterFilter>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectMode, setSelectMode] = useState(false);
  const [localReadOverrides, setLocalReadOverrides] = useState<Record<string, boolean>>({});

  const enabledModules = moduleRegistry.getEnabledModules(runtime);
  const enabledModuleIdList = useMemo(
    () => enabledModules.map((m) => m.manifest.id),
    [enabledModules],
  );
  const enabledModuleIds = useMemo(
    () => new Set(enabledModuleIdList),
    [enabledModuleIdList],
  );

  const canReadBreaches = enabledModuleIds.has("risk") && hasPermission(user, "breach.read");
  const canReadPayouts = enabledModuleIds.has("payouts") && hasPermission(user, "payout.read");
  const canReadKyc = enabledModuleIds.has("kyc") && hasPermission(user, "kyc.read");
  const canReadSupport = enabledModuleIds.has("support") && hasPermission(user, "support.read");
  const canSeePriceAlerts =
    enabledModuleIds.has("trading") &&
    (hasPermission(user, "risk.read") || hasPermission(user, "account.read"));

  const triggeredAlerts = useMemo(
    () => (canSeePriceAlerts ? alerts.filter((a) => a.triggered) : []),
    [alerts, canSeePriceAlerts],
  );

  const allItems = useMemo(() => {
    const tid = tenant.id;
    const items: CenterItem[] = [];

    for (const n of notifications) {
      if (!isNotificationAllowedForUser(user, enabledModuleIdList, n)) continue;
      items.push({
        id: n.id,
        type: "notification",
        title: n.title,
        message: n.message,
        timestamp: new Date(n.createdAt).getTime(),
        read: n.read,
        severity: n.severity,
        module: n.module,
        category: classifyPropNotificationCategory(n),
        actionLabel: n.actionLabel,
        actionHref: n.actionHref,
      });
    }

    if (canReadBreaches) {
      const openBreaches = getTenantBreaches(tid).filter((b) => b.status === "open").slice(0, 3);
      for (const b of openBreaches) {
        const id = `live-breach-${b.id}`;
        items.push({
          id,
          type: "live",
          title: `${b.type.replace(/-/g, " ")} — ${b.traderName}`,
          message: `${b.rule} on account ${b.accountId}.`,
          timestamp: new Date(b.triggeredAt).getTime(),
          read: localReadOverrides[id] ?? false,
          severity: b.severity === "critical" ? "critical" : "warning",
          module: "risk",
          category: "risk",
          actionLabel: "Inspect breaches",
          actionHref: "breaches",
        });
      }
    }

    if (canReadPayouts) {
      const payoutDest = resolvePayoutDestinationForUser(user);
      const pendingPayouts = getTenantPayouts(tid).filter((p) => p.status === "pending").slice(0, 3);
      for (const p of pendingPayouts) {
        const id = `live-payout-${p.id}`;
        items.push({
          id,
          type: "live",
          title: `Payout pending — ${p.traderName}`,
          message: `$${p.amount.toLocaleString()} via ${p.method.replace(/-/g, " ")} (${p.profitSplit}% split).`,
          timestamp: new Date(p.createdAt).getTime(),
          read: localReadOverrides[id] ?? false,
          severity: "info",
          module: "payouts",
          category: "payouts",
          actionLabel: payoutDest.label,
          actionHref: payoutDest.viewId,
        });
      }
    }

    if (canReadKyc) {
      const pendingKyc = getTenantKyc(tid)
        .filter((k) => k.status === "pending" || k.status === "review")
        .slice(0, 3);
      for (const k of pendingKyc) {
        const id = `live-kyc-${k.id}`;
        items.push({
          id,
          type: "live",
          title: `KYC hold — ${k.traderName}`,
          message: `${k.documentType.replace(/-/g, " ")} (${k.country}) · ${k.riskLevel} risk awaiting review.`,
          timestamp: new Date(k.submittedAt).getTime(),
          read: localReadOverrides[id] ?? false,
          severity: k.riskLevel === "high" ? "critical" : "warning",
          module: "kyc",
          category: "kyc",
          actionLabel: "Open KYC queue",
          actionHref: "kyc-reviews",
        });
      }
    }

    if (canReadSupport) {
      const priorityRank = { urgent: 0, high: 1, medium: 2, low: 3 } as const;
      const openTickets = getTenantTickets(tid)
        .filter((t) => t.status === "open" || t.status === "in-progress")
        .sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority])
        .slice(0, 3);
      for (const t of openTickets) {
        const id = `live-ticket-${t.id}`;
        items.push({
          id,
          type: "live",
          title: `${t.priority === "urgent" ? "Urgent ticket" : "Support ticket"} — ${t.traderName}`,
          message: `${t.subject} (${t.category} · ${t.priority} priority).`,
          timestamp: new Date(t.createdAt).getTime(),
          read: localReadOverrides[id] ?? false,
          severity: t.priority === "urgent" ? "critical" : t.priority === "high" ? "warning" : "info",
          module: "support",
          category: "support",
          actionLabel: "Open tickets",
          actionHref: "support-tickets",
        });
      }
    }

    for (const a of triggeredAlerts) {
      items.push({
        id: a.id,
        type: "alert",
        title: `Price alert: ${a.symbol}`,
        message: `${a.symbol} moved ${a.direction} ${a.threshold}`,
        timestamp: a.triggeredAt ?? a.createdAt,
        read: false,
        severity: a.direction === "below" ? "critical" : "info",
        module: "trading",
        category: "system",
      });
    }

    return items.sort((a, b) => b.timestamp - a.timestamp);
  }, [
    notifications,
    user,
    enabledModuleIdList,
    tenant.id,
    localReadOverrides,
    canReadBreaches,
    canReadPayouts,
    canReadKyc,
    canReadSupport,
    triggeredAlerts,
  ]);

  const roleCategories = useMemo(
    () => getInboxCategoriesForUser(user, enabledModuleIdList).filter((c) => c.id !== "all"),
    [user, enabledModuleIdList],
  );

  const filterTabs = useMemo(() => {
    const tabs: Array<{ id: CenterFilter; label: string }> = [
      { id: "all", label: "All" },
      { id: "unread", label: "Unread" },
      ...roleCategories.map((c) => ({ id: c.id as CenterFilter, label: c.label })),
    ];
    if (canSeePriceAlerts && triggeredAlerts.length > 0) {
      tabs.push({ id: "alerts", label: "Price Alerts" });
    }
    return tabs;
  }, [roleCategories, canSeePriceAlerts, triggeredAlerts.length]);

  const effectiveFilter: CenterFilter = filterTabs.some((t) => t.id === filter) ? filter : "all";

  const filtered = useMemo(() => {
    if (effectiveFilter === "all") return allItems;
    if (effectiveFilter === "unread") return allItems.filter((i) => !i.read);
    if (effectiveFilter === "alerts") return allItems.filter((i) => i.type === "alert");
    return allItems.filter((i) => i.category === effectiveFilter);
  }, [allItems, effectiveFilter]);

  const unreadCount = allItems.filter((i) => !i.read).length;
  const alertCount = triggeredAlerts.length;
  const criticalCount = allItems.filter((i) => i.severity === "critical").length;

  const markItemRead = (item: CenterItem) => {
    if (item.type === "live") {
      setLocalReadOverrides((prev) => ({ ...prev, [item.id]: true }));
    } else if (item.type === "notification") {
      markRead(item.id);
    }
  };

  const handleMarkAllRead = () => {
    markAllRead();
    setLocalReadOverrides((prev) => {
      const next = { ...prev };
      for (const item of allItems) {
        if (item.type === "live") next[item.id] = true;
      }
      return next;
    });
  };

  const resolveDestination = (actionHref?: string): string | undefined => {
    if (!actionHref) return undefined;
    const viewMatch = moduleRegistry
      .getAll()
      .flatMap((m) =>
        (m.routes ?? []).map((r) => ({
          viewId: r.viewId,
          moduleId: m.manifest.id,
          permission: r.permission,
        })),
      )
      .find((r) => r.viewId === actionHref);
    const moduleEnabled = !viewMatch?.moduleId || enabledModuleIds.has(viewMatch.moduleId);
    const hasRoutePerm = !viewMatch?.permission || hasPermission(user, viewMatch.permission);
    return moduleEnabled && hasRoutePerm ? actionHref : undefined;
  };

  return (
    <Page>
      <PageHeader
        title="Notification Center"
        description={`${unreadCount} unread · ${criticalCount} critical${alertCount > 0 ? ` · ${alertCount} triggered price alerts` : ""}`}
        icon={Bell}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={selectMode ? "default" : "outline"}
              onClick={() => {
                setSelectMode(!selectMode);
                setSelected(new Set());
              }}
              className="gap-1.5 whitespace-nowrap"
            >
              <CheckSquare className="h-3.5 w-3.5" /> {selectMode ? "Done" : "Select"}
            </Button>
            {selectMode && selected.size > 0 ? (
              <>
                <span className="flex items-center font-mono text-xs tabular-nums text-muted-foreground">
                  {selected.size} selected
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    selected.forEach((id) => {
                      const item = allItems.find((i) => i.id === id);
                      if (item) markItemRead(item);
                    });
                    setSelected(new Set());
                  }}
                  className="gap-1.5 whitespace-nowrap"
                >
                  <CheckCheck className="h-3.5 w-3.5" /> Mark read
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setSelected(new Set(filtered.map((i) => i.id)))}
                  className="gap-1.5 whitespace-nowrap"
                >
                  Select all
                </Button>
              </>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={unreadCount === 0}
              onClick={handleMarkAllRead}
              className="gap-1.5 whitespace-nowrap"
            >
              <CheckCheck className="h-3.5 w-3.5" /> Mark all read
            </Button>
            {triggeredAlerts.length > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={clearTriggered}
                className="gap-1.5 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" /> Clear price alerts
              </Button>
            ) : null}
          </div>
        }
      />
      <PageContent>
        {/* Summary stats */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <MetricCard label="Unread" value={unreadCount} icon={Bell} tone={unreadCount > 0 ? "warning" : "positive"} />
          <MetricCard label="Critical" value={criticalCount} icon={AlertTriangle} tone={criticalCount > 0 ? "negative" : "positive"} />
          <MetricCard label="Total Role Alerts" value={allItems.length} icon={Activity} />
          <MetricCard label="Triggered Price Alerts" value={alertCount} icon={BellRing} tone={alertCount > 0 ? "warning" : "positive"} />
        </div>

        {/* Role-aware filter tabs */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-muted/20 p-2">
          <Filter className="ml-1 mr-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          {filterTabs.map((tab) => {
            const tabCount =
              tab.id === "unread"
                ? unreadCount
                : tab.id === "alerts"
                  ? alertCount
                  : tab.id === "all"
                    ? allItems.length
                    : allItems.filter((i) => i.category === tab.id).length;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium transition-colors",
                  effectiveFilter === tab.id
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <span>{tab.label}</span>
                {tabCount > 0 ? (
                  <span
                    className={cn(
                      "font-mono text-[11px] tabular-nums",
                      effectiveFilter === tab.id ? "text-primary-foreground/85" : "text-muted-foreground/80",
                    )}
                  >
                    {tabCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Notification list */}
        <Card>
          <CardContent className="p-0">
            {filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                <div className="rounded-full bg-muted p-4">
                  <Bell className="h-6 w-6 text-muted-foreground" />
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">All caught up</p>
                  <p className="text-xs text-muted-foreground">
                    {effectiveFilter === "all"
                      ? "No notifications require your attention right now."
                      : "No items match this filter."}
                  </p>
                </div>
              </div>
            ) : (
              <div className="max-h-[62vh] divide-y overflow-y-auto">
                {filtered.map((item) => {
                  const Icon =
                    item.type === "alert"
                      ? BellRing
                      : item.module
                        ? (moduleIcon[item.module] ?? Bell)
                        : Bell;
                  const severityColor =
                    item.severity === "critical"
                      ? "bg-rose-500"
                      : item.severity === "warning"
                        ? "bg-amber-500"
                        : item.severity === "success"
                          ? "bg-emerald-500"
                          : "bg-teal-500";
                  const isSelected = selected.has(item.id);
                  const dest = resolveDestination(item.actionHref);
                  const sourceLabel =
                    item.type === "alert"
                      ? "Price alert"
                      : item.module
                        ? (moduleLabelMap[item.module] ?? item.module)
                        : "System";

                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          e.currentTarget.click();
                        }
                      }}
                      onClick={() => {
                        if (selectMode) {
                          setSelected((prev) => {
                            const next = new Set(prev);
                            if (next.has(item.id)) next.delete(item.id);
                            else next.add(item.id);
                            return next;
                          });
                        } else {
                          markItemRead(item);
                        }
                      }}
                      className={cn(
                        "flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40",
                        !item.read && "bg-primary/5",
                        isSelected && "bg-primary/10 ring-1 ring-inset ring-primary/20",
                      )}
                    >
                      {selectMode ? (
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => {
                            setSelected((prev) => {
                              const next = new Set(prev);
                              if (next.has(item.id)) next.delete(item.id);
                              else next.add(item.id);
                              return next;
                            });
                          }}
                          className="mt-1"
                        />
                      ) : null}
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted">
                        <Icon className="h-4 w-4 text-muted-foreground" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-medium text-foreground">
                            {item.title}
                          </span>
                          {!item.read ? (
                            <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", severityColor)} />
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">{item.message}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground/80">
                          <span>{sourceLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {new Date(item.timestamp).toLocaleString()}
                          </span>
                          {dest ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  markItemRead(item);
                                  navigate(dest);
                                }}
                                className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                              >
                                {item.actionLabel ?? "Open queue"}
                                <ArrowUpRight className="h-3 w-3" />
                              </button>
                            </>
                          ) : null}
                        </div>
                      </div>
                      <StatusBadge
                        tone={
                          item.severity === "critical"
                            ? "danger"
                            : item.severity === "warning"
                              ? "warning"
                              : item.severity === "success"
                                ? "success"
                                : "info"
                        }
                      >
                        {item.severity}
                      </StatusBadge>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
