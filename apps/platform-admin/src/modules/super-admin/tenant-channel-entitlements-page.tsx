"use client";

/**
 * N13 — Tenant Channel Entitlements.
 * Usage vs quota, anomaly flags, cost ceilings, and maker-checker overage
 * approval workflow (`entitlement.approve`), backed by
 * `channel-entitlements-store.ts` (disabled channels always show 0 usage/cost).
 */

import { useMemo, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  useChannelEntitlements,
  saveChannelEntitlement,
  approveChannelOverage,
  type ChannelKey,
  type TenantChannelEntitlement,
} from "@/lib/platform/channel-entitlements-store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DrawerReadOnlyNotice } from "@/components/platform/drawer-parts";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  Building2,
  Download,
  Lock,
  Radio,
  Settings2,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";

const CHANNELS: ChannelKey[] = ["email", "sms", "whatsapp", "push"];

export function TenantChannelEntitlementsPage() {
  const { user, navigate } = usePlatform();
  const actor = user?.name ?? "operator";
  const isReadOnly = getRoleWorkspaceProfile(user).accessLevel === "Read-only review";

  const rows = useChannelEntitlements();
  const [edit, setEdit] = useState<TenantChannelEntitlement | null>(null);
  const [approveTarget, setApproveTarget] = useState<TenantChannelEntitlement | null>(null);

  const anomalyCount = useMemo(() => rows.filter((r) => Boolean(r.anomaly)).length, [rows]);
  const pendingCount = useMemo(
    () => rows.filter((r) => r.approval === "pending").length,
    [rows],
  );
  const delegatedCount = useMemo(() => rows.filter((r) => r.delegated).length, [rows]);

  const handleExportCsv = () => {
    exportToCsv(
      rows,
      [
        { key: "tenantId", header: "Tenant ID", value: (r) => r.tenantId },
        { key: "name", header: "Tenant", value: (r) => r.name },
        {
          key: "channels",
          header: "Enabled Channels",
          value: (r) => CHANNELS.filter((c) => r.channels[c]).join(" "),
        },
        { key: "emailUsage", header: "Email Usage", value: (r) => r.usage.email },
        { key: "emailCap", header: "Email Cap", value: (r) => r.caps.email },
        { key: "emailCost", header: "Email Cost ($)", value: (r) => r.costUsed.email },
        { key: "emailCeiling", header: "Email Ceiling ($)", value: (r) => r.costCeilings.email },
        { key: "delegated", header: "Delegated", value: (r) => (r.delegated ? "Yes" : "No") },
        { key: "approval", header: "Approval", value: (r) => r.approval ?? "none" },
        { key: "anomaly", header: "Anomaly", value: (r) => r.anomaly ?? "" },
      ],
      `tenant-channel-entitlements-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const openEdit = (row: TenantChannelEntitlement) => {
    setEdit(JSON.parse(JSON.stringify(row)) as TenantChannelEntitlement);
  };

  const handleSave = (nextRow: TenantChannelEntitlement) => {
    saveChannelEntitlement(nextRow, actor);
    toast({
      title: "Entitlements updated",
      description: `Saved channel quotas and cost ceilings for ${nextRow.name}.`,
    });
    setEdit(null);
  };

  const cols: Column<TenantChannelEntitlement>[] = [
    {
      key: "name",
      header: "Tenant",
      sortValue: (r) => r.name,
      cell: (r) => (
        <span className="font-medium text-foreground">
          {r.name}
          {r.anomaly ? (
            <span className="mt-0.5 flex items-center gap-1 text-[11px] font-normal text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              {r.anomaly}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: "ch",
      header: "Channels",
      sortValue: (r) => CHANNELS.filter((c) => r.channels[c]).length,
      cell: (r) => (
        <div className="flex flex-wrap gap-1">
          {CHANNELS.map((c) => {
            const enabled = r.channels[c];
            const pct = enabled ? Math.round((r.usage[c] / Math.max(1, r.caps[c])) * 100) : 0;
            return (
              <StatusBadge
                key={c}
                tone={enabled ? (pct > 85 ? "warning" : "success") : "muted"}
              >
                {c} {enabled ? `${pct}%` : "off"}
              </StatusBadge>
            );
          })}
        </div>
      ),
    },
    {
      key: "caps",
      header: "Usage / cap (email)",
      sortValue: (r) => r.usage.email / Math.max(1, r.caps.email),
      cell: (r) => (
        <span className="text-xs tabular-nums">
          {r.usage.email.toLocaleString()} / {r.caps.email.toLocaleString()}
        </span>
      ),
    },
    {
      key: "cost",
      header: "Cost / ceiling (email)",
      sortValue: (r) => r.costUsed.email,
      cell: (r) => (
        <span className="text-xs tabular-nums">
          ${r.costUsed.email.toLocaleString()} / ${r.costCeilings.email.toLocaleString()}
        </span>
      ),
    },
    {
      key: "appr",
      header: "Approval",
      sortValue: (r) => (r.approval === "pending" ? 0 : r.approval === "approved" ? 1 : 2),
      cell: (r) =>
        r.approval === "pending" ? (
          <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
            <StatusBadge tone="warning">pending</StatusBadge>
            <Button
              size="sm"
              variant="outline"
              disabled={isReadOnly}
              className="h-6 px-2 text-[10px]"
              onClick={() => setApproveTarget(r)}
            >
              Approve
            </Button>
          </div>
        ) : (
          <StatusBadge tone={r.approval === "approved" ? "success" : "muted"}>
            {r.approval && r.approval !== "none" ? r.approval : "—"}
          </StatusBadge>
        ),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (r) => (
        <div onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => openEdit(r)}
          >
            <Settings2 className="h-3 w-3" /> {isReadOnly ? "Inspect" : "Edit"}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageContent className="space-y-6">
        {/* ══ Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  pendingCount > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    pendingCount > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {pendingCount > 0
                  ? `${pendingCount} Overage Approval${pendingCount === 1 ? "" : "s"} Pending`
                  : "All Channel Quotas Healthy"}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Tenant Channel Entitlements
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Enable messaging channels, track usage vs quota, enforce cost ceilings, and clear
                overage anomalies through maker-checker approval.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Channel entitlement metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Tenants</span>
              <Building2 className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {rows.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Managed messaging footprints
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Anomalies</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  anomalyCount > 0
                    ? "text-amber-700 dark:text-amber-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {anomalyCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Near cap or cost ceiling alerts
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Pending Approvals</span>
              <ShieldCheck
                className={cn(
                  "h-4 w-4 shrink-0",
                  pendingCount > 0
                    ? "text-amber-700 dark:text-amber-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {pendingCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Awaiting overage clearance
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Delegated</span>
              <Users className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {delegatedCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Self-managed by tenant admins
            </p>
          </div>
        </section>

        <DataTable
          columns={cols}
          data={rows}
          rowKey={(r) => r.tenantId}
          onRowClick={(r) => openEdit(r)}
          pageSize={10}
          searchableText={(r) => `${r.name} ${r.tenantId} ${r.anomaly ?? ""} ${r.approval ?? ""}`}
          searchPlaceholder="Search tenants or anomalies…"
          emptyTitle="No tenant entitlements"
          emptyDescription="No tenant channel entitlement records match your search."
        />
      </PageContent>

      {/* ── Entitlement editor drawer ─────────────────────────── */}
      <Sheet open={Boolean(edit)} onOpenChange={(o) => !o && setEdit(null)}>
        <SheetContent size="lg">
          {edit ? (
            <>
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  <Radio className="h-4 w-4 text-primary" /> {edit.name} — entitlements
                </SheetTitle>
                <SheetDescription>
                  Edit caps and cost ceilings. Disabling a channel zeroes its reported usage and
                  cost on save.
                </SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-3">
                {isReadOnly ? (
                  <DrawerReadOnlyNotice message="Read-only mode active — channel toggles, caps, and cost ceilings cannot be saved." />
                ) : null}
                <p className="text-xs font-semibold">Channels, caps &amp; cost ceilings</p>
                {CHANNELS.map((c) => {
                  const enabled = edit.channels[c];
                  return (
                    <div key={c} className="flex flex-col gap-2 rounded-lg border p-2.5 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Checkbox
                            id={`ch-${c}`}
                            checked={enabled}
                            disabled={isReadOnly}
                            onCheckedChange={(v) =>
                              setEdit({
                                ...edit,
                                channels: { ...edit.channels, [c]: Boolean(v) },
                                usage: { ...edit.usage, [c]: v ? edit.usage[c] : 0 },
                                costUsed: { ...edit.costUsed, [c]: v ? edit.costUsed[c] : 0 },
                              })
                            }
                          />
                          <Label htmlFor={`ch-${c}`} className="cursor-pointer font-medium capitalize">
                            {c}
                          </Label>
                        </div>
                        <span className="text-[11px] tabular-nums text-muted-foreground">
                          used {(enabled ? edit.usage[c] : 0).toLocaleString()} ($
                          {enabled ? edit.costUsed[c] : 0})
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Label htmlFor={`cap-${c}`} className="text-xs text-muted-foreground">
                          Monthly cap
                        </Label>
                        <Input
                          id={`cap-${c}`}
                          className="h-7 w-24 text-xs tabular-nums"
                          type="number"
                          min={0}
                          disabled={isReadOnly || !enabled}
                          value={edit.caps[c]}
                          onChange={(e) =>
                            setEdit({
                              ...edit,
                              caps: { ...edit.caps, [c]: Math.max(0, Number(e.target.value || 0)) },
                            })
                          }
                        />
                        <Label htmlFor={`ceil-${c}`} className="text-xs text-muted-foreground">
                          $ ceiling
                        </Label>
                        <Input
                          id={`ceil-${c}`}
                          className="h-7 w-20 text-xs tabular-nums"
                          type="number"
                          min={0}
                          disabled={isReadOnly || !enabled}
                          value={edit.costCeilings[c]}
                          onChange={(e) =>
                            setEdit({
                              ...edit,
                              costCeilings: {
                                ...edit.costCeilings,
                                [c]: Math.max(0, Number(e.target.value || 0)),
                              },
                            })
                          }
                        />
                      </div>
                    </div>
                  );
                })}
                <div className="flex items-center gap-2 text-sm">
                  <Checkbox
                    id="ent-delegated"
                    checked={edit.delegated}
                    disabled={isReadOnly}
                    onCheckedChange={(v) => setEdit({ ...edit, delegated: Boolean(v) })}
                  />
                  <Label htmlFor="ent-delegated" className="cursor-pointer font-normal">
                    Delegate to tenant admin
                  </Label>
                </div>
              </SheetBody>
              <SheetFooter className="sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setEdit(null)}>
                  Close
                </Button>
                <Button size="sm" disabled={isReadOnly} onClick={() => handleSave(edit)}>
                  Save entitlements
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* ── Overage approval via SensitiveActionDialog ────────── */}
      <SensitiveActionDialog
        open={Boolean(approveTarget)}
        onOpenChange={(open) => {
          if (!open) setApproveTarget(null);
        }}
        actionKey="entitlement.approve"
        title={
          approveTarget
            ? `Approve channel overage for ${approveTarget.name}`
            : "Approve channel overage"
        }
        consequence="Clears the active anomaly flag and allows continued sends up to the configured monthly cost ceiling."
        blastRadius={
          approveTarget
            ? [
                `Anomaly: ${approveTarget.anomaly || "Quota/cost overage"}`,
                `Email cost ceiling: $${approveTarget.costCeilings.email.toLocaleString()}`,
                "Approval is recorded in the platform audit trail.",
              ]
            : []
        }
        tenantId={approveTarget?.tenantId}
        twoOperator
        requireReason
        approvalPayload={approveTarget ? { tenantId: approveTarget.tenantId } : undefined}
        beforeState={
          approveTarget
            ? { approval: approveTarget.approval ?? "none", anomaly: approveTarget.anomaly ?? "" }
            : undefined
        }
        afterState={approveTarget ? { approval: "approved", anomaly: "" } : undefined}
        onExecute={(reason) => {
          if (!approveTarget) return;
          approveChannelOverage(approveTarget.tenantId, actor, reason);
          toast({
            title: "Overage approved",
            description: `Channel quota & cost overage cleared for ${approveTarget.name}.`,
          });
          setApproveTarget(null);
        }}
      />
    </Page>
  );
}
