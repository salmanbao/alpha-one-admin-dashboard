"use client";

/**
 * Approval Center — Two-operator (Maker-Checker) governance queue.
 *
 * Separates pending requests into "Ready for My Decision" vs "Awaiting a Peer",
 * supports live search, domain & history filtering, structured Before/After
 * diff previews, justified peer rejections, clean initiator withdrawal, and
 * SOC2-ready CSV audit exports.
 */

import { useState, useEffect, useMemo } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary, EmptyState } from "@/components/platform/guards";
import { Page, PageContent } from "@/components/platform/page";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@pfaas/ui";
import {
  ApprovalRequestCard,
  useApprovalRequests,
} from "@/components/platform/approval-flow";
import { MakerCheckerDiffViewer } from "@/components/platform/maker-checker-diff-viewer";
import { TwoFactorDialog } from "@/components/platform/two-factor-dialog";
import {
  initiateApproval,
  recordAudit,
  type ApprovalRequest,
} from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { classifyApprovalForOperator } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Plus,
  Search,
  Sparkles,
  X,
} from "lucide-react";

interface ActionPreset {
  id: string;
  actionKey: string;
  tenantScoped: boolean;
  actionLabel: string;
  blastRadius: string[];
  detail: string;
  beforeState?: Record<string, unknown>;
  afterState?: Record<string, unknown>;
}

const ACTION_PRESETS: ActionPreset[] = [
  {
    id: "tenant.terminate",
    actionKey: "tenant.terminate",
    tenantScoped: true,
    actionLabel: "Terminate tenant {TENANT}",
    blastRadius: [
      "All active traders permanently lose console & terminal access",
      "Funded accounts are closed out at market; payout queue freezes",
      "Data export window: 72 hours, then purged per retention policy",
    ],
    detail: "Runbook TEN-09 · abuse investigation AB-131",
    beforeState: {
      status: "active",
      tradingEnabled: true,
      payoutQueue: "open",
      dataRetention: "active",
    },
    afterState: {
      status: "terminated",
      tradingEnabled: false,
      payoutQueue: "frozen",
      dataRetention: "purge_in_72h",
    },
  },
  {
    id: "tenant.contract_override",
    actionKey: "tenant.contract_override",
    tenantScoped: true,
    actionLabel: "Override profit-split & MSA terms — {TENANT}",
    blastRadius: [
      "Funded profit-split ceiling adjusts from 80% to 90%",
      "Monthly MSA override applies starting next billing cycle",
      "API daily quota increases from 250,000 to 500,000 calls/day",
    ],
    detail: "Enterprise renewal MSA-2026 · finance & legal sign-off",
    beforeState: {
      plan: "growth",
      profitSplitCapPct: 80,
      monthlyPriceOverrideUsd: 10000,
      apiCallsPerDay: 250000,
    },
    afterState: {
      plan: "enterprise",
      profitSplitCapPct: 90,
      monthlyPriceOverrideUsd: 8500,
      apiCallsPerDay: 500000,
    },
  },
  {
    id: "control.platform_halt",
    actionKey: "control.platform_halt",
    tenantScoped: false,
    actionLabel: "Platform halt (all tenants)",
    blastRadius: [
      "All trading halts across every tenant",
      "Payouts, evaluations, and API access stop",
      "Estimated blast radius: $1.4M monthly volume",
    ],
    detail: "Incident ladder rung 3 · OPS-11",
    beforeState: {
      platformHalt: false,
      orderRouting: "active",
      payoutsEngine: "active",
    },
    afterState: {
      platformHalt: true,
      orderRouting: "halted",
      payoutsEngine: "paused",
    },
  },
  {
    id: "control.flag_kill_switches",
    actionKey: "control.flag_kill_switches",
    tenantScoped: false,
    actionLabel: "Kill-switch: disable auto_payout flag fleet-wide",
    blastRadius: [
      "Payout automation halts for all tenants",
      "Manual payouts remain available with dual sign-off",
    ],
    detail: "Flag rollback of v1.8.2",
    beforeState: {
      featureFlag: "auto_payout",
      enabled: true,
      rolloutPct: 100,
    },
    afterState: {
      featureFlag: "auto_payout",
      enabled: false,
      rolloutPct: 0,
    },
  },
  {
    id: "vault.master_rotate",
    actionKey: "vault.master_rotate",
    tenantScoped: false,
    actionLabel: "Rotate Master Pooled Vault Key (Stripe / Riseworks)",
    blastRadius: [
      "Dual-key 24h grace period keeps in-flight webhooks valid",
      "Dry-run handshake runs before primary key swap",
      "Dependent prop firms inherit rotated key automatically",
    ],
    detail: "SOC2 scheduled 90-day rotation · SEC-04",
    beforeState: {
      provider: "stripe",
      keyFingerprint: "pk_pool_••••1A2B",
      graceWindowHours: 0,
      rotationStatus: "due",
    },
    afterState: {
      provider: "stripe",
      keyFingerprint: "pk_pool_••••9F4C",
      graceWindowHours: 24,
      rotationStatus: "rotated",
    },
  },
  {
    id: "headless_api.unlock_crm_endpoint",
    actionKey: "headless_api.unlock_crm_endpoint",
    tenantScoped: true,
    actionLabel: "Unlock restricted CRM endpoint — {TENANT}",
    blastRadius: [
      "Unlocks provider-hosted CRM Back-Office endpoint (/v2/crm/accounts/provision) for production calls",
      "Requires signed CRM Addendum, pinned mTLS client cert, HMAC-SHA256 signing, and IP CIDR allowlist",
      "Two-operator approval required — audited in compliance ledger",
    ],
    detail: "Headless & CRM API Governance · Zero-Trust Exception",
    beforeState: {
      endpoint: "POST /v2/crm/accounts/provision",
      access: "blocked",
      requireDualApprovalHeader: false,
    },
    afterState: {
      endpoint: "POST /v2/crm/accounts/provision",
      access: "production_allowed",
      requireDualApprovalHeader: true,
    },
  },
  {
    id: "custom",
    actionKey: "control.custom_escalation",
    tenantScoped: false,
    actionLabel: "",
    blastRadius: [],
    detail: "",
  },
];

type ApprovalTab = "all_pending" | "ready_for_me" | "awaiting_peer" | "history";
type DomainFilter = "all" | "tenants" | "controls" | "contracts" | "vault" | "api";
type HistoryStatusFilter = "all" | "executed" | "rejected" | "expired";

function classifyDomain(req: ApprovalRequest): Exclude<DomainFilter, "all"> {
  const key = req.actionKey.toLowerCase();
  if (key.startsWith("headless_api.") || key.startsWith("apikey.") || key.startsWith("webhook.") || key.startsWith("rate_limit.")) {
    return "api";
  }
  if (key.includes("contract") || key.startsWith("deal.") || key.startsWith("billing.")) {
    return "contracts";
  }
  if (key.startsWith("vault.") || key.startsWith("provider.") || key.startsWith("integration.")) {
    return "vault";
  }
  if (key.startsWith("control.")) return "controls";
  return "tenants";
}

export function ApprovalCenterPage() {
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 320 }), []);
  const { user, router, navigate } = usePlatform();
  const tenants = useTenants().filter((t) => t.id !== "platform");
  const approvals = useApprovalRequests();

  const canInitiate =
    can("platform.approvals.decide", user) || can("platform.emergency.manage", user);

  const [activeTab, setActiveTab] = useState<ApprovalTab>("all_pending");
  const [searchQuery, setSearchQuery] = useState("");
  const [domainFilter, setDomainFilter] = useState<DomainFilter>("all");
  const [historyStatus, setHistoryStatus] = useState<HistoryStatusFilter>("all");
  const [policyOpen, setPolicyOpen] = useState(false);

  // Live 10s tick so "Expiring Under 2 min" stays accurate as timers decay
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 10_000);
    return () => window.clearInterval(id);
  }, []);

  // Initiate Two-Operator Approval Request dialog state
  const [newOpen, setNewOpen] = useState(false);
  const [otpOpen, setOtpOpen] = useState(false);
  const [presetId, setPresetId] = useState<string>(ACTION_PRESETS[0].id);
  const [selectedTenantId, setSelectedTenantId] = useState<string>(
    tenants[0]?.id ?? "platform",
  );
  const [actionKey, setActionKey] = useState<string>(ACTION_PRESETS[0].actionKey);
  const [actionLabel, setActionLabel] = useState<string>("");
  const [blastRadiusText, setBlastRadiusText] = useState<string>("");
  const [detail, setDetail] = useState<string>("");

  const deepLinkRequestId =
    router.params.request ??
    (typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("request")
      : null);

  // Deep-link auto-switches tab if the targeted request is closed/history
  useEffect(() => {
    if (!deepLinkRequestId) return;
    const req = approvals.find((a) => a.id === deepLinkRequestId);
    if (!req) return;
    if (req.status !== "pending_approval") {
      setActiveTab("history");
    } else if (classifyApprovalForOperator(req, user.id) === "awaiting_peer") {
      setActiveTab("awaiting_peer");
    }
    const timer = window.setTimeout(() => {
      const element = document.getElementById(`approval-${deepLinkRequestId}`);
      element?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [deepLinkRequestId, approvals, user.id]);

  const { pending, readyForMe, awaitingPeer, closed, expiringSoon, executedCount, rejectedCount, expiredCount } =
    useMemo(() => {
      const pendingList = approvals.filter((a) => a.status === "pending_approval");
      const closedList = approvals.filter((a) => a.status !== "pending_approval");
      const ready = pendingList.filter(
        (a) => classifyApprovalForOperator(a, user.id) === "ready_for_me",
      );
      const waiting = pendingList.filter(
        (a) => classifyApprovalForOperator(a, user.id) === "awaiting_peer",
      );
      const urgent = pendingList.filter((a) => a.expiresAt - nowTick < 2 * 60 * 1000);
      return {
        pending: pendingList,
        readyForMe: ready,
        awaitingPeer: waiting,
        closed: closedList,
        expiringSoon: urgent,
        executedCount: closedList.filter((a) => a.status === "executed" || a.status === "approved").length,
        rejectedCount: closedList.filter((a) => a.status === "rejected").length,
        expiredCount: closedList.filter((a) => a.status === "expired").length,
      };
    }, [approvals, user.id, nowTick]);

  const baseTabItems = useMemo(() => {
    switch (activeTab) {
      case "ready_for_me":
        return readyForMe;
      case "awaiting_peer":
        return awaitingPeer;
      case "history":
        return closed;
      case "all_pending":
      default:
        return pending;
    }
  }, [activeTab, readyForMe, awaitingPeer, closed, pending]);

  const displayedItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return baseTabItems.filter((req) => {
      if (domainFilter !== "all" && classifyDomain(req) !== domainFilter) return false;
      if (activeTab === "history" && historyStatus !== "all") {
        if (historyStatus === "executed") {
          if (req.status !== "executed" && req.status !== "approved") return false;
        } else if (req.status !== historyStatus) {
          return false;
        }
      }
      if (!q) return true;
      return [
        req.id,
        req.actionLabel,
        req.actionKey,
        req.initiator.name,
        req.approver?.name ?? "",
        req.detail ?? "",
        req.decisionReason ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [baseTabItems, searchQuery, domainFilter, activeTab, historyStatus]);

  const activePreset = ACTION_PRESETS.find((p) => p.id === presetId) ?? ACTION_PRESETS[0];
  const selectedTenantObj =
    selectedTenantId !== "platform"
      ? tenants.find((t) => t.id === selectedTenantId)
      : undefined;

  const previewBeforeState = useMemo(() => {
    if (!activePreset.beforeState) return undefined;
    return selectedTenantObj && activePreset.tenantScoped
      ? { tenant: selectedTenantObj.name, ...activePreset.beforeState }
      : activePreset.beforeState;
  }, [activePreset, selectedTenantObj]);

  const previewAfterState = useMemo(() => {
    if (!activePreset.afterState) return undefined;
    return selectedTenantObj && activePreset.tenantScoped
      ? { tenant: selectedTenantObj.name, ...activePreset.afterState }
      : activePreset.afterState;
  }, [activePreset, selectedTenantObj]);

  const applyPreset = (id: string, tenantOverrideId?: string) => {
    setPresetId(id);
    const preset = ACTION_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    const tid = tenantOverrideId ?? selectedTenantId;
    const tName =
      tid !== "platform"
        ? tenants.find((t) => t.id === tid)?.name ?? "Target Tenant"
        : "All Tenants";
    setActionKey(preset.actionKey);
    setActionLabel(
      preset.actionLabel.includes("{TENANT}")
        ? preset.actionLabel.replace("{TENANT}", tName)
        : preset.actionLabel,
    );
    setBlastRadiusText(preset.blastRadius.join("\n"));
    setDetail(preset.detail);
  };

  const handleTenantChange = (nextTid: string) => {
    setSelectedTenantId(nextTid);
    if (activePreset.tenantScoped) {
      applyPreset(presetId, nextTid);
    }
  };

  const openNewApprovalDialog = () => {
    const defaultTid = tenants[0]?.id ?? "platform";
    setSelectedTenantId(defaultTid);
    applyPreset(ACTION_PRESETS[0].id, defaultTid);
    setNewOpen(true);
  };

  const handleExportCsv = () => {
    exportToCsv(
      approvals,
      [
        { key: "id", header: "Request ID", value: (r) => r.id },
        { key: "actionKey", header: "Action Key", value: (r) => r.actionKey },
        { key: "actionLabel", header: "Action Label", value: (r) => r.actionLabel },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "initiator", header: "Initiator", value: (r) => r.initiator.name },
        { key: "approver", header: "Approver", value: (r) => r.approver?.name ?? "" },
        { key: "decisionReason", header: "Decision Reason", value: (r) => r.decisionReason ?? "" },
        {
          key: "createdAt",
          header: "Created At",
          value: (r) => new Date(r.createdAt).toISOString(),
        },
        {
          key: "decidedAt",
          header: "Decided At",
          value: (r) => (r.decidedAt ? new Date(r.decidedAt).toISOString() : ""),
        },
      ],
      `pfaas-approvals-audit-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "approvals.csv_exported",
      target: "approval-center",
      severity: "info",
      detail: `Exported ${approvals.length} dual-control approval record(s) to CSV.`,
    });
    toast({
      title: "Approvals exported",
      description: `Downloaded ${approvals.length} approval records for audit review.`,
    });
  };

  const handleSubmitApproval = () => {
    const trimmedLabel = actionLabel.trim();
    const trimmedKey = actionKey.trim();
    const blastLines = blastRadiusText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    if (!trimmedLabel || !trimmedKey) {
      toast({
        title: "Action details required",
        description: "Provide an action key and target description.",
        variant: "destructive",
      });
      return;
    }
    if (blastLines.length === 0) {
      toast({
        title: "Expected impact required",
        description: "List at least one expected impact item.",
        variant: "destructive",
      });
      return;
    }

    setNewOpen(false);
    setOtpOpen(true);
  };

  const executeInitiatedApproval = (code: string) => {
    if (code === "000000") throw new Error("Invalid code. Please try again.");
    const trimmedLabel = actionLabel.trim();
    const trimmedKey = actionKey.trim();
    const blastLines = blastRadiusText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    const request = initiateApproval({
      actionKey: trimmedKey,
      actionLabel: trimmedLabel,
      blastRadius: blastLines,
      detail: detail.trim() || "Operator-initiated dual-control escalation",
      tenantId: activePreset.tenantScoped && selectedTenantObj ? selectedTenantObj.id : undefined,
      initiator: { id: user.id, name: user.name },
      origin: "production",
      beforeState: previewBeforeState,
      afterState: previewAfterState,
    });

    toast({
      title: "Approval request submitted",
      description: `${request.actionLabel} is queued — another operator must verify with 2FA within 10 minutes.`,
    });
    setActiveTab("awaiting_peer");
    setDomainFilter("all");
    setSearchQuery("");
  };

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    domainFilter !== "all" ||
    (activeTab === "history" && historyStatus !== "all");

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
                  readyForMe.length > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : awaitingPeer.length > 0
                      ? "border-border bg-muted text-foreground"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    readyForMe.length > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : awaitingPeer.length > 0
                        ? "bg-foreground/60"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {readyForMe.length > 0
                  ? `${readyForMe.length} ready for your decision`
                  : awaitingPeer.length > 0
                    ? `${awaitingPeer.length} awaiting peer`
                    : "Queue clear"}
              </span>
              <span className="text-[11px] text-muted-foreground">
                Signed in as <span className="font-medium text-foreground">{user.name}</span>
              </span>
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Approval Center
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Dual-control review queue for high-impact actions requiring 2FA sign-off from a second operator.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setPolicyOpen((v) => !v)}
              className="h-8 gap-1 px-2.5 text-xs text-muted-foreground hover:text-foreground whitespace-nowrap"
            >
              How dual control works
              {policyOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            {canInitiate ? (
              <Button
                size="sm"
                onClick={openNewApprovalDialog}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                New Request
              </Button>
            ) : null}
          </div>
        </header>

        {/* Collapsible 3-step Maker-Checker policy strip */}
        {policyOpen ? (
          <div className="grid gap-3 rounded-xl border border-border/80 bg-sfc-low/50 p-4 text-xs sm:grid-cols-3">
            {[
              {
                step: "1",
                title: "Submit Request",
                desc: "Operator A proposes the change, target scope, expected impact, and Before/After diff.",
              },
              {
                step: "2",
                title: "Peer Reviews & Verifies 2FA",
                desc: "A different operator approves with 2FA or rejects with an audit justification within 10 minutes.",
              },
              {
                step: "3",
                title: "Executed & Logged",
                desc: "Approved changes execute immediately and write an immutable audit entry. Rejections safely reset pending controls.",
              },
            ].map((item) => (
              <div key={item.step} className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-card border border-border font-mono text-[11px] font-semibold text-foreground">
                  {item.step}
                </span>
                <div>
                  <p className="font-semibold text-foreground">{item.title}</p>
                  <p className="mt-0.5 text-muted-foreground">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading approvals…"
        >
          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Approval queue metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <button
              type="button"
              onClick={() => setActiveTab("ready_for_me")}
              className="group flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Ready for Your Review
                </span>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
                    readyForMe.length > 0
                      ? "bg-amber-500/12 text-amber-800 dark:text-amber-300"
                      : "bg-emerald-600/12 text-emerald-800 dark:text-emerald-300",
                  )}
                >
                  {readyForMe.length > 0 ? "Action needed" : "Clear"}
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                {readyForMe.length}
              </p>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
                <span>Peer-initiated requests you can decide</span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-60 transition-opacity group-hover:text-primary group-hover:opacity-100" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("awaiting_peer")}
              className="group flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Awaiting a Peer
                </span>
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground">
                  Dual-control hold
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                {awaitingPeer.length}
              </p>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
                <span>Self-approval structurally blocked</span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-60 transition-opacity group-hover:text-primary group-hover:opacity-100" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("all_pending")}
              className="group flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Expiring Under 2 min
                </span>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
                    expiringSoon.length > 0
                      ? "bg-rose-500/12 text-rose-700 dark:text-rose-300"
                      : "bg-emerald-600/12 text-emerald-800 dark:text-emerald-300",
                  )}
                >
                  {expiringSoon.length > 0 ? "Urgent" : "Nominal"}
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                {expiringSoon.length}
              </p>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
                <span>Live 10-minute review window</span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-60 transition-opacity group-hover:text-primary group-hover:opacity-100" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("history")}
              className="group flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Closed &amp; Audited
                </span>
                <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary tabular-nums">
                  {executedCount} executed
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                {closed.length}
              </p>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
                <span className="tabular-nums">
                  {rejectedCount} rejected · {expiredCount} expired
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-60 transition-opacity group-hover:text-primary group-hover:opacity-100" />
              </div>
            </button>
          </section>

          {/* ══ ZONE 3: Unified Filter Toolbar ══ */}
          <div className="space-y-3 rounded-xl border border-border/80 bg-card p-3.5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div
                role="tablist"
                aria-label="Approval queue tabs"
                className="flex flex-wrap items-center gap-1 rounded-lg border border-border/80 bg-muted/60 p-0.5 text-xs"
              >
                {(
                  [
                    { id: "all_pending", label: `All Pending (${pending.length})` },
                    { id: "ready_for_me", label: `Ready for Me (${readyForMe.length})` },
                    { id: "awaiting_peer", label: `Awaiting Peer (${awaitingPeer.length})` },
                    { id: "history", label: `History (${closed.length})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      "rounded-md px-3 py-1.5 whitespace-nowrap transition-colors tabular-nums",
                      activeTab === tab.id
                        ? "bg-card font-medium text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full lg:w-72">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search requests, operators, keys…"
                  aria-label="Search approval requests"
                  className="h-8 bg-background ps-8 pe-8 text-xs"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    aria-label="Clear approval search"
                    onClick={() => setSearchQuery("")}
                    className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="me-1 text-[11px] font-medium text-muted-foreground">Domain:</span>
                {(
                  [
                    { id: "all", label: "All Domains" },
                    { id: "tenants", label: "Tenants" },
                    { id: "controls", label: "Emergency Controls" },
                    { id: "contracts", label: "Contracts & Billing" },
                    { id: "vault", label: "Integrations & Vault" },
                    { id: "api", label: "API & Headless" },
                  ] as const
                ).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDomainFilter(d.id)}
                    className={cn(
                      "rounded-md border px-2 py-1 text-[11px] font-medium transition-colors",
                      domainFilter === d.id
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border/80 bg-muted/40 text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {d.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {activeTab === "history" ? (
                  <>
                    <span className="me-1 text-[11px] font-medium text-muted-foreground">
                      Status:
                    </span>
                    {(
                      [
                        { id: "all", label: "All" },
                        { id: "executed", label: "Executed" },
                        { id: "rejected", label: "Rejected" },
                        { id: "expired", label: "Expired" },
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setHistoryStatus(st.id)}
                        className={cn(
                          "rounded-md border px-2 py-1 text-[11px] font-medium transition-colors",
                          historyStatus === st.id
                            ? "border-foreground bg-foreground text-background"
                            : "border-border/80 bg-background text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {st.label}
                      </button>
                    ))}
                  </>
                ) : null}

                {hasActiveFilters ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                    onClick={() => {
                      setSearchQuery("");
                      setDomainFilter("all");
                      setHistoryStatus("all");
                    }}
                  >
                    Reset filters
                  </Button>
                ) : null}
              </div>
            </div>
          </div>

          {/* Peer-review note when user initiated items */}
          {awaitingPeer.length > 0 &&
          (activeTab === "awaiting_peer" || activeTab === "all_pending") ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 border-s-4 border-s-amber-600 bg-amber-500/[0.08] px-3.5 py-2.5 text-xs text-muted-foreground dark:border-s-amber-400">
              <Clock className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
              <span>
                You initiated{" "}
                <span className="font-medium text-foreground">
                  {awaitingPeer.length} pending request{awaitingPeer.length === 1 ? "" : "s"}
                </span>
                . Another Super Admin or Security Officer must approve to complete dual control, or you can withdraw your request below.
              </span>
            </div>
          ) : null}

          {/* ══ ZONE 4: Filtered Approval Cards ══ */}
          {displayedItems.length === 0 ? (
            <EmptyState
              title={
                hasActiveFilters
                  ? "No matching approval requests"
                  : activeTab === "ready_for_me"
                    ? "Nothing waiting on you"
                    : activeTab === "awaiting_peer"
                      ? "No requests awaiting a peer"
                      : activeTab === "history"
                        ? "No closed requests yet"
                        : "All clear"
              }
              description={
                hasActiveFilters
                  ? "Try clearing your search query or switching domain filters."
                  : activeTab === "ready_for_me"
                    ? awaitingPeer.length > 0
                      ? `You have ${awaitingPeer.length} request(s) you initiated that require another operator's approval.`
                      : "No pending requests from other operators need your decision right now."
                    : activeTab === "awaiting_peer"
                      ? "Requests you submit for peer verification will appear here until approved, withdrawn, or expired."
                      : activeTab === "history"
                        ? "Approved, rejected, withdrawn, and expired requests are archived here."
                        : "No pending dual-control requests. High-impact actions appear here whenever a second operator's review is required."
              }
              icon={CheckCircle2}
              hint={
                hasActiveFilters
                  ? undefined
                  : activeTab === "all_pending" && canInitiate
                    ? "Use “New Request” to submit a high-impact action for peer approval."
                    : undefined
              }
            />
          ) : (
            <div className="space-y-3.5">
              {displayedItems.map((req) => (
                <ApprovalRequestCard
                  key={req.id}
                  id={`approval-${req.id}`}
                  request={req}
                  highlighted={req.id === deepLinkRequestId}
                />
              ))}
            </div>
          )}

          {/* Initiate Two-Operator Approval Request Dialog */}
          <Dialog open={newOpen} onOpenChange={setNewOpen}>
            <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="font-serif">
                  New Two-Operator Approval Request
                </DialogTitle>
                <DialogDescription>
                  Another Super Admin or Security Officer must confirm this action with 2FA within 10 minutes.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Action preset</Label>
                    <Select value={presetId} onValueChange={(id) => applyPreset(id)}>
                      <SelectTrigger className="text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="tenant.terminate">
                          Tenant Termination (TEN-09)
                        </SelectItem>
                        <SelectItem value="tenant.contract_override">
                          Contract &amp; Profit-Split Override
                        </SelectItem>
                        <SelectItem value="control.platform_halt">
                          Global Platform Halt (OPS-11)
                        </SelectItem>
                        <SelectItem value="control.flag_kill_switches">
                          Fleet Feature Flag Kill-Switch
                        </SelectItem>
                        <SelectItem value="vault.master_rotate">
                          Master Pooled Vault Key Rotation (SEC-04)
                        </SelectItem>
                        <SelectItem value="headless_api.unlock_crm_endpoint">
                          Unlock Restricted CRM API Endpoint
                        </SelectItem>
                        <SelectItem value="custom">Custom Escalation Action</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Target scope</Label>
                    <Select
                      value={activePreset.tenantScoped ? selectedTenantId : "platform"}
                      onValueChange={handleTenantChange}
                      disabled={!activePreset.tenantScoped}
                    >
                      <SelectTrigger className="text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="platform">Platform-wide (All Tenants)</SelectItem>
                        {tenants.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="ap-key" className="text-xs">
                      Action key
                    </Label>
                    <Input
                      id="ap-key"
                      value={actionKey}
                      onChange={(e) => setActionKey(e.target.value)}
                      className="font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ap-label" className="text-xs">
                      Action &amp; target summary
                    </Label>
                    <Input
                      id="ap-label"
                      value={actionLabel}
                      onChange={(e) => setActionLabel(e.target.value)}
                      placeholder="Describe target tenant or system"
                      className="text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="ap-blast" className="text-xs">
                    Expected impact (one per line)
                  </Label>
                  <Textarea
                    id="ap-blast"
                    rows={3}
                    value={blastRadiusText}
                    onChange={(e) => setBlastRadiusText(e.target.value)}
                    placeholder="List exact user, funding, or uptime impacts…"
                    className="text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="ap-detail" className="text-xs">
                    Runbook / incident reference
                  </Label>
                  <Input
                    id="ap-detail"
                    value={detail}
                    onChange={(e) => setDetail(e.target.value)}
                    placeholder="e.g. Incident INC-418 · Runbook OPS-11"
                    className="text-xs"
                  />
                </div>

                {previewBeforeState || previewAfterState ? (
                  <MakerCheckerDiffViewer
                    beforeState={previewBeforeState}
                    afterState={previewAfterState}
                    title="Diff Preview (Attached to Request)"
                    compact
                  />
                ) : null}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setNewOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  onClick={handleSubmitApproval}
                  disabled={!actionLabel.trim() || !actionKey.trim()}
                >
                  Continue to 2FA
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <TwoFactorDialog
            open={otpOpen}
            onOpenChange={setOtpOpen}
            title="Confirm dual-control initiation"
            description={`Enter your 2FA code to queue "${actionLabel.trim() || actionKey.trim()}" for peer approval.`}
            submitLabel="Verify & submit request"
            onVerify={executeInitiatedApproval}
          />
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}
