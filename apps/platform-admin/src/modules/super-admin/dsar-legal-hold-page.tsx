"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Download,
  Eye,
  FileCheck2,
  Lock,
  Play,
  Plus,
  Search,
  Shield,
  Sparkles,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { useTenants } from "@/lib/platform/tenant-store";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  createDsarRequest,
  executeDsarWorkflow,
  useEnterpriseFleet,
  type DsarRequest,
} from "@/lib/platform/enterprise-fleet-store";
import { evaluateDsarLegalHold } from "@/lib/platform/enterprise-fleet-logic";
import { downloadText, sha256Hex } from "./bundle-utils";

const REQUEST_TYPE_META: Record<
  DsarRequest["requestType"],
  { label: string; actionLabel: string; certTitle: string; certSuffix: string }
> = {
  erasure: {
    label: "Right to Erasure",
    actionLabel: "Run Erasure",
    certTitle: "CRYPTOGRAPHIC PROOF OF DATA SUBJECT ERASURE & LEGAL HOLD",
    certSuffix: "erasure-certificate",
  },
  access_export: {
    label: "Data Portability Export",
    actionLabel: "Run Export",
    certTitle: "DATA SUBJECT ACCESS & PORTABILITY EXPORT CERTIFICATE",
    certSuffix: "access-export-certificate",
  },
  rectification: {
    label: "Rectification",
    actionLabel: "Run Rectification",
    certTitle: "DATA SUBJECT RECTIFICATION EXECUTION CERTIFICATE",
    certSuffix: "rectification-certificate",
  },
};

function getSlaCountdown(slaDueAt: string, isDone: boolean): {
  label: string;
  tone: "neutral" | "amber" | "rose" | "emerald";
} {
  if (isDone) return { label: "SLA satisfied", tone: "emerald" };
  const dueMs = Date.parse(`${slaDueAt}T23:59:59Z`);
  if (!Number.isFinite(dueMs)) return { label: `Due ${slaDueAt}`, tone: "neutral" };
  const diffDays = Math.ceil((dueMs - Date.now()) / 86_400_000);
  if (diffDays < 0) {
    return { label: `${Math.abs(diffDays)}d overdue`, tone: "rose" };
  }
  if (diffDays <= 7) {
    return { label: `${diffDays}d remaining`, tone: "amber" };
  }
  return { label: `${diffDays}d remaining`, tone: "neutral" };
}

export function DsarLegalHoldPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.security.manage", "platform.config.manage"], user);

  const tenants = useTenants().filter((t) => t.id !== "platform");
  const { dsarRequests } = useEnterpriseFleet();

  const [searchQuery, setSearchQuery] = useState("");
  const [queueFilter, setQueueFilter] = useState<"all" | "open" | "legal_hold" | "completed">("all");
  const [newDialogOpen, setNewDialogOpen] = useState(false);
  const [regulation, setRegulation] = useState<DsarRequest["regulation"]>("GDPR");
  const [requestType, setRequestType] = useState<DsarRequest["requestType"]>("erasure");
  const [traderName, setTraderName] = useState("");
  const [traderEmail, setTraderEmail] = useState("");
  const [selectedTenantIds, setSelectedTenantIds] = useState<string[]>([]);
  const [lastPayoutYear, setLastPayoutYear] = useState("");
  const [hasActiveDispute, setHasActiveDispute] = useState(false);
  const [inspectedRequest, setInspectedRequest] = useState<DsarRequest | null>(null);
  const [pendingErasure, setPendingErasure] = useState<DsarRequest | null>(null);

  const resetIntakeForm = () => {
    setRegulation("GDPR");
    setRequestType("erasure");
    setTraderName("");
    setTraderEmail("");
    setSelectedTenantIds([]);
    setLastPayoutYear("");
    setHasActiveDispute(false);
  };

  const handleDialogOpenChange = (open: boolean) => {
    setNewDialogOpen(open);
    if (!open) resetIntakeForm();
  };

  const tenantNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tenants) map.set(t.id, t.name);
    return map;
  }, [tenants]);

  const summary = useMemo(() => {
    const open = dsarRequests.filter(
      (r) => r.status === "intake" || r.status === "verifying",
    ).length;
    const legalHolds = dsarRequests.filter((r) => {
      const dec = evaluateDsarLegalHold({
        requestId: r.id,
        traderEmail: r.traderEmail,
        lastPayoutYear: r.lastPayoutYear,
        hasActiveDispute: r.hasActiveDispute,
      });
      return dec.mustPreserveAmlTaxLedger;
    }).length;
    const completed = dsarRequests.filter(
      (r) => r.status === "completed" || r.status === "legal_hold_partial",
    ).length;
    const systemsSet = new Set<string>();
    for (const r of dsarRequests) {
      for (const s of r.downstreamSystems) systemsSet.add(s.system);
    }
    const overdue = dsarRequests.filter((r) => {
      const isDone = r.status === "completed" || r.status === "legal_hold_partial";
      if (isDone) return false;
      const dueMs = Date.parse(`${r.slaDueAt}T23:59:59Z`);
      return Number.isFinite(dueMs) && dueMs < Date.now();
    }).length;
    return {
      open,
      legalHolds,
      completed,
      systemCount: systemsSet.size,
      overdue,
      systemPreview: Array.from(systemsSet)
        .map((s) => s.split(" ")[0])
        .slice(0, 4)
        .join(" · "),
    };
  }, [dsarRequests]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dsarRequests.filter((r) => {
      const dec = evaluateDsarLegalHold({
        requestId: r.id,
        traderEmail: r.traderEmail,
        lastPayoutYear: r.lastPayoutYear,
        hasActiveDispute: r.hasActiveDispute,
      });
      if (queueFilter === "open" && r.status !== "intake" && r.status !== "verifying") return false;
      if (queueFilter === "legal_hold" && !dec.mustPreserveAmlTaxLedger) return false;
      if (
        queueFilter === "completed" &&
        r.status !== "completed" &&
        r.status !== "legal_hold_partial"
      ) {
        return false;
      }
      if (!q) return true;
      return (
        r.id.toLowerCase().includes(q) ||
        r.traderName.toLowerCase().includes(q) ||
        r.traderEmail.toLowerCase().includes(q) ||
        r.regulation.toLowerCase().includes(q) ||
        r.requestType.toLowerCase().includes(q)
      );
    });
  }, [dsarRequests, searchQuery, queueFilter]);

  const toggleTenantSelection = (tenantId: string) => {
    setSelectedTenantIds((prev) =>
      prev.includes(tenantId) ? prev.filter((id) => id !== tenantId) : [...prev, tenantId],
    );
  };

  const handleLogRequest = () => {
    if (!canManage) return;
    if (!traderName.trim() || !traderEmail.trim()) {
      toast({
        title: "Missing data subject details",
        description: "Enter trader full name and verified email address.",
        variant: "destructive",
      });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(traderEmail.trim())) {
      toast({
        title: "Invalid email address",
        description: "Provide a valid verified email address for the data subject.",
        variant: "destructive",
      });
      return;
    }
    const targetTenants =
      selectedTenantIds.length > 0 ? selectedTenantIds : tenants.slice(0, 1).map((t) => t.id);
    if (targetTenants.length === 0) {
      toast({
        title: "Select at least one tenant",
        description: "Choose one or more tenant scopes for this DSAR request.",
        variant: "destructive",
      });
      return;
    }
    const currentYear = new Date().getFullYear();
    let parsedYear: number | undefined;
    if (lastPayoutYear.trim()) {
      const yr = Number(lastPayoutYear.trim());
      if (!Number.isInteger(yr) || yr < 1990 || yr > currentYear + 1) {
        toast({
          title: "Invalid payout year",
          description: `Enter a 4-digit year between 1990 and ${currentYear + 1}, or leave blank if never paid out.`,
          variant: "destructive",
        });
        return;
      }
      parsedYear = yr;
    }

    const created = createDsarRequest(
      {
        regulation,
        requestType,
        traderName: traderName.trim(),
        traderEmail: traderEmail.trim(),
        tenantIds: targetTenants,
        lastPayoutYear: parsedYear,
        hasActiveDispute,
      },
      user.name,
    );
    const slaDays = created.regulation === "CCPA" ? 45 : 30;
    toast({
      title: `Logged ${created.id}`,
      description: `${created.regulation} ${REQUEST_TYPE_META[created.requestType].label} queued with ${slaDays}-day statutory SLA.`,
    });
    resetIntakeForm();
    setNewDialogOpen(false);
  };

  const runDirectExecution = (req: DsarRequest, reason?: string) => {
    const updated = executeDsarWorkflow(req.id, user.name);
    if (!updated) return;
    if (reason) {
      recordAudit({
        actor: user.name,
        action: "dsar.hard_erasure",
        target: req.id,
        severity: updated.status === "legal_hold_partial" ? "warning" : "critical",
        detail: `Operator reason: ${reason}`,
      });
    }
    if (inspectedRequest?.id === updated.id) setInspectedRequest(updated);
    const desc =
      req.requestType === "access_export"
        ? `Portability package exported across ${updated.downstreamSystems.length} downstream system(s). Proof: ${updated.certificateHash}`
        : req.requestType === "rectification"
          ? `Subject attributes rectified across ${updated.downstreamSystems.length} downstream system(s). Proof: ${updated.certificateHash}`
          : updated.status === "legal_hold_partial"
            ? `Marketing PII erased; 7-year AML/tax ledger preserved under statutory hold. Proof: ${updated.certificateHash}`
            : `Full multi-tenant erasure completed across all downstream systems. Proof: ${updated.certificateHash}`;
    toast({
      title: `DSAR ${updated.id} orchestrated`,
      description: desc,
    });
  };

  const handleDownloadCertificate = (req: DsarRequest) => {
    const dec = evaluateDsarLegalHold({
      requestId: req.id,
      traderEmail: req.traderEmail,
      lastPayoutYear: req.lastPayoutYear,
      hasActiveDispute: req.hasActiveDispute,
    });
    const meta = REQUEST_TYPE_META[req.requestType];
    const tenantLabels = req.tenantIds.map((id) => tenantNameMap.get(id) ?? id);
    const lines = [
      meta.certTitle,
      `Request ID: ${req.id}`,
      `Request Type: ${meta.label} (${req.requestType})`,
      `Regulation: ${req.regulation} (${req.regulation === "CCPA" ? "45-day" : "30-day"} statutory SLA)`,
      `Subject: ${req.traderName} <${req.traderEmail}>`,
      `Tenants Covered: ${tenantLabels.join(", ")}`,
      `Status: ${req.status}`,
      `Submitted At: ${req.submittedAt}`,
      `SLA Due At: ${req.slaDueAt}`,
      `Completed At: ${req.completedAt ?? "N/A"}`,
      `Proof Fingerprint: ${req.certificateHash ?? dec.certificateHash}`,
      `AML/Tax 7-Year Legal Hold Preserved: ${dec.mustPreserveAmlTaxLedger ? `YES (until ${dec.legalHoldExpiresYear})` : "NO (Eligible for Full Purge)"}`,
      "",
      "DOWNSTREAM SYSTEM EXECUTION LOG:",
      ...req.downstreamSystems.map((s) => `- ${s.system}: ${s.status.toUpperCase()}`),
    ];
    const body = lines.join("\n");
    const sha256 = sha256Hex(body);
    const content = `${body}\n\nSHA-256 Certificate Digest: ${sha256}\nGenerated By: ${user.name}\n`;
    const filename = `${req.id}-${meta.certSuffix}.txt`;
    downloadText(content, filename, "text/plain");
    recordAudit({
      actor: user.name,
      action: "dsar.certificate_downloaded",
      target: req.id,
      severity: "info",
      detail: `Downloaded ${meta.label} certificate (${filename}), sha256:${sha256.slice(0, 12)}…`,
    });
    toast({
      title: "Certificate downloaded",
      description: `${filename} saved with SHA-256 digest ${sha256.slice(0, 12)}….`,
    });
  };

  const handleExportRegister = () => {
    exportToCsv(
      filteredRequests,
      [
        { key: "id", header: "Request ID", value: (r) => r.id },
        { key: "regulation", header: "Regulation", value: (r) => r.regulation },
        { key: "requestType", header: "Request Type", value: (r) => r.requestType },
        { key: "traderName", header: "Subject Name", value: (r) => r.traderName },
        { key: "traderEmail", header: "Subject Email", value: (r) => r.traderEmail },
        {
          key: "tenants",
          header: "Tenants",
          value: (r) => r.tenantIds.map((id) => tenantNameMap.get(id) ?? id).join("; "),
        },
        { key: "submittedAt", header: "Submitted At", value: (r) => r.submittedAt },
        { key: "slaDueAt", header: "SLA Due At", value: (r) => r.slaDueAt },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "certificateHash", header: "Proof Hash", value: (r) => r.certificateHash ?? "" },
      ],
      `dsar-register-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "dsar.register_exported",
      target: "dsar-legal-hold",
      severity: "info",
      detail: `Exported DSAR register CSV (${filteredRequests.length} rows).`,
    });
  };

  const pendingDecision = pendingErasure
    ? evaluateDsarLegalHold({
        requestId: pendingErasure.id,
        traderEmail: pendingErasure.traderEmail,
        lastPayoutYear: pendingErasure.lastPayoutYear,
        hasActiveDispute: pendingErasure.hasActiveDispute,
      })
    : null;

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
                  summary.overdue > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : summary.open > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    summary.overdue > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : summary.open > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {summary.overdue > 0
                  ? `${summary.overdue} SLA overdue`
                  : summary.open > 0
                    ? `${summary.open} open request${summary.open === 1 ? "" : "s"} in queue`
                    : "All DSAR SLAs on track"}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                DSAR &amp; Legal Hold Orchestrator
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Execute GDPR/UK-GDPR (30d) and CCPA (45d) access, rectification, and erasure workflows across downstream systems while preserving mandatory 7-year AML/tax legal holds.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportRegister}
              disabled={filteredRequests.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export Register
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
            {canManage ? (
              <Button
                size="sm"
                onClick={() => setNewDialogOpen(true)}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Log DSAR Request
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="DSAR metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => setQueueFilter((f) => (f === "open" ? "all" : "open"))}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              queueFilter === "open" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Open DSAR Queue</span>
              <Shield
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.open > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.open}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              30d GDPR/UK-GDPR · 45d CCPA SLA
            </p>
          </button>

          <button
            type="button"
            onClick={() => setQueueFilter((f) => (f === "legal_hold" ? "all" : "legal_hold"))}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              queueFilter === "legal_hold"
                ? "border-primary ring-1 ring-primary/30"
                : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">AML/Tax Legal Holds</span>
              <Lock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.legalHolds}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              7-year financial records locked
            </p>
          </button>

          <button
            type="button"
            onClick={() => setQueueFilter((f) => (f === "completed" ? "all" : "completed"))}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              queueFilter === "completed"
                ? "border-primary ring-1 ring-primary/30"
                : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Completed &amp; Certified</span>
              <FileCheck2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.completed}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Cryptographic proof issued
            </p>
          </button>

          <button
            type="button"
            onClick={() => setQueueFilter("all")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/40",
              queueFilter === "all" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Downstream Connectors</span>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.systemCount} {summary.systemCount === 1 ? "System" : "Systems"}
            </p>
            <p className="mt-1 truncate text-[11px] text-muted-foreground">
              {summary.systemPreview || "No systems configured"}
            </p>
          </button>
        </section>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search request ID, trader name, email, or regulation…"
              className="ps-8"
              aria-label="Search DSAR requests"
            />
          </div>
          <Select
            value={queueFilter}
            onValueChange={(v) => setQueueFilter(v as typeof queueFilter)}
          >
            <SelectTrigger className="w-[180px]" aria-label="Filter DSAR queue">
              <SelectValue placeholder="All requests" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All requests</SelectItem>
              <SelectItem value="open">Open queue</SelectItem>
              <SelectItem value="legal_hold">AML/Tax legal holds</SelectItem>
              <SelectItem value="completed">Completed &amp; certified</SelectItem>
            </SelectContent>
          </Select>
          {(searchQuery || queueFilter !== "all") ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-9 text-xs"
              onClick={() => {
                setSearchQuery("");
                setQueueFilter("all");
              }}
            >
              Reset
            </Button>
          ) : null}
        </div>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="text-base">
              Data Subject Requests &amp; Automated Legal Hold Matrix
            </CardTitle>
            <CardDescription>
              Traders with funded payouts within the last 7 years or open chargeback disputes have their marketing PII anonymized while AML/KYC and W-8BEN/1099 ledgers remain immutably preserved.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Request &amp; Data Subject</TableHead>
                  <TableHead>Regulation / SLA</TableHead>
                  <TableHead>AML / Tax Hold Policy</TableHead>
                  <TableHead>Downstream Status</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-end">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRequests.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                      No DSAR requests match the current filters.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredRequests.map((req) => {
                    const dec = evaluateDsarLegalHold({
                      requestId: req.id,
                      traderEmail: req.traderEmail,
                      lastPayoutYear: req.lastPayoutYear,
                      hasActiveDispute: req.hasActiveDispute,
                    });
                    const isDone =
                      req.status === "completed" || req.status === "legal_hold_partial";
                    const sla = getSlaCountdown(req.slaDueAt, isDone);
                    const meta = REQUEST_TYPE_META[req.requestType];
                    return (
                      <TableRow key={req.id}>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold tabular-nums">
                              {req.id}
                            </span>
                            <span className="font-medium">{req.traderName}</span>
                            <Badge variant="secondary" className="text-[10px]">
                              {meta.label}
                            </Badge>
                          </div>
                          <div className="mt-0.5 text-xs text-muted-foreground">
                            {req.traderEmail} · {req.tenantIds.length} tenant(s)
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge tone="info">{req.regulation}</StatusBadge>
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[10px] font-medium tabular-nums",
                                sla.tone === "rose"
                                  ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:text-rose-300"
                                  : sla.tone === "amber"
                                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:text-amber-300"
                                    : sla.tone === "emerald"
                                      ? "border-emerald-600/30 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:text-emerald-300"
                                      : "text-muted-foreground",
                              )}
                            >
                              {sla.label}
                            </Badge>
                          </div>
                          <div className="mt-1 font-mono text-[11px] text-muted-foreground tabular-nums">
                            Due {req.slaDueAt} ({req.regulation === "CCPA" ? "45d" : "30d"})
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          {dec.mustPreserveAmlTaxLedger ? (
                            <StatusBadge tone="warning">
                              AML Hold until {dec.legalHoldExpiresYear}
                            </StatusBadge>
                          ) : (
                            <StatusBadge tone="success">Eligible for Full Purge</StatusBadge>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="min-w-[180px] space-y-1 text-xs">
                            {req.downstreamSystems.map((sys) => (
                              <div
                                key={sys.system}
                                className="flex items-center justify-between gap-2"
                              >
                                <span className="truncate text-muted-foreground">
                                  {sys.system}
                                </span>
                                <span className="shrink-0 font-mono text-[10px] uppercase">
                                  {sys.status.replace(/_/g, " ")}
                                </span>
                              </div>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell>
                          <StatusBadge
                            tone={
                              req.status === "completed"
                                ? "success"
                                : req.status === "legal_hold_partial"
                                  ? "info"
                                  : "warning"
                            }
                          >
                            {req.status.replace(/_/g, " ")}
                          </StatusBadge>
                          {req.certificateHash ? (
                            <div className="mt-1 font-mono text-[10px] text-muted-foreground">
                              {req.certificateHash}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-end">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-8 px-2 text-xs"
                              onClick={() => setInspectedRequest(req)}
                            >
                              <Eye className="me-1 h-3.5 w-3.5" />
                              Inspect
                            </Button>
                            {isDone ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 px-2.5 text-xs"
                                onClick={() => handleDownloadCertificate(req)}
                              >
                                <Download className="me-1 h-3.5 w-3.5" />
                                Proof Cert
                              </Button>
                            ) : canManage ? (
                              <Button
                                size="sm"
                                variant={req.requestType === "erasure" ? "destructive" : "default"}
                                className="h-8 px-2.5 text-xs"
                                onClick={() => {
                                  if (req.requestType === "erasure") {
                                    setPendingErasure(req);
                                  } else {
                                    runDirectExecution(req);
                                  }
                                }}
                              >
                                <Play className="me-1 h-3.5 w-3.5" />
                                {meta.actionLabel}
                              </Button>
                            ) : (
                              <span className="text-[11px] text-muted-foreground">
                                View only
                              </span>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </PageContent>

      {/* Intake Dialog */}
      <Dialog open={newDialogOpen} onOpenChange={handleDialogOpenChange}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Log Cross-Tenant DSAR Request</DialogTitle>
            <DialogDescription>
              Register a verified GDPR/UK-GDPR (30d) or CCPA (45d) data subject request and compute statutory 7-year AML/tax legal holds.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Regulation</Label>
                <Select
                  value={regulation}
                  onValueChange={(v) => setRegulation(v as DsarRequest["regulation"])}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="GDPR">GDPR (EU · 30d SLA)</SelectItem>
                    <SelectItem value="UK-GDPR">UK-GDPR (30d SLA)</SelectItem>
                    <SelectItem value="CCPA">CCPA / CPRA (US · 45d SLA)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Request Type</Label>
                <Select
                  value={requestType}
                  onValueChange={(v) => setRequestType(v as DsarRequest["requestType"])}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="erasure">Right to Erasure</SelectItem>
                    <SelectItem value="access_export">Data Portability Export</SelectItem>
                    <SelectItem value="rectification">Rectification</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="ds-name">Trader Full Name</Label>
                <Input
                  id="ds-name"
                  value={traderName}
                  onChange={(e) => setTraderName(e.target.value)}
                  placeholder="Alex Mercer"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ds-email">Trader Email</Label>
                <Input
                  id="ds-email"
                  type="email"
                  value={traderEmail}
                  onChange={(e) => setTraderEmail(e.target.value)}
                  placeholder="trader@example.com"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Tenant Scope ({selectedTenantIds.length || tenants.slice(0, 1).length} selected)</Label>
              <div className="grid grid-cols-1 gap-1.5 rounded-md border p-2.5 sm:grid-cols-2 max-h-36 overflow-y-auto">
                {tenants.map((t) => {
                  const checked = selectedTenantIds.includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-muted/50"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => toggleTenantSelection(t.id)}
                      />
                      <span className="truncate font-medium">{t.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ds-yr">
                Last Funded Payout Year (leave blank if never paid out)
              </Label>
              <Input
                id="ds-yr"
                type="number"
                placeholder="e.g. 2025"
                value={lastPayoutYear}
                onChange={(e) => setLastPayoutYear(e.target.value)}
                className="tabular-nums"
              />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-md border p-3">
              <div>
                <p className="text-sm font-medium">Active Chargeback / Legal Dispute</p>
                <p className="text-xs text-muted-foreground">
                  Enforces litigation hold on trade and payment evidence
                </p>
              </div>
              <Switch checked={hasActiveDispute} onCheckedChange={setHasActiveDispute} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => handleDialogOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={handleLogRequest} disabled={!canManage}>
              Log Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DSAR Inspector Sheet */}
      <Sheet
        open={inspectedRequest !== null}
        onOpenChange={(open) => {
          if (!open) setInspectedRequest(null);
        }}
      >
        <SheetContent size="lg">
          {inspectedRequest ? (() => {
            const dec = evaluateDsarLegalHold({
              requestId: inspectedRequest.id,
              traderEmail: inspectedRequest.traderEmail,
              lastPayoutYear: inspectedRequest.lastPayoutYear,
              hasActiveDispute: inspectedRequest.hasActiveDispute,
            });
            const isDone =
              inspectedRequest.status === "completed" ||
              inspectedRequest.status === "legal_hold_partial";
            const meta = REQUEST_TYPE_META[inspectedRequest.requestType];
            const sla = getSlaCountdown(inspectedRequest.slaDueAt, isDone);
            return (
              <>
                <SheetHeader>
                  <SheetTitle className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-base">{inspectedRequest.id}</span>
                    <StatusBadge
                      tone={
                        inspectedRequest.status === "completed"
                          ? "success"
                          : inspectedRequest.status === "legal_hold_partial"
                            ? "info"
                            : "warning"
                      }
                    >
                      {inspectedRequest.status.replace(/_/g, " ")}
                    </StatusBadge>
                    <DrawerCopyButton
                      value={inspectedRequest.id}
                      label="Copy ID"
                      toastTitle="DSAR ID copied"
                      variant="ghost"
                      className="h-6 px-1.5 text-[10px]"
                    />
                  </SheetTitle>
                  <SheetDescription>
                    {inspectedRequest.regulation} · {meta.label} · {inspectedRequest.traderName} ({inspectedRequest.traderEmail})
                  </SheetDescription>
                </SheetHeader>
                <SheetBody className="space-y-4 text-xs">
                  <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/20 p-3">
                    <div>
                      <p className="text-muted-foreground">Submitted</p>
                      <p className="mt-0.5 font-mono tabular-nums">{inspectedRequest.submittedAt}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Statutory SLA Due</p>
                      <p className="mt-0.5 font-mono tabular-nums">
                        {inspectedRequest.slaDueAt} ({sla.label})
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Last Funded Payout</p>
                      <p className="mt-0.5 font-mono tabular-nums">
                        {inspectedRequest.lastPayoutYear ?? "None recorded"}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Dispute Hold</p>
                      <p className="mt-0.5 font-medium">
                        {inspectedRequest.hasActiveDispute ? "Active litigation hold" : "None"}
                      </p>
                    </div>
                  </div>

                  <div>
                    <p className="mb-1.5 font-medium text-muted-foreground">Tenants in Scope</p>
                    <div className="flex flex-wrap gap-1.5">
                      {inspectedRequest.tenantIds.map((id) => (
                        <Badge key={id} variant="outline" className="text-[11px]">
                          {tenantNameMap.get(id) ?? id}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  <Separator />

                  <div>
                    <p className="mb-2 font-medium text-muted-foreground">
                      Retention &amp; Legal Hold Determination
                    </p>
                    <div className="rounded-md border p-3">
                      <StatusBadge tone={dec.mustPreserveAmlTaxLedger ? "warning" : "success"}>
                        {dec.mustPreserveAmlTaxLedger
                          ? `Preserve AML/Tax Ledger until ${dec.legalHoldExpiresYear}`
                          : "Eligible for Full Hard Purge"}
                      </StatusBadge>
                      <p className="mt-2 font-mono text-[11px] text-muted-foreground break-all">
                        Proof Hash: {inspectedRequest.certificateHash ?? dec.certificateHash}
                      </p>
                    </div>
                  </div>

                  <div>
                    <p className="mb-2 font-medium text-muted-foreground">
                      Downstream System Execution
                    </p>
                    <div className="space-y-2">
                      {inspectedRequest.downstreamSystems.map((sys) => (
                        <div
                          key={sys.system}
                          className="flex items-center justify-between gap-2 rounded-md border p-2.5"
                        >
                          <span className="font-medium">{sys.system}</span>
                          <Badge variant="outline" className="font-mono text-[10px] uppercase">
                            {sys.status.replace(/_/g, " ")}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                </SheetBody>

                <SheetFooter className="flex-wrap sm:justify-between">
                  <Button variant="outline" size="sm" onClick={() => setInspectedRequest(null)}>
                    Close
                  </Button>
                  {isDone ? (
                    <Button size="sm" onClick={() => handleDownloadCertificate(inspectedRequest)}>
                      <Download className="me-1.5 h-3.5 w-3.5" />
                      Download Certificate
                    </Button>
                  ) : canManage ? (
                    <Button
                      size="sm"
                      variant={inspectedRequest.requestType === "erasure" ? "destructive" : "default"}
                      onClick={() => {
                        if (inspectedRequest.requestType === "erasure") {
                          setPendingErasure(inspectedRequest);
                        } else {
                          runDirectExecution(inspectedRequest);
                        }
                      }}
                    >
                      <Play className="me-1.5 h-3.5 w-3.5" />
                      {meta.actionLabel}
                    </Button>
                  ) : null}
                </SheetFooter>
              </>
            );
          })() : null}
        </SheetContent>
      </Sheet>

      {/* Sensitive Action Guard for Right-to-Erasure */}
      <SensitiveActionDialog
        open={pendingErasure !== null}
        onOpenChange={(open) => {
          if (!open) setPendingErasure(null);
        }}
        actionKey="dsar.hard_erasure"
        title={pendingErasure ? `Execute erasure for ${pendingErasure.id}` : "Execute DSAR erasure"}
        consequence={
          pendingDecision?.mustPreserveAmlTaxLedger
            ? `Marketing PII will be permanently erased while AML/tax ledgers remain locked until ${pendingDecision.legalHoldExpiresYear}.`
            : "All subject PII across connected downstream systems will be permanently erased and certified."
        }
        blastRadius={
          pendingErasure
            ? [
                `Subject: ${pendingErasure.traderName} (${pendingErasure.traderEmail})`,
                `Tenants covered: ${pendingErasure.tenantIds.map((id) => tenantNameMap.get(id) ?? id).join(", ")}`,
                `Systems affected: ${pendingErasure.downstreamSystems.length}`,
              ]
            : undefined
        }
        confirmPhrase="ERASE"
        requireReason
        beforeState={
          pendingErasure
            ? { status: pendingErasure.status, regulation: pendingErasure.regulation }
            : undefined
        }
        afterState={
          pendingErasure && pendingDecision
            ? {
                status: pendingDecision.mustPreserveAmlTaxLedger
                  ? "legal_hold_partial"
                  : "completed",
                legalHoldPreserved: pendingDecision.mustPreserveAmlTaxLedger,
              }
            : undefined
        }
        onExecute={(reason) => {
          if (!pendingErasure) return;
          runDirectExecution(pendingErasure, reason);
          setPendingErasure(null);
        }}
      />
    </Page>
  );
}
