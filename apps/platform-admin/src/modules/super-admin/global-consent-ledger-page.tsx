"use client";
/**
 * Global Consent & Suppression Ledger.
 *
 * Cross-tenant suppression registry with two-level receipt drill-down,
 * live enforcement rule toggles, manual DPO suppression intake, and
 * deterministic ESP-importable CSV export.
 */
import { useMemo, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DrawerCopyButton } from "@/components/platform/drawer-parts";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { useTenants } from "@/lib/platform/tenant-store";
import { recordAudit } from "@/lib/platform/console-store";
import { cn } from "@/lib/utils";
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Download,
  FileText,
  Globe,
  Lock,
  Plus,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { downloadText } from "./bundle-utils";
import {
  addManualSuppression,
  clearSuppression,
  exportSuppression,
  isGlobalEnforcementOn,
  listEnforcementRules,
  listLedger,
  setGlobalEnforcement,
  toggleEnforcementRule,
  useLedgerVersion,
  type GState,
  type LedgerRow,
  type TenantReceipt,
} from "./global-consent-ledger-store";

const KIND_LABEL: Record<TenantReceipt["kind"], string> = {
  "consent-receipt": "consent receipt",
  "optout-receipt": "opt-out receipt",
  "complaint-event": "complaint event",
  "bounce-event": "bounce event",
  "spamtrap-event": "trap/rule hit",
};

export function GlobalConsentLedgerPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.security.manage", "platform.config.manage"], user);

  useLedgerVersion();
  const rows = listLedger();
  const rules = listEnforcementRules();
  const enforce = isGlobalEnforcementOn();
  const tenants = useTenants().filter((t) => t.id !== "platform");

  const [detail, setDetail] = useState<LedgerRow | null>(null);
  const [openRcpt, setOpenRcpt] = useState<TenantReceipt | null>(null);
  const [q, setQ] = useState("");
  const [stateFilter, setStateFilter] = useState<string>("all");
  const [tenantFilter, setTenantFilter] = useState<string>("all");

  // Sensitive action dialogs
  const [disableEnforceOpen, setDisableEnforceOpen] = useState(false);
  const [pendingClearRow, setPendingClearRow] = useState<LedgerRow | null>(null);

  // Manual suppression dialog
  const [manualOpen, setManualOpen] = useState(false);
  const [manualIdentity, setManualIdentity] = useState("");
  const [manualState, setManualState] = useState<GState>("suppressed");
  const [manualTenant, setManualTenant] = useState("");
  const [manualChannel, setManualChannel] = useState("email");
  const [manualReason, setManualReason] = useState("");

  const resetManualForm = () => {
    setManualIdentity("");
    setManualState("suppressed");
    setManualTenant("");
    setManualChannel("email");
    setManualReason("");
  };

  const tenantNames = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      for (const t of r.tenants) set.add(t);
    }
    return Array.from(set).sort();
  }, [rows]);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (stateFilter !== "all" && r.state !== stateFilter) return false;
      if (tenantFilter !== "all" && !r.tenants.includes(tenantFilter)) return false;
      if (!query) return true;
      return (
        r.identity.toLowerCase().includes(query) ||
        r.tenants.some((t) => t.toLowerCase().includes(query)) ||
        r.receipts.some((rc) => rc.summary.toLowerCase().includes(query))
      );
    });
  }, [rows, q, stateFilter, tenantFilter]);

  const suppressedCount = rows.filter((r) => r.state !== "clear").length;
  const evidenceTotal = rows.reduce((s, r) => s + r.receipts.length, 0);

  function tryAddBlocked(identity: string) {
    if (enforce) {
      recordAudit({
        action: "suppression.block_readd",
        target: identity,
        actor: user.name,
        detail: "Global enforcement ON: blocked re-add across tenants.",
        severity: "warning",
      });
      toast({
        title: "Re-add blocked",
        description: "Identity is globally suppressed across tenants; attempt logged.",
        variant: "destructive",
      });
    } else {
      recordAudit({
        action: "suppression.readd_allowed_warning",
        target: identity,
        actor: user.name,
        detail: "Global enforcement OFF: cross-tenant re-add would be permitted.",
        severity: "warning",
      });
      toast({
        title: "Enforcement is OFF — re-add allowed",
        description:
          "Global suppression is disabled; this identity could be re-added on another tenant.",
      });
    }
  }

  function handleEnforcementSwitch(checked: boolean) {
    if (!canManage) return;
    if (checked) {
      setGlobalEnforcement(true);
      recordAudit({
        action: "suppression.enforcement.on",
        target: "global",
        actor: user.name,
        detail: "Global cross-tenant suppression enforcement enabled.",
        severity: "info",
      });
      toast({
        title: "Global enforcement enabled",
        description: "Suppressed identities are now blocked across every tenant.",
      });
    } else {
      setDisableEnforceOpen(true);
    }
  }

  function handleAddManualSuppression() {
    if (!canManage) return;
    const identity = manualIdentity.trim();
    if (!identity) {
      toast({
        title: "Missing identity",
        description: "Enter a hashed or masked identity (email/phone).",
        variant: "destructive",
      });
      return;
    }
    const tenantName = manualTenant || tenants[0]?.name || "Alpha Capital";
    const row = addManualSuppression(
      {
        identity,
        state: manualState,
        tenantName,
        channel: manualChannel,
        reason: manualReason.trim() || `Manual DPO ${manualState} entry`,
      },
      user.name,
    );
    toast({
      title: "Suppression recorded",
      description: `${row.identity} marked ${row.state.replace("_", " ")} on ${tenantName}.`,
    });
    setManualOpen(false);
    resetManualForm();
  }

  const cols: Column<LedgerRow>[] = [
    {
      key: "id",
      header: "Identity (hashed)",
      cell: (r) => (
        <button
          type="button"
          className="text-start font-mono text-xs text-primary hover:underline"
          onClick={() => {
            setOpenRcpt(null);
            setDetail(r);
          }}
        >
          {r.identity}
        </button>
      ),
      sortValue: (r) => r.identity,
    },
    {
      key: "state",
      header: "Global State",
      cell: (r) => (
        <StatusBadge tone={r.state === "clear" ? "success" : "danger"}>
          {r.state.replace("_", " ")}
        </StatusBadge>
      ),
      sortValue: (r) => r.state,
    },
    {
      key: "tenants",
      header: "Tenants",
      cell: (r) => <span className="text-xs">{r.tenants.join(", ")}</span>,
      sortValue: (r) => r.tenants.join(", "),
    },
    {
      key: "evidence",
      header: "Evidence",
      numeric: true,
      cell: (r) => <span className="font-mono text-xs tabular-nums">{r.receipts.length}</span>,
      sortValue: (r) => r.receipts.length,
    },
    {
      key: "latest",
      header: "Latest",
      cell: (r) => <span className="font-mono text-xs tabular-nums">{r.latest}</span>,
      sortValue: (r) => r.latest,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (r) => (
        <div className="flex flex-wrap items-center justify-end gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[11px]"
            onClick={() => tryAddBlocked(r.identity)}
          >
            Test re-add
          </Button>
          {canManage && r.state !== "clear" ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[11px]"
              onClick={() => setPendingClearRow(r)}
            >
              Clear
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const handleExportCsv = () => {
    const res = exportSuppression(filtered, user.name);
    if (!res.ok) {
      toast({
        title: "Nothing to export",
        description: "No suppression rows match the active filters.",
        variant: "destructive",
      });
      return;
    }
    downloadText(res.content, res.filename, res.mime);
    toast({
      title: `Exported ${res.count} identity(ies)`,
      description: `${res.filename} downloaded with evidence references.`,
    });
  };

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  enforce
                    ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                    : "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    enforce
                      ? "bg-emerald-600 dark:bg-emerald-400"
                      : "bg-amber-600 dark:bg-amber-400",
                  )}
                />
                {enforce ? "Global enforcement active" : "Global enforcement paused"}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Global Consent &amp; Suppression Ledger
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Cross-tenant suppression registry for deliverability safety and regulator queries. Drill into every row for contributing-tenant consent receipts and carrier events.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate("dsar-legal-hold")}
              className="h-8 gap-1 px-2.5 text-xs whitespace-nowrap"
            >
              <Shield className="h-3.5 w-3.5" />
              DSAR Queue
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate("cross-tenant-archive")}
              className="h-8 gap-1 px-2.5 text-xs whitespace-nowrap"
            >
              <Archive className="h-3.5 w-3.5" />
              Archive
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={filtered.length === 0}
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export ESP CSV
            </Button>
            {canManage ? (
              <Button
                size="sm"
                onClick={() => setManualOpen(true)}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Suppression
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Consent ledger metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Suppressed / Bounced</span>
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {suppressedCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Of {rows.length} indexed identit{rows.length === 1 ? "y" : "ies"}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Contributing Tenants</span>
              <Globe className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {tenantNames.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Active suppression contributors
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Global Enforcement</span>
              <Shield
                className={cn(
                  "h-4 w-4 shrink-0",
                  enforce
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-amber-600 dark:text-amber-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {enforce ? "ON" : "OFF"}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {enforce ? "Cross-tenant blocking enforced" : "Per-tenant fallback only"}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Evidence Links</span>
              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {evidenceTotal}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Signed receipts &amp; FBL events
            </p>
          </div>
        </section>

        {/* Global Enforcement Toggle Card */}
        <Card className="min-w-0">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <div className="min-w-0">
              <p className="font-semibold">Global vs per-tenant suppression</p>
              <p className="text-xs text-muted-foreground">
                When ON, an address suppressed on tenant A cannot be re-added as sendable on tenant B (all attempts audited).
              </p>
            </div>
            <Switch
              checked={enforce}
              disabled={!canManage}
              aria-label="Toggle global suppression enforcement"
              onCheckedChange={handleEnforcementSwitch}
            />
          </CardContent>
        </Card>

        {/* Main Split Grid */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-3">
            {/* Search & Filters */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search identity, tenant, or evidence summary…"
                  className="ps-8"
                  aria-label="Search suppression ledger"
                />
              </div>
              <Select value={stateFilter} onValueChange={setStateFilter}>
                <SelectTrigger className="h-9 w-[145px] text-xs" aria-label="Filter by state">
                  <SelectValue placeholder="All states" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All states</SelectItem>
                  <SelectItem value="suppressed">Suppressed</SelectItem>
                  <SelectItem value="bounced">Bounced</SelectItem>
                  <SelectItem value="complained">Complained</SelectItem>
                  <SelectItem value="opted_out">Opted out</SelectItem>
                  <SelectItem value="clear">Clear</SelectItem>
                </SelectContent>
              </Select>
              <Select value={tenantFilter} onValueChange={setTenantFilter}>
                <SelectTrigger className="h-9 w-[160px] text-xs" aria-label="Filter by tenant">
                  <SelectValue placeholder="All tenants" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All tenants</SelectItem>
                  {tenantNames.map((name) => (
                    <SelectItem key={name} value={name}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {(q || stateFilter !== "all" || tenantFilter !== "all") ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9 text-xs"
                  onClick={() => {
                    setQ("");
                    setStateFilter("all");
                    setTenantFilter("all");
                  }}
                >
                  Reset
                </Button>
              ) : null}
            </div>

            <Card className="min-w-0">
              <CardContent className="overflow-x-auto p-0">
                <DataTable
                  columns={cols}
                  data={filtered}
                  rowKey={(r) => r.id}
                  pageSize={8}
                  emptyTitle="No matching suppression records"
                  emptyDescription="Try clearing the search query or state filter."
                />
              </CardContent>
            </Card>
          </div>

          {/* Enforcement Rules Sidebar Card */}
          <Card className="min-w-0 h-fit">
            <CardContent className="space-y-2.5 p-4 text-xs">
              <p className="font-semibold text-sm">Enforcement Rules</p>
              {rules.map((r) => (
                <div key={r.id} className="space-y-1.5 rounded-md border p-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium leading-tight">{r.label}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{r.description}</p>
                    </div>
                    <Switch
                      checked={r.enabled}
                      disabled={!canManage}
                      aria-label={`${r.enabled ? "Disable" : "Enable"} rule ${r.label}`}
                      onCheckedChange={() => {
                        const updated = toggleEnforcementRule(r.id, user.name);
                        if (updated) {
                          toast({
                            title: updated.enabled ? "Rule enabled" : "Rule disabled",
                            description: `${updated.label} ${updated.enabled ? "activated" : "paused"}.`,
                          });
                        }
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span className="font-mono tabular-nums">{r.hits} hits</span>
                    <Badge variant="outline" className="text-[9px]">
                      {r.enabled ? "active" : "paused"}
                    </Badge>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </PageContent>

      {/* Two-level Evidence Drill-Down Sheet */}
      <Sheet
        open={Boolean(detail)}
        onOpenChange={(o) => {
          if (!o) {
            setDetail(null);
            setOpenRcpt(null);
          }
        }}
      >
        <SheetContent size="xl">
          <SheetHeader>
            <div className="flex flex-wrap items-center gap-2">
              <SheetTitle className="font-mono text-base">{detail?.identity}</SheetTitle>
              {detail ? (
                <DrawerCopyButton
                  value={detail.identity}
                  label="Copy"
                  toastTitle="Identity copied"
                  variant="ghost"
                  className="h-6 px-1.5 text-[10px]"
                />
              ) : null}
            </div>
            <SheetDescription>
              Every ledger row traces to contributing-tenant receipts or delivery events.
            </SheetDescription>
          </SheetHeader>
          {detail ? (
            <SheetBody className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={detail.state === "clear" ? "success" : "danger"}>
                  {detail.state.replace("_", " ")}
                </StatusBadge>
                <span className="text-muted-foreground">{detail.tenants.join(" · ")}</span>
                <span className="inline-flex items-center gap-1 font-mono text-muted-foreground tabular-nums">
                  <span>{detail.first}</span>
                  <ArrowRight className="h-3 w-3 rtl:rotate-180" aria-hidden />
                  <span>{detail.latest}</span>
                </span>
              </div>

              {!openRcpt ? (
                <>
                  <p className="font-semibold">
                    Contributing evidence ({detail.receipts.length}) — select to inspect
                  </p>
                  <div className="space-y-1.5">
                    {detail.receipts.map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        className="flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-start hover:bg-muted"
                        onClick={() => setOpenRcpt(e)}
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{e.summary}</span>
                          <span className="block text-[10px] text-muted-foreground">
                            {e.tenant} · {KIND_LABEL[e.kind]} · {e.id}
                          </span>
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-muted-foreground tabular-nums">
                          {new Date(e.at).toLocaleDateString()}
                        </span>
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    ESP CSV exports include these references so provider imports and regulator reviews match the same artifact.
                  </p>
                </>
              ) : (
                <ReceiptDetail receipt={openRcpt} onBack={() => setOpenRcpt(null)} />
              )}
            </SheetBody>
          ) : null}
          <SheetFooter className="sm:justify-between">
            {openRcpt ? (
              <Button variant="outline" size="sm" onClick={() => setOpenRcpt(null)}>
                Back to Receipts
              </Button>
            ) : (
              <span className="text-[11px] tabular-nums text-muted-foreground">
                {detail ? `${detail.receipts.length} contributing receipt(s)` : ""}
              </span>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setDetail(null);
                setOpenRcpt(null);
              }}
            >
              Close
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* Add Manual Suppression Dialog */}
      <Dialog
        open={manualOpen}
        onOpenChange={(open) => {
          setManualOpen(open);
          if (!open) resetManualForm();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Manual Suppression</DialogTitle>
            <DialogDescription>
              Log a DPO-initiated suppression entry immediately into the cross-tenant ledger.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="sup-id">Hashed / Masked Identity</Label>
              <Input
                id="sup-id"
                value={manualIdentity}
                onChange={(e) => setManualIdentity(e.target.value)}
                placeholder="h:7e1a…@domain.com"
                className="font-mono text-xs"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>State</Label>
                <Select value={manualState} onValueChange={(v) => setManualState(v as GState)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="suppressed">Suppressed</SelectItem>
                    <SelectItem value="bounced">Bounced</SelectItem>
                    <SelectItem value="complained">Complained</SelectItem>
                    <SelectItem value="opted_out">Opted out</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Channel</Label>
                <Select value={manualChannel} onValueChange={setManualChannel}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="email">Email</SelectItem>
                    <SelectItem value="sms">SMS</SelectItem>
                    <SelectItem value="whatsapp">WhatsApp</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Originating Tenant</Label>
              <Select
                value={manualTenant || tenants[0]?.name || "Alpha Capital"}
                onValueChange={setManualTenant}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {tenants.map((t) => (
                    <SelectItem key={t.id} value={t.name}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="sup-reason">Reason</Label>
              <Input
                id="sup-reason"
                value={manualReason}
                onChange={(e) => setManualReason(e.target.value)}
                placeholder="Direct regulator / DPO complaint request"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setManualOpen(false);
                resetManualForm();
              }}
            >
              Cancel
            </Button>
            <Button onClick={handleAddManualSuppression} disabled={!canManage}>
              Add Suppression
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Sensitive Action Guard: Disable Global Enforcement */}
      <SensitiveActionDialog
        open={disableEnforceOpen}
        onOpenChange={setDisableEnforceOpen}
        actionKey="suppression.enforcement.off"
        title="Disable global cross-tenant suppression enforcement"
        consequence="Suppressed, bounced, or opted-out addresses from one tenant will no longer be automatically blocked from re-entry on another tenant."
        confirmPhrase="DISABLE"
        requireReason
        onExecute={(reason) => {
          setGlobalEnforcement(false);
          recordAudit({
            action: "suppression.enforcement.off",
            target: "global",
            actor: user.name,
            detail: `Global enforcement disabled. Reason: ${reason}`,
            severity: "critical",
          });
          toast({
            title: "Global enforcement paused",
            description: "Cross-tenant suppression blocking is now OFF (audited).",
            variant: "destructive",
          });
          setDisableEnforceOpen(false);
        }}
      />

      {/* Sensitive Action Guard: Clear Suppression */}
      <SensitiveActionDialog
        open={pendingClearRow !== null}
        onOpenChange={(open) => {
          if (!open) setPendingClearRow(null);
        }}
        actionKey="suppression.cleared"
        title={pendingClearRow ? `Clear suppression for ${pendingClearRow.identity}` : "Clear suppression"}
        consequence="This identity will be marked clear and eligible for future outbound messages."
        requireReason
        onExecute={(reason) => {
          if (!pendingClearRow) return;
          clearSuppression(pendingClearRow.id, user.name, reason);
          toast({
            title: "Suppression cleared",
            description: `${pendingClearRow.identity} marked clear (audited).`,
          });
          setPendingClearRow(null);
        }}
      />
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* Receipt drill-down                                                 */
/* ------------------------------------------------------------------ */

function ReceiptDetail({ receipt, onBack }: { receipt: TenantReceipt; onBack: () => void }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Button size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs" onClick={onBack}>
          <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
          All evidence
        </Button>
        <Badge variant="outline" className="text-[10px]">
          {KIND_LABEL[receipt.kind]}
        </Badge>
      </div>
      <Card>
        <CardContent className="space-y-1.5 p-3 text-xs">
          <p className="font-semibold">{receipt.summary}</p>
          <p className="text-muted-foreground">
            Tenant <strong>{receipt.tenant}</strong> · receipt <code>{receipt.id}</code>
          </p>
          <p className="text-muted-foreground tabular-nums">
            Captured {new Date(receipt.at).toLocaleString()}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-1.5 p-3 text-xs">
          <p className="mb-1 flex items-center gap-1 font-semibold uppercase text-muted-foreground">
            <FileText className="h-3 w-3" /> Evidence fields
          </p>
          {receipt.wording ? (
            <p>
              <span className="text-muted-foreground">Wording shown to user:</span> “{receipt.wording}”
            </p>
          ) : null}
          {receipt.source ? (
            <p>
              <span className="text-muted-foreground">Source:</span> {receipt.source}
            </p>
          ) : null}
          {receipt.channel ? (
            <p>
              <span className="text-muted-foreground">Channel:</span> {receipt.channel}
            </p>
          ) : null}
          {receipt.policyVersion ? (
            <p>
              <span className="text-muted-foreground">Policy version:</span> {receipt.policyVersion}
            </p>
          ) : null}
          {receipt.providerRef ? (
            <p>
              <span className="text-muted-foreground">Provider ref:</span>{" "}
              <code>{receipt.providerRef}</code>
            </p>
          ) : null}
          {receipt.ip ? (
            <p>
              <span className="text-muted-foreground">Capture IP:</span> {receipt.ip}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <p className="text-[10px] text-muted-foreground">
        Reference format: <code>tenant:receipt-id</code> — matching the ESP suppression CSV so provider imports reconcile directly to this receipt.
      </p>
    </div>
  );
}
