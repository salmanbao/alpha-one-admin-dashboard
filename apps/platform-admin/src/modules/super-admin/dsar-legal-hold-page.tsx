"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileCheck2,
  Lock,
  Play,
  Plus,
  Search,
  Shield,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { toast } from "@/hooks/use-toast";
import {
  createDsarRequest,
  executeDsarWorkflow,
  useEnterpriseFleet,
  type DsarRequest,
} from "@/lib/platform/enterprise-fleet-store";
import { evaluateDsarLegalHold } from "@/lib/platform/enterprise-fleet-logic";

export function DsarLegalHoldPage() {
  const { user } = usePlatform();
  const canManageDsar = can(["*", "platform.security.manage", "platform.audit.*"], user);
  const { dsarRequests } = useEnterpriseFleet();

  const [searchQuery, setSearchQuery] = useState("");
  const [queueFilter, setQueueFilter] = useState<"all" | "open" | "legal_hold" | "completed">("all");
  const [newDialogOpen, setNewDialogOpen] = useState(false);
  const [regulation, setRegulation] = useState<DsarRequest["regulation"]>("GDPR");
  const [requestType, setRequestType] = useState<DsarRequest["requestType"]>("erasure");
  const [traderName, setTraderName] = useState("");
  const [traderEmail, setTraderEmail] = useState("");
  const [lastPayoutYear, setLastPayoutYear] = useState("2025");
  const [hasActiveDispute, setHasActiveDispute] = useState(false);

  const summary = useMemo(() => {
    const open = dsarRequests.filter((r) => r.status === "intake" || r.status === "verifying").length;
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
    return { open, legalHolds, completed };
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
      if (queueFilter === "completed" && r.status !== "completed" && r.status !== "legal_hold_partial") return false;
      if (!q) return true;
      return (
        r.id.toLowerCase().includes(q) ||
        r.traderName.toLowerCase().includes(q) ||
        r.traderEmail.toLowerCase().includes(q) ||
        r.regulation.toLowerCase().includes(q)
      );
    });
  }, [dsarRequests, searchQuery, queueFilter]);

  const handleLogRequest = () => {
    if (!traderName.trim() || !traderEmail.trim()) {
      toast({
        title: "Missing data subject details",
        description: "Enter trader full name and verified email address.",
        variant: "destructive",
      });
      return;
    }
    const yr = lastPayoutYear.trim() ? Number(lastPayoutYear) : undefined;
    const created = createDsarRequest(
      {
        regulation,
        requestType,
        traderName: traderName.trim(),
        traderEmail: traderEmail.trim(),
        tenantIds: ["tenant-alpha", "tenant-beta"],
        lastPayoutYear: Number.isFinite(yr) ? yr : undefined,
        hasActiveDispute,
      },
      user.name,
    );
    toast({
      title: `Logged ${created.id}`,
      description: `${created.regulation} ${created.requestType} queued with 30-day statutory SLA.`,
    });
    setTraderName("");
    setTraderEmail("");
    setNewDialogOpen(false);
  };

  const handleExecute = (req: DsarRequest) => {
    const updated = executeDsarWorkflow(req.id, user.name);
    if (!updated) return;
    toast({
      title: `DSAR ${updated.id} orchestrated`,
      description:
        updated.status === "legal_hold_partial"
          ? `Marketing PII erased; 7-year AML/tax ledger preserved under statutory hold. Proof: ${updated.certificateHash}`
          : `Full multi-tenant erasure completed across all downstream systems. Proof: ${updated.certificateHash}`,
    });
  };

  const handleDownloadCertificate = (req: DsarRequest) => {
    const dec = evaluateDsarLegalHold({
      requestId: req.id,
      traderEmail: req.traderEmail,
      lastPayoutYear: req.lastPayoutYear,
      hasActiveDispute: req.hasActiveDispute,
    });
    const content = [
      "CRYPTOGRAPHIC PROOF OF DATA SUBJECT ERASURE & LEGAL HOLD",
      `Request ID: ${req.id}`,
      `Regulation: ${req.regulation}`,
      `Subject: ${req.traderName} <${req.traderEmail}>`,
      `Tenants Covered: ${req.tenantIds.join(", ")}`,
      `Status: ${req.status}`,
      `Proof Fingerprint: ${req.certificateHash ?? dec.certificateHash}`,
      `AML/Tax 7-Year Legal Hold Preserved: ${dec.mustPreserveAmlTaxLedger ? `YES (until ${dec.legalHoldExpiresYear})` : "NO (Hard Purged)"}`,
      "",
      "DOWNSTREAM SYSTEM EXECUTION LOG:",
      ...req.downstreamSystems.map((s) => `- ${s.system}: ${s.status.toUpperCase()}`),
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${req.id}-erasure-certificate.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast({
      title: "Proof-of-erasure certificate downloaded",
      description: `${req.id}-erasure-certificate.txt saved with hash ${req.certificateHash ?? dec.certificateHash}.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Cross-Tenant DSAR (Right-to-Erasure) & Legal Hold Orchestrator"
        description="Execute GDPR/CCPA access and deletion workflows across Trader Portal, Prop Admin, Postgres, S3 backups, Sumsub, and Klaviyo while automatically protecting mandatory 7-year AML/tax legal holds."
        icon={Shield}
        actions={
          canManageDsar ? (
            <Button size="sm" onClick={() => setNewDialogOpen(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Log DSAR Request
            </Button>
          ) : (
            <Badge variant="outline" className="text-xs font-normal text-muted-foreground">
              Read-only review
            </Badge>
          )
        }
      />

      <PageContent>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Open DSAR Queue"
            value={summary.open}
            deltaLabel="Tracked against 30-day SLA"
            icon={Shield}
            tone={summary.open > 0 ? "warning" : "positive"}
            onClick={() => setQueueFilter((f) => (f === "open" ? "all" : "open"))}
            className={queueFilter === "open" ? "ring-1 ring-primary/40" : undefined}
          />
          <MetricCard
            label="AML/Tax Legal Holds"
            value={summary.legalHolds}
            deltaLabel="7-year financial records locked"
            icon={Lock}
            tone="warning"
            onClick={() => setQueueFilter((f) => (f === "legal_hold" ? "all" : "legal_hold"))}
            className={queueFilter === "legal_hold" ? "ring-1 ring-primary/40" : undefined}
          />
          <MetricCard
            label="Completed & Certified"
            value={summary.completed}
            deltaLabel="Cryptographic proof issued"
            icon={FileCheck2}
            tone="positive"
            onClick={() => setQueueFilter((f) => (f === "completed" ? "all" : "completed"))}
            className={queueFilter === "completed" ? "ring-1 ring-primary/40" : undefined}
          />
          <MetricCard
            label="Downstream Connectors"
            value="4 Systems"
            deltaLabel="Klaviyo · Tickets · Sumsub · Ledger"
            icon={CheckCircle2}
            onClick={() => setQueueFilter("all")}
            className={queueFilter === "all" ? "ring-1 ring-primary/40" : undefined}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search request ID, trader name, email, or regulation…"
              className="pl-8"
              aria-label="Search DSAR requests"
            />
          </div>
          <Select value={queueFilter} onValueChange={(v) => setQueueFilter(v as typeof queueFilter)}>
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
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Data Subject Requests &amp; Automated Legal Hold Matrix</CardTitle>
            <CardDescription>
              Traders with funded payouts within the last 7 years or open chargeback disputes have their marketing PII anonymized while AML/KYC and W-8BEN/1099 ledgers remain immutably preserved.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Request &amp; Data Subject</TableHead>
                  <TableHead>Regulation / SLA</TableHead>
                  <TableHead>AML / Tax Hold Policy</TableHead>
                  <TableHead>Downstream Orchestration</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Execution</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRequests.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                      No DSAR requests match the current filters.
                    </TableCell>
                  </TableRow>
                ) : filteredRequests.map((req) => {
                  const dec = evaluateDsarLegalHold({
                    requestId: req.id,
                    traderEmail: req.traderEmail,
                    lastPayoutYear: req.lastPayoutYear,
                    hasActiveDispute: req.hasActiveDispute,
                  });
                  const isDone = req.status === "completed" || req.status === "legal_hold_partial";
                  return (
                    <TableRow key={req.id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold">{req.id}</span>
                          <span className="font-medium">{req.traderName}</span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {req.traderEmail} · {req.tenantIds.length} tenant(s)
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        <StatusBadge tone="info">{req.regulation}</StatusBadge>
                        <div className="mt-1 font-mono text-muted-foreground">Due {req.slaDueAt}</div>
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
                        <div className="space-y-1 text-xs">
                          {req.downstreamSystems.map((sys) => (
                            <div key={sys.system} className="flex items-center justify-between gap-2">
                              <span className="text-muted-foreground">{sys.system}</span>
                              <span className="font-mono text-[11px] uppercase">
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
                      <TableCell className="text-right">
                        {isDone ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleDownloadCertificate(req)}
                          >
                            <Download className="mr-1.5 h-3.5 w-3.5" />
                            Proof Cert
                          </Button>
                        ) : canManageDsar ? (
                          <Button size="sm" onClick={() => handleExecute(req)}>
                            <Play className="mr-1.5 h-3.5 w-3.5" />
                            Run Erasure
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">Pending security officer</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </PageContent>

      <Dialog open={newDialogOpen} onOpenChange={setNewDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Log Cross-Tenant DSAR Request</DialogTitle>
            <DialogDescription>
              Register a verified GDPR/CCPA data subject request and compute statutory 7-year AML/tax legal holds.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Regulation</Label>
                <Select value={regulation} onValueChange={(v) => setRegulation(v as DsarRequest["regulation"])}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="GDPR">GDPR (EU)</SelectItem>
                    <SelectItem value="UK-GDPR">UK-GDPR</SelectItem>
                    <SelectItem value="CCPA">CCPA / CPRA (US)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Request Type</Label>
                <Select value={requestType} onValueChange={(v) => setRequestType(v as DsarRequest["requestType"])}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="erasure">Right to Erasure</SelectItem>
                    <SelectItem value="access_export">Data Portability Export</SelectItem>
                    <SelectItem value="rectification">Rectification</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="ds-name">Trader Full Name</Label>
                <Input id="ds-name" value={traderName} onChange={(e) => setTraderName(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ds-email">Trader Email</Label>
                <Input id="ds-email" type="email" value={traderEmail} onChange={(e) => setTraderEmail(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ds-yr">Last Funded Payout Year (leave blank if never paid out)</Label>
              <Input id="ds-yr" placeholder="e.g. 2025" value={lastPayoutYear} onChange={(e) => setLastPayoutYear(e.target.value)} />
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <p className="text-sm font-medium">Active Chargeback / Legal Dispute</p>
                <p className="text-xs text-muted-foreground">Enforces litigation hold on trade and payment evidence</p>
              </div>
              <Switch checked={hasActiveDispute} onCheckedChange={setHasActiveDispute} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleLogRequest}>Log Request</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
