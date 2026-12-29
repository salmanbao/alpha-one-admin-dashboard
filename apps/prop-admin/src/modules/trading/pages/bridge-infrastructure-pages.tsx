"use client";

import { useMemo, useState } from "react";
import { z } from "zod";
import { usePlatform } from "@/lib/platform/platform-context";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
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
  const operatorName = runtime.user?.name ?? "infra-admin";
  const [store, setStore] = useInfraStore();
  const [brokerGroups, setBrokerGroups] = useState<BrokerGroupMapping[]>(() =>
    loadDemoState(BROKER_GROUPS_SLOT, brokerGroupsSchema, DEFAULT_BROKER_GROUPS),
  );
  const persistGroups = (next: BrokerGroupMapping[]) => {
    setBrokerGroups(next);
    saveDemoState(BROKER_GROUPS_SLOT, next);
  };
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
    if (!bgGroupName.trim()) {
      toast({ title: "Group name required", description: "Enter a broker group path.", variant: "destructive" });
      return;
    }
    const payload: BrokerGroupMapping = {
      id: editingGroupId ?? `bg-${Date.now().toString(36)}`,
      challenge: bgChallenge.trim() || "$100K 2-Step Pro",
      phase: bgPhase,
      platform: bgPlatform,
      server: bgServer,
      groupName: bgGroupName.trim(),
      spreadMarkupPips: Number(bgMarkup) || 0,
      commissionPerLot: Number(bgComm) || 0,
      leverage: bgLev.trim() || "1:100",
      swapFree: bgSwapFree,
    };
    const next = editingGroupId
      ? brokerGroups.map((row) => (row.id === editingGroupId ? payload : row))
      : [payload, ...brokerGroups];
    persistGroups(next);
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
    toast({ title: editingGroupId ? "Broker group updated" : "Broker group mapped", description: `${payload.groupName} saved for ${payload.platform}.` });
  };

  const [addOpen, setAddOpen] = useState(false);
  const [editingServerId, setEditingServerId] = useState<string | null>(null);
  const [diagServer, setDiagServer] = useState<BridgeServer | null>(null);
  const [routingTarget, setRoutingTarget] = useState<BridgeServer | null>(null);
  const [routingMode, setRoutingMode] = useState<BookRoutingMode>("Hybrid Threshold");
  const [markupPips, setMarkupPips] = useState("0.2");
  const [lpInput, setLpInput] = useState("");
  const [hybridLots, setHybridLots] = useState("5");
  const [hybridBalUsd, setHybridBalUsd] = useState("100000");

  // New/Edit server form
  const [srvName, setSrvName] = useState("");
  const [srvPlatform, setSrvPlatform] = useState<BridgeServer["platform"]>("MT5");
  const [srvRegion, setSrvRegion] = useState("London Equinix LD4");
  const [srvEndpoint, setSrvEndpoint] = useState("");
  const [srvMaxAccounts, setSrvMaxAccounts] = useState("500");
  const [srvRouting, setSrvRouting] = useState<BookRoutingMode>("Hybrid Threshold");
  const [srvStatus, setSrvStatus] = useState<ServerStatus>("online");

  const openEditServer = (s: BridgeServer) => {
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
    if (!srvName.trim() || !srvEndpoint.trim()) {
      toast({
        variant: "destructive",
        title: "Missing server fields",
        description: "Provide both Server Name and Endpoint URI.",
      });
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
              maxAccounts: Math.max(50, Number(srvMaxAccounts) || s.maxAccounts),
              routingMode: srvRouting,
              status: srvStatus,
            }
          : s,
      );
      setStore({ ...store, servers: updated });
      recordAudit({
        action: "Updated trading bridge server",
        entity: "bridge-server",
        entityId: editingServerId,
        summary: `${srvName.trim()} (${srvPlatform} · ${srvStatus}) edited by ${operatorName}`,
        severity: "info",
      });
      toast({ title: "Bridge Server Updated", description: `${srvName.trim()} configuration saved.` });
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
        maxAccounts: Math.max(50, Number(srvMaxAccounts) || 500),
        routingMode: srvRouting,
        spreadMarkupPips: 0.2,
        lpProvider: srvRouting === "B-Book (Internal)" ? "Internal Dealing Desk" : "LMAX / oneZero STP",
        draining: false,
        hybridThresholdLots: srvRouting === "Hybrid Threshold" ? 5 : undefined,
        hybridThresholdBalanceUsd: srvRouting === "Hybrid Threshold" ? 100000 : undefined,
      };
      setStore({ ...store, servers: [...store.servers, created] });
      recordAudit({
        action: "Provisioned trading bridge server",
        entity: "bridge-server",
        entityId: created.id,
        summary: `${created.name} (${created.platform} · ${created.routingMode}) registered by ${operatorName}`,
        severity: "info",
      });
      toast({ title: "Bridge Server Added", description: `${created.name} registered (${created.status}).` });
    }
    setSrvName("");
    setSrvEndpoint("");
    setEditingServerId(null);
    setAddOpen(false);
  };

  const handleToggleDrain = (srv: BridgeServer) => {
    const nextDrain = !srv.draining;
    const updatedServers = store.servers.map((s) =>
      s.id === srv.id ? { ...s, draining: nextDrain } : s,
    );
    setStore({ ...store, servers: updatedServers });
    recordAudit({
      action: nextDrain ? "Enabled bridge drain / maintenance mode" : "Resumed bridge provisioning",
      entity: "bridge-server",
      entityId: srv.id,
      summary: `${srv.name} ${nextDrain ? "placed in Drain/Maintenance mode (new provisioning blocked)" : "resumed accepting new accounts"} by ${operatorName}`,
      severity: nextDrain ? "warning" : "info",
    });
    toast({
      title: nextDrain ? "Server Draining (Maintenance)" : "Server Active for Provisioning",
      description: `${srv.name} ${nextDrain ? "will not accept new accounts while draining." : "is accepting new accounts again."}`,
    });
  };

  const handleDeleteServer = (srv: BridgeServer) => {
    if (srv.accounts > 0 && !srv.draining) {
      toast({
        title: "Drain server before removal",
        description: `${srv.name} has ${srv.accounts} active accounts. Enable Drain mode first.`,
        variant: "destructive",
      });
      return;
    }
    setStore({ ...store, servers: store.servers.filter((s) => s.id !== srv.id) });
    recordAudit({
      action: "Decommissioned bridge server",
      entity: "bridge-server",
      entityId: srv.id,
      summary: `${srv.name} (${srv.platform}) removed from catalog by ${operatorName}`,
      severity: "warning",
    });
    toast({ title: "Bridge server removed", description: `${srv.name} decommissioned.` });
  };

  const handleRunDiagnostics = (srv: BridgeServer) => {
    // Never magically heal an offline server on ping — report actual state!
    if (srv.status === "offline") {
      setDiagServer(srv);
      recordAudit({
        action: "Bridge connectivity probe failed",
        entity: "bridge-server",
        entityId: srv.id,
        summary: `${srv.name} unreachable (offline — TCP timeout) probed by ${operatorName}`,
        severity: "warning",
      });
      toast({
        title: `Probe Failed: ${srv.name}`,
        description: "Server is offline (FIX/TCP handshake timed out). Inspect node health or failover.",
        variant: "destructive",
      });
      return;
    }
    const measuredMs = srv.status === "degraded" ? Math.max(62, srv.latencyMs - 4) : Math.max(4, srv.latencyMs);
    const updatedServers = store.servers.map((s) =>
      s.id === srv.id ? { ...s, latencyMs: measuredMs } : s,
    );
    const nextSrv = updatedServers.find((s) => s.id === srv.id) ?? srv;
    setStore({ ...store, servers: updatedServers });
    setDiagServer(nextSrv);
    recordAudit({
      action: "Ran bridge connectivity probe",
      entity: "bridge-server",
      entityId: srv.id,
      summary: `${srv.name} probe ${nextSrv.status} (${measuredMs}ms RTT) by ${operatorName}`,
      severity: nextSrv.status === "degraded" ? "warning" : "info",
    });
  };

  const handleSaveRouting = () => {
    if (!routingTarget) return;
    const pipVal = Math.max(0, Number(markupPips) || 0);
    const parsedLots = Math.max(0.1, Number(hybridLots) || 5);
    const parsedBal = Math.max(1000, Number(hybridBalUsd) || 100000);
    const updatedServers = store.servers.map((s) =>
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
    );
    setStore({ ...store, servers: updatedServers });
    recordAudit({
      action: "Updated A/B-Book LP routing policy",
      entity: "bridge-server",
      entityId: routingTarget.id,
      summary: `${routingTarget.name} set to ${routingMode} (markup +${pipVal} pips${routingMode === "Hybrid Threshold" ? `, STP ≥ ${parsedLots}L or $${parsedBal.toLocaleString()}` : ""}) by ${operatorName}`,
      severity: "warning",
    });
    toast({
      title: "Routing Policy Saved",
      description: `${routingTarget.name} now executes via ${routingMode}.`,
    });
    setRoutingTarget(null);
  };

  const onlineCount = store.servers.filter((s) => s.status === "online").length;
  const totalAccounts = store.servers.reduce((s, x) => s + x.accounts, 0);
  const avgLatency = Math.round(
    store.servers.reduce((s, x) => s + x.latencyMs, 0) / Math.max(1, store.servers.length),
  );

  const columns: Column<BridgeServer>[] = [
    {
      key: "name",
      header: "Server Endpoint",
      cell: (s) => (
        <div>
          <div className="font-mono text-xs font-bold text-foreground">{s.name}</div>
          <div className="text-[11px] text-muted-foreground">{s.endpoint}</div>
        </div>
      ),
      sortValue: (s) => s.name,
    },
    { key: "platform", header: "Platform", cell: (s) => <Badge variant="outline">{s.platform}</Badge>, sortValue: (s) => s.platform },
    { key: "region", header: "Datacenter", cell: (s) => <span className="text-xs">{s.region}</span>, sortValue: (s) => s.region },
    {
      key: "routing",
      header: "Book Routing & LP",
      cell: (s) => (
        <div>
          <Badge variant={s.routingMode === "A-Book (STP)" ? "secondary" : "outline"} className="text-[10px]">
            {s.routingMode}
          </Badge>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            {s.lpProvider} · +{s.spreadMarkupPips} pips
            {s.routingMode === "Hybrid Threshold" && s.hybridThresholdLots
              ? ` · ≥${s.hybridThresholdLots}L / $${(s.hybridThresholdBalanceUsd ?? 100000).toLocaleString()}`
              : ""}
          </div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Health",
      cell: (s) => (
        <div className="flex flex-wrap items-center gap-1">
          <StatusBadge tone={s.status === "online" ? "success" : s.status === "degraded" ? "warning" : "danger"} className="capitalize">
            {s.status} ({s.latencyMs}ms)
          </StatusBadge>
          {s.draining ? (
            <Badge variant="outline" className="border-amber-500/40 text-[10px] text-amber-600">
              Draining
            </Badge>
          ) : null}
        </div>
      ),
      sortValue: (s) => s.latencyMs,
    },
    {
      key: "capacity",
      header: "Load",
      cell: (s) => <span className="font-mono text-xs">{s.accounts} / {s.maxAccounts}</span>,
      sortValue: (s) => s.accounts,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (s) => (
        <div className="flex flex-wrap items-center gap-1">
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            onClick={() => {
              setRoutingTarget(s);
              setRoutingMode(s.routingMode);
              setMarkupPips(String(s.spreadMarkupPips));
              setLpInput(s.lpProvider);
              setHybridLots(String(s.hybridThresholdLots ?? 5));
              setHybridBalUsd(String(s.hybridThresholdBalanceUsd ?? 100000));
            }}
          >
            <ArrowLeftRight className="me-1 h-3 w-3" /> A/B Route
          </Button>
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => handleRunDiagnostics(s)}>
            <Gauge className="me-1 h-3 w-3" /> Ping
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            title={s.draining ? "Resume provisioning" : "Drain / Maintenance mode"}
            onClick={() => handleToggleDrain(s)}
          >
            {s.draining ? <PlayCircle className="me-1 h-3 w-3 text-emerald-600" /> : <PauseCircle className="me-1 h-3 w-3 text-amber-600" />}
            {s.draining ? "Resume" : "Drain"}
          </Button>
          <Button size="sm" variant="ghost" className="h-7 w-7 p-0" aria-label={`Edit ${s.name}`} onClick={() => openEditServer(s)}>
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700" aria-label={`Delete ${s.name}`} onClick={() => handleDeleteServer(s)}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Trading Server Catalog & A/B Book Routing"
        description="Manage MT4, MT5, DXTrade & cTrader bridge pools, STP liquidity providers, and execution latency."
        icon={Server}
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate("bridge-sync-log")}>
              <RefreshCw className="me-1 h-3.5 w-3.5" /> Sync Log
            </Button>
            <Button size="sm" onClick={() => setAddOpen(true)}>
              <Plus className="me-1 h-3.5 w-3.5" /> Add Server
            </Button>
          </div>
        }
      />

      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Bridge Servers" value={store.servers.length} icon={Server} />
          <MetricCard label="Online Pools" value={`${onlineCount} / ${store.servers.length}`} icon={CheckCircle2} tone={onlineCount === store.servers.length ? "positive" : "warning"} />
          <MetricCard label="Provisioned Accounts" value={totalAccounts} icon={Activity} />
          <MetricCard label="Mean Bridge RTT" value={`${avgLatency}ms`} icon={Gauge} tone={avgLatency < 40 ? "positive" : "warning"} />
        </div>

        <DataTable columns={columns} data={store.servers} rowKey={(s) => s.id} emptyTitle="No servers registered" />

        {/* Broker Group & Execution Mapping Tabbed Section */}
        <Tabs defaultValue="groups" className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <TabsList>
              <TabsTrigger value="groups">
                Broker Group &amp; Execution Mapping ({brokerGroups.length})
              </TabsTrigger>
            </TabsList>
            <Button size="sm" variant="outline" onClick={() => setGroupOpen(true)}>
              <Plus className="me-1 h-3.5 w-3.5" /> Add Broker Group Mapping
            </Button>
          </div>
          <TabsContent value="groups">
            <div className="overflow-x-auto rounded-lg border bg-card">
              <table className="w-full text-xs">
                <thead className="border-b bg-muted/40 text-start text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Challenge &amp; Phase</th>
                    <th className="px-3 py-2 font-medium">Platform</th>
                    <th className="px-3 py-2 font-medium">Server &amp; Group</th>
                    <th className="px-3 py-2 font-medium">Spread / Comm</th>
                    <th className="px-3 py-2 font-medium">Leverage</th>
                    <th className="px-3 py-2 font-medium">Swap-Free</th>
                    <th className="px-3 py-2 font-medium text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {brokerGroups.map((g) => (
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
                        +{g.spreadMarkupPips} pips · ${g.commissionPerLot}/lot
                      </td>
                      <td className="px-3 py-2.5 font-mono">{g.leverage}</td>
                      <td className="px-3 py-2.5">
                        <Switch
                          checked={g.swapFree}
                          onCheckedChange={(v) => {
                            persistGroups(brokerGroups.map((row) => (row.id === g.id ? { ...row, swapFree: v } : row)));
                            toast({ title: "Swap-Free toggled", description: `${g.groupName} swap-free set ${v ? "ON" : "OFF"}.` });
                          }}
                        />
                      </td>
                      <td className="px-3 py-2.5 text-end">
                        <div className="inline-flex items-center gap-1">
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0" aria-label={`Edit ${g.groupName}`} onClick={() => openEditBrokerGroup(g)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700" aria-label={`Delete ${g.groupName}`} onClick={() => handleDeleteBrokerGroup(g)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </TabsContent>
        </Tabs>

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
                  <Select
                    value={bgPhase}
                    onValueChange={(v) => setBgPhase(v as BrokerGroupMapping["phase"])}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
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
                  <Select
                    value={bgPlatform}
                    onValueChange={(v) => setBgPlatform(v as BrokerGroupMapping["platform"])}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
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
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {store.servers.map((s) => (
                        <SelectItem key={s.id} value={s.name}>{s.name}</SelectItem>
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
                  <Select
                    value={srvPlatform}
                    onValueChange={(v) => setSrvPlatform(v as BridgeServer["platform"])}
                  >
                    <SelectTrigger id="srv-plat" className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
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
                  <Select
                    value={srvRouting}
                    onValueChange={(v) => setSrvRouting(v as BookRoutingMode)}
                  >
                    <SelectTrigger id="srv-route" className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="A-Book (STP)">A-Book (STP)</SelectItem>
                      <SelectItem value="B-Book (Internal)">B-Book (Internal)</SelectItem>
                      <SelectItem value="Hybrid Threshold">Hybrid Threshold</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="srv-status" className="text-xs">Node Status</Label>
                  <Select
                    value={srvStatus}
                    onValueChange={(v) => setSrvStatus(v as ServerStatus)}
                  >
                    <SelectTrigger id="srv-status" className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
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
                <Select
                  value={routingMode}
                  onValueChange={(v) => setRoutingMode(v as BookRoutingMode)}
                >
                  <SelectTrigger id="route-mode" className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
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
                    {diagServer.status === "offline" ? "Timed Out (5000ms)" : "Verified (4ms)"}
                  </span>
                </div>
                <div className="flex justify-between rounded border p-2">
                  <span className="text-muted-foreground">Bridge FIX Session Probe</span>
                  <span className={`font-mono font-semibold ${diagServer.status === "offline" ? "text-rose-600" : diagServer.status === "degraded" ? "text-amber-600" : "text-emerald-600"}`}>
                    {diagServer.status === "offline"
                      ? "Socket Refused — Node Offline"
                      : `Authenticated (${diagServer.latencyMs}ms RTT)`}
                  </span>
                </div>
                <div className="flex justify-between rounded border p-2">
                  <span className="text-muted-foreground">Active Book Policy</span>
                  <span className="font-semibold">{diagServer.routingMode}</span>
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
  const operatorName = runtime.user?.name ?? "infra-admin";
  const [store, setStore] = useInfraStore();
  const [statusFilter, setStatusFilter] = useState<"all" | SyncStatus>("all");
  const [detailRun, setDetailRun] = useState<BridgeSyncRun | null>(null);

  const filtered = useMemo(
    () => (statusFilter === "all" ? store.syncRuns : store.syncRuns.filter((r) => r.status === statusFilter)),
    [store.syncRuns, statusFilter],
  );

  const completedCount = store.syncRuns.filter((r) => r.status === "completed").length;
  const partialCount = store.syncRuns.filter((r) => r.status === "partial").length;
  const failedCount = store.syncRuns.filter((r) => r.status === "failed").length;
  const netEquityDrift = store.syncRuns.reduce((s, r) => s + Math.abs(r.equityDriftUsd ?? 0), 0);

  const handleManualFullSync = () => {
    const primaryServer = store.servers.find((s) => s.status === "online")?.name ?? store.servers[0]?.name ?? "Terra-LD4-01";
    const totalAccounts = store.servers.reduce((s, x) => s + x.accounts, 0);
    const created: BridgeSyncRun = {
      id: `sync-${Date.now().toString(36).slice(-4).toUpperCase()}`,
      at: new Date().toISOString(),
      type: "EQUITY_SYNC",
      server: primaryServer,
      account: `ALL (${totalAccounts} accts)`,
      status: "completed",
      latencyMs: 34,
      rows: Math.max(1, totalAccounts),
      detail: `Manual full cluster reconciliation executed by ${operatorName} — 0 equity drift across ${store.servers.length} server pools.`,
      equityDriftUsd: 0,
    };
    setStore({ ...store, syncRuns: [created, ...store.syncRuns] });
    recordAudit({
      action: "Triggered manual full bridge sync",
      entity: "bridge-sync",
      entityId: created.id,
      summary: `${operatorName} ran full equity & position sync across ${totalAccounts} accounts (0 drift)`,
      severity: "info",
    });
    toast({
      title: "Manual Full Sync Completed",
      description: `Reconciled ${totalAccounts} accounts on ${primaryServer} with $0.00 equity drift.`,
    });
  };

  const handleReplaySync = (run: BridgeSyncRun) => {
    const now = new Date().toISOString();
    const updatedRuns = store.syncRuns.map((r) =>
      r.id === run.id
        ? {
            ...r,
            status: "completed" as SyncStatus,
            latencyMs: 28,
            rows: r.rows > 0 ? r.rows + 49 : 184,
            at: now,
            detail: `Replayed cleanly by ${operatorName} — zero equity/position drift.`,
            equityDriftUsd: 0,
          }
        : r,
    );
    setStore({ ...store, syncRuns: updatedRuns });
    const nextDetail = updatedRuns.find((r) => r.id === run.id) ?? null;
    if (detailRun?.id === run.id) setDetailRun(nextDetail);
    recordAudit({
      action: "Replayed bridge sync run",
      entity: "bridge-sync",
      entityId: run.id,
      summary: `${run.id} (${run.type} on ${run.server}) replayed cleanly by ${operatorName}`,
      severity: "info",
    });
    toast({
      title: `Sync ${run.id} Completed`,
      description: `Replayed ${run.type} for ${run.account} with 0 drift.`,
    });
  };

  const columns: Column<BridgeSyncRun>[] = [
    { key: "id", header: "Run ID", cell: (r) => <span className="font-mono text-xs font-semibold">{r.id}</span>, sortValue: (r) => r.id },
    { key: "time", header: "Timestamp", cell: (r) => <span className="text-xs text-muted-foreground">{new Date(r.at).toLocaleString()}</span>, sortValue: (r) => r.at },
    { key: "type", header: "Job Type", cell: (r) => <Badge variant="outline" className="font-mono text-[10px]">{r.type}</Badge>, sortValue: (r) => r.type },
    { key: "server", header: "Server", cell: (r) => <span className="font-mono text-xs">{r.server}</span>, sortValue: (r) => r.server },
    { key: "account", header: "Account", cell: (r) => <span className="font-mono text-xs">{r.account}</span>, sortValue: (r) => r.account },
    {
      key: "status",
      header: "Outcome",
      cell: (r) => (
        <StatusBadge tone={r.status === "completed" ? "success" : r.status === "partial" ? "warning" : "danger"} className="capitalize">
          {r.status}
        </StatusBadge>
      ),
      sortValue: (r) => r.status,
    },
    { key: "latency", header: "Latency", cell: (r) => <span className="font-mono text-xs">{r.latencyMs > 0 ? `${r.latencyMs}ms` : "—"}</span>, sortValue: (r) => r.latencyMs },
    {
      key: "drift",
      header: "Equity Drift",
      cell: (r) => {
        const drift = r.equityDriftUsd ?? 0;
        return (
          <span className={`font-mono text-xs font-semibold ${drift === 0 ? "text-emerald-600" : "text-rose-600"}`}>
            {drift === 0 ? "$0.00" : `${drift > 0 ? "+" : "-"}$${Math.abs(drift).toFixed(2)}`}
          </span>
        );
      },
      sortValue: (r) => Math.abs(r.equityDriftUsd ?? 0),
    },
    { key: "rows", header: "Rows", cell: (r) => <span className="font-mono text-xs">{r.rows}</span>, sortValue: (r) => r.rows },
    {
      key: "actions",
      header: "Actions",
      cell: (r) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setDetailRun(r)}>
            Inspect
          </Button>
          {r.status !== "completed" && (
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => handleReplaySync(r)}>
              <RefreshCw className="me-1 h-3 w-3" /> Replay
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Bridge Synchronization Log"
        description="Audit broker bridge position, equity, balance, and deal-history sync batches with replay recovery."
        icon={RefreshCw}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={handleManualFullSync}>
              <RefreshCw className="me-1 h-3.5 w-3.5" /> Run Full Sync
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("server-catalog")}>
              <Server className="me-1 h-3.5 w-3.5" /> Server Catalog
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                exportToCsv(
                  filtered,
                  [
                    { key: "id", header: "Run ID", value: (r) => r.id },
                    { key: "at", header: "Timestamp", value: (r) => r.at },
                    { key: "type", header: "Type", value: (r) => r.type },
                    { key: "server", header: "Server", value: (r) => r.server },
                    { key: "account", header: "Account", value: (r) => r.account },
                    { key: "status", header: "Status", value: (r) => r.status },
                    { key: "latencyMs", header: "Latency (ms)", value: (r) => r.latencyMs },
                    { key: "rows", header: "Rows", value: (r) => r.rows },
                  ],
                  `bridge-sync-log-${new Date().toISOString().slice(0, 10)}.csv`,
                )
              }
            >
              <Download className="me-1 h-3.5 w-3.5" /> Export CSV
            </Button>
          </div>
        }
      />

      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard label="Sync Batches" value={store.syncRuns.length} icon={RefreshCw} />
          <MetricCard label="Completed" value={completedCount} icon={CheckCircle2} tone="positive" />
          <MetricCard label="Partial" value={partialCount} icon={AlertTriangle} tone={partialCount > 0 ? "warning" : "default"} />
          <MetricCard label="Failed" value={failedCount} icon={XCircle} tone={failedCount > 0 ? "negative" : "positive"} />
          <MetricCard label="Unreconciled Drift" value={`$${netEquityDrift.toFixed(2)}`} icon={Gauge} tone={netEquityDrift > 0 ? "warning" : "positive"} />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(["all", "completed", "partial", "failed"] as const).map((s) => (
            <Button
              key={s}
              size="sm"
              variant={statusFilter === s ? "default" : "outline"}
              className="h-7 text-xs capitalize"
              onClick={() => setStatusFilter(s)}
            >
              {s}
            </Button>
          ))}
        </div>

        <DataTable columns={columns} data={filtered} rowKey={(r) => r.id} onRowClick={(r) => setDetailRun(r)} emptyTitle="No sync batches found" />

        <Dialog open={!!detailRun} onOpenChange={(o) => !o && setDetailRun(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Sync Run: {detailRun?.id}</DialogTitle>
              <DialogDescription>{detailRun?.type} · {detailRun?.server} ({detailRun?.account})</DialogDescription>
            </DialogHeader>
            {detailRun && (
              <div className="space-y-2 text-xs py-2">
                <div className="flex justify-between rounded border p-2">
                  <span className="text-muted-foreground">Status</span>
                  <StatusBadge tone={detailRun.status === "completed" ? "success" : detailRun.status === "partial" ? "warning" : "danger"} className="capitalize">
                    {detailRun.status}
                  </StatusBadge>
                </div>
                <div className="flex justify-between rounded border p-2">
                  <span className="text-muted-foreground">Rows Processed</span>
                  <span className="font-mono font-semibold">{detailRun.rows}</span>
                </div>
                <div className="flex justify-between rounded border p-2">
                  <span className="text-muted-foreground">Equity Drift Diff</span>
                  <span className={`font-mono font-semibold ${(detailRun.equityDriftUsd ?? 0) === 0 ? "text-emerald-600" : "text-rose-600"}`}>
                    {(detailRun.equityDriftUsd ?? 0) === 0
                      ? "$0.00 (Matched)"
                      : `${(detailRun.equityDriftUsd ?? 0) > 0 ? "+" : "-"}$${Math.abs(detailRun.equityDriftUsd ?? 0).toFixed(2)}`}
                  </span>
                </div>
                <div className="rounded border p-2">
                  <div className="text-muted-foreground mb-1">Diagnostics Detail</div>
                  <div className="text-foreground">{detailRun.detail}</div>
                </div>
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setDetailRun(null)}>Close</Button>
              {detailRun && detailRun.status !== "completed" && (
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
