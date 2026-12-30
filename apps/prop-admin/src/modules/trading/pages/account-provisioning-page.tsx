"use client";

/**
 * Account Provisioning Status Console — multi-account provisioning queue,
 * 4-step pipeline inspection, broker retry workflow, password rotation,
 * and persistent tenant-scoped overrides.
 */

import { useMemo, useState } from "react";
import { z } from "zod";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantAccounts, hashStr } from "@/lib/platform/mock-data";
import { useManualAccountsVersion } from "@/modules/trading/manual-accounts-store";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Mail,
  RefreshCw,
  Server,
  ShieldCheck,
  Wrench,
} from "lucide-react";

type StepState = "done" | "in_progress" | "pending" | "failed";

interface ProvisioningStep {
  key: string;
  label: string;
  detail: string;
  state: StepState;
  timestamp: string;
}

const provisioningOverrideSchema = z.record(
  z.string(),
  z.object({
    ready: z.boolean().optional(),
    failed: z.boolean().optional(),
    rotatedAt: z.string().optional(),
    retriedCount: z.number().optional(),
  }),
);

type ProvisioningOverrideMap = z.infer<typeof provisioningOverrideSchema>;

export function AccountProvisioningPage() {
  const { runtime, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const storageSlot = `trading-provisioning-overrides:${tid}`;
  const manualAccountsVersion = useManualAccountsVersion();
  const accounts = useMemo(() => {
    void manualAccountsVersion;
    return getTenantAccounts(tid);
  }, [tid, manualAccountsVersion]);

  const [selectedId, setSelectedId] = useState<string>(accounts[0]?.id ?? "");
  const [queueFilter, setQueueFilter] = useState<"all" | "ready" | "in_progress" | "failed">("all");
  const [resyncing, setResyncing] = useState(false);
  const [overrides, setOverrides] = useState<ProvisioningOverrideMap>(() =>
    loadDemoState(storageSlot, provisioningOverrideSchema, {}),
  );

  const persistOverrides = (updater: (prev: ProvisioningOverrideMap) => ProvisioningOverrideMap) => {
    setOverrides((prev) => {
      const next = updater(prev);
      saveDemoState(storageSlot, next);
      return next;
    });
  };

  const queueRows = useMemo(() => {
    return accounts.map((acct) => {
      const seed = hashStr(acct.id);
      const ov = overrides[acct.id];
      const defaultFailed = seed % 11 === 0;
      const defaultReady = seed % 5 !== 0 && !defaultFailed;
      const isFailed = ov?.failed ?? defaultFailed;
      const isReady = !isFailed && (ov?.ready ?? defaultReady);
      const status: "ready" | "in_progress" | "failed" = isFailed
        ? "failed"
        : isReady
          ? "ready"
          : "in_progress";
      return {
        acct,
        status,
        server: `${acct.platform}-Live-0${(seed % 3) + 1}`,
        rotatedAt: ov?.rotatedAt,
        retriedCount: ov?.retriedCount ?? 0,
      };
    });
  }, [accounts, overrides]);

  const filteredQueue = useMemo(
    () => (queueFilter === "all" ? queueRows : queueRows.filter((r) => r.status === queueFilter)),
    [queueRows, queueFilter],
  );

  const selected = useMemo(
    () => accounts.find((a) => a.id === selectedId) ?? accounts[0],
    [accounts, selectedId],
  );

  const selectedEntry = useMemo(
    () => queueRows.find((r) => r.acct.id === selected?.id) ?? queueRows[0],
    [queueRows, selected],
  );

  const steps: ProvisioningStep[] = useMemo(() => {
    if (!selected || !selectedEntry) return [];
    const baseMs = Date.now() - 180_000;
    const isFailed = selectedEntry.status === "failed";
    const isReady = selectedEntry.status === "ready";
    return [
      {
        key: "payment",
        label: "Payment Confirmed",
        detail: "Order settled & webhook verified",
        state: "done",
        timestamp: new Date(baseMs).toLocaleTimeString(),
      },
      {
        key: "broker",
        label: "Broker Account Created",
        detail: isFailed
          ? `Bridge rejected group assignment on ${selectedEntry.server} — retry required`
          : `Login ${selected.login} provisioned on ${selectedEntry.server}`,
        state: isFailed ? "failed" : "done",
        timestamp: new Date(baseMs + 42_000).toLocaleTimeString(),
      },
      {
        key: "credentials",
        label: "Credentials Dispatched",
        detail: isFailed
          ? "Blocked pending broker login creation"
          : isReady
            ? selectedEntry.rotatedAt
              ? `Master & investor passwords rotated ${new Date(selectedEntry.rotatedAt).toLocaleTimeString()}`
              : "Master & investor passwords encrypted and emailed to trader"
            : "Awaiting SMTP delivery confirmation…",
        state: isFailed ? "pending" : isReady ? "done" : "in_progress",
        timestamp: isReady ? new Date(baseMs + 75_000).toLocaleTimeString() : "—",
      },
      {
        key: "ready",
        label: "Ready to Trade",
        detail: isReady
          ? "Account live and synchronized with Risk Engine"
          : "Pending upstream step completion",
        state: isReady ? "done" : "pending",
        timestamp: isReady ? new Date(baseMs + 90_000).toLocaleTimeString() : "—",
      },
    ];
  }, [selected, selectedEntry]);

  const counts = useMemo(
    () => ({
      total: queueRows.length,
      ready: queueRows.filter((r) => r.status === "ready").length,
      inProgress: queueRows.filter((r) => r.status === "in_progress").length,
      failed: queueRows.filter((r) => r.status === "failed").length,
    }),
    [queueRows],
  );

  const handleResync = (target = selected) => {
    if (!target) return;
    setResyncing(true);
    setTimeout(() => {
      setResyncing(false);
      persistOverrides((prev) => ({
        ...prev,
        [target.id]: {
          ...prev[target.id],
          failed: false,
          ready: true,
          retriedCount: (prev[target.id]?.retriedCount ?? 0) + 1,
        },
      }));
      recordAudit({
        action: "Resynced & completed broker provisioning",
        entity: "account",
        entityId: target.id,
        module: "trading",
        summary: `Verified broker bridge sync and credentials for ${target.login} (${target.traderName})`,
        severity: "info",
      });
      toast({
        title: "Provisioning synced",
        description: `Login ${target.login} is confirmed active and ready to trade.`,
      });
    }, 350);
  };

  const handleRotatePassword = () => {
    if (!selected) return;
    const rotatedAt = new Date().toISOString();
    persistOverrides((prev) => ({
      ...prev,
      [selected.id]: { ...prev[selected.id], ready: true, failed: false, rotatedAt },
    }));
    recordAudit({
      action: "Rotated broker trading passwords",
      entity: "account",
      entityId: selected.id,
      module: "trading",
      summary: `Rotated master & investor passwords for ${selected.login} and emailed encrypted credentials to ${selected.traderName}`,
      severity: "warning",
    });
    toast({
      title: "Credentials rotated & dispatched",
      description: `New master & investor passwords generated for ${selected.login}.`,
    });
  };

  const handleResendCredentials = () => {
    if (!selected) return;
    persistOverrides((prev) => ({
      ...prev,
      [selected.id]: { ...prev[selected.id], ready: true, failed: false },
    }));
    recordAudit({
      action: "Resent trading credentials",
      entity: "account",
      entityId: selected.id,
      module: "trading",
      summary: `Dispatched credentials email for ${selected.login} (${selected.traderName})`,
      severity: "info",
    });
    toast({
      title: "Credentials resent",
      description: `Login ${selected.login} credentials emailed to ${selected.traderName}.`,
    });
  };

  const handleCopyCredentials = () => {
    if (!selected || !selectedEntry) return;
    const text = `Server: ${selectedEntry.server}\nLogin: ${selected.login}\nPlatform: ${selected.platform}`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    toast({ title: "Credentials copied", description: `${selected.login} server & login copied.` });
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredQueue,
      [
        { key: "id", header: "Account ID", value: (r) => r.acct.id },
        { key: "login", header: "Login", value: (r) => r.acct.login },
        { key: "trader", header: "Trader", value: (r) => r.acct.traderName },
        { key: "platform", header: "Platform", value: (r) => r.acct.platform },
        { key: "server", header: "Server", value: (r) => r.server },
        { key: "status", header: "Provisioning Status", value: (r) => r.status },
        { key: "retries", header: "Bridge Retries", value: (r) => r.retriedCount },
      ],
      `account-provisioning-${tid}-${Date.now()}.csv`,
    );
    recordAudit({
      action: "Exported account provisioning queue CSV",
      entity: "account",
      module: "trading",
      summary: `Exported ${filteredQueue.length} provisioning record(s)`,
      severity: "info",
    });
    toast({ title: "Provisioning log exported", description: `${filteredQueue.length} rows exported.` });
  };

  return (
    <Page>
      <PageHeader
        title="Account Provisioning Status"
        description="Track real-time broker account creation, retry failed bridge dispatches, rotate passwords, and confirm credential delivery."
        icon={Wrench}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleExportCsv}>
              <Download className="me-1 h-3.5 w-3.5" /> Export CSV
            </Button>
            {selected && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate("account-workspace", { id: selected.id })}
              >
                <ExternalLink className="me-1 h-3.5 w-3.5" /> Open Account Workspace
              </Button>
            )}
          </div>
        }
      />
      <PageContent className="space-y-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Tracked Accounts" value={counts.total} icon={Server} />
          <MetricCard
            label="Ready to Trade"
            value={counts.ready}
            deltaLabel="Bridge & SMTP synced"
            icon={CheckCircle2}
            tone="positive"
          />
          <MetricCard
            label="In Progress"
            value={counts.inProgress}
            deltaLabel="Awaiting credential delivery"
            icon={Clock}
            tone={counts.inProgress > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="Bridge Failures"
            value={counts.failed}
            deltaLabel="Requires manual retry"
            icon={AlertTriangle}
            tone={counts.failed > 0 ? "negative" : "positive"}
          />
        </div>

        {/* Account Selector */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Inspect Account Provisioning Pipeline</CardTitle>
            <CardDescription className="text-xs">
              Select any trading login to inspect its 4-stage bridge workflow or execute remediation controls.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            <Select value={selected?.id ?? ""} onValueChange={setSelectedId}>
              <SelectTrigger className="h-9 min-w-[300px] max-w-md text-xs" aria-label="Select trading account">
                <SelectValue placeholder="Select trading account" />
              </SelectTrigger>
              <SelectContent>
                {accounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.login} — {a.traderName} ({a.platform} · ${a.balance.toLocaleString()})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selected && (
              <>
                <Button size="sm" variant="outline" onClick={() => handleResync()} disabled={resyncing}>
                  <RefreshCw className={cn("me-1 h-3.5 w-3.5", resyncing && "animate-spin")} />
                  {selectedEntry?.status === "failed" ? "Retry Bridge Creation" : "Resync with Broker"}
                </Button>
                <Button size="sm" variant="outline" onClick={handleResendCredentials}>
                  <Mail className="me-1 h-3.5 w-3.5" /> Resend Credentials
                </Button>
                <Button size="sm" variant="outline" onClick={handleRotatePassword}>
                  <KeyRound className="me-1 h-3.5 w-3.5" /> Rotate Passwords
                </Button>
              </>
            )}
          </CardContent>
        </Card>

        {selected && selectedEntry && (
          <div className="grid gap-4 lg:grid-cols-3">
            {/* Stepper Card */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center justify-between text-sm">
                  <span>Provisioning Pipeline — {selected.login}</span>
                  <Badge
                    variant={
                      selectedEntry.status === "ready"
                        ? "default"
                        : selectedEntry.status === "failed"
                          ? "destructive"
                          : "secondary"
                    }
                    className="text-[10px]"
                  >
                    {selectedEntry.status === "ready"
                      ? "Completed"
                      : selectedEntry.status === "failed"
                        ? "Bridge Error"
                        : "In Progress"}
                  </Badge>
                </CardTitle>
                <CardDescription className="text-xs">
                  {selected.traderName} · {selected.platform} · {selected.phase}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-0">
                {steps.map((step, idx) => (
                  <div key={step.key}>
                    <div className="flex items-start gap-3 py-1">
                      <div className="mt-0.5 shrink-0">
                        {step.state === "done" ? (
                          <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                        ) : step.state === "failed" ? (
                          <AlertTriangle className="h-5 w-5 text-rose-500" />
                        ) : step.state === "in_progress" ? (
                          <Clock className="h-5 w-5 text-amber-500" />
                        ) : (
                          <div className="h-5 w-5 rounded-full border-2 border-muted-foreground/30" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold">{step.label}</p>
                          <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                            {step.timestamp}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">{step.detail}</p>
                      </div>
                      <Badge
                        variant={
                          step.state === "done"
                            ? "default"
                            : step.state === "failed"
                              ? "destructive"
                              : step.state === "in_progress"
                                ? "secondary"
                                : "outline"
                        }
                        className="shrink-0 text-[10px]"
                      >
                        {step.state === "done"
                          ? "Done"
                          : step.state === "failed"
                            ? "Failed"
                            : step.state === "in_progress"
                              ? "Running"
                              : "Queued"}
                      </Badge>
                    </div>
                    {idx < steps.length - 1 && (
                      <div className="ms-2.5 h-5 w-px bg-border" aria-hidden="true" />
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Server & Credentials Summary */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-1.5 text-sm">
                  <Server className="h-4 w-4" /> Trading Account Credentials
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground">Platform</span>
                  <Badge variant="outline">{selected.platform}</Badge>
                </div>
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground">Server</span>
                  <span className="font-mono font-medium">{selectedEntry.server}</span>
                </div>
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground">Login ID</span>
                  <span className="font-mono font-medium">{selected.login}</span>
                </div>
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground">Initial Balance</span>
                  <span className="font-mono font-medium tabular-nums">
                    ${selected.balance.toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground">Master Password</span>
                  <span className="font-mono text-muted-foreground">••••••••••</span>
                </div>
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground">Bridge Sync Retries</span>
                  <span className="font-mono font-medium tabular-nums">{selectedEntry.retriedCount}</span>
                </div>
                <Button size="sm" variant="outline" className="w-full" onClick={handleCopyCredentials}>
                  <Copy className="me-1 h-3.5 w-3.5" /> Copy Server &amp; Login
                </Button>
                <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                  Master passwords are encrypted at rest and never exposed in plaintext.
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Multi-Account Provisioning Queue */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-sm">Multi-Account Provisioning Queue</CardTitle>
                <CardDescription className="text-xs">
                  Monitor and remediate provisioning across all tenant accounts without switching pages.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["all", `All (${counts.total})`],
                    ["ready", `Ready (${counts.ready})`],
                    ["in_progress", `In Progress (${counts.inProgress})`],
                    ["failed", `Failed (${counts.failed})`],
                  ] as const
                ).map(([val, label]) => (
                  <Button
                    key={val}
                    size="sm"
                    variant={queueFilter === val ? "default" : "outline"}
                    className="h-7 text-xs"
                    onClick={() => setQueueFilter(val)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="border-y bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 text-start">Login &amp; Trader</th>
                    <th className="px-4 py-2.5 text-start">Server</th>
                    <th className="px-4 py-2.5 text-end">Balance</th>
                    <th className="px-4 py-2.5 text-start">Pipeline Status</th>
                    <th className="px-4 py-2.5 text-end">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredQueue.slice(0, 12).map((row) => (
                    <tr
                      key={row.acct.id}
                      className={cn(
                        "cursor-pointer hover:bg-muted/20",
                        selected?.id === row.acct.id && "bg-primary/5",
                      )}
                      onClick={() => setSelectedId(row.acct.id)}
                    >
                      <td className="px-4 py-2.5">
                        <div className="font-mono font-semibold text-foreground">{row.acct.login}</div>
                        <div className="text-[11px] text-muted-foreground">{row.acct.traderName}</div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-muted-foreground">{row.server}</td>
                      <td className="px-4 py-2.5 text-end font-mono tabular-nums">
                        ${row.acct.balance.toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge
                          variant={
                            row.status === "ready"
                              ? "default"
                              : row.status === "failed"
                                ? "destructive"
                                : "secondary"
                          }
                          className="text-[10px]"
                        >
                          {row.status === "ready"
                            ? "Ready"
                            : row.status === "failed"
                              ? "Bridge Failed"
                              : "In Progress"}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-end" onClick={(e) => e.stopPropagation()}>
                        {row.status !== "ready" ? (
                          <Button
                            size="sm"
                            variant={row.status === "failed" ? "destructive" : "outline"}
                            className="h-7 text-[11px]"
                            onClick={() => handleResync(row.acct)}
                          >
                            <RefreshCw className="me-1 h-3 w-3" />
                            {row.status === "failed" ? "Retry Bridge" : "Force Sync"}
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 text-[11px]"
                            onClick={() => setSelectedId(row.acct.id)}
                          >
                            Inspect
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
