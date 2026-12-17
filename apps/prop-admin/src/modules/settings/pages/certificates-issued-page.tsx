"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  buildVerificationUrl,
  CERT_TYPE_LABELS,
  createDefaultCertFields,
  formatCertDate,
  serializeCertificatesCsv,
  verifyCertificateByCode,
  type CertTemplateRecord,
  type CertType,
  type IssuedCertificateRecord,
} from "@pfaas/platform-core";
import {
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatusBadge,
  Textarea,
  triggerTextFileDownload,
} from "@pfaas/ui";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/audit";
import {
  getPropCertsServerSnapshot,
  getPropCertsSnapshot,
  issuePropCertificate,
  recordCertificateEmailResent,
  reinstatePropCertificate,
  reissuePropCertificate,
  revokePropCertificate,
  subscribePropCerts,
} from "@/lib/certificates-store";
import { Page, PageContent, PageHeader } from "@/components/platform/page";
import { Checkbox } from "@/components/ui/checkbox";
import { getTenantPayouts, getTenantTraders } from "@/lib/platform/mock-data";
import { toast } from "@/hooks/use-toast";
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Mail,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";

export function CertificatesIssuedPage() {
  const { tenant, user, navigate } = usePlatform();
  const firmId = tenant?.id ?? "tenant-alpha";
  const firmName = tenant?.name ?? "Alpha Capital Funding";
  const actorName = user?.name ?? "Firm Administrator";

  const state = useSyncExternalStore(
    subscribePropCerts,
    getPropCertsSnapshot,
    getPropCertsServerSnapshot,
  );

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // Modals
  const [issueOpen, setIssueOpen] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyCodeInput, setVerifyCodeInput] = useState(
    () => state.issued[0]?.verificationCode ?? "",
  );
  const [lookupDeltas, setLookupDeltas] = useState<Record<string, number>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = window.localStorage.getItem("pfaas:demo:cert-lookup-counts");
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
    } catch {
      return {};
    }
  });
  const [lastLookupAt, setLastLookupAt] = useState<string | null>(null);
  const [previewCert, setPreviewCert] = useState<IssuedCertificateRecord | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<IssuedCertificateRecord | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [revokeError, setRevokeError] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkIssueOpen, setBulkIssueOpen] = useState(false);
  const [bulkCohort, setBulkCohort] = useState<"passed" | "paid">("passed");
  const [bulkRevokeOpen, setBulkRevokeOpen] = useState(false);
  const [bulkRevokeReason, setBulkRevokeReason] = useState("");

  // Issue form state
  const [templateId, setTemplateId] = useState(() => state.templates[0]?.id ?? "");
  const [traderName, setTraderName] = useState("");
  const [traderEmail, setTraderEmail] = useState("");
  const [accountId, setAccountId] = useState("ALP-100K-9420");
  const [accountSize, setAccountSize] = useState("$100,000");
  const [challengeName, setChallengeName] = useState("2-Step Pro Evaluation");
  const [payoutAmount, setPayoutAmount] = useState("$0.00");
  const [profitSplit, setProfitSplit] = useState("85%");
  const [metricDisplay, setMetricDisplay] = useState("$100,000 Funded Account");
  const [notes, setNotes] = useState("");
  const [issueError, setIssueError] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.issued.filter((row) => {
      if (typeFilter !== "all" && row.certType !== typeFilter) return false;
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (!q) return true;
      return (
        row.id.toLowerCase().includes(q) ||
        row.verificationCode.toLowerCase().includes(q) ||
        row.traderName.toLowerCase().includes(q) ||
        row.traderEmail.toLowerCase().includes(q) ||
        row.accountId.toLowerCase().includes(q) ||
        row.metricDisplay.toLowerCase().includes(q)
      );
    });
  }, [state.issued, search, typeFilter, statusFilter]);

  const effectiveVerificationCount = (cert: IssuedCertificateRecord): number =>
    cert.verificationCount + (lookupDeltas[cert.id] ?? 0);

  const copyCryptographicHash = (cert: IssuedCertificateRecord) => {
    void navigator.clipboard?.writeText(cert.fingerprint);
    toast({
      title: "Cryptographic hash copied",
      description: `${cert.verificationCode} · ${cert.fingerprint}`,
    });
  };

  const kpis = useMemo(() => {
    const total = state.issued.length;
    const active = state.issued.filter((c) => c.status === "active").length;
    const revoked = state.issued.filter((c) => c.status === "revoked").length;
    const scans = state.issued.reduce(
      (sum, c) => sum + c.verificationCount + (lookupDeltas[c.id] ?? 0),
      0,
    );
    return { total, active, revoked, scans };
  }, [state.issued, lookupDeltas]);

  const verifyResult = useMemo(
    () => verifyCertificateByCode(verifyCodeInput, state.issued),
    [verifyCodeInput, state.issued],
  );

  const handleRecordVerificationLookup = () => {
    const matched = verifyResult.certificate;
    const now = new Date().toISOString();
    setLastLookupAt(now);
    if (!matched) {
      toast({
        title: "Certificate not found",
        description: `No ledger record matches "${verifyCodeInput.trim()}".`,
        variant: "destructive",
      });
      return;
    }
    setLookupDeltas((prev) => {
      const next = { ...prev, [matched.id]: (prev[matched.id] ?? 0) + 1 };
      try {
        window.localStorage.setItem("pfaas:demo:cert-lookup-counts", JSON.stringify(next));
      } catch { /* ignore */ }
      return next;
    });
    recordAudit({
      action: "Verified certificate authenticity",
      entity: "certificate",
      entityId: matched.id,
      summary: `Verification lookup for ${matched.verificationCode} (${matched.traderName}) returned ${verifyResult.status.toUpperCase()}.`,
      module: "settings",
    });
    toast({
      title: `Verification: ${verifyResult.status.replace("_", " ").toUpperCase()}`,
      description: `${matched.verificationCode} lookup logged (${matched.verificationCount + (lookupDeltas[matched.id] ?? 0) + 1} total lookups).`,
    });
  };

  const resolveTemplate = (cert: IssuedCertificateRecord): CertTemplateRecord => {
    const match = state.templates.find((t) => t.id === cert.templateId);
    if (match) return match;
    const theme = cert.certType === "payout" ? "obsidian-exec" : "classic-gold";
    return {
      id: cert.templateId,
      name: cert.templateName,
      description: "",
      certType: cert.certType,
      triggerEvent: "manual",
      theme,
      scope: "firm_local",
      publishedToFirms: false,
      version: 1,
      active: true,
      autoIssueOnTrigger: false,
      fields: createDefaultCertFields(cert.certType, theme),
      qr: { enabled: true, x: 83, y: 77, size: 112, showLabel: true },
      signatory: {
        enabled: true,
        name: "Claire Henderson",
        title: "Managing Director",
        signatureStyle: "script",
      },
      updatedAt: cert.issuedAt,
      updatedBy: cert.issuedBy,
    };
  };

  const handleIssueSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = issuePropCertificate({
      tenantId: firmId,
      tenantName: firmName,
      templateId: templateId || state.templates[0]?.id || "",
      traderName,
      traderEmail,
      accountId,
      accountSize,
      challengeName,
      payoutAmount,
      profitSplit,
      metricDisplay,
      notes,
      actor: actorName,
    });
    if (!res.ok) {
      setIssueError(res.error);
      return;
    }
    recordAudit({
      action: "Issued trader certificate",
      entity: "certificate",
      entityId: res.certificate.id,
      summary: `Issued ${res.certificate.templateName} (${res.certificate.verificationCode}) to ${res.certificate.traderName}.`,
    });
    setIssueError("");
    setIssueOpen(false);
    setTraderName("");
    setTraderEmail("");
    setNotes("");
    setVerifyCodeInput(res.certificate.verificationCode);
    setPreviewCert(res.certificate);
    toast({
      title: "Certificate issued",
      description: `${res.certificate.verificationCode} generated and delivered to ${res.certificate.traderEmail}.`,
    });
  };

  const handleConfirmRevoke = () => {
    if (!revokeTarget) return;
    const res = revokePropCertificate(revokeTarget.id, revokeReason, actorName);
    if (!res.ok) {
      setRevokeError(res.error);
      return;
    }
    recordAudit({
      action: "Revoked trader certificate",
      entity: "certificate",
      entityId: res.certificate.id,
      summary: `Revoked ${res.certificate.verificationCode} (${res.certificate.traderName}): ${res.certificate.revokedReason}`,
      severity: "warning",
    });
    setRevokeTarget(null);
    setRevokeReason("");
    setRevokeError("");
    toast({
      title: "Certificate revoked",
      description: `${res.certificate.verificationCode} is now invalid on public verification links.`,
    });
  };

  const handleExportCsv = () => {
    const csv = serializeCertificatesCsv(filtered);
    triggerTextFileDownload(
      csv,
      `${firmId}-issued-certificates-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    toast({
      title: "CSV exported",
      description: `Downloaded ${filtered.length} issued certificates.`,
    });
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBulkIssueCohort = () => {
    const tpl =
      state.templates.find((t) => t.certType === (bulkCohort === "paid" ? "payout" : "funded_trader")) ??
      state.templates[0];
    if (!tpl) return;
    const traders = getTenantTraders(firmId);
    const paidPayouts = getTenantPayouts(firmId).filter((p) => p.status === "paid" || p.status === "approved");
    const cohort =
      bulkCohort === "paid"
        ? paidPayouts.slice(0, 5).map((p) => ({
            traderName: p.traderName,
            traderEmail: traders.find((t) => t.id === p.traderId)?.email ?? `${p.traderName.toLowerCase().replace(/\s+/g, ".")}@traders.io`,
            accountId: p.accountId ?? `ALP-${p.reference}`,
            accountSize: "$100,000",
            payoutAmount: `$${p.amount.toLocaleString()}`,
            metricDisplay: `$${p.amount.toLocaleString()} Verified Payout`,
          }))
        : traders.filter((t) => t.status === "active").slice(0, 5).map((t) => ({
            traderName: t.name,
            traderEmail: t.email,
            accountId: `ALP-${t.id.toUpperCase()}`,
            accountSize: "$100,000",
            payoutAmount: "$0.00",
            metricDisplay: "Evaluation Passed · Funded Trader",
          }));

    let minted = 0;
    let latestCode: string | null = null;
    for (const member of cohort) {
      const res = issuePropCertificate({
        tenantId: firmId,
        tenantName: firmName,
        templateId: tpl.id,
        traderName: member.traderName,
        traderEmail: member.traderEmail,
        accountId: member.accountId,
        accountSize: member.accountSize,
        challengeName: bulkCohort === "paid" ? "Funded Payout Milestone" : "2-Step Evaluation Passed",
        payoutAmount: member.payoutAmount,
        profitSplit: "85%",
        metricDisplay: member.metricDisplay,
        actor: actorName,
      });
      if (res.ok) {
        minted += 1;
        latestCode = res.certificate.verificationCode;
      }
    }
    if (latestCode) {
      setVerifyCodeInput(latestCode);
    }
    recordAudit({
      action: "Bulk issued trader certificates",
      entity: "certificate",
      entityId: `cohort-${bulkCohort}`,
      summary: `Bulk issued ${minted} ${bulkCohort} cohort certificates using template "${tpl.name}".`,
    });
    setBulkIssueOpen(false);
    toast({
      title: `Bulk Issued ${minted} Certificates`,
      description: `Minted verifiable credentials for the ${bulkCohort === "paid" ? "Paid Payout" : "Passed Evaluation"} cohort.`,
    });
  };

  const handleBulkRevoke = () => {
    if (bulkRevokeReason.trim().length < 5) return;
    let count = 0;
    for (const id of selectedIds) {
      const res = revokePropCertificate(id, bulkRevokeReason.trim(), actorName);
      if (res.ok) count += 1;
    }
    recordAudit({
      action: "Bulk revoked trader certificates",
      entity: "certificate",
      entityId: `bulk-${count}`,
      summary: `Bulk revoked ${count} certificate(s): ${bulkRevokeReason.trim()}`,
      severity: "warning",
    });
    setSelectedIds([]);
    setBulkRevokeReason("");
    setBulkRevokeOpen(false);
    toast({
      title: `Revoked ${count} Certificate${count === 1 ? "" : "s"}`,
      description: "Verification links for all selected certificates are now invalidated.",
      variant: "destructive",
    });
  };

  return (
    <Page>
      <PageHeader
        title="Issued Certificates Registry"
        description="Mint verifiable trader credentials, inspect cryptographic QR seals, reissue replacements, revoke fraudulent awards, and export audit CSVs."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("certificate-management")}
            >
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Hub
            </Button>
            <Button variant="outline" size="sm" onClick={() => setVerifyOpen(true)}>
              <ShieldCheck className="mr-1.5 h-4 w-4" />
              Verify Code
            </Button>
            <Button variant="outline" size="sm" onClick={handleExportCsv}>
              <Download className="mr-1.5 h-4 w-4" />
              Export CSV
            </Button>
            <Button variant="outline" size="sm" onClick={() => setBulkIssueOpen(true)}>
              <Award className="mr-1.5 h-4 w-4" />
              Bulk Issue Cohort
            </Button>
            <Button size="sm" onClick={() => setIssueOpen(true)}>
              <Award className="mr-1.5 h-4 w-4" />
              Issue Certificate
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-5">
        {/* Compact KPI row */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">Total Issued</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{kpis.total}</p>
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">Active &amp; Verifiable</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {kpis.active}
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">Revoked</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-rose-700 dark:text-rose-400">
              {kpis.revoked}
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">Verification Lookups</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{kpis.scans}</p>
          </div>
        </div>

        {/* Filter bar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, trader, email, account..."
              className="pl-8 h-9"
            />
          </div>
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-[175px] h-9">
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
            <SelectTrigger className="w-[150px] h-9">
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

        {/* Bulk selection action bar */}
        {selectedIds.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/30 bg-rose-500/5 px-3 py-2 text-xs">
            <span className="font-medium">
              {selectedIds.length} certificate{selectedIds.length === 1 ? "" : "s"} selected
            </span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setSelectedIds([])}>
                Clear
              </Button>
              <Button size="sm" variant="destructive" className="h-7 text-xs" onClick={() => setBulkRevokeOpen(true)}>
                <XCircle className="mr-1 h-3.5 w-3.5" /> Bulk Revoke ({selectedIds.length})
              </Button>
            </div>
          </div>
        ) : null}

        {/* Registry Table */}
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
                <th className="w-10 px-3 py-3">
                  <Checkbox
                    checked={filtered.length > 0 && selectedIds.length === filtered.length}
                    onCheckedChange={(v) =>
                      setSelectedIds(v ? filtered.map((c) => c.id) : [])
                    }
                    aria-label="Select all certificates"
                  />
                </th>
                <th className="px-4 py-3 font-medium">Code / ID</th>
                <th className="px-4 py-3 font-medium">Trader</th>
                <th className="px-4 py-3 font-medium">Credential &amp; Metric</th>
                <th className="px-4 py-3 font-medium">Issued</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                    No issued certificates match your search filters.
                  </td>
                </tr>
              ) : (
                filtered.map((cert) => (
                  <tr key={cert.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-3 py-3 align-top">
                      <Checkbox
                        checked={selectedIds.includes(cert.id)}
                        onCheckedChange={() => toggleSelect(cert.id)}
                        aria-label={`Select ${cert.verificationCode}`}
                      />
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="font-mono text-xs font-semibold">{cert.verificationCode}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">{cert.id}</p>
                      <button
                        type="button"
                        onClick={() => copyCryptographicHash(cert)}
                        className="mt-1 inline-flex items-center gap-1 font-mono text-[10px] text-muted-foreground hover:text-foreground"
                        title={`Copy cryptographic hash: ${cert.fingerprint}`}
                        aria-label={`Copy cryptographic hash for ${cert.verificationCode}`}
                      >
                        <Copy className="h-2.5 w-2.5 shrink-0" />
                        <span className="max-w-[120px] truncate">{cert.fingerprint}</span>
                      </button>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="text-xs font-medium">{cert.traderName}</p>
                      <p className="text-[11px] text-muted-foreground">{cert.traderEmail}</p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="text-xs font-medium">{CERT_TYPE_LABELS[cert.certType]}</p>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        {cert.metricDisplay} · {cert.accountId}
                      </p>
                    </td>
                    <td className="px-4 py-3 align-top text-xs text-muted-foreground tabular-nums">
                      <p>{formatCertDate(cert.issuedAt)}</p>
                      <p className="text-[11px]">
                        Emails: {cert.emailSentCount} · Lookups: {effectiveVerificationCount(cert)}
                      </p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <StatusBadge
                        tone={
                          cert.status === "active"
                            ? "success"
                            : cert.status === "revoked"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {cert.status.toUpperCase()}
                      </StatusBadge>
                      {cert.revokedReason ? (
                        <p className="mt-1 max-w-[200px] truncate text-[11px] text-rose-600 dark:text-rose-400">
                          {cert.revokedReason}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 align-top text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2"
                          aria-label={`Preview ${cert.verificationCode}`}
                          onClick={() => setPreviewCert(cert)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2"
                          aria-label={`Open details for ${cert.verificationCode}`}
                          onClick={() => navigate(`certificate-detail?id=${cert.id}`)}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2"
                          aria-label={`Resend email for ${cert.verificationCode}`}
                          onClick={() => {
                            const updated = recordCertificateEmailResent(cert.id);
                            if (updated) {
                              recordAudit({
                                action: "Resent certificate email",
                                entity: "certificate",
                                entityId: cert.id,
                                summary: `Resent ${cert.verificationCode} to ${cert.traderEmail} (delivery #${updated.emailSentCount}).`,
                              });
                              toast({
                                title: "Email dispatched",
                                description: `Sent ${cert.verificationCode} to ${cert.traderEmail}.`,
                              });
                            }
                          }}
                        >
                          <Mail className="h-3.5 w-3.5" />
                        </Button>
                        {cert.status === "active" ? (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2"
                              aria-label={`Reissue ${cert.verificationCode}`}
                              onClick={() => {
                                const res = reissuePropCertificate(cert.id, actorName);
                                if (res.ok) {
                                  setVerifyCodeInput(res.replacement.verificationCode);
                                  recordAudit({
                                    action: "Reissued trader certificate",
                                    entity: "certificate",
                                    entityId: res.replacement.id,
                                    summary: `Superseded ${cert.id} with replacement ${res.replacement.id} (${res.replacement.verificationCode}).`,
                                  });
                                  toast({
                                    title: "Certificate reissued",
                                    description: `New code ${res.replacement.verificationCode} minted; previous credential marked superseded.`,
                                  });
                                }
                              }}
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-rose-600 hover:text-rose-700"
                              aria-label={`Revoke ${cert.verificationCode}`}
                              onClick={() => {
                                setRevokeTarget(cert);
                                setRevokeReason("");
                                setRevokeError("");
                              }}
                            >
                              <ShieldAlert className="h-3.5 w-3.5" />
                            </Button>
                          </>
                        ) : cert.status === "revoked" ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-emerald-700 dark:text-emerald-400"
                            aria-label={`Reinstate ${cert.verificationCode}`}
                            onClick={() => {
                              const ok = reinstatePropCertificate(cert.id);
                              if (ok) {
                                recordAudit({
                                  action: "Reinstated trader certificate",
                                  entity: "certificate",
                                  entityId: cert.id,
                                  summary: `Reinstated ${cert.verificationCode} for ${cert.traderName}.`,
                                });
                                toast({
                                  title: "Certificate reinstated",
                                  description: `${cert.verificationCode} is active again.`,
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
      </PageContent>

      {/* Issue Certificate Dialog */}
      <Dialog open={issueOpen} onOpenChange={setIssueOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Issue New Trader Certificate</DialogTitle>
            <DialogDescription>
              Mints a signed credential with a unique verification code, QR seal, and delivery log.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleIssueSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label>Certificate Template</Label>
              <Select
                value={templateId || state.templates[0]?.id}
                onValueChange={setTemplateId}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {state.templates.map((tpl) => (
                    <SelectItem key={tpl.id} value={tpl.id}>
                      {tpl.name} ({CERT_TYPE_LABELS[tpl.certType]})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="prop-issue-name">Trader Full Name</Label>
                <Input
                  id="prop-issue-name"
                  value={traderName}
                  onChange={(e) => setTraderName(e.target.value)}
                  placeholder="e.g. Jonas Lind"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prop-issue-email">Trader Email</Label>
                <Input
                  id="prop-issue-email"
                  type="email"
                  value={traderEmail}
                  onChange={(e) => setTraderEmail(e.target.value)}
                  placeholder="jonas@traders.io"
                  required
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="prop-issue-acct">Account ID</Label>
                <Input
                  id="prop-issue-acct"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prop-issue-size">Account Size</Label>
                <Input
                  id="prop-issue-size"
                  value={accountSize}
                  onChange={(e) => setAccountSize(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prop-issue-split">Profit Split</Label>
                <Input
                  id="prop-issue-split"
                  value={profitSplit}
                  onChange={(e) => setProfitSplit(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="prop-issue-challenge">Challenge Program</Label>
                <Input
                  id="prop-issue-challenge"
                  value={challengeName}
                  onChange={(e) => setChallengeName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prop-issue-payout">Payout Amount</Label>
                <Input
                  id="prop-issue-payout"
                  value={payoutAmount}
                  onChange={(e) => setPayoutAmount(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="prop-issue-metric">Achievement Metric</Label>
              <Input
                id="prop-issue-metric"
                value={metricDisplay}
                onChange={(e) => setMetricDisplay(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="prop-issue-notes">Internal Notes (optional)</Label>
              <Input
                id="prop-issue-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Manual recognition for Q1 consistency"
              />
            </div>
            {issueError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">{issueError}</p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIssueOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Mint &amp; Issue</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Live Preview & Download Dialog */}
      <Dialog
        open={previewCert !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewCert(null);
        }}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {previewCert?.traderName} — {previewCert?.verificationCode}
            </DialogTitle>
            <DialogDescription>
              {previewCert ? CERT_TYPE_LABELS[previewCert.certType] : ""} · Seal{" "}
              {previewCert?.fingerprint}
            </DialogDescription>
          </DialogHeader>
          {previewCert ? (
            <div className="space-y-3">
              <CertificateCanvas
                template={resolveTemplate(previewCert)}
                data={{
                  traderName: previewCert.traderName,
                  accountSize: previewCert.accountSize,
                  challengeName: previewCert.challengeName,
                  payoutAmount: previewCert.payoutAmount,
                  profitSplit: previewCert.profitSplit,
                  issuedDateIso: previewCert.issuedAt,
                  verificationCode: previewCert.verificationCode,
                  firmName: previewCert.tenantName,
                }}
                customFonts={state.fonts}
                verificationUrl={buildVerificationUrl(
                  previewCert.verificationCode,
                  state.policy.verificationDomainPattern,
                  previewCert.tenantName,
                )}
                fingerprint={previewCert.fingerprint}
                showHashFooter={state.policy.showCryptographicHash}
                showExportBar
                onExportComplete={(fmt) =>
                  toast({
                    title: `${fmt.toUpperCase()} downloaded`,
                    description: `Exported ${previewCert.verificationCode}.${fmt}.`,
                  })
                }
              />
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => copyCryptographicHash(previewCert)}
                >
                  <Copy className="mr-1.5 h-3.5 w-3.5" />
                  Copy Hash
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const url = buildVerificationUrl(
                      previewCert.verificationCode,
                      state.policy.verificationDomainPattern,
                      previewCert.tenantName,
                    );
                    void navigator.clipboard?.writeText(url);
                    toast({
                      title: "Verification URL copied",
                      description: url,
                    });
                  }}
                >
                  <Copy className="mr-1.5 h-3.5 w-3.5" />
                  Copy Verify URL
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    const targetId = previewCert.id;
                    setPreviewCert(null);
                    navigate(`certificate-detail?id=${targetId}`);
                  }}
                >
                  Open Full Detail
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Public Verification Lookup Dialog */}
      <Dialog open={verifyOpen} onOpenChange={setVerifyOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Verify Certificate Authenticity</DialogTitle>
            <DialogDescription>
              Enter a verification code, certificate ID, or seal hash to check live ledger status.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                handleRecordVerificationLookup();
              }}
            >
              <Input
                value={verifyCodeInput}
                onChange={(e) => setVerifyCodeInput(e.target.value)}
                placeholder="e.g. CERT-7A9C-4F12"
                className="font-mono"
              />
              <Button type="submit" size="sm" className="shrink-0">
                <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />
                Verify Lookup
              </Button>
            </form>
            <div
              className={`rounded-lg border p-4 flex items-start gap-3 ${
                verifyResult.status === "valid"
                  ? "border-emerald-500/40 bg-emerald-500/5"
                  : verifyResult.status === "revoked"
                    ? "border-rose-500/40 bg-rose-500/5"
                    : "border-amber-500/40 bg-amber-500/5"
              }`}
            >
              {verifyResult.status === "valid" ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : verifyResult.status === "revoked" ? (
                <XCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold capitalize">{verifyResult.status.replace("_", " ")}</p>
                  {verifyResult.certificate ? (
                    <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                      Lookups: {effectiveVerificationCount(verifyResult.certificate)}
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-muted-foreground">{verifyResult.message}</p>
                {verifyResult.certificate ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <p className="font-mono text-[11px] text-muted-foreground break-all">
                      Seal: {verifyResult.certificate.fingerprint} · Account:{" "}
                      {verifyResult.certificate.accountId}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => copyCryptographicHash(verifyResult.certificate!)}
                    >
                      <Copy className="mr-1 h-3 w-3" />
                      Copy Hash
                    </Button>
                  </div>
                ) : null}
                {lastLookupAt ? (
                  <p className="text-[10px] text-muted-foreground">
                    Last lookup logged at {new Date(lastLookupAt).toLocaleTimeString()}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVerifyOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Revoke Certificate Dialog */}
      <Dialog
        open={revokeTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRevokeTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Revoke Certificate</DialogTitle>
            <DialogDescription>
              Revoking <span className="font-mono">{revokeTarget?.verificationCode}</span>{" "}
              immediately marks it invalid on public QR lookups.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="prop-revoke-reason">Revocation Reason</Label>
            <Textarea
              id="prop-revoke-reason"
              rows={3}
              value={revokeReason}
              onChange={(e) => {
                setRevokeReason(e.target.value);
                setRevokeError("");
              }}
              placeholder="e.g. Payout voided following risk breach investigation..."
            />
            {revokeError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">{revokeError}</p>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevokeTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmRevoke}>
              Confirm Revocation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Issue Cohort Dialog */}
      <Dialog open={bulkIssueOpen} onOpenChange={setBulkIssueOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Bulk Issue Certificates (Cohort)</DialogTitle>
            <DialogDescription>
              Mint verifiable credentials in one batch for eligible traders and emit lifecycle receipts.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Target Cohort</Label>
              <Select
                value={bulkCohort}
                onValueChange={(v) => setBulkCohort(v as "passed" | "paid")}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="passed">Passed Evaluation Cohort (Active Funded Traders)</SelectItem>
                  <SelectItem value="paid">Paid Payout Cohort (Recent Approved/Paid Withdrawals)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkIssueOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleBulkIssueCohort}>
              <Award className="mr-1.5 h-4 w-4" /> Mint Cohort Batch
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Revoke Dialog */}
      <Dialog open={bulkRevokeOpen} onOpenChange={setBulkRevokeOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Bulk Revoke {selectedIds.length} Certificate(s)</DialogTitle>
            <DialogDescription>
              All selected verification codes will immediately return REVOKED on public QR lookups.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="bulk-revoke-reason">Revocation Reason (min 5 chars)</Label>
            <Textarea
              id="bulk-revoke-reason"
              rows={3}
              value={bulkRevokeReason}
              onChange={(e) => setBulkRevokeReason(e.target.value)}
              placeholder="e.g. Retroactive audit invalidated collusion cluster payouts..."
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkRevokeOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={bulkRevokeReason.trim().length < 5}
              onClick={handleBulkRevoke}
            >
              Confirm Bulk Revoke
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
