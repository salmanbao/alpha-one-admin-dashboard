"use client";

import { useEffect, useMemo, useState } from "react";
import {
  detectLoginRangeCollision,
  evaluateLoginRangeCapacity,
} from "@pfaas/platform-core";
import {
  AlertTriangle,
  Download,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { cn } from "@/lib/utils";
import {
  allocateLoginRange,
  expandLoginRange,
  reclaimLoginRange,
  rotateManagerKey,
  suggestNextLoginRange,
  useBrokerClusters,
  useBrokerSharding,
  type ShardedBlockRecord,
} from "@/lib/platform/broker-infra-store";

interface ServerMeta {
  id: string;
  engine: string;
  licenseCap: number;
}

const KNOWN_SHARD_SERVER_META: Record<string, { engine: string; licenseCap: number }> = {
  "MT5-LIVE-01": { engine: "MetaTrader 5", licenseCap: 100_000 },
  "MT5-LIVE-02": { engine: "MetaTrader 5", licenseCap: 100_000 },
  "DXT-NY4-01": { engine: "DXTrade", licenseCap: 50_000 },
  "DAS-US-01": { engine: "DAS Trader", licenseCap: 35_000 },
};

const POLICY_ROTATION_DAYS = 90;
const WARNING_ROTATION_DAYS = 60;

type ExhaustionFilter = "all" | "exhaustion" | "empty" | "healthy";

interface PendingSensitiveState {
  actionKey: string;
  title: string;
  consequence: string;
  blastRadius: string[];
  twoOperator?: boolean;
  approvalPayload?: unknown;
  beforeState?: Record<string, unknown>;
  afterState?: Record<string, unknown>;
  tenantId?: string;
  execute: (reason: string) => void;
}

interface CollisionPrompt {
  block: ShardedBlockRecord;
  hitId: string;
  hitTenant: string;
  hitRange: string;
  suggestedStart: number;
  suggestedEnd: number;
}

export function BrokerShardingPage() {
  const { user, navigate } = usePlatform();
  const actor = user?.name ?? "Platform Operator";
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage = !isReadOnly && can(["*", "platform.infra.manage"], user);

  const allTenants = useTenants();
  const firmTenants = useMemo(
    () => allTenants.filter((t) => t.id !== "platform"),
    [allTenants],
  );
  const { clusters } = useBrokerClusters();
  const { blocks, managerKeys } = useBrokerSharding();

  const servers = useMemo<ServerMeta[]>(() => {
    const map = new Map<string, ServerMeta>();
    for (const [id, meta] of Object.entries(managerKeys)) {
      const known = KNOWN_SHARD_SERVER_META[id];
      const clusterMatch = clusters.find(
        (c) => c.id.toLowerCase() === id.toLowerCase() || c.name.toLowerCase() === id.toLowerCase(),
      );
      map.set(id, {
        id: meta.serverId,
        engine: clusterMatch?.engine ?? known?.engine ?? "Broker Engine",
        licenseCap: clusterMatch?.licenseCapacity ?? known?.licenseCap ?? 100_000,
      });
    }
    for (const b of blocks) {
      if (!map.has(b.serverId)) {
        const known = KNOWN_SHARD_SERVER_META[b.serverId];
        map.set(b.serverId, {
          id: b.serverId,
          engine: known?.engine ?? "Broker Engine",
          licenseCap: known?.licenseCap ?? 100_000,
        });
      }
    }
    return Array.from(map.values());
  }, [managerKeys, blocks, clusters]);

  const [serverFilter, setServerFilter] = useState<string>("all");
  const [exhaustionFilter, setExhaustionFilter] = useState<ExhaustionFilter>("all");
  const [collisionPrompt, setCollisionPrompt] = useState<CollisionPrompt | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingSensitiveState | null>(null);

  // Allocate new login range dialog
  const [allocOpen, setAllocOpen] = useState(false);
  const [newServerId, setNewServerId] = useState<string>("MT5-LIVE-01");
  const [newTenantId, setNewTenantId] = useState<string>("");
  const [newPurpose, setNewPurpose] = useState<"live" | "evaluation">("live");
  const [newStart, setNewStart] = useState("140000");
  const [newEnd, setNewEnd] = useState("149999");

  useEffect(() => {
    if (!newTenantId && firmTenants.length > 0) {
      setNewTenantId(firmTenants[0].id);
    }
  }, [firmTenants, newTenantId]);

  const openAllocateModal = (prefill?: {
    serverId?: string;
    tenantId?: string;
    purpose?: "live" | "evaluation";
    startLogin?: number;
    endLogin?: number;
  }) => {
    if (!canManage) return;
    const srv = prefill?.serverId ?? servers[0]?.id ?? "MT5-LIVE-01";
    const suggested = suggestNextLoginRange(blocks, srv, 10_000);
    setNewServerId(srv);
    setNewTenantId(prefill?.tenantId ?? firmTenants[0]?.id ?? "");
    setNewPurpose(prefill?.purpose ?? "live");
    setNewStart(String(prefill?.startLogin ?? suggested.startLogin));
    setNewEnd(String(prefill?.endLogin ?? suggested.endLogin));
    setAllocOpen(true);
  };

  const handleServerChoiceChange = (nextServerId: string) => {
    setNewServerId(nextServerId);
    const suggested = suggestNextLoginRange(blocks, nextServerId, 10_000);
    setNewStart(String(suggested.startLogin));
    setNewEnd(String(suggested.endLogin));
  };

  const parsedRange = useMemo(() => {
    const startRaw = newStart.trim();
    const endRaw = newEnd.trim();
    const startLogin = Number(startRaw);
    const endLogin = Number(endRaw);
    if (!startRaw || !endRaw) {
      return { valid: false as const, error: "Both start and end login numbers are required." };
    }
    if (!Number.isInteger(startLogin) || !Number.isInteger(endLogin)) {
      return { valid: false as const, error: "Start and end logins must be whole integers." };
    }
    if (startLogin < 1) {
      return { valid: false as const, error: "Start login must be at least 1." };
    }
    if (endLogin < startLogin) {
      return { valid: false as const, error: "End login must be greater than or equal to start login." };
    }
    const size = endLogin - startLogin + 1;
    const srvMeta = servers.find((s) => s.id === newServerId);
    const allocatedOnServer = blocks
      .filter((b) => b.serverId === newServerId)
      .reduce((sum, b) => sum + (b.endLogin - b.startLogin + 1), 0);
    const cap = srvMeta?.licenseCap ?? 100_000;
    const exceedsCap = allocatedOnServer + size > cap;
    return { valid: true as const, startLogin, endLogin, size, allocatedOnServer, cap, exceedsCap };
  }, [newStart, newEnd, newServerId, servers, blocks]);

  const collision = useMemo(() => {
    if (!parsedRange.valid) return null;
    return detectLoginRangeCollision(blocks, {
      serverId: newServerId,
      startLogin: parsedRange.startLogin,
      endLogin: parsedRange.endLogin,
    });
  }, [blocks, newServerId, parsedRange]);

  const filteredBlocks = useMemo(() => {
    return blocks.filter((b) => {
      if (serverFilter !== "all" && b.serverId !== serverFilter) return false;
      const cap = evaluateLoginRangeCapacity(b);
      if (exhaustionFilter === "exhaustion") return cap.exhaustionWarning;
      if (exhaustionFilter === "empty") return b.activeLogins === 0;
      if (exhaustionFilter === "healthy") return !cap.exhaustionWarning && b.activeLogins > 0;
      return true;
    });
  }, [blocks, serverFilter, exhaustionFilter]);

  const exhaustionCount = useMemo(
    () => blocks.filter((b) => evaluateLoginRangeCapacity(b).exhaustionWarning).length,
    [blocks],
  );

  const vaultHealth = useMemo(() => {
    const entries = Object.values(managerKeys);
    const overdue = entries.filter((k) => k.keyAgeDays > POLICY_ROTATION_DAYS).length;
    const warning = entries.filter(
      (k) => k.keyAgeDays > WARNING_ROTATION_DAYS && k.keyAgeDays <= POLICY_ROTATION_DAYS,
    ).length;
    const healthy = Math.max(0, entries.length - overdue - warning);
    const pct = entries.length > 0 ? Math.round((healthy / entries.length) * 100) : 100;
    return { total: entries.length, overdue, warning, healthy, pct };
  }, [managerKeys]);

  const handleAllocateBlock = () => {
    if (!canManage) return;
    const tenant = firmTenants.find((t) => t.id === newTenantId);
    if (!tenant) {
      toast({
        title: "Select a prop firm tenant",
        description: "Choose a live tenant before reserving a login range.",
        variant: "destructive",
      });
      return;
    }
    if (!parsedRange.valid) {
      toast({
        title: "Invalid login range",
        description: parsedRange.error,
        variant: "destructive",
      });
      return;
    }
    if (collision) {
      toast({
        title: "Login range collision blocked",
        description: `Overlaps ${collision.id} (${collision.tenantName}: ${collision.startLogin}–${collision.endLogin}).`,
        variant: "destructive",
      });
      return;
    }
    if (parsedRange.exceedsCap) {
      toast({
        title: "Server license cap exceeded",
        description: `${newServerId} cap is ${parsedRange.cap.toLocaleString()} slots; ${(parsedRange.allocatedOnServer + parsedRange.size).toLocaleString()} requested.`,
        variant: "destructive",
      });
      return;
    }

    const created = allocateLoginRange(
      {
        serverId: newServerId,
        tenantId: tenant.id,
        tenantName: tenant.name,
        startLogin: parsedRange.startLogin,
        endLogin: parsedRange.endLogin,
        purpose: newPurpose,
      },
      actor,
    );
    toast({
      title: `Range Block ${created.id} Allocated`,
      description: `Reserved ${parsedRange.size.toLocaleString()} non-overlapping logins on ${newServerId} for ${tenant.name}.`,
    });
    setAllocOpen(false);
    setCollisionPrompt(null);
  };

  const handleExpandRange = (block: ShardedBlockRecord) => {
    if (!canManage) return;
    const delta = 10_000;
    const candidateEnd = block.endLogin + delta;
    const srvMeta = servers.find((s) => s.id === block.serverId);
    const allocatedOnServer = blocks
      .filter((b) => b.serverId === block.serverId)
      .reduce((sum, b) => sum + (b.endLogin - b.startLogin + 1), 0);

    if (srvMeta && allocatedOnServer + delta > srvMeta.licenseCap) {
      toast({
        title: "License cap reached",
        description: `Expanding ${block.id} by +10,000 exceeds ${block.serverId} cap (${srvMeta.licenseCap.toLocaleString()} slots).`,
        variant: "destructive",
      });
      return;
    }

    const hit = detectLoginRangeCollision(blocks, {
      id: block.id,
      serverId: block.serverId,
      startLogin: block.startLogin,
      endLogin: candidateEnd,
    });
    if (hit) {
      const next = suggestNextLoginRange(blocks, block.serverId, delta);
      setCollisionPrompt({
        block,
        hitId: hit.id,
        hitTenant: hit.tenantName,
        hitRange: `${hit.startLogin.toLocaleString()}–${hit.endLogin.toLocaleString()}`,
        suggestedStart: next.startLogin,
        suggestedEnd: next.endLogin,
      });
      toast({
        title: "Adjacent Block Collision Detected",
        description: `Cannot expand ${block.id} in-place because ${hit.id} occupies ${hit.startLogin.toLocaleString()}–${hit.endLogin.toLocaleString()}. Use the quick-split banner to allocate ${next.startLogin.toLocaleString()}–${next.endLogin.toLocaleString()}.`,
        variant: "destructive",
      });
      return;
    }

    const updated = expandLoginRange(block.id, delta, actor);
    if (updated) {
      toast({
        title: `Expanded ${block.id} by +10,000 Logins`,
        description: `New range: ${updated.startLogin.toLocaleString()}–${updated.endLogin.toLocaleString()}.`,
      });
    }
  };

  const requestReclaimBlock = (block: ShardedBlockRecord) => {
    if (!canManage || block.activeLogins > 0) return;
    setPendingAction({
      actionKey: "infra.shard_reclaim",
      title: `Reclaim Empty Shard Block ${block.id}`,
      consequence: `Permanently releases logins ${block.startLogin.toLocaleString()}–${block.endLogin.toLocaleString()} on ${block.serverId} back to the available pool.`,
      blastRadius: [
        `Tenant: ${block.tenantName}`,
        "Verified 0 active logins inside block",
        `Reclaims ${(block.endLogin - block.startLogin + 1).toLocaleString()} unused slots`,
      ],
      tenantId: block.tenantId,
      beforeState: {
        blockId: block.id,
        serverId: block.serverId,
        range: `${block.startLogin}-${block.endLogin}`,
        activeLogins: block.activeLogins,
      },
      afterState: {
        blockId: block.id,
        status: "reclaimed",
      },
      execute: (reason) => {
        const res = reclaimLoginRange(block.id, actor, reason);
        if (!res.ok) {
          toast({
            title: "Reclaim failed",
            description: res.error ?? "Unable to reclaim block.",
            variant: "destructive",
          });
          return;
        }
        toast({
          title: `Reclaimed ${block.id}`,
          description: `Login range returned to ${block.serverId} free pool.`,
        });
      },
    });
  };

  const requestRotateKey = (serverId: string) => {
    if (!canManage) return;
    const meta = managerKeys[serverId];
    setPendingAction({
      actionKey: "infra.manager_key_rotate",
      title: `Rotate Manager API Key — ${serverId}`,
      consequence: `Submits a two-operator request to rotate the encrypted Manager API credential for ${serverId} in Vault and bridge workers.`,
      blastRadius: [
        `Current key age: ${meta?.keyAgeDays ?? 0} day(s) (policy: ${POLICY_ROTATION_DAYS}d)`,
        "Brief zero-downtime key reload across active bridge workers",
        "Requires second operator approval in Approval Center",
      ],
      twoOperator: true,
      approvalPayload: { serverId },
      beforeState: {
        serverId,
        keyAgeDays: meta?.keyAgeDays ?? 0,
        lastRotatedBy: meta?.lastRotatedBy ?? "Unknown",
      },
      afterState: {
        serverId,
        keyAgeDays: 0,
        policyCompliant: true,
      },
      execute: (reason) => {
        rotateManagerKey(serverId, actor, reason);
      },
    });
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredBlocks,
      [
        { key: "id", header: "Block ID", value: (b) => b.id },
        { key: "serverId", header: "Server", value: (b) => b.serverId },
        { key: "tenantId", header: "Tenant ID", value: (b) => b.tenantId },
        { key: "tenantName", header: "Tenant Name", value: (b) => b.tenantName },
        { key: "purpose", header: "Purpose", value: (b) => b.purpose },
        { key: "startLogin", header: "Start Login", value: (b) => b.startLogin },
        { key: "endLogin", header: "End Login", value: (b) => b.endLogin },
        { key: "activeLogins", header: "Active Logins", value: (b) => b.activeLogins },
        {
          key: "utilizationPct",
          header: "Utilization %",
          value: (b) => evaluateLoginRangeCapacity(b).utilizationPct,
        },
      ],
      `broker-sharding-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const columns: Column<ShardedBlockRecord>[] = [
    {
      key: "id",
      header: "Block / Server",
      sortValue: (b) => `${b.serverId}:${b.id}`,
      cell: (b) => (
        <div>
          <div className="font-mono text-xs font-semibold text-foreground">{b.id}</div>
          <div className="font-mono text-[11px] text-muted-foreground">{b.serverId}</div>
        </div>
      ),
    },
    {
      key: "tenantName",
      header: "Tenant",
      sortValue: (b) => b.tenantName,
      cell: (b) => (
        <div className="space-y-0.5">
          <div className="text-sm font-medium text-foreground">{b.tenantName}</div>
          <Badge variant="outline" className="text-[10px] capitalize">
            {b.purpose}
          </Badge>
        </div>
      ),
    },
    {
      key: "range",
      header: "Login Range",
      sortValue: (b) => b.startLogin,
      cell: (b) => {
        const cap = evaluateLoginRangeCapacity(b);
        return (
          <div className="font-mono text-xs tabular-nums">
            <div>
              {b.startLogin.toLocaleString()} – {b.endLogin.toLocaleString()}
            </div>
            <div className="text-[11px] text-muted-foreground">
              {cap.totalSlots.toLocaleString()} slots
            </div>
          </div>
        );
      },
    },
    {
      key: "utilization",
      header: "Capacity Utilization",
      sortValue: (b) => evaluateLoginRangeCapacity(b).utilizationPct,
      cell: (b) => {
        const cap = evaluateLoginRangeCapacity(b);
        return (
          <div className="w-44 space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-mono tabular-nums">
                {b.activeLogins.toLocaleString()} active
              </span>
              <StatusBadge
                tone={cap.exhaustionWarning ? "danger" : b.activeLogins === 0 ? "muted" : "success"}
              >
                {cap.utilizationPct}%
              </StatusBadge>
            </div>
            <Progress value={Math.min(100, cap.utilizationPct)} className="h-1.5" />
          </div>
        );
      },
    },
    {
      key: "actions",
      header: "Actions",
      cell: (b) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-[11px]"
            disabled={!canManage}
            onClick={() => handleExpandRange(b)}
          >
            Expand +10K
          </Button>
          {b.activeLogins === 0 ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2 text-[11px] text-destructive hover:text-destructive"
              disabled={!canManage}
              onClick={() => requestReclaimBlock(b)}
            >
              <Trash2 className="h-3 w-3" /> Reclaim
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageContent className="space-y-6">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  vaultHealth.overdue > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : exhaustionCount > 0 || vaultHealth.warning > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    vaultHealth.overdue > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : exhaustionCount > 0 || vaultHealth.warning > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {vaultHealth.overdue > 0
                  ? `${vaultHealth.overdue} manager key${vaultHealth.overdue === 1 ? "" : "s"} overdue (>90d)`
                  : exhaustionCount > 0
                    ? `${exhaustionCount} login block${exhaustionCount === 1 ? "" : "s"} above 80%`
                    : "All login shards & keys compliant"}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Broker Server Licensing &amp; Login-Range Sharding
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Allocate collision-free broker login blocks across multi-tenant servers, monitor 80% exhaustion alerts, reclaim empty blocks, and enforce 90-day Manager API key rotation.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              disabled={!canManage || firmTenants.length === 0}
              onClick={() => openAllocateModal()}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" /> Allocate Login Block
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Broker sharding metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Managed Broker Clusters
              </span>
              <Server className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {servers.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Active sharded hosts</p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Active Sharded Blocks
              </span>
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {blocks.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Zero overlapping ranges</p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                80%+ Exhaustion Alerts
              </span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  exhaustionCount > 0
                    ? "text-amber-700 dark:text-amber-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {exhaustionCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Require expansion or secondary shard
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Manager API Vault Health
              </span>
              <KeyRound
                className={cn(
                  "h-4 w-4 shrink-0",
                  vaultHealth.overdue > 0
                    ? "text-rose-700 dark:text-rose-400"
                    : vaultHealth.warning > 0
                      ? "text-amber-700 dark:text-amber-400"
                      : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {vaultHealth.pct}% Compliant
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {vaultHealth.overdue} overdue (&gt;90d) · {vaultHealth.warning} warning (&gt;60d)
            </p>
          </div>
        </section>

        {/* Quick-Split Collision Callout */}
        {collisionPrompt ? (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="space-y-0.5 text-amber-950 dark:text-amber-200">
              <p className="font-semibold">
                In-place expansion blocked on {collisionPrompt.block.id} ({collisionPrompt.block.serverId})
              </p>
              <p>
                Adjacent block <strong>{collisionPrompt.hitId}</strong> ({collisionPrompt.hitTenant}) occupies{" "}
                <span className="font-mono">{collisionPrompt.hitRange}</span>. Allocate a secondary non-overlapping shard at{" "}
                <span className="font-mono">
                  {collisionPrompt.suggestedStart.toLocaleString()}–{collisionPrompt.suggestedEnd.toLocaleString()}
                </span>.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setCollisionPrompt(null)}
              >
                Dismiss
              </Button>
              <Button
                size="sm"
                disabled={!canManage}
                onClick={() =>
                  openAllocateModal({
                    serverId: collisionPrompt.block.serverId,
                    tenantId: collisionPrompt.block.tenantId,
                    purpose: collisionPrompt.block.purpose,
                    startLogin: collisionPrompt.suggestedStart,
                    endLogin: collisionPrompt.suggestedEnd,
                  })
                }
              >
                <Plus className="me-1 h-3.5 w-3.5" /> Quick-Split Block
              </Button>
            </div>
          </div>
        ) : null}

        {/* Login Range Blocks DataTable */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="font-serif text-sm font-semibold">
              Tenant Login-Range Allocation Registry
            </CardTitle>
            <CardDescription className="text-xs">
              Every prop firm receives isolated non-overlapping broker login ranges to prevent cross-firm ticket collisions.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={filteredBlocks}
              rowKey={(b) => b.id}
              searchableText={(b) => `${b.id} ${b.serverId} ${b.tenantName} ${b.tenantId} ${b.purpose}`}
              searchPlaceholder="Search block, server, or tenant…"
              pageSize={10}
              toolbar={
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={serverFilter} onValueChange={setServerFilter}>
                    <SelectTrigger className="h-9 w-44 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Servers</SelectItem>
                      {servers.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.id}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={exhaustionFilter}
                    onValueChange={(v) => setExhaustionFilter(v as ExhaustionFilter)}
                  >
                    <SelectTrigger className="h-9 w-40 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Blocks</SelectItem>
                      <SelectItem value="exhaustion">80%+ Warning</SelectItem>
                      <SelectItem value="empty">Empty (Reclaimable)</SelectItem>
                      <SelectItem value="healthy">Healthy</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              }
              emptyTitle="No shard blocks found"
              emptyDescription="No login-range blocks match the selected filters."
            />
          </CardContent>
        </Card>

        {/* Manager API Key Rotation Vault */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 font-serif text-sm font-semibold">
              <KeyRound className="h-4 w-4 text-primary" />
              Server License Caps &amp; Manager API Key Rotation
            </CardTitle>
            <CardDescription className="text-xs">
              90-day rotation policy enforced via two-operator maker-checker approval. Keys over 60 days trigger warnings; over 90 days are marked overdue.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {servers.map((srv) => {
              const meta = managerKeys[srv.id];
              const age = meta?.keyAgeDays ?? 0;
              const isOverdue = age > POLICY_ROTATION_DAYS;
              const isWarning = age > WARNING_ROTATION_DAYS && !isOverdue;
              const allocatedOnServer = blocks
                .filter((b) => b.serverId === srv.id)
                .reduce((sum, b) => sum + (b.endLogin - b.startLogin + 1), 0);
              return (
                <div
                  key={srv.id}
                  className={cn(
                    "space-y-2.5 rounded-lg border p-3.5 text-xs",
                    isOverdue
                      ? "border-rose-500/40 bg-rose-500/5"
                      : isWarning
                        ? "border-amber-500/40 bg-amber-500/5"
                        : "border-border bg-muted/20",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono font-semibold text-foreground">
                      {srv.id}
                    </span>
                    <StatusBadge tone={isOverdue ? "danger" : isWarning ? "warning" : "success"}>
                      {isOverdue ? "Overdue" : isWarning ? "Due Soon" : "Compliant"}
                    </StatusBadge>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Engine</span>
                    <Badge variant="outline" className="text-[10px]">
                      {srv.engine}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Allocated / Cap</span>
                    <strong className="font-mono text-foreground tabular-nums">
                      {allocatedOnServer.toLocaleString()} / {srv.licenseCap.toLocaleString()}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Manager Key Age</span>
                    <strong
                      className={cn(
                        "font-mono tabular-nums",
                        isOverdue
                          ? "text-rose-700 dark:text-rose-400"
                          : isWarning
                            ? "text-amber-700 dark:text-amber-400"
                            : "text-foreground",
                      )}
                    >
                      {age}d / {POLICY_ROTATION_DAYS}d
                    </strong>
                  </div>
                  {meta?.lastRotatedBy ? (
                    <p className="text-[11px] text-muted-foreground">
                      Last rotated by {meta.lastRotatedBy}
                    </p>
                  ) : null}
                  <Button
                    size="sm"
                    variant={isOverdue ? "destructive" : "outline"}
                    disabled={!canManage}
                    className="h-7 w-full text-[11px]"
                    onClick={() => requestRotateKey(srv.id)}
                  >
                    <RefreshCw className="me-1.5 h-3 w-3" />
                    Rotate Manager Key
                  </Button>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </PageContent>

      {/* Allocate Login Range Dialog */}
      <Dialog open={allocOpen} onOpenChange={setAllocOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif">
              Allocate Non-Overlapping Login Range Block
            </DialogTitle>
            <DialogDescription>
              Real-time collision and license-cap validator ensures isolated login blocks per prop firm.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label className="text-xs">Target Broker Cluster</Label>
              <Select value={newServerId} onValueChange={handleServerChoiceChange}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {servers.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.id} ({s.engine} · cap {s.licenseCap.toLocaleString()})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Prop Firm Tenant</Label>
                <Select value={newTenantId} onValueChange={setNewTenantId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Select firm…" />
                  </SelectTrigger>
                  <SelectContent>
                    {firmTenants.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Block Purpose</Label>
                <Select
                  value={newPurpose}
                  onValueChange={(v) => setNewPurpose(v as "live" | "evaluation")}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="live">Live / Funded</SelectItem>
                    <SelectItem value="evaluation">Evaluation / Challenge</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="shard-start" className="text-xs">Start Login</Label>
                <Input
                  id="shard-start"
                  type="number"
                  min={1}
                  step={1}
                  value={newStart}
                  onChange={(e) => setNewStart(e.target.value)}
                  className="h-9 font-mono text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="shard-end" className="text-xs">End Login</Label>
                <Input
                  id="shard-end"
                  type="number"
                  min={1}
                  step={1}
                  value={newEnd}
                  onChange={(e) => setNewEnd(e.target.value)}
                  className="h-9 font-mono text-xs tabular-nums"
                />
              </div>
            </div>

            {!parsedRange.valid ? (
              <div
                role="alert"
                className="rounded-md border border-destructive/50 bg-destructive/10 p-2.5 text-[11px] text-destructive"
              >
                {parsedRange.error}
              </div>
            ) : collision ? (
              <div
                role="alert"
                className="rounded-md border border-destructive/50 bg-destructive/10 p-2.5 text-[11px] text-destructive"
              >
                Collision detected with <strong>{collision.id}</strong> ({collision.tenantName}:{" "}
                {collision.startLogin.toLocaleString()}–{collision.endLogin.toLocaleString()}).
              </div>
            ) : parsedRange.exceedsCap ? (
              <div
                role="alert"
                className="rounded-md border border-destructive/50 bg-destructive/10 p-2.5 text-[11px] text-destructive"
              >
                Exceeds {newServerId} license cap of {parsedRange.cap.toLocaleString()} slots (
                {(parsedRange.allocatedOnServer + parsedRange.size).toLocaleString()} total requested).
              </div>
            ) : (
              <div className="rounded-md border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-800 dark:text-emerald-300">
                Verified collision-free: {parsedRange.size.toLocaleString()} slots on {newServerId} (
                {(parsedRange.allocatedOnServer + parsedRange.size).toLocaleString()} /{" "}
                {parsedRange.cap.toLocaleString()} allocated).
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAllocOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={
                !parsedRange.valid ||
                Boolean(collision) ||
                parsedRange.exceedsCap ||
                !newTenantId
              }
              onClick={handleAllocateBlock}
            >
              Reserve Range Block
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SensitiveActionDialog
        open={Boolean(pendingAction)}
        onOpenChange={(o) => !o && setPendingAction(null)}
        actionKey={pendingAction?.actionKey ?? "infra.manager_key_rotate"}
        title={pendingAction?.title ?? ""}
        consequence={pendingAction?.consequence ?? ""}
        blastRadius={pendingAction?.blastRadius}
        twoOperator={pendingAction?.twoOperator}
        approvalPayload={pendingAction?.approvalPayload}
        beforeState={pendingAction?.beforeState}
        afterState={pendingAction?.afterState}
        tenantId={pendingAction?.tenantId}
        requireReason
        onExecute={(reason) => {
          pendingAction?.execute(reason);
        }}
      />
    </Page>
  );
}
