"use client";

import { useMemo, useState } from "react";
import { z } from "zod";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTradingRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  auditBrokerGroupHealth,
  buildEnrichedBridgeServers,
  buildServerCatalogCsvRows,
  computeAllInCostPips,
  computeServerCatalogMetrics,
  filterBridgeServers,
  simulateExecutionRoute,
  validateBrokerGroupInput,
  validateFailoverReason,
  validateServerFormInput,
  type EnrichedBridgeServer,
  type RoutingSimulationInput,
  type ServerPriority,
} from "@/modules/trading/server-catalog-logic";
import {
  getServerCatalogOpsState,
  recordServerCatalogEvent,
  rotateBridgeServerApiKey,
  updateServerOpsMetadata,
  useServerCatalogOpsVersion,
} from "@/modules/trading/server-catalog-ops-store";
import {
  buildBridgeSyncCsvRows,
  buildEnrichedSyncRuns,
  computeServerSyncHealth,
  computeSyncLogMetrics,
  filterSyncRuns,
  validateAcknowledgeReason,
  validateSyncPolicyInput,
  type EnrichedSyncRun,
  type SyncPolicyConfig,
} from "@/modules/trading/bridge-sync-logic";
import {
  acknowledgeSyncDrift,
  getBridgeSyncOpsState,
  recordBridgeSyncEvent,
  recordSyncRetryAttempt,
  updateBridgeSyncPolicy,
  useBridgeSyncOpsVersion,
} from "@/modules/trading/bridge-sync-ops-store";
import {
  Server,
  RefreshCw,
  Plus,
  Activity,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Download,
  Gauge,
  ArrowLeftRight,
  Pencil,
  Trash2,
  PauseCircle,
  PlayCircle,
  ShieldCheck,
  Lock,
  KeyRound,
  FlaskConical,
  History,
  GitBranch,
  Search,
  Radio,
} from "lucide-react";

type BookRoutingMode = "A-Book (STP)" | "B-Book (Internal)" | "Hybrid Threshold";
type ServerStatus = "online" | "degraded" | "offline";
type SyncStatus = "completed" | "partial" | "failed";

const serverSchema = z.object({
  id: z.string(),
  name: z.string(),
  platform: z.enum(["MT5", "MT4", "DXTrade", "cTrader", "TradeLocker", "Match-Trader"]),
  region: z.string(),
  endpoint: z.string(),
  status: z.enum(["online", "degraded", "offline"]),
  latencyMs: z.number(),
  accounts: z.number(),
  maxAccounts: z.number(),
  routingMode: z.enum(["A-Book (STP)", "B-Book (Internal)", "Hybrid Threshold"]),
  spreadMarkupPips: z.number(),
  lpProvider: z.string(),
  draining: z.boolean().optional(),
  hybridThresholdLots: z.number().optional(),
  hybridThresholdBalanceUsd: z.number().optional(),
});

const syncRunSchema = z.object({
  id: z.string(),
  at: z.string(),
  type: z.enum(["POSITION_SYNC", "EQUITY_SYNC", "HISTORY_SYNC", "BALANCE_SYNC"]),
  server: z.string(),
  account: z.string(),
  status: z.enum(["completed", "partial", "failed"]),
  latencyMs: z.number(),
  rows: z.number(),
  detail: z.string(),
  equityDriftUsd: z.number().optional(),
});

const infraSchema = z.object({
  servers: z.array(serverSchema),
  syncRuns: z.array(syncRunSchema),
});

export type BridgeServer = z.infer<typeof serverSchema>;
export type BridgeSyncRun = z.infer<typeof syncRunSchema>;
type InfraStore = z.infer<typeof infraSchema>;

const SLOT = "bridge-infrastructure";
const BROKER_GROUPS_SLOT = "broker-groups";

const brokerGroupSchema = z.object({
  id: z.string(),
  challenge: z.string(),
  phase: z.enum(["Phase 1", "Phase 2", "Funded"]),
  platform: z.enum(["MT5", "MT4", "cTrader", "TradeLocker", "DXTrade", "Match-Trader"]),
  server: z.string(),
  groupName: z.string(),
  spreadMarkupPips: z.number(),
  commissionPerLot: z.number(),
  leverage: z.string(),
  swapFree: z.boolean(),
});

const brokerGroupsSchema = z.array(brokerGroupSchema);
export type BrokerGroupMapping = z.infer<typeof brokerGroupSchema>;

const DEFAULT_BROKER_GROUPS: BrokerGroupMapping[] = [
  {
    id: "bg-1",
    challenge: "$100K 2-Step Pro",
    phase: "Phase 1",
    platform: "MT5",
    server: "Terra-LD4-01",
    groupName: "demo\\eval-2step-100k-raw",
    spreadMarkupPips: 0.2,
    commissionPerLot: 3.5,
    leverage: "1:100",
    swapFree: false,
  },
  {
    id: "bg-2",
    challenge: "$100K 2-Step Pro",
    phase: "Funded",
    platform: "MT5",
    server: "Terra-LD4-01",
    groupName: "real\\funded-stp-lmax",
    spreadMarkupPips: 0.1,
    commissionPerLot: 3.0,
    leverage: "1:50",
    swapFree: false,
  },
  {
    id: "bg-3",
    challenge: "$50K 1-Step Express",
    phase: "Phase 1",
    platform: "cTrader",
    server: "cTrader-Ashburn-01",
    groupName: "ct-express-eval-50k",
    spreadMarkupPips: 0.15,
    commissionPerLot: 3.0,
    leverage: "1:50",
    swapFree: true,
  },
  {
    id: "bg-4",
    challenge: "$200K Instant Funded",
    phase: "Funded",
    platform: "TradeLocker",
    server: "DX-Cloud-EU",
    groupName: "tl-instant-200k-swapfree",
    spreadMarkupPips: 0.25,
    commissionPerLot: 4.0,
    leverage: "1:30",
    swapFree: true,
  },
];

export function getBridgeServers(): BridgeServer[] {
  return loadDemoState(SLOT, infraSchema, DEFAULT_INFRA).servers;
}

export function addBridgeServerRecord(server: BridgeServer): BridgeServer[] {
  const current = loadDemoState(SLOT, infraSchema, DEFAULT_INFRA);
  const next: InfraStore = { ...current, servers: [server, ...current.servers] };
  saveDemoState(SLOT, next);
  return next.servers;
}

const DEFAULT_INFRA: InfraStore = {
  servers: [
    {
      id: "srv-ld4-01",
      name: "Terra-LD4-01",
      platform: "MT5",
      region: "London Equinix LD4",
      endpoint: "ld4-mt5.terraprop.internal:443",
      status: "online",
      latencyMs: 6,
      accounts: 412,
      maxAccounts: 1000,
      routingMode: "Hybrid Threshold",
      spreadMarkupPips: 0.2,
      lpProvider: "LMAX Digital / PrimeXM",
      hybridThresholdLots: 5,
      hybridThresholdBalanceUsd: 100000,
    },
    {
      id: "srv-ny4-02",
      name: "Terra-NY4-02",
      platform: "MT4",
      region: "New York NY4",
      endpoint: "ny4-mt4.terraprop.internal:443",
      status: "online",
      latencyMs: 18,
      accounts: 188,
      maxAccounts: 600,
      routingMode: "B-Book (Internal)",
      spreadMarkupPips: 0.4,
      lpProvider: "Internal Dealing Desk",
    },
    {
      id: "srv-dx-eu",
      name: "DX-Cloud-EU",
      platform: "DXTrade",
      region: "Frankfurt FR2",
      endpoint: "fr2-dx.terraprop.internal:8443",
      status: "degraded",
      latencyMs: 84,
      accounts: 96,
      maxAccounts: 500,
      routingMode: "A-Book (STP)",
      spreadMarkupPips: 0.1,
      lpProvider: "Cboe FX / oneZero",
    },
    {
      id: "srv-ct-us",
      name: "cTrader-Ashburn-01",
      platform: "cTrader",
      region: "Ashburn VA",
      endpoint: "iad-ct.terraprop.internal:5035",
      status: "online",
      latencyMs: 14,
      accounts: 143,
      maxAccounts: 750,
      routingMode: "A-Book (STP)",
      spreadMarkupPips: 0.15,
      lpProvider: "Finalto Prime",
    },
  ],
  syncRuns: [
    {
      id: "sync-8842",
      at: "2026-12-01T01:28:00.000Z",
      type: "POSITION_SYNC",
      server: "Terra-LD4-01",
      account: "MT5-100001",
      status: "completed",
      latencyMs: 24,
      rows: 312,
      detail: "Open position snapshot reconciled with zero equity drift.",
      equityDriftUsd: 0,
    },
    {
      id: "sync-8841",
      at: "2026-12-01T01:14:00.000Z",
      type: "EQUITY_SYNC",
      server: "Terra-NY4-02",
      account: "MT4-100018",
      status: "completed",
      latencyMs: 19,
      rows: 48,
      detail: "Floating P&L watermark updated cleanly.",
      equityDriftUsd: 0,
    },
    {
      id: "sync-8840",
      at: "2026-12-01T00:52:00.000Z",
      type: "HISTORY_SYNC",
      server: "DX-Cloud-EU",
      account: "DX-100003",
      status: "failed",
      latencyMs: 0,
      rows: 0,
      detail: "FIX gateway socket reset during overnight rollover batch.",
      equityDriftUsd: -412.5,
    },
    {
      id: "sync-8839",
      at: "2026-12-01T00:35:00.000Z",
      type: "POSITION_SYNC",
      server: "DX-Cloud-EU",
      account: "DX-100009",
      status: "partial",
      latencyMs: 295,
      rows: 141,
      detail: "Batch timed out at 141/190 closed deals; replay recommended.",
      equityDriftUsd: 84.2,
    },
    {
      id: "sync-8838",
      at: "2026-12-01T00:10:00.000Z",
      type: "BALANCE_SYNC",
      server: "cTrader-Ashburn-01",
      account: "CT-100012",
      status: "completed",
      latencyMs: 31,
      rows: 12,
      detail: "Deposit & swap accruals synchronized.",
      equityDriftUsd: 0,
    },
  ],
};

function useInfraStore() {
  const [store, setStore] = useState<InfraStore>(() =>
    loadDemoState(SLOT, infraSchema, DEFAULT_INFRA),
  );
  const update = (next: InfraStore) => {
    setStore(next);
    saveDemoState(SLOT, next);
  };
  return [store, update] as const;
}

/* ------------------------------------------------------------------ */
/* Server Config Catalog & A/B Book Routing (view-id: server-catalog) */
/* ------------------------------------------------------------------ */

export function ServerCatalogPage() {
  const { runtime, navigate } = usePlatform();
  const operatorName = runtime.user?.name ?? runtime.user?.email ?? "infra-admin";
  const caps = useMemo(() => getTradingRoleCapabilities(runtime.user), [runtime.user]);
  const canManage = caps.canManageInfra || caps.canWriteAccounts;
  const canExport = caps.canExportAccounts;

  const [store, setStore] = useInfraStore();
  const opsVersion = useServerCatalogOpsVersion();
  const [brokerGroups, setBrokerGroups] = useState<BrokerGroupMapping[]>(() =>
    loadDemoState(BROKER_GROUPS_SLOT, brokerGroupsSchema, DEFAULT_BROKER_GROUPS),
  );
  const persistGroups = (next: BrokerGroupMapping[]) => {
    setBrokerGroups(next);
    saveDemoState(BROKER_GROUPS_SLOT, next);
  };

  const opsState = useMemo(() => {
    void opsVersion;
    return getServerCatalogOpsState();
  }, [opsVersion]);

  const enrichedServers = useMemo(
    () => buildEnrichedBridgeServers(store.servers, opsState.opsById, brokerGroups),
    [store.servers, opsState.opsById, brokerGroups],
  );

  const groupIssues = useMemo(
    () => auditBrokerGroupHealth(brokerGroups, enrichedServers),
    [brokerGroups, enrichedServers],
  );

  const issuesByGroupId = useMemo(() => {
    const map = new Map<string, typeof groupIssues>();
    for (const issue of groupIssues) {
      const prev = map.get(issue.groupId) ?? [];
      prev.push(issue);
      map.set(issue.groupId, prev);
    }
    return map;
  }, [groupIssues]);

  const metrics = useMemo(
    () => computeServerCatalogMetrics(enrichedServers, groupIssues),
    [enrichedServers, groupIssues],
  );

  // Filters
  const [search, setSearch] = useState("");
  const [platformFilter, setPlatformFilter] = useState("all");
  const [routingFilter, setRoutingFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const filteredServers = useMemo(
    () =>
      filterBridgeServers(enrichedServers, {
        search,
        platform: platformFilter,
        routingMode: routingFilter,
        status: statusFilter,
      }),
    [enrichedServers, search, platformFilter, routingFilter, statusFilter],
  );

  // Broker group modal state
  const [groupOpen, setGroupOpen] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [bgChallenge, setBgChallenge] = useState("$100K 2-Step Pro");
  const [bgPhase, setBgPhase] = useState<BrokerGroupMapping["phase"]>("Funded");
  const [bgPlatform, setBgPlatform] = useState<BrokerGroupMapping["platform"]>("TradeLocker");
  const [bgServer, setBgServer] = useState(() => store.servers[0]?.name ?? "Terra-LD4-01");
  const [bgGroupName, setBgGroupName] = useState("");
  const [bgMarkup, setBgMarkup] = useState("0.2");
  const [bgComm, setBgComm] = useState("3.5");
  const [bgLev, setBgLev] = useState("1:100");
  const [bgSwapFree, setBgSwapFree] = useState(false);

  // Server modal & dialogs
  const [addOpen, setAddOpen] = useState(false);
  const [editingServerId, setEditingServerId] = useState<string | null>(null);
  const [diagServer, setDiagServer] = useState<EnrichedBridgeServer | null>(null);
  const [routingTarget, setRoutingTarget] = useState<EnrichedBridgeServer | null>(null);
  const [routingMode, setRoutingMode] = useState<BookRoutingMode>("Hybrid Threshold");
  const [markupPips, setMarkupPips] = useState("0.2");
  const [lpInput, setLpInput] = useState("");
  const [hybridLots, setHybridLots] = useState("5");
  const [hybridBalUsd, setHybridBalUsd] = useState("100000");

  // Emergency failover modal
  const [failoverTarget, setFailoverTarget] = useState<EnrichedBridgeServer | null>(null);
  const [failoverBackupId, setFailoverBackupId] = useState("");
  const [failoverRepointGroups, setFailoverRepointGroups] = useState(true);
  const [failoverReason, setFailoverReason] = useState("");
  const [failoverError, setFailoverError] = useState<string | null>(null);

  // Ops & API Key modal
  const [opsTarget, setOpsTarget] = useState<EnrichedBridgeServer | null>(null);
  const [opsPriority, setOpsPriority] = useState<ServerPriority>("primary");
  const [opsFailoverId, setOpsFailoverId] = useState("none");
  const [opsAutoFailover, setOpsAutoFailover] = useState(true);
  const [opsDrainPct, setOpsDrainPct] = useState("90");
  const [opsReason, setOpsReason] = useState("");

  // Delete confirmation dialog
  const [deleteTarget, setDeleteTarget] = useState<EnrichedBridgeServer | null>(null);

  // New/Edit server form
  const [srvName, setSrvName] = useState("");
  const [srvPlatform, setSrvPlatform] = useState<BridgeServer["platform"]>("MT5");
  const [srvRegion, setSrvRegion] = useState("London Equinix LD4");
  const [srvEndpoint, setSrvEndpoint] = useState("");
  const [srvMaxAccounts, setSrvMaxAccounts] = useState("500");
  const [srvRouting, setSrvRouting] = useState<BookRoutingMode>("Hybrid Threshold");
  const [srvStatus, setSrvStatus] = useState<ServerStatus>("online");

  // Routing simulator
  const [simInput, setSimInput] = useState<RoutingSimulationInput>({
    platform: "MT5",
    phase: "Funded",
    orderLots: 6,
    accountBalanceUsd: 100000,
  });
  const simResult = useMemo(
    () => simulateExecutionRoute(simInput, enrichedServers, brokerGroups),
    [simInput, enrichedServers, brokerGroups],
  );

  const openEditBrokerGroup = (g: BrokerGroupMapping) => {
    setEditingGroupId(g.id);
    setBgChallenge(g.challenge);
    setBgPhase(g.phase);
    setBgPlatform(g.platform);
    setBgServer(g.server);
    setBgGroupName(g.groupName);
    setBgMarkup(String(g.spreadMarkupPips));
    setBgComm(String(g.commissionPerLot));
    setBgLev(g.leverage);
    setBgSwapFree(g.swapFree);
    setGroupOpen(true);
  };

  const handleDeleteBrokerGroup = (g: BrokerGroupMapping) => {
    persistGroups(brokerGroups.filter((row) => row.id !== g.id));
    recordServerCatalogEvent({
      actor: operatorName,
      action: "group_deleted",
      severity: "warning",
      summary: `Removed broker group mapping ${g.groupName} (${g.challenge} · ${g.phase}).`,
    });
    recordAudit({
      action: "Deleted broker group mapping",
      entity: "broker-group",
      entityId: g.id,
      summary: `Removed ${g.groupName} (${g.challenge} · ${g.phase}) by ${operatorName}`,
      severity: "warning",
      module: "trading",
    });
    toast({ title: "Broker group removed", description: `${g.groupName} deleted.` });
  };

  const handleSaveBrokerGroup = () => {
    const check = validateBrokerGroupInput({
      challenge: bgChallenge,
      groupName: bgGroupName,
      spreadMarkupPips: Number(bgMarkup),
      commissionPerLot: Number(bgComm),
      leverage: bgLev,
    });
    if (!check.valid) {
      toast({ title: "Invalid group mapping", description: check.error, variant: "destructive" });
      return;
    }
    const payload: BrokerGroupMapping = {
      id: editingGroupId ?? `bg-${Date.now().toString(36)}`,
      challenge: bgChallenge.trim(),
      phase: bgPhase,
      platform: bgPlatform,
      server: bgServer,
      groupName: bgGroupName.trim(),
      spreadMarkupPips: Number(bgMarkup),
      commissionPerLot: Number(bgComm),
      leverage: bgLev.trim(),
      swapFree: bgSwapFree,
    };
    const next = editingGroupId
      ? brokerGroups.map((row) => (row.id === editingGroupId ? payload : row))
      : [payload, ...brokerGroups];
    persistGroups(next);
    recordServerCatalogEvent({
      actor: operatorName,
      action: editingGroupId ? "group_updated" : "group_created",
      severity: "info",
      summary: `${editingGroupId ? "Updated" : "Mapped"} ${payload.groupName} → ${payload.server} (${payload.platform}).`,
    });
    recordAudit({
      action: editingGroupId ? "Updated broker group mapping" : "Created broker group mapping",
      entity: "broker-group",
      entityId: payload.id,
      summary: `${payload.challenge} (${payload.phase} · ${payload.platform}) → ${payload.server} / ${payload.groupName}`,
      module: "trading",
    });
    setBgGroupName("");
    setEditingGroupId(null);
    setGroupOpen(false);
    toast({
      title: editingGroupId ? "Broker group updated" : "Broker group mapped",
      description: `${payload.groupName} saved for ${payload.platform}.`,
    });
  };

  const openEditServer = (s: EnrichedBridgeServer) => {
    setEditingServerId(s.id);
    setSrvName(s.name);
    setSrvPlatform(s.platform);
    setSrvRegion(s.region);
    setSrvEndpoint(s.endpoint);
    setSrvMaxAccounts(String(s.maxAccounts));
    setSrvRouting(s.routingMode);
    setSrvStatus(s.status);
    setAddOpen(true);
  };

  const handleSaveServer = () => {
    const check = validateServerFormInput({
      name: srvName,
      endpoint: srvEndpoint,
      maxAccounts: Number(srvMaxAccounts),
    });
    if (!check.valid) {
      toast({ variant: "destructive", title: "Invalid server fields", description: check.error });
      return;
    }
    if (editingServerId) {
      const updated = store.servers.map((s) =>
        s.id === editingServerId
          ? {
              ...s,
              name: srvName.trim(),
              platform: srvPlatform,
              region: srvRegion.trim() || s.region,
              endpoint: srvEndpoint.trim(),
              maxAccounts: Math.max(10, Number(srvMaxAccounts) || s.maxAccounts),
              routingMode: srvRouting,
              status: srvStatus,
            }
          : s,
      );
      setStore({ ...store, servers: updated });
      recordServerCatalogEvent({
        actor: operatorName,
        action: "server_updated",
        severity: "info",
        summary: `Updated bridge server ${srvName.trim()} (${srvPlatform} · ${srvStatus}).`,
      });
      toast({ title: "Bridge Server Updated", description: `${srvName.trim()} saved.` });
    } else {
      const created: BridgeServer = {
        id: `srv-${Date.now()}`,
        name: srvName.trim(),
        platform: srvPlatform,
        region: srvRegion.trim() || "London LD4",
        endpoint: srvEndpoint.trim(),
        status: srvStatus,
        latencyMs: srvStatus === "offline" ? 0 : srvStatus === "degraded" ? 88 : 11,
        accounts: 0,
        maxAccounts: Math.max(10, Number(srvMaxAccounts) || 500),
        routingMode: srvRouting,
        spreadMarkupPips: 0.2,
        lpProvider: srvRouting === "B-Book (Internal)" ? "Internal Dealing Desk" : "LMAX / oneZero STP",
        draining: false,
        hybridThresholdLots: srvRouting === "Hybrid Threshold" ? 5 : undefined,
        hybridThresholdBalanceUsd: srvRouting === "Hybrid Threshold" ? 100000 : undefined,
      };
      setStore({ ...store, servers: [...store.servers, created] });
      recordServerCatalogEvent({
        actor: operatorName,
        action: "server_created",
        severity: "info",
        summary: `Provisioned bridge server ${created.name} (${created.platform} · ${created.routingMode}).`,
      });
      toast({ title: "Bridge Server Added", description: `${created.name} registered.` });
    }
    setSrvName("");
    setSrvEndpoint("");
    setEditingServerId(null);
    setAddOpen(false);
  };

  const handleToggleDrain = (srv: EnrichedBridgeServer) => {
    const nextDrain = !srv.draining;
    setStore({
      ...store,
      servers: store.servers.map((s) => (s.id === srv.id ? { ...s, draining: nextDrain } : s)),
    });
    recordServerCatalogEvent({
      actor: operatorName,
      action: nextDrain ? "server_drained" : "server_resumed",
      severity: nextDrain ? "warning" : "info",
      summary: `${srv.name} ${nextDrain ? "placed in Drain/Maintenance mode" : "resumed accepting new accounts"}.`,
    });
    toast({
      title: nextDrain ? "Server Draining" : "Server Active",
      description: `${srv.name} ${nextDrain ? "blocked from new provisioning." : "accepting new accounts again."}`,
    });
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    if (deleteTarget.accounts > 0 && !deleteTarget.draining) {
      toast({
        title: "Drain server before removal",
        description: `${deleteTarget.name} has ${deleteTarget.accounts} active accounts. Enable Drain mode first.`,
        variant: "destructive",
      });
      setDeleteTarget(null);
      return;
    }
    setStore({ ...store, servers: store.servers.filter((s) => s.id !== deleteTarget.id) });
    recordServerCatalogEvent({
      actor: operatorName,
      action: "server_deleted",
      severity: "critical",
      summary: `Decommissioned bridge server ${deleteTarget.name} (${deleteTarget.platform}).`,
    });
    toast({ title: "Bridge server removed", description: `${deleteTarget.name} decommissioned.` });
    setDeleteTarget(null);
  };

  const handleRunDiagnostics = (srv: EnrichedBridgeServer) => {
    if (srv.status === "offline") {
      setDiagServer(srv);
      recordServerCatalogEvent({
        actor: operatorName,
        action: "probe_failed",
        severity: "critical",
        summary: `Connectivity probe FAILED for ${srv.name} (offline timeout).`,
      });
      toast({
        title: `Probe Failed: ${srv.name}`,
        description: "Node is offline (FIX/TCP handshake timed out).",
        variant: "destructive",
      });
      return;
    }
    const measuredMs = srv.status === "degraded" ? Math.max(62, srv.latencyMs - 4) : Math.max(4, srv.latencyMs);
    setStore({
      ...store,
      servers: store.servers.map((s) => (s.id === srv.id ? { ...s, latencyMs: measuredMs } : s)),
    });
    setDiagServer({ ...srv, latencyMs: measuredMs });
    recordServerCatalogEvent({
      actor: operatorName,
      action: "probe_completed",
      severity: srv.status === "degraded" ? "warning" : "info",
      summary: `Connectivity probe ${srv.status.toUpperCase()} for ${srv.name} (${measuredMs}ms RTT).`,
    });
  };

  const handleProbeAllNodes = () => {
    const offline = store.servers.filter((s) => s.status === "offline").length;
    const degraded = store.servers.filter((s) => s.status === "degraded").length;
    recordServerCatalogEvent({
      actor: operatorName,
      action: "probe_all",
      severity: offline > 0 ? "critical" : degraded > 0 ? "warning" : "info",
      summary: `Probed all ${store.servers.length} bridge nodes (${store.servers.length - offline - degraded} online, ${degraded} degraded, ${offline} offline).`,
    });
    toast({
      title: "Fleet probe completed",
      description: `${store.servers.length - offline - degraded} online · ${degraded} degraded · ${offline} offline.`,
      variant: offline > 0 ? "destructive" : "default",
    });
  };

  const handleConfirmFailover = () => {
    if (!failoverTarget) return;
    const check = validateFailoverReason(failoverReason);
    if (!check.valid) {
      setFailoverError(check.error);
      return;
    }
    const backup = enrichedServers.find((s) => s.id === failoverBackupId);
    if (!backup) {
      setFailoverError("Select a valid standby/backup server.");
      return;
    }

    setStore({
      ...store,
      servers: store.servers.map((s) =>
        s.id === failoverTarget.id ? { ...s, draining: true } : s,
      ),
    });

    let repointedCount = 0;
    if (failoverRepointGroups) {
      const nextGroups = brokerGroups.map((g) => {
        if (g.server === failoverTarget.name) {
          repointedCount += 1;
          return { ...g, server: backup.name };
        }
        return g;
      });
      persistGroups(nextGroups);
    }

    updateServerOpsMetadata({
      serverId: failoverTarget.id,
      serverName: failoverTarget.name,
      patch: { failoverServerId: backup.id },
      actor: operatorName,
      reason: failoverReason.trim(),
    });
    recordServerCatalogEvent({
      actor: operatorName,
      action: "emergency_failover",
      severity: "critical",
      summary: `Emergency failover executed: ${failoverTarget.name} drained → ${backup.name} (${repointedCount} broker group(s) repointed).`,
      reason: failoverReason.trim(),
    });
    setFailoverTarget(null);
    setFailoverReason("");
    setFailoverError(null);
    toast({
      title: `Failover complete → ${backup.name}`,
      description: `${failoverTarget.name} drained; ${repointedCount} group(s) repointed.`,
    });
  };

  const handleSaveRouting = () => {
    if (!routingTarget) return;
    const pipVal = Math.max(0, Number(markupPips) || 0);
    const parsedLots = Math.max(0.1, Number(hybridLots) || 5);
    const parsedBal = Math.max(1000, Number(hybridBalUsd) || 100000);
    setStore({
      ...store,
      servers: store.servers.map((s) =>
        s.id === routingTarget.id
          ? {
              ...s,
              routingMode,
              spreadMarkupPips: pipVal,
              lpProvider: lpInput.trim() || s.lpProvider,
              hybridThresholdLots: routingMode === "Hybrid Threshold" ? parsedLots : undefined,
              hybridThresholdBalanceUsd: routingMode === "Hybrid Threshold" ? parsedBal : undefined,
            }
          : s,
      ),
    });
    recordServerCatalogEvent({
      actor: operatorName,
      action: "routing_updated",
      severity: "warning",
      summary: `${routingTarget.name} routing set to ${routingMode} (+${pipVal} pips).`,
    });
    toast({ title: "Routing Policy Saved", description: `${routingTarget.name} now executes via ${routingMode}.` });
    setRoutingTarget(null);
  };

  const handleExportCsv = () => {
    const rows = buildServerCatalogCsvRows(filteredServers);
    exportToCsv(
      rows,
      [
        { key: "name", header: "Server", value: (r) => r.name },
        { key: "platform", header: "Platform", value: (r) => r.platform },
        { key: "protocol", header: "Protocol", value: (r) => r.protocol },
        { key: "region", header: "Region", value: (r) => r.region },
        { key: "timezone", header: "Timezone", value: (r) => r.timezone },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "draining", header: "Draining", value: (r) => r.draining },
        { key: "priority", header: "Priority", value: (r) => r.priority },
        { key: "latencyMs", header: "Latency (ms)", value: (r) => r.latencyMs },
        { key: "accounts", header: "Accounts", value: (r) => r.accounts },
        { key: "maxAccounts", header: "Max Accounts", value: (r) => r.maxAccounts },
        { key: "loadPct", header: "Load (%)", value: (r) => r.loadPct },
        { key: "routingMode", header: "Routing Mode", value: (r) => r.routingMode },
        { key: "lpProvider", header: "LP Provider", value: (r) => r.lpProvider },
        { key: "failoverServer", header: "Failover Server", value: (r) => r.failoverServer },
        { key: "tlsCertDaysRemaining", header: "TLS Days Left", value: (r) => r.tlsCertDaysRemaining },
        { key: "quoteTicksPerSec", header: "Ticks/sec", value: (r) => r.quoteTicksPerSec },
        { key: "orderRejectRatePct", header: "Reject Rate (%)", value: (r) => r.orderRejectRatePct },
      ],
      `server-catalog-${Date.now()}.csv`,
    );
    toast({ title: "Server catalog exported", description: `${rows.length} rows exported.` });
  };

  const columns: Column<EnrichedBridgeServer>[] = [
    {
      key: "name",
      header: "Server / Protocol",
      cell: (s) => (
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-xs font-bold text-foreground">{s.name}</span>
            <Badge variant="outline" className="text-[9px] capitalize">{s.ops.priority}</Badge>
          </div>
          <div className="text-[11px] text-muted-foreground">{s.endpoint}</div>
          <div className="text-[10px] text-muted-foreground">{s.ops.protocol} · {s.ops.timezone}</div>
        </div>
      ),
      sortValue: (s) => s.name,
    },
    {
      key: "platform",
      header: "Platform",
      cell: (s) => (
        <div className="space-y-1">
          <Badge variant="outline">{s.platform}</Badge>
          <div className="text-[10px] text-muted-foreground">{s.region}</div>
        </div>
      ),
      sortValue: (s) => s.platform,
    },
    {
      key: "routing",
      header: "Book Routing & Failover",
      cell: (s) => (
        <div className="space-y-0.5">
          <Badge variant={s.routingMode === "A-Book (STP)" ? "secondary" : "outline"} className="text-[10px]">
            {s.routingMode}
          </Badge>
          <div className="text-[10px] text-muted-foreground">
            {s.lpProvider} · +{s.spreadMarkupPips}p
          </div>
          <div className="text-[10px] text-muted-foreground">
            Failover: <span className="font-mono text-foreground">{s.failoverServerName ?? "none"}</span>
          </div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Health & TLS",
      cell: (s) => (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1">
            <StatusBadge
              tone={s.status === "online" ? "success" : s.status === "degraded" ? "warning" : "danger"}
              className="capitalize"
            >
              {s.status} ({s.latencyMs}ms)
            </StatusBadge>
            {s.draining && (
              <Badge variant="outline" className="border-amber-500/40 text-[9px] text-amber-600">
                Draining
              </Badge>
            )}
          </div>
          <div className="text-[10px] text-muted-foreground font-mono">
            {s.ops.quoteTicksPerSec} t/s · {s.ops.orderRejectRatePct}% rej ·{" "}
            <span className={s.certExpiringSoon ? "font-semibold text-amber-600" : ""}>
              TLS {s.ops.tlsCertDaysRemaining}d
            </span>
          </div>
        </div>
      ),
      sortValue: (s) => s.latencyMs,
    },
    {
      key: "capacity",
      header: "Capacity",
      cell: (s) => (
        <div className="w-28 space-y-1">
          <div className="flex justify-between font-mono text-[10px]">
            <span>{s.accounts}/{s.maxAccounts}</span>
            <span className={s.capacityAlert ? "font-semibold text-rose-600" : "text-muted-foreground"}>
              {s.loadPct}%
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                "h-full transition-all",
                s.capacityAlert
                  ? "bg-rose-500"
                  : s.loadPct >= 70
                    ? "bg-amber-500"
                    : "bg-emerald-500",
              )}
              style={{ width: `${s.loadPct}%` }}
            />
          </div>
        </div>
      ),
      sortValue: (s) => s.loadPct,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (s) => (
        <div className="flex flex-wrap items-center gap-1">
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-[11px]"
            disabled={!canManage}
            onClick={() => {
              setRoutingTarget(s);
              setRoutingMode(s.routingMode);
              setMarkupPips(String(s.spreadMarkupPips));
              setLpInput(s.lpProvider);
              setHybridLots(String(s.hybridThresholdLots ?? 5));
              setHybridBalUsd(String(s.hybridThresholdBalanceUsd ?? 100000));
            }}
          >
            <ArrowLeftRight className="me-1 h-3 w-3" /> Route
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[11px]"
            onClick={() => handleRunDiagnostics(s)}
          >
            <Gauge className="me-1 h-3 w-3" /> Ping
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[11px] text-amber-600"
            disabled={!canManage || store.servers.length < 2}
            onClick={() => {
              setFailoverTarget(s);
              setFailoverBackupId(
                s.ops.failoverServerId ??
                  store.servers.find((x) => x.id !== s.id)?.id ??
                  "",
              );
              setFailoverRepointGroups(true);
              setFailoverReason("");
              setFailoverError(null);
            }}
          >
            <GitBranch className="me-1 h-3 w-3" /> Failover
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[11px]"
            disabled={!canManage}
            onClick={() => {
              setOpsTarget(s);
              setOpsPriority(s.ops.priority);
              setOpsFailoverId(s.ops.failoverServerId ?? "none");
              setOpsAutoFailover(s.ops.autoFailoverEnabled);
              setOpsDrainPct(String(s.ops.autoDrainLoadPct));
              setOpsReason("");
            }}
          >
            <KeyRound className="me-1 h-3 w-3" /> Ops
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[11px]"
            disabled={!canManage}
            onClick={() => handleToggleDrain(s)}
          >
            {s.draining ? (
              <PlayCircle className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <PauseCircle className="h-3.5 w-3.5 text-amber-600" />
            )}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            disabled={!canManage}
            aria-label={`Edit ${s.name}`}
            onClick={() => openEditServer(s)}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700"
            disabled={!canManage}
            aria-label={`Delete ${s.name}`}
            onClick={() => setDeleteTarget(s)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Trading Server Catalog & Failover Control Plane"
        description="Manage bridge server pools, failover topology, TLS/API key rotation, broker-group audits, and hybrid A/B-Book execution routing."
        icon={Server}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={handleProbeAllNodes}>
              <Radio className="me-1 h-3.5 w-3.5" /> Probe All
            </Button>
            <Button size="sm" variant="outline" disabled={!canExport} onClick={handleExportCsv}>
              <Download className="me-1 h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("bridge-sync-log")}>
              <RefreshCw className="me-1 h-3.5 w-3.5" /> Sync Log
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("account-provisioning")}>
              Provisioning
            </Button>
            <Button size="sm" disabled={!canManage} onClick={() => setAddOpen(true)}>
              <Plus className="me-1 h-3.5 w-3.5" /> Add Server
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-4">
        {/* RBAC & Config Health Banner */}
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-xs",
            !canManage
              ? "border-amber-500/40 bg-amber-500/10"
              : metrics.groupErrorCount > 0 || metrics.offlineServers > 0
                ? "border-rose-500/40 bg-rose-500/10"
                : metrics.certExpiringCount > 0 || metrics.degradedServers > 0
                  ? "border-amber-500/40 bg-amber-500/10"
                  : "border-sky-500/30 bg-sky-500/5",
          )}
        >
          <div className="flex items-center gap-2">
            {!canManage ? (
              <Lock className="h-4 w-4 text-amber-600" />
            ) : metrics.groupErrorCount > 0 || metrics.offlineServers > 0 ? (
              <AlertTriangle className="h-4 w-4 text-rose-600" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-sky-600" />
            )}
            <span>
              {!canManage
                ? "Read-only mode: infrastructure write permission is required to modify servers, routing, failover, or API keys."
                : `${metrics.groupIssueCount} broker-group health alert(s) (${metrics.groupErrorCount} critical) · ${metrics.certExpiringCount} TLS cert(s) expiring within 30d · ${metrics.degradedServers} degraded node(s).`}
            </span>
          </div>
        </div>

        {/* 5-Card Infrastructure KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard
            label="Online Pools"
            value={`${metrics.onlineServers} / ${metrics.totalServers}`}
            deltaLabel={`${metrics.drainingServers} draining · ${metrics.offlineServers} offline`}
            icon={CheckCircle2}
            tone={metrics.onlineServers === metrics.totalServers ? "positive" : "warning"}
          />
          <MetricCard
            label="Fleet Capacity"
            value={`${metrics.fleetLoadPct}%`}
            deltaLabel={`${metrics.totalAccounts} / ${metrics.totalCapacity} accounts`}
            icon={Activity}
            tone={metrics.fleetLoadPct >= 85 ? "warning" : "default"}
          />
          <MetricCard
            label="Latency & Feed"
            value={`${metrics.meanLatencyMs}ms`}
            deltaLabel={`${metrics.totalTicksPerSec} ticks/sec total`}
            icon={Gauge}
            tone={metrics.meanLatencyMs < 40 ? "positive" : "warning"}
          />
          <MetricCard
            label="Book Routing Split"
            value={`${metrics.aBookCount} / ${metrics.hybridCount} / ${metrics.bBookCount}`}
            deltaLabel="A-Book / Hybrid / B-Book"
            icon={ArrowLeftRight}
          />
          <MetricCard
            label="Config & Cert Alerts"
            value={metrics.groupIssueCount + metrics.certExpiringCount}
            deltaLabel={`${metrics.groupErrorCount} group error · ${metrics.certExpiringCount} cert ≤30d`}
            icon={AlertTriangle}
            tone={metrics.groupErrorCount > 0 ? "negative" : metrics.certExpiringCount > 0 ? "warning" : "default"}
          />
        </div>

        <Tabs defaultValue="servers" className="space-y-4">
          <TabsList className="flex flex-wrap h-auto">
            <TabsTrigger value="servers" className="gap-1.5">
              <Server className="h-3.5 w-3.5" />
              Server Pools ({store.servers.length})
            </TabsTrigger>
            <TabsTrigger value="groups" className="gap-1.5">
              <GitBranch className="h-3.5 w-3.5" />
              Broker Groups ({brokerGroups.length})
              {metrics.groupIssueCount > 0 && (
                <Badge variant="destructive" className="ms-1 h-4 px-1 text-[9px]">
                  {metrics.groupIssueCount}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="simulator" className="gap-1.5">
              <FlaskConical className="h-3.5 w-3.5" />
              Routing Simulator
            </TabsTrigger>
            <TabsTrigger value="audit" className="gap-1.5">
              <History className="h-3.5 w-3.5" />
              Audit Log ({opsState.logs.length})
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: Server Pools */}
          <TabsContent value="servers" className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search server, endpoint, region, LP, protocol..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <Select value={platformFilter} onValueChange={setPlatformFilter}>
                <SelectTrigger className="h-8 w-36 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Platforms</SelectItem>
                  <SelectItem value="MT5">MT5</SelectItem>
                  <SelectItem value="MT4">MT4</SelectItem>
                  <SelectItem value="DXTrade">DXTrade</SelectItem>
                  <SelectItem value="cTrader">cTrader</SelectItem>
                  <SelectItem value="TradeLocker">TradeLocker</SelectItem>
                  <SelectItem value="Match-Trader">Match-Trader</SelectItem>
                </SelectContent>
              </Select>
              <Select value={routingFilter} onValueChange={setRoutingFilter}>
                <SelectTrigger className="h-8 w-40 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Routing</SelectItem>
                  <SelectItem value="A-Book (STP)">A-Book (STP)</SelectItem>
                  <SelectItem value="Hybrid Threshold">Hybrid Threshold</SelectItem>
                  <SelectItem value="B-Book (Internal)">B-Book (Internal)</SelectItem>
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-8 w-32 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="online">Online</SelectItem>
                  <SelectItem value="degraded">Degraded</SelectItem>
                  <SelectItem value="offline">Offline</SelectItem>
                  <SelectItem value="draining">Draining</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <DataTable
              columns={columns}
              data={filteredServers}
              rowKey={(s) => s.id}
              emptyTitle="No servers match filters"
            />
          </TabsContent>

          {/* TAB 2: Broker Group Mapping & Health Audit */}
          <TabsContent value="groups" className="space-y-3">
            <div className="flex justify-end">
              <Button size="sm" variant="outline" disabled={!canManage} onClick={() => setGroupOpen(true)}>
                <Plus className="me-1 h-3.5 w-3.5" /> Add Broker Group Mapping
              </Button>
            </div>
            <div className="overflow-x-auto rounded-lg border bg-card">
              <table className="w-full text-xs">
                <thead className="border-b bg-muted/40 text-start text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Challenge &amp; Phase</th>
                    <th className="px-3 py-2 font-medium">Platform</th>
                    <th className="px-3 py-2 font-medium">Server &amp; Group</th>
                    <th className="px-3 py-2 font-medium">All-In Cost</th>
                    <th className="px-3 py-2 font-medium">Leverage</th>
                    <th className="px-3 py-2 font-medium">Health</th>
                    <th className="px-3 py-2 font-medium">Swap-Free</th>
                    <th className="px-3 py-2 font-medium text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {brokerGroups.map((g) => {
                    const issues = issuesByGroupId.get(g.id) ?? [];
                    const hasError = issues.some((i) => i.severity === "error");
                    const allInPips = computeAllInCostPips(g.spreadMarkupPips, g.commissionPerLot);
                    return (
                      <tr key={g.id}>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-foreground">{g.challenge}</p>
                          <p className="text-[10px] text-muted-foreground">{g.phase}</p>
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant="outline" className="text-[10px]">{g.platform}</Badge>
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-mono font-medium">{g.server}</p>
                          <p className="font-mono text-[10px] text-muted-foreground">{g.groupName}</p>
                        </td>
                        <td className="px-3 py-2.5 font-mono">
                          <div>{allInPips}p RT</div>
                          <div className="text-[10px] text-muted-foreground">
                            +{g.spreadMarkupPips}p · ${g.commissionPerLot}/L
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono">{g.leverage}</td>
                        <td className="px-3 py-2.5">
                          {issues.length === 0 ? (
                            <StatusBadge tone="success">Healthy</StatusBadge>
                          ) : (
                            <div className="space-y-0.5">
                              <StatusBadge tone={hasError ? "danger" : "warning"}>
                                {issues[0]!.code.replace(/_/g, " ")}
                              </StatusBadge>
                              <p className="max-w-[200px] text-[10px] text-muted-foreground">
                                {issues[0]!.message}
                              </p>
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <Switch
                            disabled={!canManage}
                            checked={g.swapFree}
                            onCheckedChange={(v) => {
                              persistGroups(brokerGroups.map((row) => (row.id === g.id ? { ...row, swapFree: v } : row)));
                              toast({ title: "Swap-Free toggled", description: `${g.groupName} set ${v ? "ON" : "OFF"}.` });
                            }}
                          />
                        </td>
                        <td className="px-3 py-2.5 text-end">
                          <div className="inline-flex items-center gap-1">
                            <Button size="sm" variant="ghost" disabled={!canManage} className="h-7 w-7 p-0" aria-label={`Edit ${g.groupName}`} onClick={() => openEditBrokerGroup(g)}>
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button size="sm" variant="ghost" disabled={!canManage} className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700" aria-label={`Delete ${g.groupName}`} onClick={() => handleDeleteBrokerGroup(g)}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </TabsContent>

          {/* TAB 3: Hybrid-Book & Failover Routing Simulator */}
          <TabsContent value="simulator">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                  <FlaskConical className="h-4 w-4 text-primary" />
                  Hybrid-Book &amp; Failover Routing Simulator
                </CardTitle>
                <CardDescription className="text-xs">
                  Verify which bridge node, failover standby, broker group, book (A-Book vs B-Book), and all-in execution cost resolves for an incoming order.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Platform</Label>
                    <Select
                      value={simInput.platform}
                      onValueChange={(v) => setSimInput((s) => ({ ...s, platform: v as BridgeServer["platform"] }))}
                    >
                      <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="MT5">MT5</SelectItem>
                        <SelectItem value="MT4">MT4</SelectItem>
                        <SelectItem value="DXTrade">DXTrade</SelectItem>
                        <SelectItem value="cTrader">cTrader</SelectItem>
                        <SelectItem value="TradeLocker">TradeLocker</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Phase</Label>
                    <Select
                      value={simInput.phase}
                      onValueChange={(v) => setSimInput((s) => ({ ...s, phase: v as RoutingSimulationInput["phase"] }))}
                    >
                      <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Phase 1">Phase 1</SelectItem>
                        <SelectItem value="Phase 2">Phase 2</SelectItem>
                        <SelectItem value="Funded">Funded</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Order Size (Lots)</Label>
                    <Input
                      type="number"
                      step="0.5"
                      value={simInput.orderLots}
                      onChange={(e) => setSimInput((s) => ({ ...s, orderLots: Number(e.target.value) }))}
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Account Balance (USD)</Label>
                    <Input
                      type="number"
                      step="10000"
                      value={simInput.accountBalanceUsd}
                      onChange={(e) => setSimInput((s) => ({ ...s, accountBalanceUsd: Number(e.target.value) }))}
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="rounded-lg border bg-muted/20 p-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge tone={simResult.resolvedBook === "A-Book (STP)" ? "info" : "warning"}>
                      {simResult.resolvedBook}
                    </StatusBadge>
                    <span className="font-mono font-bold text-foreground">
                      {simResult.matchedServer?.name ?? "No Server Found"}
                    </span>
                    {simResult.failoverUsed && (
                      <Badge variant="destructive" className="text-[10px]">
                        Failover from {simResult.failoverFromName}
                      </Badge>
                    )}
                    <Badge variant="outline" className="font-mono text-[10px]">
                      All-In Cost: {simResult.allInCostPips}p RT
                    </Badge>
                  </div>
                  <p className="text-muted-foreground">{simResult.reason}</p>
                  {simResult.matchedGroup && (
                    <p className="font-mono text-[11px] text-muted-foreground">
                      Group: {simResult.matchedGroup.groupName} · Markup +{simResult.effectiveMarkupPips}p · Comm ${simResult.commissionPerLot}/lot
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 4: Infrastructure Audit Log */}
          <TabsContent value="audit">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold">
                  Infrastructure Audit Log ({opsState.logs.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="max-h-[400px] space-y-2 overflow-y-auto text-xs">
                {opsState.logs.length === 0 ? (
                  <p className="text-muted-foreground">No infrastructure changes recorded yet in this session.</p>
                ) : (
                  opsState.logs.map((entry) => (
                    <div key={entry.id} className="flex items-start justify-between gap-2 rounded border px-3 py-2">
                      <div className="space-y-0.5">
                        <div className="font-medium text-foreground">{entry.summary}</div>
                        {entry.reason && <div className="text-[11px] text-muted-foreground">Reason: {entry.reason}</div>}
                        <div className="text-[10px] text-muted-foreground">
                          {entry.actor} · {new Date(entry.at).toLocaleString()}
                        </div>
                      </div>
                      <Badge
                        variant="outline"
                        className={cn(
                          "shrink-0 text-[10px] capitalize",
                          entry.severity === "critical"
                            ? "border-rose-500/40 text-rose-600"
                            : entry.severity === "warning"
                              ? "border-amber-500/40 text-amber-600"
                              : "text-muted-foreground",
                        )}
                      >
                        {entry.severity}
                      </Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* Emergency Failover Dialog */}
        <Dialog open={!!failoverTarget} onOpenChange={(o) => !o && setFailoverTarget(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Emergency Failover — {failoverTarget?.name}</DialogTitle>
              <DialogDescription>
                Drains the source node and repoints mapped broker groups onto the selected standby server.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-1">
              <div className="space-y-1">
                <Label className="text-xs">Target Standby Server</Label>
                <Select value={failoverBackupId} onValueChange={setFailoverBackupId}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {store.servers
                      .filter((s) => s.id !== failoverTarget?.id)
                      .map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name} ({s.platform} · {s.status})
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <label className="flex items-center justify-between rounded border px-3 py-2 text-xs">
                Repoint {failoverTarget?.linkedGroupCount ?? 0} linked broker group(s)
                <Switch checked={failoverRepointGroups} onCheckedChange={setFailoverRepointGroups} />
              </label>
              <div className="space-y-1">
                <Label className="text-xs">Mandatory Audit Reason (min 5 chars)</Label>
                <Textarea
                  rows={2}
                  value={failoverReason}
                  onChange={(e) => {
                    setFailoverReason(e.target.value);
                    if (failoverError) setFailoverError(null);
                  }}
                  placeholder="e.g. FIX gateway timeout spike >200ms"
                />
                {failoverError && <p className="text-[11px] text-destructive">{failoverError}</p>}
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setFailoverTarget(null)}>Cancel</Button>
              <Button variant="destructive" size="sm" onClick={handleConfirmFailover}>Execute Failover</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Ops Metadata & API Key Rotation Dialog */}
        <Dialog open={!!opsTarget} onOpenChange={(o) => !o && setOpsTarget(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Ops &amp; API Keys — {opsTarget?.name}</DialogTitle>
              <DialogDescription>
                Manage failover binding, priority, auto-drain thresholds, and bridge API credential rotation.
              </DialogDescription>
            </DialogHeader>
            {opsTarget && (
              <div className="space-y-3 py-1 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Priority</Label>
                    <Select value={opsPriority} onValueChange={(v) => setOpsPriority(v as ServerPriority)}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="primary">Primary</SelectItem>
                        <SelectItem value="secondary">Secondary</SelectItem>
                        <SelectItem value="standby">Standby</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Auto-Drain Load (%)</Label>
                    <Input type="number" value={opsDrainPct} onChange={(e) => setOpsDrainPct(e.target.value)} className="h-8 font-mono text-xs" />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Default Failover Target</Label>
                  <Select value={opsFailoverId} onValueChange={setOpsFailoverId}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {store.servers
                        .filter((s) => s.id !== opsTarget.id)
                        .map((s) => (
                          <SelectItem key={s.id} value={s.id}>{s.name} ({s.platform})</SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
                <label className="flex items-center justify-between rounded border px-3 py-2">
                  Auto-failover on offline heartbeat
                  <Switch checked={opsAutoFailover} onCheckedChange={setOpsAutoFailover} />
                </label>
                <div className="rounded border bg-muted/30 p-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">TLS Cert: {opsTarget.ops.tlsCertDaysRemaining}d remaining</div>
                    <div className="text-[10px] text-muted-foreground">
                      API Key rotated: {opsTarget.ops.apiKeyRotatedAt.slice(0, 10)}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px]"
                    onClick={() => {
                      rotateBridgeServerApiKey({
                        serverId: opsTarget.id,
                        serverName: opsTarget.name,
                        actor: operatorName,
                        reason: opsReason.trim() || "Scheduled security key rotation",
                      });
                      toast({ title: "API key rotated & TLS renewed", description: `${opsTarget.name} reset to 365 days.` });
                      setOpsTarget(null);
                    }}
                  >
                    Rotate Key
                  </Button>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Note / Audit Reason</Label>
                  <Input value={opsReason} onChange={(e) => setOpsReason(e.target.value)} placeholder="Optional change note" className="h-8 text-xs" />
                </div>
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setOpsTarget(null)}>Cancel</Button>
              <Button
                size="sm"
                onClick={() => {
                  if (!opsTarget) return;
                  updateServerOpsMetadata({
                    serverId: opsTarget.id,
                    serverName: opsTarget.name,
                    patch: {
                      priority: opsPriority,
                      failoverServerId: opsFailoverId === "none" ? null : opsFailoverId,
                      autoFailoverEnabled: opsAutoFailover,
                      autoDrainLoadPct: Math.max(50, Math.min(100, Number(opsDrainPct) || 90)),
                    },
                    actor: operatorName,
                    reason: opsReason.trim() || "Updated bridge ops metadata",
                  });
                  toast({ title: "Ops settings saved" });
                  setOpsTarget(null);
                }}
              >
                Save Ops
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Decommission Server Confirm */}
        <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Decommission {deleteTarget?.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                {deleteTarget && deleteTarget.accounts > 0 && !deleteTarget.draining
                  ? `${deleteTarget.name} still has ${deleteTarget.accounts} active account(s). Place it in Drain mode before removal.`
                  : `Removes ${deleteTarget?.name} from the server catalog. Any broker group referencing it will be flagged as ORPHAN_SERVER.`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleConfirmDelete}>Remove Server</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Add / Edit Broker Group Modal */}
        <Dialog open={groupOpen} onOpenChange={(o) => { setGroupOpen(o); if (!o) setEditingGroupId(null); }}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{editingGroupId ? "Edit Broker Group Mapping" : "Map Broker Group & Execution Profile"}</DialogTitle>
              <DialogDescription>
                Bind Challenge × Phase × Platform to a concrete server group, spread markup, commission, and leverage.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-1">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Challenge</Label>
                  <Input value={bgChallenge} onChange={(e) => setBgChallenge(e.target.value)} className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Phase</Label>
                  <Select value={bgPhase} onValueChange={(v) => setBgPhase(v as BrokerGroupMapping["phase"])}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Phase 1">Phase 1</SelectItem>
                      <SelectItem value="Phase 2">Phase 2</SelectItem>
                      <SelectItem value="Funded">Funded</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Platform</Label>
                  <Select value={bgPlatform} onValueChange={(v) => setBgPlatform(v as BrokerGroupMapping["platform"])}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MT5">MT5</SelectItem>
                      <SelectItem value="MT4">MT4</SelectItem>
                      <SelectItem value="cTrader">cTrader</SelectItem>
                      <SelectItem value="TradeLocker">TradeLocker</SelectItem>
                      <SelectItem value="Match-Trader">Match-Trader</SelectItem>
                      <SelectItem value="DXTrade">DXTrade</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Server</Label>
                  <Select value={bgServer} onValueChange={setBgServer}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {store.servers.map((s) => (
                        <SelectItem key={s.id} value={s.name}>{s.name} ({s.platform})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Broker Group Path</Label>
                <Input value={bgGroupName} onChange={(e) => setBgGroupName(e.target.value)} placeholder="real\\funded-100k-raw" className="h-8 font-mono text-xs" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Markup (pips)</Label>
                  <Input type="number" step="0.05" value={bgMarkup} onChange={(e) => setBgMarkup(e.target.value)} className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Comm $/lot</Label>
                  <Input type="number" step="0.5" value={bgComm} onChange={(e) => setBgComm(e.target.value)} className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Leverage</Label>
                  <Input value={bgLev} onChange={(e) => setBgLev(e.target.value)} className="h-8 text-xs font-mono" />
                </div>
              </div>
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5 text-xs">
                <span>Swap-Free (Islamic) Group</span>
                <Switch checked={bgSwapFree} onCheckedChange={setBgSwapFree} />
              </label>
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => { setGroupOpen(false); setEditingGroupId(null); }}>Cancel</Button>
              <Button size="sm" onClick={handleSaveBrokerGroup}>Save Group Mapping</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Add / Edit server modal */}
        <Dialog open={addOpen} onOpenChange={(o) => { setAddOpen(o); if (!o) setEditingServerId(null); }}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{editingServerId ? "Edit Bridge Server" : "Register Bridge Server Endpoint"}</DialogTitle>
              <DialogDescription>Configure trading bridge node pool, platform type, and operational status.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-1">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="srv-name" className="text-xs">Server Name</Label>
                  <Input id="srv-name" value={srvName} onChange={(e) => setSrvName(e.target.value)} placeholder="Terra-TY3-01" className="h-8 font-mono text-xs" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="srv-plat" className="text-xs">Platform</Label>
                  <Select value={srvPlatform} onValueChange={(v) => setSrvPlatform(v as BridgeServer["platform"])}>
                    <SelectTrigger id="srv-plat" className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MT5">MT5</SelectItem>
                      <SelectItem value="MT4">MT4</SelectItem>
                      <SelectItem value="DXTrade">DXTrade</SelectItem>
                      <SelectItem value="cTrader">cTrader</SelectItem>
                      <SelectItem value="TradeLocker">TradeLocker</SelectItem>
                      <SelectItem value="Match-Trader">Match-Trader</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="srv-endpoint" className="text-xs">Bridge Endpoint URI</Label>
                <Input id="srv-endpoint" value={srvEndpoint} onChange={(e) => setSrvEndpoint(e.target.value)} placeholder="ty3-mt5.terraprop.internal:443" className="h-8 font-mono text-xs" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="srv-region" className="text-xs">Region</Label>
                  <Input id="srv-region" value={srvRegion} onChange={(e) => setSrvRegion(e.target.value)} className="h-8 text-xs" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="srv-max" className="text-xs">Max Accounts</Label>
                  <Input id="srv-max" type="number" value={srvMaxAccounts} onChange={(e) => setSrvMaxAccounts(e.target.value)} className="h-8 text-xs" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="srv-route" className="text-xs">Book Routing</Label>
                  <Select value={srvRouting} onValueChange={(v) => setSrvRouting(v as BookRoutingMode)}>
                    <SelectTrigger id="srv-route" className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="A-Book (STP)">A-Book (STP)</SelectItem>
                      <SelectItem value="B-Book (Internal)">B-Book (Internal)</SelectItem>
                      <SelectItem value="Hybrid Threshold">Hybrid Threshold</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="srv-status" className="text-xs">Node Status</Label>
                  <Select value={srvStatus} onValueChange={(v) => setSrvStatus(v as ServerStatus)}>
                    <SelectTrigger id="srv-status" className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="online">Online</SelectItem>
                      <SelectItem value="degraded">Degraded</SelectItem>
                      <SelectItem value="offline">Offline</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => { setAddOpen(false); setEditingServerId(null); }}>Cancel</Button>
              <Button size="sm" onClick={handleSaveServer}>{editingServerId ? "Save Changes" : "Provision Server"}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* A/B Book Routing modal */}
        <Dialog open={!!routingTarget} onOpenChange={(o) => !o && setRoutingTarget(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Execution Routing Policy: {routingTarget?.name}</DialogTitle>
              <DialogDescription>Configure A-Book STP hedging vs internal B-Book warehousing and hybrid auto-STP thresholds.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-1">
              <div className="space-y-1">
                <Label htmlFor="route-mode" className="text-xs">Book Routing Mode</Label>
                <Select value={routingMode} onValueChange={(v) => setRoutingMode(v as BookRoutingMode)}>
                  <SelectTrigger id="route-mode" className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="A-Book (STP)">A-Book (STP)</SelectItem>
                    <SelectItem value="B-Book (Internal)">B-Book (Internal)</SelectItem>
                    <SelectItem value="Hybrid Threshold">Hybrid Threshold</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="route-markup" className="text-xs">Spread Markup (Pips)</Label>
                  <Input id="route-markup" type="number" step="0.05" value={markupPips} onChange={(e) => setMarkupPips(e.target.value)} className="h-8 text-xs font-mono" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="route-lp" className="text-xs">Primary LP / Bridge</Label>
                  <Input id="route-lp" value={lpInput} onChange={(e) => setLpInput(e.target.value)} className="h-8 text-xs" />
                </div>
              </div>
              {routingMode === "Hybrid Threshold" ? (
                <div className="grid grid-cols-2 gap-3 rounded-md border bg-muted/20 p-2.5">
                  <div className="space-y-1">
                    <Label htmlFor="hybrid-lots" className="text-xs">Auto-STP Lot Threshold</Label>
                    <Input id="hybrid-lots" type="number" step="0.5" min="0.1" value={hybridLots} onChange={(e) => setHybridLots(e.target.value)} className="h-8 font-mono text-xs" />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="hybrid-bal" className="text-xs">Auto-STP Balance ($)</Label>
                    <Input id="hybrid-bal" type="number" step="5000" min="1000" value={hybridBalUsd} onChange={(e) => setHybridBalUsd(e.target.value)} className="h-8 font-mono text-xs" />
                  </div>
                </div>
              ) : null}
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setRoutingTarget(null)}>Cancel</Button>
              <Button size="sm" onClick={handleSaveRouting}>Save Routing Policy</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Ping diagnostics modal */}
        <Dialog open={!!diagServer} onOpenChange={(o) => !o && setDiagServer(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                {diagServer?.status === "offline" ? (
                  <XCircle className="h-4 w-4 text-rose-600" />
                ) : diagServer?.status === "degraded" ? (
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                )}
                {diagServer?.status === "offline"
                  ? `Connection Probe Failed: ${diagServer?.name}`
                  : diagServer?.status === "degraded"
                    ? `Degraded Latency Detected: ${diagServer?.name}`
                    : `Connection Probe Passed: ${diagServer?.name}`}
              </DialogTitle>
              <DialogDescription>{diagServer?.endpoint}</DialogDescription>
            </DialogHeader>
            {diagServer && (
              <div className="space-y-2 text-xs py-2">
                <div className="flex justify-between rounded border p-2">
                  <span className="text-muted-foreground">DNS &amp; TLS 1.3 Handshake</span>
                  <span className={`font-mono font-semibold ${diagServer.status === "offline" ? "text-rose-600" : "text-emerald-600"}`}>
                    {diagServer.status === "offline" ? "Timed Out (5000ms)" : `Verified (${diagServer.ops.tlsCertDaysRemaining}d cert)`}
                  </span>
                </div>
                <div className="flex justify-between rounded border p-2">
                  <span className="text-muted-foreground">Protocol / FIX Probe</span>
                  <span className={`font-mono font-semibold ${diagServer.status === "offline" ? "text-rose-600" : diagServer.status === "degraded" ? "text-amber-600" : "text-emerald-600"}`}>
                    {diagServer.status === "offline"
                      ? "Socket Refused — Node Offline"
                      : `${diagServer.ops.protocol} (${diagServer.latencyMs}ms RTT)`}
                  </span>
                </div>
                <div className="flex justify-between rounded border p-2">
                  <span className="text-muted-foreground">Quote Feed &amp; Reject Rate</span>
                  <span className="font-mono font-semibold">
                    {diagServer.ops.quoteTicksPerSec} ticks/s · {diagServer.ops.orderRejectRatePct}% rej
                  </span>
                </div>
              </div>
            )}
            <DialogFooter>
              <Button size="sm" onClick={() => setDiagServer(null)}>Done</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* Bridge Sync Log (view-id: bridge-sync-log)                         */
/* ------------------------------------------------------------------ */

export function BridgeSyncLogPage() {
  const { runtime, navigate } = usePlatform();
  const operatorName = runtime.user?.name ?? runtime.user?.email ?? "infra-admin";
  const caps = useMemo(() => getTradingRoleCapabilities(runtime.user), [runtime.user]);
  const canManage = caps.canManageInfra || caps.canWriteAccounts;
  const canExport = caps.canExportAccounts;

  const [store, setStore] = useInfraStore();
  const syncOpsVersion = useBridgeSyncOpsVersion();
  const syncOpsState = useMemo(() => {
    void syncOpsVersion;
    return getBridgeSyncOpsState();
  }, [syncOpsVersion]);

  const enrichedRuns = useMemo(
    () =>
      buildEnrichedSyncRuns(
        store.syncRuns,
        store.servers,
        syncOpsState.metaById,
        syncOpsState.policy,
      ),
    [store.syncRuns, store.servers, syncOpsState.metaById, syncOpsState.policy],
  );

  const serverHealth = useMemo(
    () => computeServerSyncHealth(store.servers, enrichedRuns),
    [store.servers, enrichedRuns],
  );

  const metrics = useMemo(
    () => computeSyncLogMetrics(enrichedRuns, serverHealth),
    [enrichedRuns, serverHealth],
  );

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | SyncStatus>("all");
  const [serverFilter, setServerFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [driftOnly, setDriftOnly] = useState(false);

  const filtered = useMemo(
    () =>
      filterSyncRuns(enrichedRuns, {
        search,
        status: statusFilter,
        server: serverFilter,
        type: typeFilter,
        driftOnly,
      }),
    [enrichedRuns, search, statusFilter, serverFilter, typeFilter, driftOnly],
  );

  // Dialog & form state
  const [detailRunId, setDetailRunId] = useState<string | null>(null);
  const detailRun = useMemo(
    () => (detailRunId ? enrichedRuns.find((r) => r.id === detailRunId) ?? null : null),
    [detailRunId, enrichedRuns],
  );
  const [ackReason, setAckReason] = useState("");
  const [ackError, setAckError] = useState<string | null>(null);

  const [triggerOpen, setTriggerOpen] = useState(false);
  const [trigServer, setTrigServer] = useState(
    () => store.servers[0]?.name ?? "Terra-LD4-01",
  );
  const [trigType, setTrigType] = useState<BridgeSyncRun["type"]>("EQUITY_SYNC");
  const [trigAccount, setTrigAccount] = useState("ALL");

  const [policyDraft, setPolicyDraft] = useState<SyncPolicyConfig>(syncOpsState.policy);
  const [policyErrors, setPolicyErrors] = useState<string[]>([]);

  const runTargetedSync = (
    targetServerName: string,
    jobType: BridgeSyncRun["type"],
    accountTarget: string,
  ) => {
    const srv = store.servers.find((s) => s.name === targetServerName);
    const isOffline = srv?.status === "offline";
    const isDegraded = srv?.status === "degraded";
    const count =
      accountTarget.trim().toUpperCase() === "ALL" || !accountTarget.trim()
        ? srv?.accounts ?? 0
        : 1;
    const labelAcct =
      accountTarget.trim().toUpperCase() === "ALL" || !accountTarget.trim()
        ? `ALL (${count} accts)`
        : accountTarget.trim();

    const created: BridgeSyncRun = {
      id: `sync-${Date.now().toString(36).slice(-4).toUpperCase()}`,
      at: new Date().toISOString(),
      type: jobType,
      server: targetServerName,
      account: labelAcct,
      status: isOffline ? "failed" : isDegraded ? "partial" : "completed",
      latencyMs: isOffline ? 0 : isDegraded ? Math.max(92, srv?.latencyMs ?? 92) : Math.max(12, srv?.latencyMs ?? 18),
      rows: isOffline ? 0 : Math.max(1, count),
      detail: isOffline
        ? `Node offline — TCP handshake refused while executing ${jobType} on ${targetServerName}.`
        : isDegraded
          ? `Partial ${jobType} timed out during degraded latency window on ${targetServerName}.`
          : `Reconciled ${labelAcct} cleanly on ${targetServerName} with $0.00 equity drift.`,
      equityDriftUsd: isOffline ? -250 : isDegraded ? 32.5 : 0,
    };

    setStore({ ...store, syncRuns: [created, ...store.syncRuns] });
    recordBridgeSyncEvent({
      actor: operatorName,
      action: isOffline ? "sync_failed" : "sync_triggered",
      severity: isOffline ? "critical" : isDegraded ? "warning" : "info",
      summary: `Targeted ${jobType} on ${targetServerName} (${labelAcct}) → ${created.status.toUpperCase()}.`,
    });
    recordAudit({
      action: "Triggered targeted bridge sync",
      entity: "bridge-sync",
      entityId: created.id,
      summary: `${operatorName} ran ${jobType} on ${targetServerName} (${labelAcct}) — ${created.status}`,
      severity: isOffline ? "warning" : "info",
    });
    toast({
      title: isOffline
        ? `Sync failed: ${targetServerName} offline`
        : isDegraded
          ? `Partial sync on ${targetServerName}`
          : `Sync ${created.id} completed`,
      description: created.detail,
      variant: isOffline ? "destructive" : "default",
    });
  };

  const handleReplaySync = (run: EnrichedSyncRun) => {
    const srv = store.servers.find((s) => s.name === run.server);
    if (srv?.status === "offline") {
      recordSyncRetryAttempt({
        runId: run.id,
        server: run.server,
        actor: operatorName,
        succeeded: false,
        detail: "Node still offline — failover required before replay.",
      });
      toast({
        title: `Replay blocked: ${run.server} offline`,
        description: "Node is offline. Trigger failover in Server Catalog first.",
        variant: "destructive",
      });
      return;
    }

    const now = new Date().toISOString();
    const updatedRuns = store.syncRuns.map((r) =>
      r.id === run.id
        ? {
            ...r,
            status: "completed" as SyncStatus,
            latencyMs: 26,
            rows: r.rows > 0 ? r.rows + 49 : 184,
            at: now,
            detail: `Replayed cleanly by ${operatorName} — broker & PFaaS ledgers reconciled ($0.00 drift).`,
            equityDriftUsd: 0,
          }
        : r,
    );
    setStore({ ...store, syncRuns: updatedRuns });
    recordSyncRetryAttempt({
      runId: run.id,
      server: run.server,
      actor: operatorName,
      succeeded: true,
      detail: "Zero equity/position drift.",
    });
    recordAudit({
      action: "Replayed bridge sync run",
      entity: "bridge-sync",
      entityId: run.id,
      summary: `${run.id} (${run.type} on ${run.server}) replayed cleanly by ${operatorName}`,
      severity: "info",
    });
    toast({
      title: `Sync ${run.id} reconciled`,
      description: `Replayed ${run.type} for ${run.account} with $0.00 drift.`,
    });
  };

  const handleReplayAllUnhealthy = () => {
    const unhealthy = enrichedRuns.filter((r) => r.status !== "completed");
    if (unhealthy.length === 0) return;

    let succeeded = 0;
    let blocked = 0;
    const now = new Date().toISOString();
    const nextRuns = store.syncRuns.map((r) => {
      if (r.status === "completed") return r;
      const srv = store.servers.find((s) => s.name === r.server);
      if (srv?.status === "offline") {
        blocked += 1;
        return r;
      }
      succeeded += 1;
      return {
        ...r,
        status: "completed" as SyncStatus,
        latencyMs: 28,
        rows: r.rows > 0 ? r.rows + 49 : 184,
        at: now,
        detail: `Bulk-replayed cleanly by ${operatorName} — zero drift.`,
        equityDriftUsd: 0,
      };
    });
    setStore({ ...store, syncRuns: nextRuns });
    recordBridgeSyncEvent({
      actor: operatorName,
      action: "bulk_replay",
      severity: blocked > 0 ? "warning" : "info",
      summary: `Bulk replay executed: ${succeeded} reconciled, ${blocked} blocked (node offline).`,
    });
    toast({
      title: "Bulk replay finished",
      description: `${succeeded} batch(es) reconciled · ${blocked} blocked (offline node).`,
      variant: blocked > 0 ? "destructive" : "default",
    });
  };

  const handleAcknowledgeDrift = () => {
    if (!detailRun) return;
    const check = validateAcknowledgeReason(ackReason);
    if (!check.valid) {
      setAckError(check.error);
      return;
    }
    acknowledgeSyncDrift({
      runId: detailRun.id,
      server: detailRun.server,
      driftUsd: detailRun.equityDriftUsd ?? 0,
      actor: operatorName,
      reason: ackReason.trim(),
    });
    setAckReason("");
    setAckError(null);
    toast({
      title: "Equity drift acknowledged",
      description: `${detailRun.id} marked reviewed in reconciliation audit.`,
    });
  };

  const handleSavePolicy = () => {
    const check = validateSyncPolicyInput(policyDraft);
    if (!check.valid) {
      setPolicyErrors(check.errors);
      return;
    }
    setPolicyErrors([]);
    updateBridgeSyncPolicy({ policy: policyDraft, actor: operatorName });
    toast({
      title: "Sync policy saved",
      description: `Poll ${policyDraft.pollIntervalSec}s · Drift alert $${policyDraft.driftAlertThresholdUsd}.`,
    });
  };

  const columns: Column<EnrichedSyncRun>[] = [
    {
      key: "id",
      header: "Run / Failure Code",
      cell: (r) => (
        <div>
          <div className="font-mono text-xs font-semibold">{r.id}</div>
          {r.failureCode !== "NONE" && (
            <Badge variant="outline" className="mt-0.5 text-[9px] font-mono border-amber-500/40 text-amber-600">
              {r.failureCode}
            </Badge>
          )}
        </div>
      ),
      sortValue: (r) => r.id,
    },
    {
      key: "time",
      header: "Timestamp",
      cell: (r) => (
        <span className="text-xs text-muted-foreground">
          {new Date(r.at).toLocaleString()}
        </span>
      ),
      sortValue: (r) => r.at,
    },
    {
      key: "type",
      header: "Job Type",
      cell: (r) => (
        <Badge variant="outline" className="font-mono text-[10px]">
          {r.type}
        </Badge>
      ),
      sortValue: (r) => r.type,
    },
    {
      key: "server",
      header: "Server / Account",
      cell: (r) => (
        <div>
          <div className="font-mono text-xs font-medium">{r.server}</div>
          <div className="font-mono text-[10px] text-muted-foreground">{r.account}</div>
        </div>
      ),
      sortValue: (r) => r.server,
    },
    {
      key: "status",
      header: "Outcome",
      cell: (r) => (
        <div className="space-y-0.5">
          <StatusBadge
            tone={
              r.status === "completed"
                ? "success"
                : r.status === "partial"
                  ? "warning"
                  : "danger"
            }
            className="capitalize"
          >
            {r.status}
          </StatusBadge>
          {r.retryCount > 0 && (
            <div className="font-mono text-[10px] text-muted-foreground">
              {r.retryCount} retry
            </div>
          )}
        </div>
      ),
      sortValue: (r) => r.status,
    },
    {
      key: "latency",
      header: "Latency / Rows",
      cell: (r) => (
        <div className="font-mono text-xs">
          <div>{r.latencyMs > 0 ? `${r.latencyMs}ms` : "—"}</div>
          <div className="text-[10px] text-muted-foreground">{r.rows} rows</div>
        </div>
      ),
      sortValue: (r) => r.latencyMs,
    },
    {
      key: "drift",
      header: "Equity Drift",
      cell: (r) => {
        const drift = r.equityDriftUsd ?? 0;
        return (
          <div className="space-y-0.5">
            <span
              className={cn(
                "font-mono text-xs font-semibold",
                drift === 0
                  ? "text-emerald-600"
                  : r.acknowledgedAt
                    ? "text-muted-foreground"
                    : "text-rose-600",
              )}
            >
              {drift === 0
                ? "$0.00"
                : `${drift > 0 ? "+" : "-"}$${Math.abs(drift).toFixed(2)}`}
            </span>
            {r.acknowledgedAt && (
              <div>
                <Badge variant="secondary" className="text-[9px]">Ack</Badge>
              </div>
            )}
          </div>
        );
      },
      sortValue: (r) => Math.abs(r.equityDriftUsd ?? 0),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (r) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => {
              setDetailRunId(r.id);
              setAckReason("");
              setAckError(null);
            }}
          >
            Inspect
          </Button>
          {r.status !== "completed" && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              disabled={!canManage}
              onClick={() => handleReplaySync(r)}
            >
              <RefreshCw className="me-1 h-3 w-3" /> Replay
            </Button>
          )}
        </div>
      ),
    },
  ];

  const unhealthyRunsCount = enrichedRuns.filter((r) => r.status !== "completed").length;

  return (
    <Page>
      <PageHeader
        title="Bridge Reconciliation & Drift Control Desk"
        description="Per-server sync watermarks, Broker-vs-PFaaS ledger diffs, targeted replay recovery, and drift-threshold risk guardrails."
        icon={RefreshCw}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              disabled={!canManage}
              onClick={() => {
                setTrigServer(store.servers[0]?.name ?? "Terra-LD4-01");
                setTrigType("EQUITY_SYNC");
                setTrigAccount("ALL");
                setTriggerOpen(true);
              }}
            >
              <RefreshCw className="me-1 h-3.5 w-3.5" /> Trigger Sync
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canManage || unhealthyRunsCount === 0}
              onClick={handleReplayAllUnhealthy}
            >
              Replay Unhealthy ({unhealthyRunsCount})
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("server-catalog")}>
              <Server className="me-1 h-3.5 w-3.5" /> Server Catalog
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canExport}
              onClick={() => {
                const csvRows = buildBridgeSyncCsvRows(filtered);
                exportToCsv(
                  csvRows,
                  [
                    { key: "id", header: "Run ID", value: (r) => r.id },
                    { key: "at", header: "Timestamp", value: (r) => r.at },
                    { key: "type", header: "Type", value: (r) => r.type },
                    { key: "server", header: "Server", value: (r) => r.server },
                    { key: "account", header: "Account", value: (r) => r.account },
                    { key: "status", header: "Status", value: (r) => r.status },
                    { key: "failureCode", header: "Failure Code", value: (r) => r.failureCode },
                    { key: "latencyMs", header: "Latency (ms)", value: (r) => r.latencyMs },
                    { key: "rows", header: "Rows", value: (r) => r.rows },
                    { key: "equityDriftUsd", header: "Equity Drift (USD)", value: (r) => r.equityDriftUsd },
                    { key: "retryCount", header: "Retries", value: (r) => r.retryCount },
                    { key: "acknowledged", header: "Acknowledged", value: (r) => r.acknowledged },
                    { key: "detail", header: "Detail", value: (r) => r.detail },
                  ],
                  `bridge-sync-log-${new Date().toISOString().slice(0, 10)}.csv`,
                );
                toast({ title: "Sync log exported", description: `${csvRows.length} rows exported.` });
              }}
            >
              <Download className="me-1 h-3.5 w-3.5" /> Export CSV
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-4">
        {/* RBAC & Risk-Eval Guardrail Banner */}
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-xs",
            !canManage
              ? "border-amber-500/40 bg-amber-500/10"
              : metrics.unresolvedDriftUsd >= syncOpsState.policy.driftAlertThresholdUsd
                ? "border-rose-500/40 bg-rose-500/10"
                : "border-sky-500/30 bg-sky-500/5",
          )}
        >
          <div className="flex items-center gap-2">
            {!canManage ? (
              <Lock className="h-4 w-4 text-amber-600" />
            ) : metrics.unresolvedDriftUsd >= syncOpsState.policy.driftAlertThresholdUsd ? (
              <AlertTriangle className="h-4 w-4 text-rose-600" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-sky-600" />
            )}
            <span>
              {!canManage
                ? "Read-only mode: infrastructure write permission is required to trigger syncs, replay batches, acknowledge drift, or edit policy."
                : `Unresolved equity drift: $${metrics.unresolvedDriftUsd.toFixed(2)} (alert threshold $${syncOpsState.policy.driftAlertThresholdUsd}). Auto-pause risk breach eval on stale sync: ${syncOpsState.policy.pauseRiskEvalOnStale ? "ARMED" : "OFF"}.`}
            </span>
          </div>
          <Badge variant="outline" className="font-mono text-[10px]">
            Poll: {syncOpsState.policy.pollIntervalSec}s · Max Retries: {syncOpsState.policy.maxAutoRetries}
          </Badge>
        </div>

        {/* 5-Card KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard
            label="Sync Batches"
            value={metrics.totalRuns}
            deltaLabel={`${metrics.successRatePct}% clean rate`}
            icon={RefreshCw}
          />
          <MetricCard
            label="Failed / Partial"
            value={`${metrics.failedCount} / ${metrics.partialCount}`}
            deltaLabel={`${metrics.alertRunCount} unacked alert(s)`}
            icon={XCircle}
            tone={metrics.failedCount > 0 ? "negative" : metrics.partialCount > 0 ? "warning" : "positive"}
          />
          <MetricCard
            label="Unresolved Drift"
            value={`$${metrics.unresolvedDriftUsd.toFixed(2)}`}
            deltaLabel={`Threshold $${syncOpsState.policy.driftAlertThresholdUsd}`}
            icon={AlertTriangle}
            tone={metrics.unresolvedDriftUsd >= syncOpsState.policy.driftAlertThresholdUsd ? "negative" : metrics.unresolvedDriftUsd > 0 ? "warning" : "positive"}
          />
          <MetricCard
            label="P95 Latency"
            value={`${metrics.p95LatencyMs}ms`}
            deltaLabel={`Stale limit ${syncOpsState.policy.staleThresholdSec}s`}
            icon={Gauge}
            tone={metrics.p95LatencyMs > 120 ? "warning" : "positive"}
          />
          <MetricCard
            label="Unhealthy Nodes"
            value={`${metrics.unhealthyServerCount} / ${serverHealth.length}`}
            deltaLabel="With drift or failed syncs"
            icon={Server}
            tone={metrics.unhealthyServerCount > 0 ? "warning" : "positive"}
          />
        </div>

        <Tabs defaultValue="batches" className="space-y-4">
          <TabsList className="flex flex-wrap h-auto">
            <TabsTrigger value="batches" className="gap-1.5">
              <RefreshCw className="h-3.5 w-3.5" />
              Sync Batches ({filtered.length})
            </TabsTrigger>
            <TabsTrigger value="watermarks" className="gap-1.5">
              <Server className="h-3.5 w-3.5" />
              Server Watermarks ({serverHealth.length})
            </TabsTrigger>
            <TabsTrigger value="policy" className="gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5" />
              Sync Policy &amp; Guardrails
            </TabsTrigger>
            <TabsTrigger value="audit" className="gap-1.5">
              <History className="h-3.5 w-3.5" />
              Reconciliation Audit ({syncOpsState.logs.length})
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: Sync Batches */}
          <TabsContent value="batches" className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search run ID, account, failure code, detail..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}>
                <SelectTrigger className="h-8 w-32 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                  <SelectItem value="partial">Partial</SelectItem>
                  <SelectItem value="failed">Failed</SelectItem>
                </SelectContent>
              </Select>
              <Select value={serverFilter} onValueChange={setServerFilter}>
                <SelectTrigger className="h-8 w-40 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Servers</SelectItem>
                  {store.servers.map((s) => (
                    <SelectItem key={s.id} value={s.name}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger className="h-8 w-36 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Job Types</SelectItem>
                  <SelectItem value="POSITION_SYNC">POSITION_SYNC</SelectItem>
                  <SelectItem value="EQUITY_SYNC">EQUITY_SYNC</SelectItem>
                  <SelectItem value="HISTORY_SYNC">HISTORY_SYNC</SelectItem>
                  <SelectItem value="BALANCE_SYNC">BALANCE_SYNC</SelectItem>
                </SelectContent>
              </Select>
              <label className="flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-xs">
                <Switch checked={driftOnly} onCheckedChange={setDriftOnly} />
                Drift &gt; $0
              </label>
            </div>
            <DataTable
              columns={columns}
              data={filtered}
              rowKey={(r) => r.id}
              onRowClick={(r) => {
                setDetailRunId(r.id);
                setAckReason("");
                setAckError(null);
              }}
              emptyTitle="No sync batches match your filters"
            />
          </TabsContent>

          {/* TAB 2: Server Watermarks */}
          <TabsContent value="watermarks">
            <div className="overflow-x-auto rounded-lg border bg-card">
              <table className="w-full text-xs">
                <thead className="border-b bg-muted/40 text-start text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Server</th>
                    <th className="px-3 py-2 font-medium">Node Status</th>
                    <th className="px-3 py-2 font-medium">Sync Health</th>
                    <th className="px-3 py-2 font-medium">Success Rate</th>
                    <th className="px-3 py-2 font-medium">Unresolved Drift</th>
                    <th className="px-3 py-2 font-medium">P95 Latency</th>
                    <th className="px-3 py-2 font-medium">Last Sync</th>
                    <th className="px-3 py-2 font-medium text-end">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {serverHealth.map((sh) => (
                    <tr key={sh.serverId}>
                      <td className="px-3 py-2.5">
                        <div className="font-mono font-semibold">{sh.serverName}</div>
                        <div className="text-[10px] text-muted-foreground">{sh.platform}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge tone={sh.serverStatus === "online" ? "success" : sh.serverStatus === "degraded" ? "warning" : "danger"} className="capitalize">
                          {sh.serverStatus}
                        </StatusBadge>
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge tone={sh.health === "healthy" ? "success" : sh.health === "warning" ? "warning" : "danger"} className="capitalize">
                          {sh.health}
                        </StatusBadge>
                      </td>
                      <td className="px-3 py-2.5 font-mono">{sh.successRatePct}% ({sh.completedRuns}/{sh.totalRuns})</td>
                      <td className={cn("px-3 py-2.5 font-mono font-semibold", sh.unresolvedDriftUsd > 0 ? "text-rose-600" : "text-emerald-600")}>
                        ${sh.unresolvedDriftUsd.toFixed(2)}
                      </td>
                      <td className="px-3 py-2.5 font-mono">{sh.p95LatencyMs > 0 ? `${sh.p95LatencyMs}ms` : "—"}</td>
                      <td className="px-3 py-2.5 text-muted-foreground">
                        {sh.lastSyncAt ? new Date(sh.lastSyncAt).toLocaleString() : "Never"}
                      </td>
                      <td className="px-3 py-2.5 text-end">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          disabled={!canManage}
                          onClick={() => runTargetedSync(sh.serverName, "EQUITY_SYNC", "ALL")}
                        >
                          Sync Server
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </TabsContent>

          {/* TAB 3: Sync Policy & Guardrails */}
          <TabsContent value="policy">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold">
                  Bridge Reconciliation Policy &amp; Breach-Eval Guardrails
                </CardTitle>
                <CardDescription className="text-xs">
                  Prevent false-positive drawdown breaches during stale syncs and tune alert sensitivity.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1">
                    <Label className="text-xs">Poll Interval (sec)</Label>
                    <Input
                      type="number"
                      disabled={!canManage}
                      value={policyDraft.pollIntervalSec}
                      onChange={(e) => setPolicyDraft((p) => ({ ...p, pollIntervalSec: Number(e.target.value) }))}
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Drift Alert Threshold ($)</Label>
                    <Input
                      type="number"
                      disabled={!canManage}
                      value={policyDraft.driftAlertThresholdUsd}
                      onChange={(e) => setPolicyDraft((p) => ({ ...p, driftAlertThresholdUsd: Number(e.target.value) }))}
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Max Auto-Retries</Label>
                    <Input
                      type="number"
                      disabled={!canManage}
                      value={policyDraft.maxAutoRetries}
                      onChange={(e) => setPolicyDraft((p) => ({ ...p, maxAutoRetries: Number(e.target.value) }))}
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Stale Sync Limit (sec)</Label>
                    <Input
                      type="number"
                      disabled={!canManage}
                      value={policyDraft.staleThresholdSec}
                      onChange={(e) => setPolicyDraft((p) => ({ ...p, staleThresholdSec: Number(e.target.value) }))}
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                </div>
                <label className="flex items-center justify-between rounded-md border px-3 py-2.5 text-xs">
                  <div>
                    <div className="font-medium text-foreground">
                      Pause Risk Breach Evaluation on Stale Sync
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Prevents automated hard breaches when broker equity watermarks exceed the stale limit.
                    </div>
                  </div>
                  <Switch
                    disabled={!canManage}
                    checked={policyDraft.pauseRiskEvalOnStale}
                    onCheckedChange={(v) => setPolicyDraft((p) => ({ ...p, pauseRiskEvalOnStale: v }))}
                  />
                </label>
                {policyErrors.length > 0 && (
                  <div className="space-y-0.5 rounded border border-destructive/40 bg-destructive/5 p-2.5 text-xs text-destructive">
                    {policyErrors.map((err) => <p key={err}>&bull; {err}</p>)}
                  </div>
                )}
                <div className="flex justify-end">
                  <Button size="sm" disabled={!canManage} onClick={handleSavePolicy}>
                    Save Sync Policy
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 4: Reconciliation Audit */}
          <TabsContent value="audit">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold">
                  Reconciliation Audit Trail ({syncOpsState.logs.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="max-h-[400px] space-y-2 overflow-y-auto text-xs">
                {syncOpsState.logs.length === 0 ? (
                  <p className="text-muted-foreground">No reconciliation actions recorded yet in this session.</p>
                ) : (
                  syncOpsState.logs.map((entry) => (
                    <div key={entry.id} className="flex items-start justify-between gap-2 rounded border px-3 py-2">
                      <div className="space-y-0.5">
                        <div className="font-medium text-foreground">{entry.summary}</div>
                        {entry.reason && <div className="text-[11px] text-muted-foreground">Reason: {entry.reason}</div>}
                        <div className="text-[10px] text-muted-foreground">
                          {entry.actor} · {new Date(entry.at).toLocaleString()}
                        </div>
                      </div>
                      <Badge
                        variant="outline"
                        className={cn(
                          "shrink-0 text-[10px] capitalize",
                          entry.severity === "critical"
                            ? "border-rose-500/40 text-rose-600"
                            : entry.severity === "warning"
                              ? "border-amber-500/40 text-amber-600"
                              : "text-muted-foreground",
                        )}
                      >
                        {entry.severity}
                      </Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* Targeted Sync Trigger Dialog */}
        <Dialog open={triggerOpen} onOpenChange={setTriggerOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Trigger Targeted Bridge Sync</DialogTitle>
              <DialogDescription>
                Dispatch a reconciliation job against a specific server pool, sync job type, and account scope.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <div className="space-y-1">
                <Label className="text-xs">Target Server</Label>
                <Select value={trigServer} onValueChange={setTrigServer}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {store.servers.map((s) => (
                      <SelectItem key={s.id} value={s.name}>
                        {s.name} ({s.platform} · {s.status})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Job Type</Label>
                <Select value={trigType} onValueChange={(v) => setTrigType(v as BridgeSyncRun["type"])}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="EQUITY_SYNC">EQUITY_SYNC</SelectItem>
                    <SelectItem value="POSITION_SYNC">POSITION_SYNC</SelectItem>
                    <SelectItem value="HISTORY_SYNC">HISTORY_SYNC</SelectItem>
                    <SelectItem value="BALANCE_SYNC">BALANCE_SYNC</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Account Target (ALL or specific login)</Label>
                <Input value={trigAccount} onChange={(e) => setTrigAccount(e.target.value)} className="h-9 font-mono text-xs" />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setTriggerOpen(false)}>Cancel</Button>
              <Button
                size="sm"
                onClick={() => {
                  runTargetedSync(trigServer, trigType, trigAccount);
                  setTriggerOpen(false);
                }}
              >
                Dispatch Sync
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Enhanced Run Inspector & Ledger Diff Dialog */}
        <Dialog open={!!detailRun} onOpenChange={(o) => !o && setDetailRunId(null)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Sync Run Inspector: {detailRun?.id}</DialogTitle>
              <DialogDescription>
                {detailRun?.type} · {detailRun?.server} ({detailRun?.account})
              </DialogDescription>
            </DialogHeader>
            {detailRun && (
              <div className="space-y-3 py-1 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone={detailRun.status === "completed" ? "success" : detailRun.status === "partial" ? "warning" : "danger"} className="capitalize">
                    {detailRun.status}
                  </StatusBadge>
                  {detailRun.failureCode !== "NONE" && (
                    <Badge variant="outline" className="font-mono text-[10px] border-amber-500/40 text-amber-600">
                      {detailRun.failureCode}
                    </Badge>
                  )}
                  <span className="font-mono text-[11px] text-muted-foreground">
                    Retries: {detailRun.retryCount} · {detailRun.rows} rows · {detailRun.latencyMs}ms
                  </span>
                </div>

                <div className="rounded border bg-muted/20 p-2.5">
                  <div className="font-medium text-foreground">{detailRun.detail}</div>
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    Hint: {detailRun.remediationHint}
                  </div>
                </div>

                {/* Side-by-Side Broker vs PFaaS Ledger Diff */}
                <div className="overflow-hidden rounded border">
                  <table className="w-full text-[11px]">
                    <thead className="border-b bg-muted/40 text-muted-foreground">
                      <tr>
                        <th className="px-2.5 py-1.5 text-start font-medium">Metric</th>
                        <th className="px-2.5 py-1.5 text-end font-medium">Broker</th>
                        <th className="px-2.5 py-1.5 text-end font-medium">PFaaS</th>
                        <th className="px-2.5 py-1.5 text-end font-medium">Diff</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y font-mono">
                      <tr>
                        <td className="px-2.5 py-1.5 font-sans">Balance</td>
                        <td className="px-2.5 py-1.5 text-end">${detailRun.ledgerDiff.brokerBalanceUsd.toLocaleString()}</td>
                        <td className="px-2.5 py-1.5 text-end">${detailRun.ledgerDiff.platformBalanceUsd.toLocaleString()}</td>
                        <td className="px-2.5 py-1.5 text-end">${(detailRun.ledgerDiff.brokerBalanceUsd - detailRun.ledgerDiff.platformBalanceUsd).toFixed(2)}</td>
                      </tr>
                      <tr>
                        <td className="px-2.5 py-1.5 font-sans">Equity</td>
                        <td className="px-2.5 py-1.5 text-end">${detailRun.ledgerDiff.brokerEquityUsd.toLocaleString()}</td>
                        <td className="px-2.5 py-1.5 text-end">${detailRun.ledgerDiff.platformEquityUsd.toLocaleString()}</td>
                        <td className={cn("px-2.5 py-1.5 text-end font-semibold", detailRun.ledgerDiff.equityDriftUsd === 0 ? "text-emerald-600" : "text-rose-600")}>
                          {detailRun.ledgerDiff.equityDriftUsd === 0
                            ? "$0.00"
                            : `${detailRun.ledgerDiff.equityDriftUsd > 0 ? "+" : "-"}$${Math.abs(detailRun.ledgerDiff.equityDriftUsd).toFixed(2)}`}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-2.5 py-1.5 font-sans">Open Positions</td>
                        <td className="px-2.5 py-1.5 text-end">{detailRun.ledgerDiff.brokerPositions}</td>
                        <td className="px-2.5 py-1.5 text-end">{detailRun.ledgerDiff.platformPositions}</td>
                        <td className="px-2.5 py-1.5 text-end">{detailRun.ledgerDiff.brokerPositions - detailRun.ledgerDiff.platformPositions}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Drift Acknowledgment */}
                {Math.abs(detailRun.equityDriftUsd ?? 0) > 0 && (
                  detailRun.acknowledgedAt ? (
                    <div className="rounded border border-emerald-500/30 bg-emerald-500/5 p-2.5 text-[11px]">
                      <strong>Drift acknowledged</strong> by {detailRun.acknowledgedBy} — {detailRun.acknowledgeReason}
                    </div>
                  ) : canManage ? (
                    <div className="space-y-1.5 rounded border p-2.5">
                      <Label className="text-[11px] font-medium">Acknowledge Drift (min 5 chars)</Label>
                      <Textarea
                        rows={2}
                        value={ackReason}
                        onChange={(e) => {
                          setAckReason(e.target.value);
                          if (ackError) setAckError(null);
                        }}
                        placeholder="e.g. Verified rollover swap timing delta; reconciled in next snapshot"
                        className="text-xs"
                      />
                      {ackError && <p className="text-[11px] text-destructive">{ackError}</p>}
                      <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={handleAcknowledgeDrift}>
                        Acknowledge Drift
                      </Button>
                    </div>
                  ) : null
                )}
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setDetailRunId(null)}>Close</Button>
              {detailRun && detailRun.status !== "completed" && canManage && (
                <Button size="sm" onClick={() => handleReplaySync(detailRun)}>
                  <RefreshCw className="me-1 h-3.5 w-3.5" /> Replay Now
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}
