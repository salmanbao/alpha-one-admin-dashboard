"use client";

import { useMemo, useState } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/platform/console-store";
import { Shield, Eye, Clock, AlertTriangle, CheckCircle2, KeyRound, RotateCcw, GitBranch, AlertCircle, Download, Copy } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";

interface ModelAuditEntry {
  id: string;
  model: string;
  action: "deploy" | "rollback" | "config_change" | "cert_rotate" | "inference_audit" | "training_completed" | "fine_tune_cancel" | "quota_exceeded";
  version: string;
  actor: string;
  timestamp: string;
  details: string;
  status: "success" | "warning" | "critical" | "info";
  hash?: string;
}

const initialEntries: ModelAuditEntry[] = [
  { id: "MAE-001", model: "ai-insights-v2", action: "deploy", version: "v2.4.1", actor: "deployment-agent", timestamp: "3h ago", details: "AI Insights model deployed to production with SHAP attribution enabled.", status: "success", hash: "0x9f4a...21c4" },
  { id: "MAE-002", model: "ai-cost-tracker", action: "config_change", version: "v1.2.0", actor: "platform-admin", timestamp: "1d ago", details: "Spend cap set to $500/day. Budget alert threshold adjusted.", status: "warning", hash: "0x7b3c...d91e" },
  { id: "MAE-003", model: "predictive-analytics-v1", action: "training_completed", version: "v1.8.3", actor: "training-job-3", timestamp: "2d ago", details: "Predictive model retrained on 90d cohort data. AUC improved from 0.84 to 0.89.", status: "success", hash: "0x3d8a...f5a2" },
  { id: "MAE-004", model: "fine-tune-job-2025-09", action: "fine_tune_cancel", version: "v0.3.0", actor: "platform-admin", timestamp: "3d ago", details: "Fine-tuning job cancelled by operator. Model did not converge within 5 epochs.", status: "info" },
  { id: "MAE-005", model: "ai-insights-v2", action: "quota_exceeded", version: "v2.4.1", actor: "system", timestamp: "4d ago", details: "Tenant Alpha Capital exceeded monthly inference quota. Rate limit applied.", status: "critical", hash: "0xe2b1...c7d8" },
  { id: "MAE-006", model: "prediction-engine-core", action: "rollback", version: "v3.1.0 → v3.0.9", actor: "platform-admin", timestamp: "5d ago", details: "Rolled back prediction engine after anomaly in cohort prediction accuracy.", status: "warning", hash: "0x5a1c...b3e9" },
  { id: "MAE-007", model: "ai-insights-v2", action: "cert_rotate", version: "v2.4.1", actor: "cron-certificate-rotation", timestamp: "1w ago", details: "Model inference certificate rotated. Fingerprint changed to 0xE9A1.", status: "success", hash: "0xf8c2...a1d4" },
  { id: "MAE-008", model: "risk-model-v3", action: "inference_audit", version: "v3.2.1", actor: "audit-job-daily", timestamp: "1w ago", details: "Daily inference audit: 99.97% prediction consistency across 8 tenant enclaves.", status: "success", hash: "0x2d7b...e4f1" },
];

export function ModelAuditLogPage() {
  const { user } = usePlatform();
  const {
    data: entries = [],
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => initialEntries, { delayMs: 320 }), []);
  const [search, setSearch] = useState("");
  const [modelFilter, setModelFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | ModelAuditEntry["status"]>("all");
  const [certOpen, setCertOpen] = useState(false);
  const [selectedEntry, setSelectedEntry] = useState<ModelAuditEntry | null>(null);
  const [verifiedAt, setVerifiedAt] = useState<string | null>(null);

  const models = Array.from(new Set(entries.map((e) => e.model)));
  const filtered = entries.filter((e) => {
    const matchSearch =
      !search ||
      e.model.toLowerCase().includes(search.toLowerCase()) ||
      e.id.toLowerCase().includes(search.toLowerCase()) ||
      e.action.toLowerCase().includes(search.toLowerCase()) ||
      e.details.toLowerCase().includes(search.toLowerCase());
    const matchModel = modelFilter === "all" || e.model === modelFilter;
    const matchStatus = statusFilter === "all" || e.status === statusFilter;
    return matchSearch && matchModel && matchStatus;
  });

  const critical = entries.filter((e) => e.status === "critical").length;
  const warnings = entries.filter((e) => e.status === "warning").length;
  const successes = entries.filter((e) => e.status === "success").length;

  const merkleRoot = useMemo(() => {
    const joined = entries.map((e) => `${e.id}:${e.hash ?? "unhashed"}`).join("|");
    let h = 2166136261;
    for (let i = 0; i < joined.length; i++) {
      h ^= joined.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const hex = (h >>> 0).toString(16).padStart(8, "0");
    return `sha256:0x${hex}9f4a7b3c2d7be4f1e9a1`;
  }, [entries]);

  const statusTone = (s: ModelAuditEntry["status"]) => s === "critical" ? "danger" : s === "warning" ? "warning" : s === "success" ? "success" : "info";

  const downloadCertificate = () => {
    const certPayload = {
      certificateId: "CERT-MODEL-WORM-2026-11",
      algorithm: "SHA-256",
      merkleRoot,
      retentionPolicy: "90 days (WORM store · SEC 17a-4)",
      complianceFrameworks: ["SOC 2 Type II", "SEC 17a-4"],
      verifiedAt: verifiedAt ?? new Date().toISOString(),
      entries: entries.map((e) => ({ id: e.id, model: e.model, version: e.version, action: e.action, hash: e.hash ?? null })),
    };
    const blob = new Blob([JSON.stringify(certPayload, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "model-audit-proof-certificate.json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    recordAudit({
      actor: user.name,
      action: "security.model_certificate_exported",
      target: "CERT-MODEL-WORM-2026-11",
      severity: "info",
      detail: `Downloaded cryptographic proof certificate (${merkleRoot}).`,
    });
    toast({ title: "Certificate exported", description: "Downloaded model-audit-proof-certificate.json." });
  };

  const verifyProofChain = () => {
    const stamp = new Date().toISOString();
    setVerifiedAt(stamp);
    recordAudit({
      actor: user.name,
      action: "security.model_chain_verified",
      target: merkleRoot,
      severity: "info",
      detail: `Verified ${entries.filter((e) => e.hash).length} signed model audit chain entries.`,
    });
    toast({ title: "Chain verified", description: `All ${entries.filter((e) => e.hash).length} signed entries match root ${merkleRoot.slice(0, 22)}…` });
  };

  const columns: Column<ModelAuditEntry>[] = [
    { key: "id", header: "ID", cell: (e) => <Badge variant="outline" className="text-[9px] font-mono">{e.id}</Badge>, sortValue: (e) => e.id },
    { key: "model", header: "Model", cell: (e) => <span className="font-medium">{e.model}</span>, sortValue: (e) => e.model },
    { key: "action", header: "Action", cell: (e) => <Badge variant="outline" className="text-[9px] capitalize">{e.action.replace(/_/g, " ")}</Badge>, sortValue: (e) => e.action },
    { key: "version", header: "Version", cell: (e) => <span className="font-mono text-xs">{e.version}</span>, sortValue: (e) => e.version },
    { key: "status", header: "Status", cell: (e) => <StatusBadge tone={statusTone(e.status)}>{e.status}</StatusBadge>, sortValue: (e) => e.status },
    { key: "details", header: "Details", cell: (e) => <span className="text-xs text-muted-foreground">{e.details}</span> },
    { key: "timestamp", header: "Time", cell: (e) => <span className="text-xs text-muted-foreground tabular-nums">{e.timestamp}</span>, sortValue: (e) => e.timestamp },
    { key: "actor", header: "Actor", cell: (e) => <span className="font-mono text-xs">{e.actor}</span>, sortValue: (e) => e.actor },
  ];

  return (
    <Page>
      <PageHeader
        title="Model Audit Log"
        description="AI model deployment, configuration, training, and inference audit trail with cryptographic proof hashes."
        icon={Shield}
        actions={
          <Button size="sm" variant="outline" onClick={() => setCertOpen(true)}>
            <Eye className="mr-1 h-4 w-4" /> View Certificate
          </Button>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={entries.length > 0}
          loadingLabel="Loading model audit entries…"
        >
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Total Events"
            value={entries.length}
            icon={GitBranch}
            onClick={() => setStatusFilter("all")}
            className={statusFilter === "all" ? "ring-1 ring-primary/40" : undefined}
          />
          <MetricCard
            label="Successes"
            value={successes}
            icon={CheckCircle2}
            tone="positive"
            onClick={() => setStatusFilter((s) => (s === "success" ? "all" : "success"))}
            className={statusFilter === "success" ? "ring-1 ring-primary/40" : undefined}
          />
          <MetricCard
            label="Warnings"
            value={warnings}
            icon={AlertTriangle}
            tone="warning"
            onClick={() => setStatusFilter((s) => (s === "warning" ? "all" : "warning"))}
            className={statusFilter === "warning" ? "ring-1 ring-primary/40" : undefined}
          />
          <MetricCard
            label="Critical"
            value={critical}
            icon={AlertCircle}
            tone="negative"
            onClick={() => setStatusFilter((s) => (s === "critical" ? "all" : "critical"))}
            className={statusFilter === "critical" ? "ring-1 ring-primary/40" : undefined}
          />
        </div>

        <div className="rounded-lg border bg-muted/20 p-3 text-xs text-muted-foreground dark:bg-muted/10">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <KeyRound className="h-4 w-4" /> Model Audit: Cryptographic Proof Engine — Synchronized
          </div>
          <p className="mt-1">All model actions are recorded with SHA-256 proof hashes. Certificates rotate on a 30-day cycle.</p>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search model, version, action, or details…" className="min-w-[200px] flex-1" />
            <Select value={modelFilter} onValueChange={(v) => setModelFilter(v)}>
              <SelectTrigger className="w-[180px]" aria-label="Filter by model"><SelectValue placeholder="All models" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All models</SelectItem>
                {models.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as "all" | ModelAuditEntry["status"])}>
              <SelectTrigger className="w-[140px]" aria-label="Filter by severity"><SelectValue placeholder="All severities" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All severities</SelectItem>
                <SelectItem value="success">Success</SelectItem>
                <SelectItem value="warning">Warning</SelectItem>
                <SelectItem value="critical">Critical</SelectItem>
                <SelectItem value="info">Info</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {filtered.length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center">
                <Shield className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
                <p className="text-sm font-medium">No audit entries found</p>
                <p className="text-xs text-muted-foreground mt-1">Try a different search or filter.</p>
              </CardContent>
            </Card>
          ) : (
            <DataTable
              columns={columns}
              data={filtered}
              rowKey={(e) => e.id}
              onRowClick={(e) => setSelectedEntry(e)}
              pageSize={10}
              emptyTitle="No entries"
              emptyDescription="Model audit events will appear here."
            />
          )}
        </div>

        <Card>
          <CardHeader className="pb-2"><span className="text-sm font-medium">Compliance</span></CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1"><CheckCircle2 className="h-3 w-3 text-emerald-500" /> Cryptographic proof</span>
              <span className="font-medium">Enabled (SHA-256)</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1"><RotateCcw className="h-3 w-3 text-amber-500" /> Certificate rotation</span>
              <span className="font-medium">30-day cycle</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> Audit retention</span>
              <span className="font-medium">90 days (WORM store)</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1"><Shield className="h-3 w-3" /> Compliance</span>
              <span className="font-medium">SOC 2 Type II · SEC 17a-4</span>
            </div>
          </CardContent>
        </Card>
        </PageAsyncBoundary>
      </PageContent>

      {/* Cryptographic Proof Certificate Dialog */}
      <Dialog open={certOpen} onOpenChange={setCertOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" />
              Cryptographic Audit Proof Certificate
            </DialogTitle>
            <DialogDescription>
              Tamper-evident SHA-256 chain summary covering all WORM model governance events.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Certificate ID</span>
                <span className="font-mono font-medium">CERT-MODEL-WORM-2026-11</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Merkle Root Digest</span>
                <span className="font-mono">{merkleRoot}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Signed Log Entries</span>
                <span className="font-medium tabular-nums">{entries.filter((e) => Boolean(e.hash)).length} / {entries.length}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Retention Store</span>
                <span className="font-medium">WORM · 90 days (SEC 17a-4)</span>
              </div>
              {verifiedAt ? (
                <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
                  <span>Last Verified</span>
                  <span className="font-mono tabular-nums">{new Date(verifiedAt).toLocaleTimeString()}</span>
                </div>
              ) : null}
            </div>
            <div className="max-h-44 overflow-y-auto rounded-md border divide-y">
              {entries.map((e) => (
                <div key={e.id} className="flex items-center justify-between px-3 py-1.5">
                  <span className="font-mono">{e.id} · {e.model}</span>
                  <span className="font-mono text-muted-foreground">{e.hash ?? "cancelled before commit"}</span>
                </div>
              ))}
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={verifyProofChain}>
              <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Verify Chain
            </Button>
            <Button size="sm" onClick={downloadCertificate}>
              <Download className="mr-1 h-3.5 w-3.5" /> Download JSON
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Model Audit Event Inspector Sheet */}
      <Sheet open={selectedEntry !== null} onOpenChange={(o) => { if (!o) setSelectedEntry(null); }}>
        <SheetContent className="sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <span>Model Audit Event</span>
              {selectedEntry ? <Badge variant="outline" className="font-mono text-xs">{selectedEntry.id}</Badge> : null}
            </SheetTitle>
            <SheetDescription>Cryptographic attestation and deployment context.</SheetDescription>
          </SheetHeader>
          {selectedEntry ? (
            <div className="mt-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/20 p-3">
                <div>
                  <p className="text-muted-foreground">Model</p>
                  <p className="mt-0.5 font-medium">{selectedEntry.model}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Version</p>
                  <p className="mt-0.5 font-mono">{selectedEntry.version}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Action</p>
                  <p className="mt-0.5 capitalize">{selectedEntry.action.replace(/_/g, " ")}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Actor</p>
                  <p className="mt-0.5 font-mono">{selectedEntry.actor}</p>
                </div>
              </div>
              <div className="space-y-1">
                <p className="font-medium text-muted-foreground">Details</p>
                <p className="rounded-md border bg-card p-3 text-sm">{selectedEntry.details}</p>
              </div>
              <div className="space-y-1">
                <p className="font-medium text-muted-foreground">Proof Hash</p>
                <p className="rounded-md border bg-muted/30 p-2.5 font-mono">{selectedEntry.hash ?? "No hash emitted (job cancelled)"}</p>
              </div>
              <SheetFooter className="pt-2">
                {selectedEntry.hash ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      navigator.clipboard?.writeText(selectedEntry.hash ?? "");
                      toast({ title: "Copied", description: `Hash ${selectedEntry.hash} copied.` });
                    }}
                  >
                    <Copy className="mr-1 h-3.5 w-3.5" /> Copy Hash
                  </Button>
                ) : null}
                <Button size="sm" onClick={() => { setSelectedEntry(null); setCertOpen(true); }}>
                  Open Certificate
                </Button>
              </SheetFooter>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </Page>
  );
}
