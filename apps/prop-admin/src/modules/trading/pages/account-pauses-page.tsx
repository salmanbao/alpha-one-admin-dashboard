"use client";

/**
 * Account Pause Requests — R9 W5 UC-T9 operator surface
 *
 * Queues trader vacation-mode pause requests (both live cross-app intake and
 * persisted tenant queue items) with flat-position guardrail enforcement,
 * 14-day policy cap, early resume sync, operator intake dialog, and audited CSV export.
 */

import { useState, useCallback, useMemo } from "react";
import { z } from "zod";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantAccounts, getTenantPositions } from "@/lib/platform/mock-data";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import {
  Pause,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  PlayCircle,
  Download,
  Clock,
  Plus,
} from "lucide-react";
import {
  useCrossAppPauses,
  type PauseRecord,
} from "@/lib/platform/cross-app-intake";
import { emitLifecycle } from "@pfaas/lifecycle";
import { recordAudit } from "@/lib/audit";
import { reenableAccount } from "@/modules/trading/account-state-store";

const resumedMapSchema = z.record(z.string(), z.string());

const localPauseSchema = z.array(
  z.object({
    id: z.string(),
    accountId: z.string(),
    accountLogin: z.string().optional(),
    accountName: z.string().optional(),
    traderName: z.string(),
    days: z.number(),
    until: z.string(),
    status: z.enum(["pending", "approved", "rejected"]),
    reason: z.string().optional(),
    createdAt: z.string(),
    decidedAt: z.string().optional(),
    source: z.string().optional(),
  }),
);

type LocalPauseItem = z.infer<typeof localPauseSchema>[number];

const MAX_PAUSE_DAYS = 14;
type StatusTab = "all" | "pending" | "approved" | "rejected";

type ActionKind = "approve" | "reject";

interface DialogState {
  kind: ActionKind;
  record: PauseRecord;
  reason?: string;
}

function buildSeedPauses(tenantId: string): LocalPauseItem[] {
  const accounts = getTenantAccounts(tenantId);
  const positions = getTenantPositions(tenantId);
  if (accounts.length === 0) return [];

  const openAccountIds = new Set(positions.map((p) => p.accountId));
  const flatAccounts = accounts.filter((a) => !openAccountIds.has(a.id));
  const busyAccounts = accounts.filter((a) => openAccountIds.has(a.id));

  const picked = new Set<string>();
  const take = (...pools: (typeof accounts)[]) => {
    for (const pool of pools) {
      const candidate = pool.find((a) => !picked.has(a.id));
      if (candidate) {
        picked.add(candidate.id);
        return candidate;
      }
    }
    return accounts[0];
  };

  const a1 = take(flatAccounts, accounts);
  const a2 = take(busyAccounts, accounts);
  const a3 = take(flatAccounts, accounts);
  const a4 = take(flatAccounts, accounts);

  const now = Date.now();
  const dayMs = 86_400_000;
  return [
    {
      id: `pause-seed-${tenantId}-1`,
      accountId: a1.id,
      accountLogin: a1.login,
      accountName: `${a1.platform} ${a1.phase}`,
      traderName: a1.traderName,
      days: 7,
      until: new Date(now + 7 * dayMs).toISOString(),
      status: "pending",
      createdAt: new Date(now - 2 * 3_600_000).toISOString(),
      source: "trader-portal",
    },
    {
      id: `pause-seed-${tenantId}-2`,
      accountId: a2.id,
      accountLogin: a2.login,
      accountName: `${a2.platform} ${a2.phase}`,
      traderName: a2.traderName,
      days: 10,
      until: new Date(now + 10 * dayMs).toISOString(),
      status: "pending",
      createdAt: new Date(now - 5 * 3_600_000).toISOString(),
      source: "trader-portal",
    },
    {
      id: `pause-seed-${tenantId}-3`,
      accountId: a3.id,
      accountLogin: a3.login,
      accountName: `${a3.platform} ${a3.phase}`,
      traderName: a3.traderName,
      days: 5,
      until: new Date(now + 4 * dayMs).toISOString(),
      status: "approved",
      createdAt: new Date(now - 26 * 3_600_000).toISOString(),
      decidedAt: new Date(now - 24 * 3_600_000).toISOString(),
      source: "trader-portal",
    },
    {
      id: `pause-seed-${tenantId}-4`,
      accountId: a4.id,
      accountLogin: a4.login,
      accountName: `${a4.platform} ${a4.phase}`,
      traderName: a4.traderName,
      days: 21,
      until: new Date(now + 21 * dayMs).toISOString(),
      status: "rejected",
      reason: "Requested 21 days exceeds the 14-day maximum vacation cap.",
      createdAt: new Date(now - 50 * 3_600_000).toISOString(),
      decidedAt: new Date(now - 46 * 3_600_000).toISOString(),
      source: "trader-portal",
    },
  ];
}

export function AccountPausesPage() {
  const { runtime } = usePlatform();
  const tenantId = runtime.tenant?.id ?? "platform";

  const crossAppRecords = useCrossAppPauses(tenantId);
  const accounts = useMemo(() => getTenantAccounts(tenantId), [tenantId]);
  const positions = useMemo(() => getTenantPositions(tenantId), [tenantId]);

  const localQueueSlot = `trading-account-pauses-queue:${tenantId}`;
  const [localRecords, setLocalRecords] = useState<LocalPauseItem[]>(() =>
    loadDemoState(localQueueSlot, localPauseSchema, buildSeedPauses(tenantId)),
  );

  const persistLocal = (updater: (prev: LocalPauseItem[]) => LocalPauseItem[]) => {
    setLocalRecords((prev) => {
      const next = updater(prev);
      saveDemoState(localQueueSlot, next);
      return next;
    });
  };

  const records: PauseRecord[] = useMemo(() => {
    const seen = new Set(crossAppRecords.map((r) => r.id));
    const merged: PauseRecord[] = [...crossAppRecords];
    for (const item of localRecords) {
      if (!seen.has(item.id)) {
        merged.push(item as PauseRecord);
      }
    }
    return merged.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [crossAppRecords, localRecords]);

  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [statusTab, setStatusTab] = useState<StatusTab>("all");
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [newAccountId, setNewAccountId] = useState(() => accounts[0]?.id ?? "");
  const [newDays, setNewDays] = useState("7");
  const [newNote, setNewNote] = useState("");

  const resumedSlot = `trading-account-pauses-resumed:${tenantId}`;
  const [resumedIds, setResumedIds] = useState<Record<string, string>>(() =>
    loadDemoState(resumedSlot, resumedMapSchema, {}),
  );

  const openPosCountByAccount = useCallback(
    (accountId: string) => positions.filter((p) => p.accountId === accountId).length,
    [positions],
  );

  const closeDialog = useCallback(() => setDialog(null), []);

  const handleApprove = (record: PauseRecord) => {
    const openPositions = openPosCountByAccount(record.accountId);
    if (openPositions > 0) {
      toast({
        title: "Open positions guardrail triggered",
        description: `Account #${record.accountLogin ?? record.accountId} has ${openPositions} open position(s). Account must be flat before pausing.`,
        variant: "destructive",
      });
      return;
    }
    if (record.days > MAX_PAUSE_DAYS) {
      toast({
        title: `Exceeds ${MAX_PAUSE_DAYS}-day policy cap`,
        description: `Requested ${record.days} days exceeds maximum ${MAX_PAUSE_DAYS}-day vacation cap. Reject and ask trader to resubmit ≤${MAX_PAUSE_DAYS} days.`,
        variant: "destructive",
      });
      return;
    }
    setSubmitting(true);
    try {
      const decidedAt = new Date().toISOString();
      persistLocal((prev) =>
        prev.map((item) =>
          item.id === record.id ? { ...item, status: "approved", decidedAt } : item,
        ),
      );
      emitLifecycle({
        entity: { kind: "account", id: record.accountId },
        name: "account.pause-approved",
        actor: "prop-admin",
        key: `pause-approved:${record.id}`,
        payload: {
          accountId: record.accountId,
          accountLogin: record.accountLogin ?? "",
          accountName: record.accountName ?? record.traderName,
          days: Math.min(record.days, MAX_PAUSE_DAYS),
          until: record.until,
          reviewedBy: "prop-admin",
        },
      });
      recordAudit({
        action: "Approved account pause",
        entity: "account",
        entityId: record.accountId,
        module: "trading",
        summary: `#${record.accountLogin ?? record.accountId} paused ${record.days} day(s) until ${new Date(record.until).toLocaleDateString()} — day counters frozen`,
        severity: "info",
      });
      toast({
        title: "Pause approved",
        description: `Account #${record.accountLogin ?? record.accountId} is paused until ${new Date(record.until).toLocaleDateString()}.`,
      });
      closeDialog();
    } finally {
      setSubmitting(false);
    }
  };

  const handleResumeEarly = (record: PauseRecord) => {
    const nowIso = new Date().toISOString();
    setResumedIds((prev) => {
      const next = { ...prev, [record.id]: nowIso };
      saveDemoState(resumedSlot, next);
      return next;
    });
    reenableAccount(record.accountId, record.accountLogin ?? record.accountId);
    emitLifecycle({
      entity: { kind: "account", id: record.accountId },
      name: "account.re-enabled",
      actor: "prop-admin",
      key: `pause-resumed-early:${record.id}`,
      payload: {
        accountId: record.accountId,
        login: record.accountLogin ?? record.accountId,
        resumedEarlyAt: nowIso,
      },
    });
    recordAudit({
      action: "Resumed paused account early",
      entity: "account",
      entityId: record.accountId,
      module: "trading",
      summary: `#${record.accountLogin ?? record.accountId} resumed early before scheduled ${new Date(record.until).toLocaleDateString()}`,
      severity: "info",
    });
    toast({
      title: "Account resumed early",
      description: `#${record.accountLogin ?? record.accountId} day counters and trading access restored.`,
    });
  };

  const handleReject = (record: PauseRecord, reason: string) => {
    if (!reason.trim()) {
      toast({
        title: "Reason required",
        description: "Please enter a reason for the rejection.",
        variant: "destructive",
      });
      setSubmitting(false);
      return;
    }
    setSubmitting(true);
    try {
      const decidedAt = new Date().toISOString();
      persistLocal((prev) =>
        prev.map((item) =>
          item.id === record.id
            ? { ...item, status: "rejected", reason: reason.trim(), decidedAt }
            : item,
        ),
      );
      emitLifecycle({
        entity: { kind: "account", id: record.accountId },
        name: "account.pause-rejected",
        actor: "prop-admin",
        key: `pause-rejected:${record.id}`,
        payload: {
          accountId: record.accountId,
          accountLogin: record.accountLogin ?? "",
          accountName: record.accountName ?? record.traderName,
          days: record.days,
          until: record.until,
          reason: reason.trim(),
          reviewedBy: "prop-admin",
        },
      });
      recordAudit({
        action: "Rejected account pause",
        entity: "account",
        entityId: record.accountId,
        module: "trading",
        summary: `#${record.accountLogin ?? record.accountId} pause (${record.days} day(s)) rejected: ${reason.trim()}`,
        severity: "warning",
      });
      toast({
        title: "Pause rejected",
        description: `#${record.accountLogin ?? record.accountId}: ${reason.trim()}`,
        variant: "destructive",
      });
      closeDialog();
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreatePauseRequest = () => {
    const acct = accounts.find((a) => a.id === newAccountId) ?? accounts[0];
    const parsedDays = Math.round(Number(newDays));
    if (!acct) return;
    if (!Number.isFinite(parsedDays) || parsedDays < 1 || parsedDays > 30) {
      toast({
        title: "Invalid duration",
        description: "Enter a pause duration between 1 and 30 days.",
        variant: "destructive",
      });
      return;
    }
    const now = Date.now();
    const nextItem: LocalPauseItem = {
      id: `pause-op-${now.toString(36)}`,
      accountId: acct.id,
      accountLogin: acct.login,
      accountName: `${acct.platform} ${acct.phase}`,
      traderName: acct.traderName,
      days: parsedDays,
      until: new Date(now + parsedDays * 86_400_000).toISOString(),
      status: "pending",
      reason: newNote.trim() || undefined,
      createdAt: new Date(now).toISOString(),
      source: "operator-intake",
    };
    persistLocal((prev) => [nextItem, ...prev]);
    recordAudit({
      action: "Logged account pause request",
      entity: "account",
      entityId: acct.id,
      module: "trading",
      summary: `Logged ${parsedDays}-day pause request for #${acct.login} (${acct.traderName})`,
      severity: "info",
    });
    toast({
      title: "Pause request queued",
      description: `#${acct.login} (${parsedDays} days) added to review queue.`,
    });
    setCreateOpen(false);
    setNewDays("7");
    setNewNote("");
  };

  const pendingCount = records.filter((r) => r.status === "pending").length;
  const approvedCount = records.filter((r) => r.status === "approved").length;
  const rejectedCount = records.filter((r) => r.status === "rejected").length;
  const guardrailBlockedCount = records.filter(
    (r) =>
      r.status === "pending" &&
      (openPosCountByAccount(r.accountId) > 0 || r.days > MAX_PAUSE_DAYS),
  ).length;

  const filteredRecords = records.filter((r) => {
    if (statusTab !== "all" && r.status !== statusTab) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        r.traderName.toLowerCase().includes(q) ||
        (r.accountLogin ?? r.accountId).toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleExportCsv = () => {
    exportToCsv(
      filteredRecords,
      [
        { key: "id", header: "Request ID", value: (r) => r.id },
        { key: "trader", header: "Trader", value: (r) => r.traderName },
        { key: "account", header: "Account", value: (r) => r.accountLogin ?? r.accountId },
        { key: "days", header: "Days", value: (r) => r.days },
        { key: "until", header: "Until", value: (r) => r.until },
        { key: "status", header: "Status", value: (r) => (resumedIds[r.id] ? "resumed_early" : r.status) },
        { key: "reason", header: "Reason", value: (r) => r.reason ?? "" },
      ],
      `account-pauses-${tenantId}-${Date.now()}.csv`,
    );
    recordAudit({
      action: "Exported account pause requests CSV",
      entity: "account",
      module: "trading",
      summary: `Exported ${filteredRecords.length} account pause record(s)`,
      severity: "info",
    });
    toast({ title: "Pause queue exported", description: `${filteredRecords.length} rows exported.` });
  };

  return (
    <Page>
      <PageHeader
        title="Account Pause Requests"
        description="Review trader vacation-mode requests (max 14 days) — approval freezes the account's day counters until the pause ends"
        icon={Pause}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleExportCsv} className="gap-1.5">
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button size="sm" onClick={() => setCreateOpen(true)} className="gap-1.5">
              <Plus className="h-3.5 w-3.5" /> Log Pause Request
            </Button>
          </div>
        }
      />
      <PageContent>
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Pending Review" value={pendingCount} icon={Clock} tone={pendingCount > 0 ? "warning" : "default"} />
          <MetricCard label="Approved Pauses" value={approvedCount} icon={CheckCircle2} tone="positive" />
          <MetricCard label="Guardrail Blocked" value={guardrailBlockedCount} icon={AlertTriangle} tone={guardrailBlockedCount > 0 ? "negative" : "default"} />
          <MetricCard label="Rejected" value={rejectedCount} icon={XCircle} />
        </div>

        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search trader or login…"
              className="h-8 w-52 text-xs text-foreground"
            />
            <span className="text-xs text-muted-foreground">
              Max {MAX_PAUSE_DAYS}d cap · flat-position guardrail active
            </span>
          </div>
          <Tabs value={statusTab} onValueChange={(v) => setStatusTab(v as StatusTab)}>
            <TabsList>
              <TabsTrigger value="all">All ({records.length})</TabsTrigger>
              <TabsTrigger value="pending">Pending ({pendingCount})</TabsTrigger>
              <TabsTrigger value="approved">Approved ({approvedCount})</TabsTrigger>
              <TabsTrigger value="rejected">Rejected ({rejectedCount})</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {filteredRecords.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
              <Pause className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium text-muted-foreground">
                No pause requests match this filter
              </p>
              <p className="text-xs text-muted-foreground">
                Clear the search filter or log a new pause request on behalf of a trader.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="flex flex-col gap-3">
            {filteredRecords.map((record) => {
              const openPositions = openPosCountByAccount(record.accountId);
              const exceedsCap = record.days > MAX_PAUSE_DAYS;
              const resumedAt = resumedIds[record.id];
              return (
                <Card
                  key={record.id}
                  className={record.status === "pending" ? "border-amber-500/30" : ""}
                >
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="rounded-lg bg-muted p-2">
                          <Pause className="h-4 w-4 text-muted-foreground" />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold">{record.traderName}</h3>
                            <Badge variant="outline" className="font-mono text-[10px]">
                              #{record.accountLogin ?? record.accountId}
                            </Badge>
                            <Badge
                              variant={
                                record.status === "pending"
                                  ? "secondary"
                                  : record.status === "approved"
                                    ? "default"
                                    : "destructive"
                              }
                              className="text-[10px]"
                            >
                              {resumedAt ? "resumed early" : record.status}
                            </Badge>
                            {openPositions > 0 ? (
                              <Badge variant="destructive" className="text-[10px]">
                                {openPositions} open position(s)
                              </Badge>
                            ) : null}
                            {exceedsCap ? (
                              <Badge variant="destructive" className="text-[10px]">
                                Exceeds {MAX_PAUSE_DAYS}d cap
                              </Badge>
                            ) : null}
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                            {record.days} day(s) · until {new Date(record.until).toLocaleDateString()} ·
                            requested {new Date(record.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                      <div className="text-end text-xs text-muted-foreground tabular-nums">
                        <p>{new Date(record.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
                        {record.decidedAt && (
                          <p>decided {new Date(record.decidedAt).toLocaleDateString()}</p>
                        )}
                      </div>
                    </div>

                    {record.status === "rejected" && record.reason && (
                      <p className="mt-3 rounded-md border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
                        Rejection reason: {record.reason}
                      </p>
                    )}

                    {record.status === "pending" && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="default"
                          disabled={openPositions > 0 || exceedsCap}
                          title={
                            openPositions > 0
                              ? "Account must be flat before pause approval"
                              : exceedsCap
                                ? `Exceeds ${MAX_PAUSE_DAYS}-day maximum pause cap`
                                : undefined
                          }
                          onClick={() => setDialog({ kind: "approve", record })}
                        >
                          <CheckCircle2 className="me-1 h-3 w-3" />
                          Approve pause
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => setDialog({ kind: "reject", record })}
                        >
                          <XCircle className="me-1 h-3 w-3" />
                          Reject pause
                        </Button>
                      </div>
                    )}

                    {record.status === "approved" && !resumedAt && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleResumeEarly(record)}
                        >
                          <PlayCircle className="me-1 h-3.5 w-3.5 text-emerald-600" />
                          Resume Early
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        <p className="mt-4 text-xs text-muted-foreground">
          Approving emits <code>account.pause-approved</code>; rejecting emits{" "}
          <code>account.pause-rejected</code> with a reason. The trader&apos;s account-pause-store
          applies the verdict — paused state, &quot;Paused until&quot; banner and frozen day
          counters. Both actions are logged to the audit trail.
        </p>
      </PageContent>

      {/* Log New Pause Request Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Log Account Pause Request</DialogTitle>
            <DialogDescription>
              Submit a trader vacation or medical pause request into the approval queue. Flat-position and 14-day policy guardrails apply on approval.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label className="text-xs">Trading Account</Label>
              <Select value={newAccountId} onValueChange={setNewAccountId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select account" />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => {
                    const posCount = openPosCountByAccount(a.id);
                    return (
                      <SelectItem key={a.id} value={a.id}>
                        #{a.login} — {a.traderName} ({posCount > 0 ? `${posCount} open pos` : "Flat"})
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pause-days-input" className="text-xs">
                Duration (Days · Max Policy Cap {MAX_PAUSE_DAYS}d)
              </Label>
              <Input
                id="pause-days-input"
                type="number"
                min={1}
                max={30}
                value={newDays}
                onChange={(e) => setNewDays(e.target.value)}
                className="h-9 text-xs font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pause-note-input" className="text-xs">
                Support Ticket / Note (optional)
              </Label>
              <Textarea
                id="pause-note-input"
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                placeholder="e.g. Trader requested 7-day travel freeze via Zendesk #4821"
                className="min-h-[72px] text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreatePauseRequest}>Queue Request</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Approve dialog */}
      {dialog?.kind === "approve" && (
        <Dialog open onOpenChange={closeDialog}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>Approve account pause</DialogTitle>
              <DialogDescription>
                Pause #{dialog.record.accountLogin ?? dialog.record.accountId} for{" "}
                {dialog.record.days} day(s) until{" "}
                {new Date(dialog.record.until).toLocaleDateString()}. The trader&apos;s day
                counters freeze immediately and stay frozen until the pause ends.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={closeDialog} disabled={submitting}>
                Cancel
              </Button>
              <Button onClick={() => handleApprove(dialog.record)} disabled={submitting}>
                Approve
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Reject dialog */}
      {dialog?.kind === "reject" && (
        <Dialog open onOpenChange={closeDialog}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-5 w-5" />
                Reject pause request
              </DialogTitle>
              <DialogDescription>
                Reject the {dialog.record.days}-day pause for {dialog.record.traderName} (#
                {dialog.record.accountLogin ?? dialog.record.accountId}). The trader sees this
                reason on the account and may re-request.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-3">
              <div>
                <label className="mb-1.5 block text-sm font-medium" htmlFor="pause-reject-reason">
                  Reason for rejection
                </label>
                <Textarea
                  id="pause-reject-reason"
                  placeholder="Reason (required)"
                  value={dialog.reason ?? ""}
                  onChange={(e) => setDialog({ ...dialog, reason: e.target.value })}
                  disabled={submitting}
                  className="min-h-[80px]"
                />
              </div>
              <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                  <div className="text-xs text-destructive">
                    <p className="font-medium">This action is permanent</p>
                    <p className="mt-0.5">
                      The rejection is recorded and a lifecycle event emitted; the trader&apos;s
                      day counters keep running.
                    </p>
                  </div>
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={closeDialog} disabled={submitting}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  if (!dialog.reason?.trim()) {
                    toast({
                      title: "Reason required",
                      description: "Please enter a reason for the rejection.",
                      variant: "destructive",
                    });
                    return;
                  }
                  handleReject(dialog.record, dialog.reason);
                }}
                disabled={submitting}
              >
                Reject pause
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </Page>
  );
}
