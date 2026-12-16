"use client";

import { useEffect, useMemo, useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/platform/status";
import { DataTable, type Column } from "@/components/platform/data-table";
import { AlertTriangle, Eye, Users, ShieldCheck } from "lucide-react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/platform/console-store";
import { toast } from "@/hooks/use-toast";

type TriageStatus = "open" | "investigating" | "escalated_to_tenant" | "dismissed";

interface TriageRecord {
  status: TriageStatus;
  notes: string;
  updatedAt: string;
  updatedBy: string;
}

interface AbuseSignal {
  id: string;
  type: string;
  severity: "critical" | "high" | "medium";
  detail: string;
  affectedTenants: string[];
  evidence: string;
  detectedAt: string;
}

const TRIAGE_STORAGE_KEY = "pfaas:platform-admin:abuse-signals";
const LEGACY_ABUSE_KEY = "pfaas.abuseSignals.triage";

const signals: AbuseSignal[] = [
  { id: "AB-001", type: "Shared IP cluster", severity: "critical", detail: "12 accounts across 3 tenants share IP 198.51.100.42", affectedTenants: ["Alpha Capital", "Beta Trading", "Gamma Futures"], evidence: "IP fingerprint match · 3 tenants · 12 accounts", detectedAt: "2h ago" },
  { id: "AB-002", type: "Device cluster", severity: "high", detail: "Browser fingerprint matches across 5 accounts on 2 tenants", affectedTenants: ["Alpha Capital", "Beta Trading"], evidence: "Canvas fingerprint + UA match · 5 accounts", detectedAt: "6h ago" },
  { id: "AB-003", type: "Cross-tenant pattern", severity: "medium", detail: "Trader 'Liam Smith' has similar trading patterns on Alpha and Beta", affectedTenants: ["Alpha Capital", "Beta Trading"], evidence: "Position correlation 87% · same symbols · same timing", detectedAt: "1d ago" },
  { id: "AB-004", type: "Suspicious relationship", severity: "high", detail: "Payout destination wallet matches across 3 traders on 2 tenants", affectedTenants: ["Beta Trading", "Gamma Futures"], evidence: "Wallet address match · 3 traders · 2 tenants", detectedAt: "2d ago" },
  { id: "AB-005", type: "Repeated fraud pattern", severity: "critical", detail: "Challenge purchase → immediate payout → chargeback pattern detected 4 times", affectedTenants: ["Gamma Futures"], evidence: "Chargeback rate 8.2% (normal <0.5%) · 4 cases in 7d", detectedAt: "3d ago" },
];

const sevTone = (s: AbuseSignal["severity"]) =>
  s === "critical" ? "danger" : s === "high" ? "warning" : "info";

const statusTone = (st: TriageStatus) =>
  st === "escalated_to_tenant"
    ? "danger"
    : st === "investigating"
      ? "warning"
      : st === "dismissed"
        ? "muted"
        : "info";

const statusLabel: Record<TriageStatus, string> = {
  open: "Open",
  investigating: "Investigating",
  escalated_to_tenant: "Escalated",
  dismissed: "Dismissed",
};

export function AbuseSignalsPage() {
  const { user } = usePlatform();
  const {
    data: rows,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => signals, { delayMs: 250 }), []);

  const [triageMap, setTriageMap] = useState<Record<string, TriageRecord>>({});
  const [selectedSignal, setSelectedSignal] = useState<AbuseSignal | null>(null);
  const [draftStatus, setDraftStatus] = useState<TriageStatus>("investigating");
  const [draftNotes, setDraftNotes] = useState("");

  useEffect(() => {
    try {
      const saved =
        window.localStorage.getItem(TRIAGE_STORAGE_KEY) ??
        window.localStorage.getItem(LEGACY_ABUSE_KEY);
      if (saved) {
        setTriageMap(JSON.parse(saved));
        if (!window.localStorage.getItem(TRIAGE_STORAGE_KEY)) {
          window.localStorage.setItem(TRIAGE_STORAGE_KEY, saved);
        }
      }
    } catch {
      /* ignore corrupt storage */
    }
  }, []);

  const openSignal = (signal: AbuseSignal) => {
    const existing = triageMap[signal.id];
    setSelectedSignal(signal);
    setDraftStatus(existing?.status ?? "open");
    setDraftNotes(existing?.notes ?? "");
  };

  const handleSaveTriage = () => {
    if (!selectedSignal) return;
    const record: TriageRecord = {
      status: draftStatus,
      notes: draftNotes.trim(),
      updatedAt: new Date().toISOString(),
      updatedBy: user.name,
    };
    const next = { ...triageMap, [selectedSignal.id]: record };
    setTriageMap(next);
    try {
      window.localStorage.setItem(TRIAGE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    recordAudit({
      actor: user.name,
      action: "abuse_signal.triaged",
      target: selectedSignal.id,
      severity: draftStatus === "escalated_to_tenant" ? "critical" : "warning",
      detail: `Set abuse signal ${selectedSignal.id} (${selectedSignal.type}) to ${statusLabel[draftStatus]}${record.notes ? ` — ${record.notes}` : ""}`,
    });
    toast({
      title: "Triage updated",
      description: `${selectedSignal.id} marked as ${statusLabel[draftStatus]}.`,
    });
    setSelectedSignal(null);
  };

  const columns: Column<AbuseSignal>[] = useMemo(
    () => [
      {
        key: "type",
        header: "Signal",
        cell: (s) => (
          <div>
            <p className="font-medium">{s.type}</p>
            <p className="font-mono text-[10px] text-muted-foreground">{s.id}</p>
          </div>
        ),
        sortValue: (s) => s.type,
      },
      {
        key: "severity",
        header: "Severity",
        cell: (s) => <StatusBadge tone={sevTone(s.severity)}>{s.severity}</StatusBadge>,
        sortValue: (s) => s.severity,
      },
      {
        key: "status",
        header: "Triage",
        cell: (s) => {
          const st = triageMap[s.id]?.status ?? "open";
          return <StatusBadge tone={statusTone(st)}>{statusLabel[st]}</StatusBadge>;
        },
        sortValue: (s) => triageMap[s.id]?.status ?? "open",
      },
      { key: "detail", header: "Detail", cell: (s) => <span className="text-xs text-muted-foreground">{s.detail}</span> },
      {
        key: "tenants",
        header: "Affected",
        cell: (s) => (
          <div className="flex flex-wrap gap-1">
            {s.affectedTenants.map((t) => (
              <Badge key={t} variant="outline" className="text-[9px]">{t}</Badge>
            ))}
          </div>
        ),
      },
      { key: "evidence", header: "Evidence", cell: (s) => <span className="font-mono text-xs text-muted-foreground">{s.evidence}</span> },
      { key: "detectedAt", header: "Detected", cell: (s) => <span className="text-xs text-muted-foreground tabular-nums">{s.detectedAt}</span>, sortValue: (s) => s.detectedAt },
      {
        key: "inspect",
        header: "",
        cell: (s) => (
          <Button size="sm" variant="outline" className="text-xs" onClick={(e) => { e.stopPropagation(); openSignal(s); }}>
            Investigate
          </Button>
        ),
      },
    ],
    [triageMap],
  );

  const critical = rows?.filter((s) => s.severity === "critical").length ?? 0;
  const high = rows?.filter((s) => s.severity === "high").length ?? 0;
  const escalated = (rows ?? []).filter((s) => triageMap[s.id]?.status === "escalated_to_tenant").length;

  return (
    <Page>
      <PageHeader title="Cross-Tenant Abuse Signals" description="Observe, triage, and escalate cross-tenant abuse patterns across prop firm tenants." icon={AlertTriangle} />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={rows !== undefined}
          loadingLabel="Loading abuse signals…"
        >
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard label="Total Signals" value={rows?.length ?? 0} icon={AlertTriangle} />
            <MetricCard label="Critical" value={critical} icon={AlertTriangle} tone={critical > 0 ? "negative" : "positive"} />
            <MetricCard label="High Severity" value={high} icon={Eye} tone={high > 0 ? "warning" : "positive"} />
            <MetricCard
              label={escalated > 0 ? "Escalated Cases" : "Tenants Affected"}
              value={escalated > 0 ? escalated : new Set((rows ?? []).flatMap((s) => s.affectedTenants)).size}
              icon={escalated > 0 ? ShieldCheck : Users}
            />
          </div>

          <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">Observation & Tenant Coordination</p>
            <p className="mt-1">The platform console observes cross-tenant telemetry and coordinates escalations. Tenant-level trader bans remain owned by each firm; click any signal below to investigate and record triage notes.</p>
          </div>

          <Card>
            <CardHeader className="pb-2"><span className="text-sm font-medium">Active abuse signals</span></CardHeader>
            <CardContent>
              <DataTable
                columns={columns}
                data={rows ?? []}
                rowKey={(s) => s.id}
                onRowClick={openSignal}
                searchableText={(s) => `${s.id} ${s.type} ${s.detail} ${s.evidence} ${s.affectedTenants.join(" ")}`}
                searchPlaceholder="Search signals…"
                pageSize={10}
                emptyTitle="No signals"
                emptyDescription="Abuse signals will appear here when detected."
              />
            </CardContent>
          </Card>
        </PageAsyncBoundary>

        <Sheet open={!!selectedSignal} onOpenChange={(open) => !open && setSelectedSignal(null)}>
          <SheetContent className="sm:max-w-lg">
            <SheetHeader>
              <SheetTitle>{selectedSignal?.type ?? "Abuse Signal"}</SheetTitle>
              <SheetDescription className="font-mono text-xs">
                {selectedSignal?.id} · Detected {selectedSignal?.detectedAt}
              </SheetDescription>
            </SheetHeader>
            {selectedSignal && (
              <div className="mt-4 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone={sevTone(selectedSignal.severity)}>{selectedSignal.severity}</StatusBadge>
                  <StatusBadge tone={statusTone(draftStatus)}>{statusLabel[draftStatus]}</StatusBadge>
                </div>

                <div className="rounded-md border bg-muted/30 p-3 text-xs space-y-1.5">
                  <p className="font-medium text-foreground">Signal Detail</p>
                  <p className="text-muted-foreground">{selectedSignal.detail}</p>
                  <p className="pt-1 font-mono text-[11px] text-foreground">{selectedSignal.evidence}</p>
                </div>

                <div>
                  <p className="mb-1.5 text-xs font-medium">Affected Tenants</p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedSignal.affectedTenants.map((t) => (
                      <Badge key={t} variant="outline" className="text-xs">{t}</Badge>
                    ))}
                  </div>
                </div>

                <Separator />

                <div>
                  <Label className="text-xs">Triage Decision</Label>
                  <Select value={draftStatus} onValueChange={(v) => setDraftStatus(v as TriageStatus)}>
                    <SelectTrigger className="mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="open">Open</SelectItem>
                      <SelectItem value="investigating">Investigating</SelectItem>
                      <SelectItem value="escalated_to_tenant">Escalate to Affected Tenants</SelectItem>
                      <SelectItem value="dismissed">Dismiss (False Positive)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="triage-notes" className="text-xs">Investigator Notes</Label>
                  <Textarea
                    id="triage-notes"
                    rows={4}
                    value={draftNotes}
                    onChange={(e) => setDraftNotes(e.target.value)}
                    placeholder="Document cross-tenant account IDs, payout wallet overlaps, or tenant compliance outreach…"
                    className="mt-1"
                  />
                </div>
              </div>
            )}
            <SheetFooter className="mt-6">
              <Button variant="outline" onClick={() => setSelectedSignal(null)}>Cancel</Button>
              <Button onClick={handleSaveTriage}>Save Triage Decision</Button>
            </SheetFooter>
          </SheetContent>
        </Sheet>
      </PageContent>
    </Page>
  );
}

