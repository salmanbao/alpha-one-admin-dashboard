"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  buildVerificationUrl,
  CERT_THEMES,
  CERT_TRIGGER_LABELS,
  CERT_TYPE_LABELS,
  createDefaultCertFields,
  formatCertDate,
  verifyCertificateByCode,
  type CertTemplateRecord,
  type CertType,
  type IssuedCertificateRecord,
} from "@pfaas/platform-core";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
  CertificateCanvas,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Page,
  PageContent,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  StatusBadge,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@pfaas/ui";
import { toast } from "@/hooks/use-toast";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { useTenants } from "@/lib/platform/tenant-store";
import {
  cloneGlobalCertTemplate,
  createGlobalCertTemplate,
  deleteGlobalCertTemplate,
  getPlatformCertsServerSnapshot,
  getPlatformCertsSnapshot,
  getTenantCertificateSummary,
  issueCrossTenantCertificate,
  reinstateCrossTenantCertificate,
  subscribePlatformCerts,
  toggleGlobalTemplatePublished,
  updateGlobalCertTemplate,
  updatePlatformCertPolicy,
} from "@/lib/platform-certificates-store";
import { PlatformCertTemplateDialog } from "./platform-cert-template-dialog";
import {
  Award,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileCheck2,
  Globe,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";

const SAMPLE_PREVIEW_DATA = {
  traderName: "Elena Rostova",
  accountSize: "$100,000",
  challengeName: "2-Step Pro Evaluation",
  payoutAmount: "$14,820.00",
  profitSplit: "90%",
  issuedDateIso: "2026-04-14T10:30:00.000Z",
  verificationCode: "CERT-7A9C-4F12",
  firmName: "Alpha Capital Funding",
};

export function PlatformCertificatesPage() {
  const { user, navigate } = usePlatform();
  const actorName = user?.name ?? "Platform Super Admin";
  const isReadOnly = getRoleWorkspaceProfile(user).accessLevel === "Read-only review";
  const liveTenants = useTenants();
  const KNOWN_TENANTS = useMemo(
    () =>
      liveTenants
        .filter((t) => t.id !== "platform")
        .map((t) => ({ id: t.id, name: t.name })),
    [liveTenants],
  );

  const state = useSyncExternalStore(
    subscribePlatformCerts,
    getPlatformCertsSnapshot,
    getPlatformCertsServerSnapshot,
  );

  const [activeTab, setActiveTab] = useState("templates");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    () => state.templates[0]?.id ?? "",
  );
  const [templateDialogOpen, setTemplateDialogOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<CertTemplateRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CertTemplateRecord | null>(null);

  // Registry filters & dialogs
  const [searchQuery, setSearchQuery] = useState("");
  const [tenantFilter, setTenantFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [inspectCert, setInspectCert] = useState<IssuedCertificateRecord | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<IssuedCertificateRecord | null>(null);

  // Issue dialog state
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueTenantId, setIssueTenantId] = useState("tenant-alpha");
  const [issueTemplateId, setIssueTemplateId] = useState(
    () => state.templates[0]?.id ?? "gtpl-funded-gold",
  );
  const [issueTraderName, setIssueTraderName] = useState("");
  const [issueTraderEmail, setIssueTraderEmail] = useState("");
  const [issueAccountId, setIssueAccountId] = useState("ALP-100K-9420");
  const [issueAccountSize, setIssueAccountSize] = useState("$100,000");
  const [issueChallengeName, setIssueChallengeName] = useState("2-Step Pro Evaluation");
  const [issuePayoutAmount, setIssuePayoutAmount] = useState("$6,250.00");
  const [issueProfitSplit, setIssueProfitSplit] = useState("85%");
  const [issueMetric, setIssueMetric] = useState("$100,000 Funded Account");
  const [issueError, setIssueError] = useState("");

  // Verification simulator state
  const [verifyInput, setVerifyInput] = useState("CERT-7A9C-4F12");

  // Policy draft
  const [domainDraft, setDomainDraft] = useState(state.policy.verificationDomainPattern);
  const [expiryDraft, setExpiryDraft] = useState(String(state.policy.defaultExpiryDays));

  const selectedTemplate = useMemo(
    () =>
      state.templates.find((t) => t.id === selectedTemplateId) ??
      state.templates[0] ??
      null,
    [state.templates, selectedTemplateId],
  );

  const filteredLedger = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.ledger.filter((row) => {
      if (tenantFilter !== "all" && row.tenantId !== tenantFilter) return false;
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (typeFilter !== "all" && row.certType !== typeFilter) return false;
      if (!q) return true;
      return (
        row.id.toLowerCase().includes(q) ||
        row.verificationCode.toLowerCase().includes(q) ||
        row.traderName.toLowerCase().includes(q) ||
        row.traderEmail.toLowerCase().includes(q) ||
        row.tenantName.toLowerCase().includes(q) ||
        row.accountId.toLowerCase().includes(q)
      );
    });
  }, [state.ledger, searchQuery, tenantFilter, statusFilter, typeFilter]);

  const verificationResult = useMemo(
    () => verifyCertificateByCode(verifyInput, state.ledger),
    [verifyInput, state.ledger],
  );

  const tenantSummary = useMemo(() => getTenantCertificateSummary(state), [state]);

  const kpis = useMemo(() => {
    const published = state.templates.filter((t) => t.publishedToFirms).length;
    const activeCerts = state.ledger.filter((c) => c.status === "active").length;
    const revokedCerts = state.ledger.filter((c) => c.status === "revoked").length;
    const totalScans = state.ledger.reduce((acc, c) => acc + c.verificationCount, 0);
    return { published, activeCerts, revokedCerts, totalScans };
  }, [state.templates, state.ledger]);

  const resolveTemplateForCert = (cert: IssuedCertificateRecord): CertTemplateRecord => {
    const found = state.templates.find((t) => t.id === cert.templateId);
    if (found) return found;
    return {
      id: cert.templateId,
      name: cert.templateName,
      description: "",
      certType: cert.certType,
      triggerEvent: "manual",
      theme: cert.certType === "payout" ? "obsidian-exec" : "classic-gold",
      scope: "platform_global",
      publishedToFirms: true,
      version: 1,
      active: true,
      autoIssueOnTrigger: false,
      fields: createDefaultCertFields(
        cert.certType,
        cert.certType === "payout" ? "obsidian-exec" : "classic-gold",
      ),
      qr: { enabled: state.policy.mandatoryQrSeal, x: 83, y: 77, size: 112, showLabel: true },
      signatory: {
        enabled: true,
        name: "Marcus Vance",
        title: "Chief Risk & Allocation Officer",
        signatureStyle: "script",
      },
      updatedAt: cert.issuedAt,
      updatedBy: cert.issuedBy,
    };
  };

  const handleSaveTemplate = (draft: {
    id?: string;
    name: string;
    description: string;
    certType: CertType;
    triggerEvent: CertTemplateRecord["triggerEvent"];
    theme: CertTemplateRecord["theme"];
    publishedToFirms: boolean;
    autoIssueOnTrigger: boolean;
    signatoryName: string;
    signatoryTitle: string;
    signatoryStyle: "script" | "serif" | "minimal";
    qrEnabled: boolean;
  }) => {
    if (draft.id) {
      const res = updateGlobalCertTemplate(
        draft.id,
        {
          name: draft.name,
          description: draft.description,
          certType: draft.certType,
          triggerEvent: draft.triggerEvent,
          theme: draft.theme,
          publishedToFirms: draft.publishedToFirms,
          autoIssueOnTrigger: draft.autoIssueOnTrigger,
          fields: createDefaultCertFields(draft.certType, draft.theme),
          qr: { enabled: draft.qrEnabled, x: 83, y: 77, size: 112, showLabel: true },
          signatory: {
            enabled: true,
            name: draft.signatoryName,
            title: draft.signatoryTitle,
            signatureStyle: draft.signatoryStyle,
          },
        },
        actorName,
      );
      if (res.ok) {
        setSelectedTemplateId(res.template.id);
        toast({
          title: "Global template updated",
          description: `${res.template.name} saved as v${res.template.version}.`,
        });
      }
    } else {
      const res = createGlobalCertTemplate({
        name: draft.name,
        description: draft.description,
        certType: draft.certType,
        triggerEvent: draft.triggerEvent,
        theme: draft.theme,
        publishedToFirms: draft.publishedToFirms,
        autoIssueOnTrigger: draft.autoIssueOnTrigger,
        signatoryName: draft.signatoryName,
        signatoryTitle: draft.signatoryTitle,
        signatoryStyle: draft.signatoryStyle,
        qrEnabled: draft.qrEnabled,
        actor: actorName,
      });
      if (res.ok) {
        setSelectedTemplateId(res.template.id);
        toast({
          title: "Global template created",
          description: res.template.publishedToFirms
            ? `${res.template.name} is now live for all prop firms.`
            : `${res.template.name} saved as internal draft.`,
        });
      }
    }
  };

  const handleIssueSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const tenant = KNOWN_TENANTS.find((t) => t.id === issueTenantId) ?? KNOWN_TENANTS[0];
    const res = issueCrossTenantCertificate({
      tenantId: tenant.id,
      tenantName: tenant.name,
      templateId: issueTemplateId,
      traderName: issueTraderName,
      traderEmail: issueTraderEmail,
      accountId: issueAccountId,
      accountSize: issueAccountSize,
      challengeName: issueChallengeName,
      payoutAmount: issuePayoutAmount,
      profitSplit: issueProfitSplit,
      metricDisplay: issueMetric,
      actor: actorName,
    });
    if (!res.ok) {
      setIssueError(res.error);
      return;
    }
    setIssueError("");
    setIssueOpen(false);
    setIssueTraderName("");
    setIssueTraderEmail("");
    setInspectCert(res.certificate);
    toast({
      title: "Certificate issued",
      description: `${res.certificate.verificationCode} issued to ${res.certificate.traderName} (${tenant.name}).`,
    });
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredLedger,
      [
        { key: "id", header: "Certificate ID", value: (r) => r.id },
        { key: "verificationCode", header: "Verification Code", value: (r) => r.verificationCode },
        { key: "tenantName", header: "Prop Firm", value: (r) => r.tenantName },
        { key: "traderName", header: "Trader", value: (r) => r.traderName },
        { key: "traderEmail", header: "Trader Email", value: (r) => r.traderEmail },
        { key: "certType", header: "Type", value: (r) => CERT_TYPE_LABELS[r.certType] },
        { key: "metricDisplay", header: "Metric", value: (r) => r.metricDisplay },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "verificationCount", header: "QR Scans", value: (r) => r.verificationCount },
        { key: "issuedAt", header: "Issued At", value: (r) => r.issuedAt },
      ],
      `platform-certificates-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const handleSavePolicy = () => {
    const days = Math.max(0, Number.parseInt(expiryDraft, 10) || 0);
    updatePlatformCertPolicy(
      {
        verificationDomainPattern: domainDraft.trim() || state.policy.verificationDomainPattern,
        defaultExpiryDays: days,
      },
      actorName,
    );
    toast({
      title: "Trust policy saved",
      description: "Global certificate security and verification rules are now active.",
    });
  };

  return (
    <Page>
      <PageContent className="space-y-5">
        {/* Editorial Command Header */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-600/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400"
                />
                {kpis.published} published templates · {kpis.activeCerts} active seals
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Certificate Governance
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Manage global white-label master templates, cross-tenant verification seals, maker-checker fraud revocations, and cryptographic issuance policies.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExportCsv}
              disabled={filteredLedger.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => setActiveTab("verify")}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Verify Code
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Ask Copilot
            </Button>
            {!isReadOnly ? (
              <Button
                size="sm"
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                onClick={() => {
                  setEditingTemplate(null);
                  setTemplateDialogOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                New Global Template
              </Button>
            ) : null}
          </div>
        </header>

        {/* 4-Column KPI Strip */}
        <section
          aria-label="Certificate governance metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Published Templates</span>
              <Award className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {kpis.published}
              <span className="ms-1.5 text-xs font-normal text-muted-foreground">
                / {state.templates.length} total
              </span>
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Synced to prop firm workspaces
            </p>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Credentials</span>
              <CheckCircle2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-emerald-700 dark:text-emerald-400">
              {kpis.activeCerts}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Valid on public ledger
            </p>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Revoked / Takedowns</span>
              <ShieldAlert className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-rose-700 dark:text-rose-400">
              {kpis.revokedCerts}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Two-operator revocation enforced
            </p>
          </div>
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Public QR Verifications</span>
              <Globe className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {kpis.totalScans}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Cumulative cross-tenant scans
            </p>
          </div>
        </section>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList>
            <TabsTrigger value="templates">
              Global Templates ({state.templates.length})
            </TabsTrigger>
            <TabsTrigger value="registry">
              Cross-Tenant Registry ({state.ledger.length})
            </TabsTrigger>
            <TabsTrigger value="verify">Verification Lookup</TabsTrigger>
            <TabsTrigger value="policy">Trust &amp; Compliance Policy</TabsTrigger>
          </TabsList>

          {/* ─────────── TAB 1: GLOBAL TEMPLATES ─────────── */}
          <TabsContent value="templates" className="space-y-4">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-2.5 lg:col-span-5">
                {state.templates.map((tpl) => {
                  const isSelected = selectedTemplate?.id === tpl.id;
                  const themeMeta = CERT_THEMES[tpl.theme];
                  return (
                    <div
                      key={tpl.id}
                      className={`rounded-lg border p-3.5 transition-colors ${
                        isSelected
                          ? "border-foreground/40 bg-accent/40"
                          : "border-border bg-card hover:bg-accent/20"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedTemplateId(tpl.id)}
                          className="text-start flex-1 min-w-0"
                        >
                          <p className="text-sm font-semibold truncate">{tpl.name}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">
                            {tpl.description}
                          </p>
                        </button>
                        <StatusBadge tone={tpl.publishedToFirms ? "success" : "muted"}>
                          {tpl.publishedToFirms ? "Published" : "Draft"}
                        </StatusBadge>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span>
                          {CERT_TYPE_LABELS[tpl.certType]} · {themeMeta?.label} · v{tpl.version}
                        </span>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            aria-label={`Edit ${tpl.name}`}
                            onClick={() => {
                              setEditingTemplate(tpl);
                              setTemplateDialogOpen(true);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            aria-label={`Clone ${tpl.name}`}
                            onClick={() => {
                              const copy = cloneGlobalCertTemplate(tpl.id, actorName);
                              if (copy) {
                                setSelectedTemplateId(copy.id);
                                toast({
                                  title: "Template cloned",
                                  description: `Created "${copy.name}".`,
                                });
                              }
                            }}
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700"
                            aria-label={`Delete ${tpl.name}`}
                            onClick={() => setDeleteTarget(tpl)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="lg:col-span-7">
                {selectedTemplate ? (
                  <div className="rounded-lg border border-border bg-card p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="text-base font-semibold">{selectedTemplate.name}</h2>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {CERT_TRIGGER_LABELS[selectedTemplate.triggerEvent]} · Updated{" "}
                          {formatCertDate(selectedTemplate.updatedAt)} by{" "}
                          {selectedTemplate.updatedBy}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2">
                          <Label
                            htmlFor="publish-toggle"
                            className="text-xs text-muted-foreground cursor-pointer"
                          >
                            Publish to Firms
                          </Label>
                          <Switch
                            id="publish-toggle"
                            checked={selectedTemplate.publishedToFirms}
                            onCheckedChange={(checked) => {
                              toggleGlobalTemplatePublished(
                                selectedTemplate.id,
                                checked,
                                actorName,
                              );
                              toast({
                                title: checked
                                  ? "Published to Prop Firms"
                                  : "Unpublished from catalog",
                                description: checked
                                  ? `${selectedTemplate.name} is now synced to every prop firm workspace.`
                                  : `${selectedTemplate.name} is now hidden from new firm adoptions.`,
                              });
                            }}
                          />
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditingTemplate(selectedTemplate);
                            setTemplateDialogOpen(true);
                          }}
                        >
                          <Pencil className="me-1.5 h-3.5 w-3.5" />
                          Edit
                        </Button>
                      </div>
                    </div>

                    <CertificateCanvas
                      template={selectedTemplate}
                      data={SAMPLE_PREVIEW_DATA}
                      verificationUrl={buildVerificationUrl(
                        SAMPLE_PREVIEW_DATA.verificationCode,
                        state.policy.verificationDomainPattern,
                        "alpha-capital",
                      )}
                      fingerprint="PF-8A3F-92C1-4E7B-D015"
                      showHashFooter={state.policy.showCryptographicHash}
                      showExportBar
                      onExportComplete={(fmt) =>
                        toast({
                          title: `Sample ${fmt.toUpperCase()} downloaded`,
                          description: `Exported "${selectedTemplate.name}" sample credential.`,
                        })
                      }
                    />
                  </div>
                ) : null}
              </div>
            </div>
          </TabsContent>

          {/* ─────────── TAB 2: CROSS-TENANT REGISTRY ─────────── */}
          <TabsContent value="registry" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search className="pointer-events-none absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search code, trader, email, account..."
                    className="ps-8 h-9"
                  />
                </div>
                <Select value={tenantFilter} onValueChange={setTenantFilter}>
                  <SelectTrigger className="w-[180px] h-9">
                    <SelectValue placeholder="All Tenants" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Prop Firms</SelectItem>
                    {KNOWN_TENANTS.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={typeFilter} onValueChange={setTypeFilter}>
                  <SelectTrigger className="w-[165px] h-9">
                    <SelectValue placeholder="All Types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    {(Object.keys(CERT_TYPE_LABELS) as CertType[]).map((k) => (
                      <SelectItem key={k} value={k}>
                        {CERT_TYPE_LABELS[k]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-[140px] h-9">
                    <SelectValue placeholder="All Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="revoked">Revoked</SelectItem>
                    <SelectItem value="superseded">Superseded</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={handleExportCsv}>
                  <Download className="me-1.5 h-4 w-4" />
                  Export CSV
                </Button>
                <Button size="sm" onClick={() => setIssueOpen(true)}>
                  <Award className="me-1.5 h-4 w-4" />
                  Issue Certificate
                </Button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-start text-xs text-muted-foreground">
                    <th className="px-4 py-3 font-medium">Code / Seal</th>
                    <th className="px-4 py-3 font-medium">Prop Firm</th>
                    <th className="px-4 py-3 font-medium">Trader</th>
                    <th className="px-4 py-3 font-medium">Credential &amp; Metric</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-end">Scans</th>
                    <th className="px-4 py-3 font-medium text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredLedger.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                        No certificates match your current filter criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredLedger.map((row) => (
                      <tr key={row.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-3 align-top">
                          <p className="font-mono text-xs font-semibold">{row.verificationCode}</p>
                          <p className="text-[11px] text-muted-foreground font-mono">{row.id}</p>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <p className="font-medium text-xs">{row.tenantName}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {formatCertDate(row.issuedAt)}
                          </p>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <p className="font-medium text-xs">{row.traderName}</p>
                          <p className="text-[11px] text-muted-foreground">{row.traderEmail}</p>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <p className="text-xs font-medium">{CERT_TYPE_LABELS[row.certType]}</p>
                          <p className="text-[11px] text-muted-foreground tabular-nums">
                            {row.metricDisplay} · {row.accountId}
                          </p>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <StatusBadge
                            tone={
                              row.status === "active"
                                ? "success"
                                : row.status === "revoked"
                                  ? "danger"
                                  : "warning"
                            }
                          >
                            {row.status.toUpperCase()}
                          </StatusBadge>
                          {row.revokedReason ? (
                            <p className="mt-1 max-w-[200px] truncate text-[11px] text-rose-600 dark:text-rose-400">
                              {row.revokedReason}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 align-top text-end tabular-nums text-xs">
                          {row.verificationCount}
                        </td>
                        <td className="px-4 py-3 align-top text-end">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              aria-label={`Inspect ${row.verificationCode}`}
                              onClick={() => setInspectCert(row)}
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                            {row.status === "active" ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700"
                                aria-label={`Revoke ${row.verificationCode}`}
                                onClick={() => setRevokeTarget(row)}
                              >
                                <ShieldAlert className="h-3.5 w-3.5" />
                              </Button>
                            ) : row.status === "revoked" ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs text-emerald-700 dark:text-emerald-400"
                                aria-label={`Reinstate ${row.verificationCode}`}
                                onClick={() => {
                                  const ok = reinstateCrossTenantCertificate(row.id, actorName);
                                  if (ok) {
                                    toast({
                                      title: "Certificate reinstated",
                                      description: `${row.verificationCode} is active again.`,
                                    });
                                  }
                                }}
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </TabsContent>

          {/* ─────────── TAB 3: PUBLIC VERIFICATION SIMULATOR ─────────── */}
          <TabsContent value="verify" className="space-y-4">
            <div className="rounded-lg border border-border bg-card p-5 space-y-4">
              <div className="max-w-xl space-y-1.5">
                <Label htmlFor="platform-verify-input">
                  Certificate Verification Code, ID, or Cryptographic Seal
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="platform-verify-input"
                    value={verifyInput}
                    onChange={(e) => setVerifyInput(e.target.value)}
                    placeholder="e.g. CERT-7A9C-4F12 or PCERT-9004"
                    className="font-mono"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setVerifyInput("CERT-5C2D-19A7")}
                  >
                    Test Revoked
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Simulates the public verification endpoint at{" "}
                  <span className="font-mono">{state.policy.verificationDomainPattern}</span>.
                </p>
              </div>

              <Separator />

              <div
                className={`rounded-lg border p-4 flex items-start gap-3 ${
                  verificationResult.status === "valid"
                    ? "border-emerald-500/40 bg-emerald-500/5"
                    : verificationResult.status === "revoked"
                      ? "border-rose-500/40 bg-rose-500/5"
                      : "border-amber-500/40 bg-amber-500/5"
                }`}
              >
                {verificationResult.status === "valid" ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                ) : verificationResult.status === "revoked" ? (
                  <XCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <p className="text-sm font-semibold">
                    {verificationResult.status === "valid"
                      ? "Authentic & Active Certificate"
                      : verificationResult.status === "revoked"
                        ? "Revoked Credential — Do Not Honor"
                        : verificationResult.status === "expired"
                          ? "Expired Credential"
                          : verificationResult.status === "superseded"
                            ? "Superseded Credential"
                            : "Unrecognized Certificate Code"}
                  </p>
                  <p className="text-xs text-muted-foreground">{verificationResult.message}</p>
                  {verificationResult.certificate ? (
                    <p className="text-[11px] font-mono text-muted-foreground pt-1">
                      Seal: {verificationResult.certificate.fingerprint} · Account:{" "}
                      {verificationResult.certificate.accountId} · Issued:{" "}
                      {formatCertDate(verificationResult.certificate.issuedAt)}
                    </p>
                  ) : null}
                </div>
              </div>

              {verificationResult.certificate ? (
                <div className="max-w-3xl">
                  <CertificateCanvas
                    template={resolveTemplateForCert(verificationResult.certificate)}
                    data={{
                      traderName: verificationResult.certificate.traderName,
                      accountSize: verificationResult.certificate.accountSize,
                      challengeName: verificationResult.certificate.challengeName,
                      payoutAmount: verificationResult.certificate.payoutAmount,
                      profitSplit: verificationResult.certificate.profitSplit,
                      issuedDateIso: verificationResult.certificate.issuedAt,
                      verificationCode: verificationResult.certificate.verificationCode,
                      firmName: verificationResult.certificate.tenantName,
                    }}
                    verificationUrl={buildVerificationUrl(
                      verificationResult.certificate.verificationCode,
                      state.policy.verificationDomainPattern,
                      verificationResult.certificate.tenantName,
                    )}
                    fingerprint={verificationResult.certificate.fingerprint}
                    showHashFooter={state.policy.showCryptographicHash}
                    showExportBar
                  />
                </div>
              ) : null}
            </div>
          </TabsContent>

          {/* ─────────── TAB 4: TRUST & COMPLIANCE POLICY ─────────── */}
          <TabsContent value="policy" className="space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="rounded-lg border border-border bg-card p-5 space-y-4 lg:col-span-6">
                <div className="flex items-center gap-2">
                  <FileCheck2 className="h-4 w-4 text-muted-foreground" />
                  <h2 className="text-sm font-semibold">Global Cryptographic &amp; Trust Rules</h2>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium">Mandatory QR Verification Seal</p>
                      <p className="text-[11px] text-muted-foreground">
                        Force scannable verification QR codes on every tenant-issued certificate
                      </p>
                    </div>
                    <Switch
                      checked={state.policy.mandatoryQrSeal}
                      onCheckedChange={(v) =>
                        updatePlatformCertPolicy({ mandatoryQrSeal: v }, actorName)
                      }
                    />
                  </div>
                  <Separator />
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium">Tamper-Evident Fingerprint Footer</p>
                      <p className="text-[11px] text-muted-foreground">
                        Print deterministic SHA-style seal hash along the bottom margin
                      </p>
                    </div>
                    <Switch
                      checked={state.policy.showCryptographicHash}
                      onCheckedChange={(v) =>
                        updatePlatformCertPolicy({ showCryptographicHash: v }, actorName)
                      }
                    />
                  </div>
                  <Separator />
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium">Auto-Revoke on Fraud / Chargeback</p>
                      <p className="text-[11px] text-muted-foreground">
                        Automatically invalidate payout credentials when a payout is reversed
                      </p>
                    </div>
                    <Switch
                      checked={state.policy.autoRevokeOnFraudChargeback}
                      onCheckedChange={(v) =>
                        updatePlatformCertPolicy({ autoRevokeOnFraudChargeback: v }, actorName)
                      }
                    />
                  </div>
                  <Separator />
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium">Allow Tenant Custom Backgrounds &amp; Fonts</p>
                      <p className="text-[11px] text-muted-foreground">
                        Permit prop firms to upload bespoke artwork and typography
                      </p>
                    </div>
                    <Switch
                      checked={state.policy.allowFirmCustomBackgrounds}
                      onCheckedChange={(v) =>
                        updatePlatformCertPolicy(
                          {
                            allowFirmCustomBackgrounds: v,
                            allowFirmCustomFonts: v,
                          },
                          actorName,
                        )
                      }
                    />
                  </div>
                  <Separator />
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium">Require Revocation Justification</p>
                      <p className="text-[11px] text-muted-foreground">
                        Enforce a logged audit reason on every cross-tenant revocation
                      </p>
                    </div>
                    <Switch
                      checked={state.policy.requireReasonOnRevoke}
                      onCheckedChange={(v) =>
                        updatePlatformCertPolicy({ requireReasonOnRevoke: v }, actorName)
                      }
                    />
                  </div>
                </div>

                <Separator />

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="verify-domain-pattern">Verification URL Pattern</Label>
                    <Input
                      id="verify-domain-pattern"
                      value={domainDraft}
                      onChange={(e) => setDomainDraft(e.target.value)}
                      className="font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="default-expiry-days">Default Expiry (days)</Label>
                    <Input
                      id="default-expiry-days"
                      type="number"
                      min={0}
                      value={expiryDraft}
                      onChange={(e) => setExpiryDraft(e.target.value)}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <p className="text-[11px] text-muted-foreground">
                    0 days = perpetual validity. Last updated{" "}
                    {formatCertDate(state.policy.updatedAt)}.
                  </p>
                  <Button size="sm" onClick={handleSavePolicy}>
                    Save Policy
                  </Button>
                </div>
              </div>

              <div className="space-y-6 lg:col-span-6">
                <div className="rounded-lg border border-border bg-card p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <Globe className="h-4 w-4 text-muted-foreground" />
                    <h2 className="text-sm font-semibold">Tenant Adoption &amp; Issuance Volume</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-border text-start text-muted-foreground">
                          <th className="py-2 font-medium">Prop Firm</th>
                          <th className="py-2 font-medium text-end">Issued</th>
                          <th className="py-2 font-medium text-end">Active</th>
                          <th className="py-2 font-medium text-end">Revoked</th>
                          <th className="py-2 font-medium text-end">QR Scans</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {tenantSummary.map((row) => (
                          <tr key={row.tenantId}>
                            <td className="py-2.5 font-medium">{row.tenantName}</td>
                            <td className="py-2.5 text-end tabular-nums">{row.totalIssued}</td>
                            <td className="py-2.5 text-end tabular-nums text-emerald-700 dark:text-emerald-400">
                              {row.activeCount}
                            </td>
                            <td className="py-2.5 text-end tabular-nums text-rose-700 dark:text-rose-400">
                              {row.revokedCount}
                            </td>
                            <td className="py-2.5 text-end tabular-nums">{row.verifications}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-card p-5 space-y-3">
                  <h2 className="text-sm font-semibold">Recent Governance Audit Trail</h2>
                  <div className="space-y-2.5 max-h-60 overflow-y-auto pe-1">
                    {state.audit.slice(0, 8).map((item) => (
                      <div
                        key={item.id}
                        className="rounded-md border border-border/70 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{item.target}</span>
                          <span className="text-[11px] text-muted-foreground">
                            {formatCertDate(item.timestamp)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {item.detail} · <span className="font-medium">{item.actor}</span>
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Global Template Editor Dialog */}
      <PlatformCertTemplateDialog
        open={templateDialogOpen}
        onOpenChange={setTemplateDialogOpen}
        editingTemplate={editingTemplate}
        mandatoryQrSeal={state.policy.mandatoryQrSeal}
        onSave={handleSaveTemplate}
      />

      {/* Delete Template Confirmation */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete global template?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes &ldquo;{deleteTarget?.name}&rdquo; from the platform catalog. Existing
              issued certificates remain verifiable in the ledger.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!deleteTarget) return;
                deleteGlobalCertTemplate(deleteTarget.id, actorName);
                toast({
                  title: "Template deleted",
                  description: `"${deleteTarget.name}" removed from catalog.`,
                });
                setDeleteTarget(null);
              }}
            >
              Delete Template
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Issue Cross-Tenant Certificate Dialog */}
      <Dialog open={issueOpen} onOpenChange={setIssueOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Issue Cross-Tenant Certificate</DialogTitle>
            <DialogDescription>
              Manually mint a verifiable credential with QR seal and cryptographic fingerprint on
              behalf of a prop firm tenant.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleIssueSubmit} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Prop Firm Tenant</Label>
                <Select value={issueTenantId} onValueChange={setIssueTenantId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {KNOWN_TENANTS.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Master Template</Label>
                <Select value={issueTemplateId} onValueChange={setIssueTemplateId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {state.templates.map((tpl) => (
                      <SelectItem key={tpl.id} value={tpl.id}>
                        {tpl.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="issue-trader-name">Trader Full Name</Label>
                <Input
                  id="issue-trader-name"
                  value={issueTraderName}
                  onChange={(e) => setIssueTraderName(e.target.value)}
                  placeholder="e.g. Nadia Vance"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="issue-trader-email">Trader Email</Label>
                <Input
                  id="issue-trader-email"
                  type="email"
                  value={issueTraderEmail}
                  onChange={(e) => setIssueTraderEmail(e.target.value)}
                  placeholder="nadia@example.com"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="issue-acct">Account ID</Label>
                <Input
                  id="issue-acct"
                  value={issueAccountId}
                  onChange={(e) => setIssueAccountId(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="issue-size">Account Size</Label>
                <Input
                  id="issue-size"
                  value={issueAccountSize}
                  onChange={(e) => setIssueAccountSize(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="issue-split">Profit Split</Label>
                <Input
                  id="issue-split"
                  value={issueProfitSplit}
                  onChange={(e) => setIssueProfitSplit(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="issue-challenge">Program / Challenge</Label>
                <Input
                  id="issue-challenge"
                  value={issueChallengeName}
                  onChange={(e) => setIssueChallengeName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="issue-payout">Payout Amount</Label>
                <Input
                  id="issue-payout"
                  value={issuePayoutAmount}
                  onChange={(e) => setIssuePayoutAmount(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="issue-metric">Achievement Summary</Label>
              <Input
                id="issue-metric"
                value={issueMetric}
                onChange={(e) => setIssueMetric(e.target.value)}
              />
            </div>

            {issueError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">{issueError}</p>
            ) : null}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIssueOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Mint &amp; Issue Certificate</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Inspect Issued Certificate Dialog */}
      <Dialog
        open={inspectCert !== null}
        onOpenChange={(open) => {
          if (!open) setInspectCert(null);
        }}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {inspectCert?.traderName} — {inspectCert?.verificationCode}
            </DialogTitle>
            <DialogDescription>
              {inspectCert?.tenantName} · {inspectCert ? CERT_TYPE_LABELS[inspectCert.certType] : ""}{" "}
              · Seal {inspectCert?.fingerprint}
            </DialogDescription>
          </DialogHeader>
          {inspectCert ? (
            <div className="space-y-4">
              {inspectCert.status === "revoked" ? (
                <div className="rounded-md border border-rose-500/40 bg-rose-500/5 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  Revoked by {inspectCert.revokedBy} on{" "}
                  {formatCertDate(inspectCert.revokedAt ?? inspectCert.issuedAt)} —{" "}
                  {inspectCert.revokedReason}
                </div>
              ) : null}
              <CertificateCanvas
                template={resolveTemplateForCert(inspectCert)}
                data={{
                  traderName: inspectCert.traderName,
                  accountSize: inspectCert.accountSize,
                  challengeName: inspectCert.challengeName,
                  payoutAmount: inspectCert.payoutAmount,
                  profitSplit: inspectCert.profitSplit,
                  issuedDateIso: inspectCert.issuedAt,
                  verificationCode: inspectCert.verificationCode,
                  firmName: inspectCert.tenantName,
                }}
                verificationUrl={buildVerificationUrl(
                  inspectCert.verificationCode,
                  state.policy.verificationDomainPattern,
                  inspectCert.tenantName,
                )}
                fingerprint={inspectCert.fingerprint}
                showHashFooter={state.policy.showCryptographicHash}
                showExportBar
                onExportComplete={(fmt) =>
                  toast({
                    title: `${fmt.toUpperCase()} downloaded`,
                    description: `Exported ${inspectCert.verificationCode}.${fmt}`,
                  })
                }
              />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Revoke Certificate via Maker-Checker */}
      {revokeTarget ? (
        <SensitiveActionDialog
          open
          onOpenChange={(open) => {
            if (!open) setRevokeTarget(null);
          }}
          actionKey="cert.revoke"
          title={`Revoke certificate ${revokeTarget.verificationCode}`}
          consequence={`Immediately invalidates the public QR verification seal for ${revokeTarget.traderName} across ${revokeTarget.tenantName}.`}
          blastRadius={[
            `Certificate ID: ${revokeTarget.id}`,
            `Trader: ${revokeTarget.traderName} (${revokeTarget.traderEmail})`,
            `Public verification lookups will return REVOKED — Do Not Honor`,
            "Two-operator approval required — the request expires in 10 minutes",
          ]}
          detail={`Cross-tenant revocation · ${revokeTarget.id}`}
          tenantId={revokeTarget.tenantId}
          requireReason
          twoOperator
          approvalPayload={{ certId: revokeTarget.id }}
          onExecute={() => undefined}
          onApprovalInitiated={() =>
            toast({
              title: "Certificate revocation pending approval",
              description:
                "A peer Super Admin must approve within 10 minutes in the Approval Center.",
            })
          }
        />
      ) : null}
    </Page>
  );
}
