"use client";

/**
 * Enterprise Deal Desk — B2B quote builder, >20% Maker-Checker approval
 * routing (wired end-to-end via ApprovalBridge), live GMV revenue simulator,
 * term-sheet export, and 1-click signed MSA → tenant provisioning.
 */

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Calculator,
  CheckCircle2,
  Copy,
  Download,
  FileSignature,
  Lock,
  Pencil,
  Plus,
  Rocket,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { ApprovalCountdown } from "@/components/platform/approval-flow";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import {
  recordAudit,
  useConsoleStore,
  type ApprovalRequest,
} from "@/lib/platform/console-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import type { TenantContext } from "@/lib/platform/types";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  advanceQuoteStatus,
  convertQuoteToTenant,
  createDealDeskQuote,
  submitDraftQuote,
  updateDealDeskQuote,
  useEnterpriseFleet,
  type EnterpriseQuote,
} from "@/lib/platform/enterprise-fleet-store";
import { evaluateDealDeskQuote } from "@/lib/platform/enterprise-fleet-logic";

const PLAN_DEFAULTS: Record<
  TenantContext["plan"],
  {
    listSetup: string;
    quotedSetup: string;
    listMonthly: string;
    quotedMonthly: string;
    bps: string;
    servers: string;
    kyc: string;
  }
> = {
  starter: {
    listSetup: "2500",
    quotedSetup: "2500",
    listMonthly: "1200",
    quotedMonthly: "1200",
    bps: "60",
    servers: "1",
    kyc: "2.25",
  },
  growth: {
    listSetup: "5000",
    quotedSetup: "4500",
    listMonthly: "2500",
    quotedMonthly: "2250",
    bps: "50",
    servers: "1",
    kyc: "2.10",
  },
  scale: {
    listSetup: "15000",
    quotedSetup: "12500",
    listMonthly: "7500",
    quotedMonthly: "6400",
    bps: "40",
    servers: "2",
    kyc: "1.95",
  },
  enterprise: {
    listSetup: "25000",
    quotedSetup: "20000",
    listMonthly: "12000",
    quotedMonthly: "10200",
    bps: "35",
    servers: "4",
    kyc: "1.85",
  },
};

function slugifyFirm(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

function computeTcv(q: Pick<EnterpriseQuote, "quotedSetupFeeUsd" | "quotedMonthlyFeeUsd" | "termMonths">): number {
  return Math.round(q.quotedSetupFeeUsd + q.quotedMonthlyFeeUsd * Math.max(1, q.termMonths));
}

function statusTone(status: EnterpriseQuote["msaStatus"]) {
  switch (status) {
    case "provisioned":
      return "success" as const;
    case "signed":
      return "info" as const;
    case "pending_approval":
      return "warning" as const;
    case "sent_for_esign":
      return "info" as const;
    default:
      return "muted" as const;
  }
}

export function DealDeskPage() {
  const { user, navigate } = usePlatform();
  const { quotes } = useEnterpriseFleet();
  const { approvals } = useConsoleStore();
  const tenants = useTenants();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canManageDealDesk =
    !isReadOnlyRole &&
    can(["platform.billing.*", "platform.tenants.manage", "platform.config.manage"], user);

  const operator = { id: user.id, name: user.name };

  // Filters
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | EnterpriseQuote["msaStatus"]>("all");
  const [planFilter, setPlanFilter] = useState<"all" | TenantContext["plan"]>("all");

  // Inspector & dialogs
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [simulatedGmv, setSimulatedGmv] = useState("2500000");
  const [provisionTarget, setProvisionTarget] = useState<EnterpriseQuote | null>(null);

  // Builder dialog (create OR edit/clone)
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingQuoteId, setEditingQuoteId] = useState<string | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [prospectName, setProspectName] = useState("");
  const [prospectSlug, setProspectSlug] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [plan, setPlan] = useState<TenantContext["plan"]>("enterprise");
  const [listSetupFeeUsd, setListSetupFeeUsd] = useState(PLAN_DEFAULTS.enterprise.listSetup);
  const [quotedSetupFeeUsd, setQuotedSetupFeeUsd] = useState(PLAN_DEFAULTS.enterprise.quotedSetup);
  const [listMonthlyFeeUsd, setListMonthlyFeeUsd] = useState(PLAN_DEFAULTS.enterprise.listMonthly);
  const [quotedMonthlyFeeUsd, setQuotedMonthlyFeeUsd] = useState(PLAN_DEFAULTS.enterprise.quotedMonthly);
  const [gmvRevShareBps, setGmvRevShareBps] = useState(PLAN_DEFAULTS.enterprise.bps);
  const [includedServers, setIncludedServers] = useState(PLAN_DEFAULTS.enterprise.servers);
  const [kycPassThroughUsd, setKycPassThroughUsd] = useState(PLAN_DEFAULTS.enterprise.kyc);
  const [termMonths, setTermMonths] = useState("24");

  const inspectedQuote = useMemo(
    () => (inspectedId ? quotes.find((q) => q.id === inspectedId) ?? null : null),
    [quotes, inspectedId],
  );

  const approvalForQuote = (q: EnterpriseQuote): ApprovalRequest | undefined => {
    if (!q.approvalRequestId) return undefined;
    return approvals.find((a) => a.id === q.approvalRequestId);
  };

  const liveEval = useMemo(
    () =>
      evaluateDealDeskQuote({
        listSetupFeeUsd: Math.max(0, Number(listSetupFeeUsd) || 0),
        quotedSetupFeeUsd: Math.max(0, Number(quotedSetupFeeUsd) || 0),
        listMonthlyFeeUsd: Math.max(0, Number(listMonthlyFeeUsd) || 0),
        quotedMonthlyFeeUsd: Math.max(0, Number(quotedMonthlyFeeUsd) || 0),
        gmvRevShareBps: Math.max(0, Number(gmvRevShareBps) || 0),
        includedServers: Math.max(1, Number(includedServers) || 1),
        kycPassThroughUsd: Math.max(0, Number(kycPassThroughUsd) || 0),
        termMonths: Math.max(1, Number(termMonths) || 12),
      }),
    [
      listSetupFeeUsd,
      quotedSetupFeeUsd,
      listMonthlyFeeUsd,
      quotedMonthlyFeeUsd,
      gmvRevShareBps,
      includedServers,
      kycPassThroughUsd,
      termMonths,
    ],
  );

  const liveTcv = useMemo(
    () =>
      computeTcv({
        quotedSetupFeeUsd: Math.max(0, Number(quotedSetupFeeUsd) || 0),
        quotedMonthlyFeeUsd: Math.max(0, Number(quotedMonthlyFeeUsd) || 0),
        termMonths: Math.max(1, Number(termMonths) || 12),
      }),
    [quotedSetupFeeUsd, quotedMonthlyFeeUsd, termMonths],
  );

  const normalizedSlug = slugifyFirm(prospectSlug);
  const slugTaken = useMemo(() => {
    if (!normalizedSlug) return false;
    return tenants.some((t) => t.id === `tenant-${normalizedSlug}` || t.slug === normalizedSlug);
  }, [tenants, normalizedSlug]);

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim());
  const numbersValid =
    Number(listSetupFeeUsd) >= 0 &&
    Number(quotedSetupFeeUsd) >= 0 &&
    Number(listMonthlyFeeUsd) >= 0 &&
    Number(quotedMonthlyFeeUsd) >= 0 &&
    Number(termMonths) >= 1;
  const builderValid =
    prospectName.trim().length >= 2 &&
    normalizedSlug.length >= 2 &&
    emailValid &&
    numbersValid;

  const metrics = useMemo(() => {
    const pipelineAcv = quotes.reduce(
      (s, q) => s + evaluateDealDeskQuote(q).annualContractValueUsd,
      0,
    );
    const pipelineTcv = quotes.reduce((s, q) => s + computeTcv(q), 0);
    const draftCount = quotes.filter((q) => q.msaStatus === "draft").length;
    const pendingApproval = quotes.filter((q) => q.msaStatus === "pending_approval").length;
    const sentForEsign = quotes.filter((q) => q.msaStatus === "sent_for_esign").length;
    const readyToProvision = quotes.filter((q) => q.msaStatus === "signed").length;
    const provisioned = quotes.filter((q) => q.msaStatus === "provisioned").length;
    return {
      pipelineAcv,
      pipelineTcv,
      draftCount,
      pendingApproval,
      sentForEsign,
      readyToProvision,
      provisioned,
    };
  }, [quotes]);

  const filteredQuotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return quotes.filter((item) => {
      if (statusFilter !== "all" && item.msaStatus !== statusFilter) return false;
      if (planFilter !== "all" && item.plan !== planFilter) return false;
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        item.prospectName.toLowerCase().includes(q) ||
        item.prospectSlug.toLowerCase().includes(q) ||
        item.contactName.toLowerCase().includes(q) ||
        item.contactEmail.toLowerCase().includes(q)
      );
    });
  }, [quotes, query, statusFilter, planFilter]);

  const hasActiveFilters =
    query.trim().length > 0 || statusFilter !== "all" || planFilter !== "all";

  const openNewQuoteDialog = () => {
    setEditingQuoteId(null);
    setSlugTouched(false);
    setProspectName("");
    setProspectSlug("");
    setContactName("");
    setContactEmail("");
    setPlan("enterprise");
    setListSetupFeeUsd(PLAN_DEFAULTS.enterprise.listSetup);
    setQuotedSetupFeeUsd(PLAN_DEFAULTS.enterprise.quotedSetup);
    setListMonthlyFeeUsd(PLAN_DEFAULTS.enterprise.listMonthly);
    setQuotedMonthlyFeeUsd(PLAN_DEFAULTS.enterprise.quotedMonthly);
    setGmvRevShareBps(PLAN_DEFAULTS.enterprise.bps);
    setIncludedServers(PLAN_DEFAULTS.enterprise.servers);
    setKycPassThroughUsd(PLAN_DEFAULTS.enterprise.kyc);
    setTermMonths("24");
    setBuilderOpen(true);
  };

  const openEditOrCloneDialog = (q: EnterpriseQuote, mode: "edit" | "clone") => {
    setEditingQuoteId(mode === "edit" ? q.id : null);
    setSlugTouched(mode === "edit");
    setProspectName(mode === "edit" ? q.prospectName : `${q.prospectName} (Copy)`);
    setProspectSlug(mode === "edit" ? q.prospectSlug : `${q.prospectSlug}-v2`);
    setContactName(q.contactName);
    setContactEmail(q.contactEmail);
    setPlan(q.plan);
    setListSetupFeeUsd(String(q.listSetupFeeUsd));
    setQuotedSetupFeeUsd(String(q.quotedSetupFeeUsd));
    setListMonthlyFeeUsd(String(q.listMonthlyFeeUsd));
    setQuotedMonthlyFeeUsd(String(q.quotedMonthlyFeeUsd));
    setGmvRevShareBps(String(q.gmvRevShareBps));
    setIncludedServers(String(q.includedServers));
    setKycPassThroughUsd(String(q.kycPassThroughUsd));
    setTermMonths(String(q.termMonths));
    setBuilderOpen(true);
  };

  const handlePlanChange = (nextPlan: TenantContext["plan"]) => {
    setPlan(nextPlan);
    if (!editingQuoteId) {
      const defaults = PLAN_DEFAULTS[nextPlan];
      setListSetupFeeUsd(defaults.listSetup);
      setQuotedSetupFeeUsd(defaults.quotedSetup);
      setListMonthlyFeeUsd(defaults.listMonthly);
      setQuotedMonthlyFeeUsd(defaults.quotedMonthly);
      setGmvRevShareBps(defaults.bps);
      setIncludedServers(defaults.servers);
      setKycPassThroughUsd(defaults.kyc);
    }
  };

  const handleSaveQuote = (saveAsDraft: boolean) => {
    if (!builderValid) {
      toast({
        title: "Check quote details",
        description: "Provide firm name, valid subdomain slug, contact email, and non-negative pricing.",
        variant: "destructive",
      });
      return;
    }
    const payload = {
      prospectName: prospectName.trim(),
      prospectSlug: normalizedSlug,
      contactName: contactName.trim() || "Executive Sponsor",
      contactEmail: contactEmail.trim(),
      plan,
      listSetupFeeUsd: Math.max(0, Number(listSetupFeeUsd) || 0),
      quotedSetupFeeUsd: Math.max(0, Number(quotedSetupFeeUsd) || 0),
      listMonthlyFeeUsd: Math.max(0, Number(listMonthlyFeeUsd) || 0),
      quotedMonthlyFeeUsd: Math.max(0, Number(quotedMonthlyFeeUsd) || 0),
      gmvRevShareBps: Math.max(0, Number(gmvRevShareBps) || 0),
      includedServers: Math.max(1, Number(includedServers) || 1),
      kycPassThroughUsd: Math.max(0, Number(kycPassThroughUsd) || 0),
      termMonths: Math.max(1, Number(termMonths) || 12),
      createdBy: user.name,
    };

    if (editingQuoteId) {
      const revised = updateDealDeskQuote(editingQuoteId, { ...payload, msaStatus: "draft" }, user.name);
      if (!revised) return;
      if (saveAsDraft) {
        toast({
          title: `Quote ${revised.id} updated`,
          description: "Saved revised terms as draft.",
        });
      } else {
        const submitted = submitDraftQuote(revised.id, operator);
        if (submitted) {
          toast({
            title:
              submitted.msaStatus === "pending_approval"
                ? "Revised quote routed to Approval Center"
                : "Revised quote sent for e-Sign",
            description:
              submitted.msaStatus === "pending_approval"
                ? `${submitted.id} exceeds the 20% guardrail and awaits peer Finance sign-off.`
                : `${submitted.id} dispatched to ${submitted.contactEmail}.`,
          });
        }
      }
      setBuilderOpen(false);
      return;
    }

    const created = createDealDeskQuote(payload, operator, { saveAsDraft });
    toast({
      title: saveAsDraft
        ? `Draft ${created.id} saved`
        : created.msaStatus === "pending_approval"
          ? "Quote routed to Approval Center"
          : "Enterprise quote sent for MSA e-Sign",
      description: saveAsDraft
        ? "Review or edit terms anytime before submitting."
        : created.msaStatus === "pending_approval"
          ? `${created.id} exceeds the 20% discount threshold and requires two-operator Finance approval.`
          : `${created.id} dispatched to ${created.contactEmail} for e-signature.`,
    });
    setBuilderOpen(false);
  };

  const handleSubmitDraft = (q: EnterpriseQuote) => {
    const submitted = submitDraftQuote(q.id, operator);
    if (!submitted) return;
    toast({
      title:
        submitted.msaStatus === "pending_approval"
          ? "Quote routed to Approval Center"
          : "Quote sent for MSA e-Sign",
      description:
        submitted.msaStatus === "pending_approval"
          ? `${submitted.id} requires peer Finance approval (>20% discount).`
          : `${submitted.id} dispatched to ${submitted.contactEmail}.`,
    });
  };

  const handleConfirmProvision = () => {
    if (!provisionTarget) return;
    const tenant = convertQuoteToTenant(provisionTarget.id, user.name);
    if (tenant) {
      toast({
        title: "Signed MSA converted to tenant",
        description: `${tenant.name} (${tenant.domain}) provisioned with ${formatCurrency(provisionTarget.quotedMonthlyFeeUsd)}/mo custom contract.`,
      });
    }
    setProvisionTarget(null);
  };

  const buildTermSheetText = (q: EnterpriseQuote) => {
    const ev = evaluateDealDeskQuote(q);
    return [
      `ENTERPRISE DEAL DESK TERM SHEET — ${q.id}`,
      `Prospect: ${q.prospectName} (${q.prospectSlug}.alpha1.io)`,
      `Contact: ${q.contactName} <${q.contactEmail}>`,
      `Plan Tier: ${q.plan.toUpperCase()} · Term: ${q.termMonths} months`,
      `Status: ${q.msaStatus.replace(/_/g, " ").toUpperCase()}`,
      "",
      `COMMERCIAL SUMMARY`,
      `Setup Fee: ${formatCurrency(q.quotedSetupFeeUsd)} (list ${formatCurrency(q.listSetupFeeUsd)}, ${ev.setupDiscountPct}% off)`,
      `Monthly Platform Fee: ${formatCurrency(q.quotedMonthlyFeeUsd)}/mo (list ${formatCurrency(q.listMonthlyFeeUsd)}/mo, ${ev.monthlyDiscountPct}% off)`,
      `Blended Discount: ${ev.blendedDiscountPct}%`,
      `GMV Revenue Share: ${q.gmvRevShareBps} bps`,
      `Included Broker Servers: ${q.includedServers}`,
      `KYC Pass-Through Rate: $${q.kycPassThroughUsd.toFixed(2)} / verification`,
      `Annual Contract Value (ACV): ${formatCurrency(ev.annualContractValueUsd)}`,
      `Total Contract Value (TCV): ${formatCurrency(computeTcv(q))}`,
    ].join("\n");
  };

  const handleCopyTermSheet = (q: EnterpriseQuote) => {
    void navigator.clipboard?.writeText(buildTermSheetText(q));
    toast({ title: "Term sheet copied", description: `${q.id} ready to share.` });
  };

  const handleDownloadTermSheet = (q: EnterpriseQuote) => {
    const blob = new Blob([buildTermSheetText(q)], { type: "text/plain;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `MSA-Term-Sheet-${q.id}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    recordAudit({
      actor: user.name,
      action: "deal_desk.term_sheet_downloaded",
      target: q.id,
      severity: "info",
      detail: `Downloaded term sheet summary for ${q.id} (${q.prospectName}).`,
    });
    toast({ title: `Downloaded ${q.id}`, description: "Term sheet summary saved locally." });
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredQuotes,
      [
        { key: "id", header: "Quote ID", value: (q) => q.id },
        { key: "prospect", header: "Prospect Firm", value: (q) => q.prospectName },
        { key: "slug", header: "Slug", value: (q) => q.prospectSlug },
        { key: "contact", header: "Contact", value: (q) => `${q.contactName} <${q.contactEmail}>` },
        { key: "plan", header: "Plan", value: (q) => q.plan },
        { key: "termMonths", header: "Term (mo)", value: (q) => q.termMonths },
        { key: "setup", header: "Quoted Setup ($)", value: (q) => q.quotedSetupFeeUsd },
        { key: "monthly", header: "Quoted Monthly ($)", value: (q) => q.quotedMonthlyFeeUsd },
        { key: "gmvBps", header: "GMV Share (bps)", value: (q) => q.gmvRevShareBps },
        { key: "discountPct", header: "Blended Discount (%)", value: (q) => evaluateDealDeskQuote(q).blendedDiscountPct },
        { key: "acv", header: "ACV ($)", value: (q) => evaluateDealDeskQuote(q).annualContractValueUsd },
        { key: "tcv", header: "TCV ($)", value: (q) => computeTcv(q) },
        { key: "status", header: "MSA Status", value: (q) => q.msaStatus },
      ],
      `deal-desk-quotes-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (filteredQuotes.length === 0) return;
    recordAudit({
      actor: user.name,
      action: "deal_desk.csv_exported",
      target: "deal-desk",
      severity: "info",
      detail: `Exported ${filteredQuotes.length} enterprise quote(s) to CSV.`,
    });
    toast({ title: "Quotes exported", description: `Downloaded ${filteredQuotes.length} quote records.` });
  };

  const simGmvVal = Math.max(0, Number(simulatedGmv) || 0);
  const inspectedEval = inspectedQuote ? evaluateDealDeskQuote(inspectedQuote) : null;
  const inspectedRevShareMonthly = inspectedQuote
    ? Math.round((simGmvVal * inspectedQuote.gmvRevShareBps) / 10_000)
    : 0;
  const inspectedTotalMonthly = inspectedQuote
    ? inspectedQuote.quotedMonthlyFeeUsd + inspectedRevShareMonthly
    : 0;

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
                  metrics.pendingApproval > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : metrics.readyToProvision > 0
                      ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                      : "border-border bg-muted text-foreground",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    metrics.pendingApproval > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : metrics.readyToProvision > 0
                        ? "bg-emerald-600 dark:bg-emerald-400"
                        : "bg-foreground/60",
                  )}
                />
                {metrics.pendingApproval > 0
                  ? `${metrics.pendingApproval} awaiting Finance approval`
                  : metrics.readyToProvision > 0
                    ? `${metrics.readyToProvision} signed MSA ready to provision`
                    : `${quotes.length} active quotes`}
              </span>
              {!canManageDealDesk ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Enterprise Deal Desk
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Configure custom SaaS pricing, tiered GMV rev-share, and MT5/TradeLocker bundles. Discounts above 20% route to Approval Center and auto-advance on peer sign-off.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("approval-center")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Approval Center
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
            {canManageDealDesk ? (
              <Button
                size="sm"
                onClick={openNewQuoteDialog}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Build Enterprise Quote
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Deal desk metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Pipeline ACV</span>
              <Briefcase className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(metrics.pipelineAcv)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {quotes.length} enterprise quote{quotes.length === 1 ? "" : "s"} total
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Total Contract Value</span>
              <Calculator className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(metrics.pipelineTcv)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Full multi-month term value (TCV)
            </p>
          </div>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === "pending_approval" ? "all" : "pending_approval")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50",
              statusFilter === "pending_approval" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Awaiting Approval</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  metrics.pendingApproval > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.pendingApproval}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Discounts exceeding 20% guardrail
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === "signed" ? "all" : "signed")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50",
              statusFilter === "signed" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Signed &amp; Provisioned</span>
              <FileSignature className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {metrics.readyToProvision} · {metrics.provisioned}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {metrics.readyToProvision} ready · {metrics.provisioned} provisioned
            </p>
          </button>
        </section>

        {/* ══ ZONE 3: Unified Filter Toolbar ══ */}
        <Card className="border-border/80">
          <CardContent className="space-y-3 p-3.5">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative w-full max-w-xs">
                <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search quote ID, firm, contact…"
                  className="h-8 ps-8 pe-8 text-xs"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label="Clear quote search"
                    onClick={() => setQuery("")}
                    className="absolute end-2 top-2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={planFilter}
                  onValueChange={(v) => setPlanFilter(v as "all" | TenantContext["plan"])}
                >
                  <SelectTrigger className="h-8 w-36 text-xs">
                    <SelectValue placeholder="All plans" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All plans</SelectItem>
                    <SelectItem value="growth">Growth</SelectItem>
                    <SelectItem value="scale">Scale</SelectItem>
                    <SelectItem value="enterprise">Enterprise</SelectItem>
                  </SelectContent>
                </Select>

                {hasActiveFilters ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => {
                      setQuery("");
                      setStatusFilter("all");
                      setPlanFilter("all");
                    }}
                  >
                    Reset filters
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5">
              {(
                [
                  { key: "all", label: `All (${quotes.length})` },
                  { key: "draft", label: `Draft (${metrics.draftCount})` },
                  { key: "pending_approval", label: `Pending Approval (${metrics.pendingApproval})` },
                  { key: "sent_for_esign", label: `Sent for e-Sign (${metrics.sentForEsign})` },
                  { key: "signed", label: `Signed (${metrics.readyToProvision})` },
                  { key: "provisioned", label: `Provisioned (${metrics.provisioned})` },
                ] as const
              ).map((item) => (
                <Button
                  key={item.key}
                  size="sm"
                  variant={statusFilter === item.key ? "default" : "outline"}
                  className="h-7 px-2.5 text-xs tabular-nums"
                  onClick={() => setStatusFilter(item.key)}
                >
                  {item.label}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* ══ ZONE 4: Enterprise Quotes Queue ══ */}
        <Card className="border-border/80">
          <CardHeader>
            <CardTitle className="text-base">Enterprise Quotes &amp; MSA Conversion Queue</CardTitle>
            <CardDescription className="text-xs">
              Click any row to inspect unit economics, simulate GMV revenue share, or export a term sheet.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {filteredQuotes.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-10 text-center">
                <CheckCircle2 className="mb-2 h-8 w-8 text-muted-foreground/60" />
                <p className="text-sm font-medium text-foreground">No quotes match your filter</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Reset active filters or build a new custom enterprise quote.
                </p>
                {hasActiveFilters ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-3 h-7 text-xs"
                    onClick={() => {
                      setQuery("");
                      setStatusFilter("all");
                      setPlanFilter("all");
                    }}
                  >
                    Reset filters
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="px-2.5">Quote &amp; Prospect</TableHead>
                      <TableHead className="px-2.5">Terms</TableHead>
                      <TableHead className="px-2 text-end">Disc.</TableHead>
                      <TableHead className="px-2 text-end">ACV / TCV</TableHead>
                      <TableHead className="px-2">Status</TableHead>
                      <TableHead className="px-2.5 text-end">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredQuotes.map((q) => {
                      const ev = evaluateDealDeskQuote(q);
                      const tcv = computeTcv(q);
                      const linkedReq = approvalForQuote(q);
                      const approvalFailed =
                        q.msaStatus === "pending_approval" &&
                        linkedReq &&
                        (linkedReq.status === "rejected" || linkedReq.status === "expired");
                      return (
                        <TableRow
                          key={q.id}
                          className="cursor-pointer hover:bg-muted/40"
                          onClick={() => setInspectedId(q.id)}
                        >
                          <TableCell className="px-2.5 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-[11px] text-muted-foreground">{q.id}</span>
                              <span className="text-xs font-semibold text-foreground">{q.prospectName}</span>
                              <Badge variant="outline" className="text-[10px] capitalize px-1.5 py-0">
                                {q.plan}
                              </Badge>
                            </div>
                            <div className="mt-0.5 text-[11px] text-muted-foreground truncate max-w-[240px]">
                              {q.contactName} · {q.termMonths}m term
                            </div>
                          </TableCell>
                          <TableCell className="px-2.5 py-3 font-mono text-[11px] tabular-nums whitespace-nowrap">
                            <div>
                              {formatCurrency(q.quotedSetupFeeUsd)} setup · {formatCurrency(q.quotedMonthlyFeeUsd)}/mo
                            </div>
                            <div className="text-muted-foreground">
                              {q.gmvRevShareBps} bps · {q.includedServers} srv · ${q.kycPassThroughUsd.toFixed(2)}/KYC
                            </div>
                          </TableCell>
                          <TableCell className="px-2 py-3 text-end font-mono tabular-nums whitespace-nowrap">
                            <StatusBadge tone={ev.requiresApprovalCenter ? "warning" : "muted"}>
                              {ev.blendedDiscountPct}% off
                            </StatusBadge>
                          </TableCell>
                          <TableCell className="px-2 py-3 text-end font-mono text-xs tabular-nums whitespace-nowrap">
                            <div className="font-semibold text-foreground">
                              {formatCurrency(ev.annualContractValueUsd)}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              TCV {formatCurrency(tcv)}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col items-start gap-1">
                              <StatusBadge tone={approvalFailed ? "danger" : statusTone(q.msaStatus)}>
                                {approvalFailed
                                  ? `Approval ${linkedReq?.status}`
                                  : q.msaStatus.replace(/_/g, " ")}
                              </StatusBadge>
                              {q.msaStatus === "pending_approval" && linkedReq?.status === "pending_approval" ? (
                                <ApprovalCountdown
                                  expiresAt={linkedReq.expiresAt}
                                  status={linkedReq.status}
                                />
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell
                            className="text-end"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex flex-wrap justify-end gap-1.5">
                              {q.msaStatus === "draft" && canManageDealDesk ? (
                                <>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-7 text-xs"
                                    onClick={() => openEditOrCloneDialog(q, "edit")}
                                  >
                                    <Pencil className="me-1 h-3 w-3" />
                                    Edit
                                  </Button>
                                  <Button
                                    size="sm"
                                    className="h-7 text-xs"
                                    onClick={() => handleSubmitDraft(q)}
                                  >
                                    <Send className="me-1 h-3 w-3" />
                                    Submit Quote
                                  </Button>
                                </>
                              ) : null}

                              {q.msaStatus === "pending_approval" ? (
                                <>
                                  {approvalFailed && canManageDealDesk ? (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="h-7 text-xs"
                                      onClick={() => openEditOrCloneDialog(q, "edit")}
                                    >
                                      Revise
                                    </Button>
                                  ) : null}
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-7 text-xs"
                                    onClick={() =>
                                      navigate(
                                        "approval-center",
                                        q.approvalRequestId
                                          ? { request: q.approvalRequestId }
                                          : undefined,
                                      )
                                    }
                                  >
                                    Review Approval
                                  </Button>
                                </>
                              ) : null}

                              {q.msaStatus === "sent_for_esign" && canManageDealDesk ? (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-7 text-xs"
                                  onClick={() => {
                                    advanceQuoteStatus(q.id, "signed", user.name);
                                    toast({
                                      title: "MSA countersigned",
                                      description: `${q.prospectName} MSA is signed and ready for provisioning.`,
                                    });
                                  }}
                                >
                                  Mark Signed
                                </Button>
                              ) : null}

                              {q.msaStatus === "signed" && canManageDealDesk ? (
                                <Button
                                  size="sm"
                                  className="h-7 text-xs"
                                  onClick={() => setProvisionTarget(q)}
                                >
                                  <Rocket className="me-1.5 h-3.5 w-3.5" />
                                  Provision Tenant
                                </Button>
                              ) : null}

                              {q.msaStatus === "provisioned" ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 text-xs"
                                  onClick={() =>
                                    q.provisionedTenantId
                                      ? navigate("tenant-detail", { id: q.provisionedTenantId })
                                      : navigate("tenants")
                                  }
                                >
                                  View Tenant <ArrowRight className="ms-1 h-3 w-3" />
                                </Button>
                              ) : null}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </PageContent>

      {/* ══ Quote Inspector Sheet ══ */}
      <Sheet
        open={Boolean(inspectedQuote)}
        onOpenChange={(open) => {
          if (!open) setInspectedId(null);
        }}
      >
        <SheetContent side="right" size="xl">
          {inspectedQuote && inspectedEval ? (
            <>
              <SheetHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <SheetTitle>{inspectedQuote.prospectName}</SheetTitle>
                  <StatusBadge tone={statusTone(inspectedQuote.msaStatus)}>
                    {inspectedQuote.msaStatus.replace(/_/g, " ")}
                  </StatusBadge>
                </div>
                <SheetDescription className="font-mono text-xs">
                  {inspectedQuote.id} · {inspectedQuote.prospectSlug}.alpha1.io · {inspectedQuote.plan} · {inspectedQuote.termMonths}m
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-5">

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border bg-muted/30 p-3">
                  <p className="text-[11px] text-muted-foreground">Setup Fee</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
                    {formatCurrency(inspectedQuote.quotedSetupFeeUsd)}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    List {formatCurrency(inspectedQuote.listSetupFeeUsd)} ({inspectedEval.setupDiscountPct}% off)
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/30 p-3">
                  <p className="text-[11px] text-muted-foreground">Monthly Fee</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
                    {formatCurrency(inspectedQuote.quotedMonthlyFeeUsd)}/mo
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    List {formatCurrency(inspectedQuote.listMonthlyFeeUsd)} ({inspectedEval.monthlyDiscountPct}% off)
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/30 p-3">
                  <p className="text-[11px] text-muted-foreground">ACV</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
                    {formatCurrency(inspectedEval.annualContractValueUsd)}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Blended discount: {inspectedEval.blendedDiscountPct}%
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/30 p-3">
                  <p className="text-[11px] text-muted-foreground">Full-Term TCV</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
                    {formatCurrency(computeTcv(inspectedQuote))}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {inspectedQuote.includedServers} servers · ${inspectedQuote.kycPassThroughUsd.toFixed(2)}/KYC
                  </p>
                </div>
              </div>

              {/* Monthly GMV Revenue Simulator */}
              <div className="space-y-2.5 rounded-xl border border-border/80 bg-sfc-low/50 p-3.5 text-xs">
                <div className="flex items-center gap-2 font-semibold text-foreground">
                  <Calculator className="h-3.5 w-3.5 text-primary" />
                  Monthly GMV Revenue Simulator
                </div>
                <div className="space-y-1">
                  <Label htmlFor="sim-gmv" className="text-[11px] text-muted-foreground">
                    Estimated Monthly Challenge GMV (USD)
                  </Label>
                  <Input
                    id="sim-gmv"
                    type="number"
                    min="0"
                    step="100000"
                    value={simulatedGmv}
                    onChange={(e) => setSimulatedGmv(e.target.value)}
                    className="h-8 font-mono text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 font-mono tabular-nums">
                  <div className="rounded-md border bg-card p-2">
                    <p className="font-sans text-[10px] text-muted-foreground">
                      GMV Share ({inspectedQuote.gmvRevShareBps} bps)
                    </p>
                    <p className="text-sm font-semibold text-foreground">
                      {formatCurrency(inspectedRevShareMonthly)}/mo
                    </p>
                  </div>
                  <div className="rounded-md border bg-card p-2">
                    <p className="font-sans text-[10px] text-muted-foreground">
                      Projected Total Rev
                    </p>
                    <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(inspectedTotalMonthly)}/mo
                    </p>
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Projected annualized platform run-rate:{" "}
                  <span className="font-mono font-semibold text-foreground">
                    {formatCurrency(inspectedTotalMonthly * 12)}/yr
                  </span>
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 text-xs"
                  onClick={() => handleCopyTermSheet(inspectedQuote)}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Term Sheet
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 text-xs"
                  onClick={() => handleDownloadTermSheet(inspectedQuote)}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .txt
                </Button>
              </div>
              </SheetBody>

              <SheetFooter className="flex-wrap sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setInspectedId(null)}>
                  Close
                </Button>
                <div className="flex flex-wrap items-center gap-2">
                  {canManageDealDesk && inspectedQuote.msaStatus !== "provisioned" ? (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 text-xs"
                        onClick={() => {
                          setInspectedId(null);
                          openEditOrCloneDialog(inspectedQuote, "edit");
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit Quote
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 text-xs"
                        onClick={() => {
                          setInspectedId(null);
                          openEditOrCloneDialog(inspectedQuote, "clone");
                        }}
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Clone Quote
                      </Button>
                    </>
                  ) : null}
                  {inspectedQuote.msaStatus === "signed" && canManageDealDesk ? (
                    <Button
                      size="sm"
                      className="gap-1.5 text-xs"
                      onClick={() => {
                        const q = inspectedQuote;
                        setInspectedId(null);
                        setProvisionTarget(q);
                      }}
                    >
                      <Rocket className="h-3.5 w-3.5" />
                      Provision Tenant Now
                    </Button>
                  ) : null}
                </div>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* ══ Enterprise Quote Builder Dialog ══ */}
      <Dialog open={builderOpen} onOpenChange={setBuilderOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingQuoteId ? `Revise Quote ${editingQuoteId}` : "Enterprise Deal Desk Quote Builder"}
            </DialogTitle>
            <DialogDescription>
              Configure custom SaaS pricing, server bundle, and GMV rev-share. Discounts exceeding 20% automatically route to Approval Center and advance on peer sign-off.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="dd-name">Prospect Prop Firm</Label>
                <Input
                  id="dd-name"
                  placeholder="e.g. Borealis Funding"
                  value={prospectName}
                  onChange={(e) => {
                    const next = e.target.value;
                    setProspectName(next);
                    if (!slugTouched) setProspectSlug(slugifyFirm(next));
                  }}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dd-slug">Subdomain Slug</Label>
                <Input
                  id="dd-slug"
                  placeholder="borealis"
                  className="font-mono text-xs"
                  value={prospectSlug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setProspectSlug(e.target.value);
                  }}
                />
                {normalizedSlug ? (
                  <p className={cn("text-[11px]", slugTaken ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>
                    {slugTaken
                      ? `Warning: tenant "${normalizedSlug}" already exists on the roster.`
                      : `${normalizedSlug}.alpha1.io`}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="dd-contact">Executive Contact</Label>
                <Input
                  id="dd-contact"
                  placeholder="Alex Rivera"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dd-email">Contact Email</Label>
                <Input
                  id="dd-email"
                  type="email"
                  placeholder="ceo@firm.com"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Plan Tier</Label>
                <Select value={plan} onValueChange={(v) => handlePlanChange(v as TenantContext["plan"])}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="growth">Growth</SelectItem>
                    <SelectItem value="scale">Scale</SelectItem>
                    <SelectItem value="enterprise">Enterprise</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="dd-lsetup">List Setup ($)</Label>
                <Input id="dd-lsetup" type="number" min="0" value={listSetupFeeUsd} onChange={(e) => setListSetupFeeUsd(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dd-qsetup">Quoted Setup ($)</Label>
                <Input id="dd-qsetup" type="number" min="0" value={quotedSetupFeeUsd} onChange={(e) => setQuotedSetupFeeUsd(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dd-lmo">List Monthly ($)</Label>
                <Input id="dd-lmo" type="number" min="0" value={listMonthlyFeeUsd} onChange={(e) => setListMonthlyFeeUsd(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dd-qmo">Quoted Monthly ($)</Label>
                <Input id="dd-qmo" type="number" min="0" value={quotedMonthlyFeeUsd} onChange={(e) => setQuotedMonthlyFeeUsd(e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="dd-bps">GMV Share (bps)</Label>
                <Input id="dd-bps" type="number" min="0" value={gmvRevShareBps} onChange={(e) => setGmvRevShareBps(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dd-srv">Servers Incl.</Label>
                <Input id="dd-srv" type="number" min="1" value={includedServers} onChange={(e) => setIncludedServers(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dd-kyc">KYC Rate ($)</Label>
                <Input id="dd-kyc" type="number" min="0" step="0.05" value={kycPassThroughUsd} onChange={(e) => setKycPassThroughUsd(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dd-term">Term (Months)</Label>
                <Input id="dd-term" type="number" min="1" value={termMonths} onChange={(e) => setTermMonths(e.target.value)} />
              </div>
            </div>

            <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-foreground">
                  ACV <span className="font-mono">{formatCurrency(liveEval.annualContractValueUsd)}</span> · TCV{" "}
                  <span className="font-mono">{formatCurrency(liveTcv)}</span> · Blended{" "}
                  <span className="font-mono">{liveEval.blendedDiscountPct}% off</span>
                </span>
                <StatusBadge tone={liveEval.requiresApprovalCenter ? "warning" : "success"}>
                  {liveEval.requiresApprovalCenter ? "Requires Finance Approval (>20%)" : "Auto-Approved Pricing"}
                </StatusBadge>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Setup {liveEval.setupDiscountPct}% off · Monthly {liveEval.monthlyDiscountPct}% off
              </p>
              {liveEval.approvalReason ? (
                <p className="text-amber-700 dark:text-amber-400">{liveEval.approvalReason}</p>
              ) : null}
            </div>
          </div>

          <DialogFooter className="flex-wrap gap-2">
            <Button variant="outline" onClick={() => setBuilderOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="outline"
              disabled={!builderValid}
              onClick={() => handleSaveQuote(true)}
            >
              Save Draft
            </Button>
            <Button
              disabled={!builderValid}
              onClick={() => handleSaveQuote(false)}
            >
              {liveEval.requiresApprovalCenter
                ? "Submit to Approval Center"
                : "Send Quote for e-Sign"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ══ Confirm Provision Tenant AlertDialog ══ */}
      <AlertDialog
        open={Boolean(provisionTarget)}
        onOpenChange={(open) => {
          if (!open) setProvisionTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Provision Tenant from Signed MSA?</AlertDialogTitle>
            <AlertDialogDescription>
              {provisionTarget
                ? `Creates live onboarding tenant "${provisionTarget.prospectName}" at ${provisionTarget.prospectSlug}.alpha1.io on the ${provisionTarget.plan} plan with custom monthly override ${formatCurrency(provisionTarget.quotedMonthlyFeeUsd)}/mo (${provisionTarget.termMonths}m term).`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmProvision}>
              Provision Tenant
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
