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
} from "lucide-react";

type BookRoutingMode = "A-Book (STP)" | "B-Book (Internal)" | "Hybrid Threshold";
type ServerStatus = "online" | "degraded" | "offline";
type SyncStatus = "completed" | "partial" | "failed";

const serverSchema = z.object({
  id: z.string(),
  name: z.string(),
  platform: z.enum(["MT5", "MT4", "DXTrade", "cTrader"]),
  region: z.string(),
  endpoint: z.string(),
  status: z.enum(["online", "degraded", "offline"]),
  latencyMs: z.number(),
  accounts: z.number(),
  maxAccounts: z.number(),
  routingMode: z.enum(["A-Book (STP)", "B-Book (Internal)", "Hybrid Threshold"]),
  spreadMarkupPips: z.number(),
  lpProvider: z.string(),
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
  platform: z.enum(["MT5", "cTrader", "TradeLocker", "DXTrade"]),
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
  const [bgChallenge, setBgChallenge] = useState("$100K 2-Step Pro");
  const [bgPhase, setBgPhase] = useState<BrokerGroupMapping["phase"]>("Funded");
  const [bgPlatform, setBgPlatform] = useState<BrokerGroupMapping["platform"]>("TradeLocker");
  const [bgServer, setBgServer] = useState(() => store.servers[0]?.name ?? "Terra-LD4-01");
  const [bgGroupName, setBgGroupName] = useState("");
  const [bgMarkup, setBgMarkup] = useState("0.2");
  const [bgComm, setBgComm] = useState("3.5");
  const [bgLev, setBgLev] = useState("1:100");
  const [bgSwapFree, setBgSwapFree] = useState(false);

  const handleAddBrokerGroup = () => {
    if (!bgGroupName.trim()) {
      toast({ title: "Group name required", description: "Enter a broker group path.", variant: "destructive" });
      return;
    }
    const created: BrokerGroupMapping = {
      id: `bg-${Date.now().toString(36)}`,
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
    persistGroups([created, ...brokerGroups]);
    recordAudit({
      action: "Created broker group mapping",
      entity: "broker-group",
      entityId: created.id,
      summary: `${created.challenge} (${created.phase} · ${created.platform}) → ${created.server} / ${created.groupName}`,
      module: "trading",
    });
    setBgGroupName("");
    setGroupOpen(false);
    toast({ title: "Broker group mapped", description: `${created.groupName} saved for ${created.platform}.` });
  };

  const [addOpen, setAddOpen] = useState(false);
  const [diagServer, setDiagServer] = useState<BridgeServer | null>(null);
  const [routingTarget, setRoutingTarget] = useState<BridgeServer | null>(null);
  const [routingMode, setRoutingMode] = useState<BookRoutingMode>("Hybrid Threshold");
  const [markupPips, setMarkupPips] = useState("0.2");
  const [lpInput, setLpInput] = useState("");

  // New server form
  const [srvName, setSrvName] = useState("");
  const [srvPlatform, setSrvPlatform] = useState<BridgeServer["platform"]>("MT5");
  const [srvRegion, setSrvRegion] = useState("London Equinix LD4");
  const [srvEndpoint, setSrvEndpoint] = useState("");
  const [srvMaxAccounts, setSrvMaxAccounts] = useState("500");
  const [srvRouting, setSrvRouting] = useState<BookRoutingMode>("Hybrid Threshold");

  const handleAddServer = () => {
    if (!srvName.trim() || !srvEndpoint.trim()) {
      toast({
        variant: "destructive",
        title: "Missing server fields",
        description: "Provide both Server Name and Endpoint URI.",
      });
      return;
    }
    const created: BridgeServer = {
      id: `srv-${Date.now()}`,
      name: srvName.trim(),
      platform: srvPlatform,
      region: srvRegion.trim() || "London LD4",
      endpoint: srvEndpoint.trim(),
      status: "online",
      latencyMs: 11,
      accounts: 0,
      maxAccounts: Math.max(50, Number(srvMaxAccounts) || 500),
      routingMode: srvRouting,
      spreadMarkupPips: 0.2,
      lpProvider: srvRouting === "B-Book (Internal)" ? "Internal Dealing Desk" : "LMAX / oneZero STP",
    };
    setStore({ ...store, servers: [...store.servers, created] });
    recordAudit({
      action: "Provisioned trading bridge server",
      entity: "bridge-server",
      entityId: created.id,
      summary: `${created.name} (${created.platform} · ${created.routingMode}) registered by ${operatorName}`,
      severity: "info",
    });
    setSrvName("");
    setSrvEndpoint("");
    setAddOpen(false);
    toast({ title: "Bridge Server Added", description: `${created.name} is online for provisioning.` });
  };

  const handleRunDiagnostics = (srv: BridgeServer) => {
    const measuredMs = srv.status === "degraded" ? 21 : Math.max(4, srv.latencyMs - 1);
    const updatedServers = store.servers.map((s) =>
      s.id === srv.id ? { ...s, status: "online" as ServerStatus, latencyMs: measuredMs } : s,
    );
    const nextSrv = updatedServers.find((s) => s.id === srv.id) ?? srv;
    setStore({ ...store, servers: updatedServers });
    setDiagServer(nextSrv);
    recordAudit({
      action: "Ran bridge connectivity probe",
      entity: "bridge-server",
      entityId: srv.id,
      summary: `${srv.name} probe passed (${measuredMs}ms RTT) by ${operatorName}`,
      severity: "info",
    });
  };

  const handleSaveRouting = () => {
    if (!routingTarget) return;
    const pipVal = Math.max(0, Number(markupPips) || 0);
    const updatedServers = store.servers.map((s) =>
      s.id === routingTarget.id
        ? {
            ...s,
            routingMode,
            spreadMarkupPips: pipVal,
            lpProvider: lpInput.trim() || s.lpProvider,
          }
        : s,
    );
    setStore({ ...store, servers: updatedServers });
    recordAudit({
      action: "Updated A/B-Book LP routing policy",
      entity: "bridge-server",
      entityId: routingTarget.id,
      summary: `${routingTarget.name} set to ${routingMode} (markup +${pipVal} pips) by ${operatorName}`,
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
          </div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Health",
      cell: (s) => (
        <StatusBadge tone={s.status === "online" ? "success" : s.status === "degraded" ? "warning" : "danger"} className="capitalize">
          {s.status} ({s.latencyMs}ms)
        </StatusBadge>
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
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            onClick={() => {
              setRoutingTarget(s);
              setRoutingMode(s.routingMode);
              setMarkupPips(String(s.spreadMarkupPips));
              setLpInput(s.lpProvider);
            }}
          >
            <ArrowLeftRight className="mr-1 h-3 w-3" /> A/B Route
          </Button>
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => handleRunDiagnostics(s)}>
            <Gauge className="mr-1 h-3 w-3" /> Ping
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
              <RefreshCw className="mr-1 h-3.5 w-3.5" /> Sync Log
            </Button>
            <Button size="sm" onClick={() => setAddOpen(true)}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Add Server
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
              <Plus className="mr-1 h-3.5 w-3.5" /> Add Broker Group Mapping
            </Button>
          </div>
          <TabsContent value="groups">
            <div className="overflow-x-auto rounded-lg border bg-card">
              <table className="w-full text-xs">
                <thead className="border-b bg-muted/40 text-left text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Challenge &amp; Phase</th>
                    <th className="px-3 py-2 font-medium">Platform</th>
                    <th className="px-3 py-2 font-medium">Server &amp; Group</th>
                    <th className="px-3 py-2 font-medium">Spread / Comm</th>
                    <th className="px-3 py-2 font-medium">Leverage</th>
                    <th className="px-3 py-2 font-medium">Swap-Free</th>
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
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </TabsContent>
        </Tabs>

        {/* Add Broker Group Modal */}
        <Dialog open={groupOpen} onOpenChange={setGroupOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Map Broker Group &amp; Execution Profile</DialogTitle>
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
                  <select value={bgPhase} onChange={(e) => setBgPhase(e.target.value as BrokerGroupMapping["phase"])} className="h-8 w-full rounded-md border bg-background px-2 text-xs">
                    <option value="Phase 1">Phase 1</option>
                    <option value="Phase 2">Phase 2</option>
                    <option value="Funded">Funded</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Platform</Label>
                  <select value={bgPlatform} onChange={(e) => setBgPlatform(e.target.value as BrokerGroupMapping["platform"])} className="h-8 w-full rounded-md border bg-background px-2 text-xs">
                    <option value="MT5">MT5</option>
                    <option value="cTrader">cTrader</option>
                    <option value="TradeLocker">TradeLocker</option>
                    <option value="DXTrade">DXTrade</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Server</Label>
                  <select value={bgServer} onChange={(e) => setBgServer(e.target.value)} className="h-8 w-full rounded-md border bg-background px-2 text-xs">
                    {store.servers.map((s) => (
                      <option key={s.id} value={s.name}>{s.name}</option>
                    ))}
                  </select>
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
              <Button variant="outline" size="sm" onClick={() => setGroupOpen(false)}>Cancel</Button>
              <Button size="sm" onClick={handleAddBrokerGroup}>Save Group Mapping</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Add server modal */}
        <Dialog open={addOpen} onOpenChange={setAddOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Register Bridge Server Endpoint</DialogTitle>
              <DialogDescription>Add a new trading server pool to account provisioning.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-1">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="srv-name" className="text-xs">Server Name</Label>
                  <Input id="srv-name" value={srvName} onChange={(e) => setSrvName(e.target.value)} placeholder="Terra-TY3-01" className="h-8 font-mono text-xs" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="srv-plat" className="text-xs">Platform</Label>
                  <select id="srv-plat" value={srvPlatform} onChange={(e) => setSrvPlatform(e.target.value as BridgeServer["platform"])} className="h-8 w-full rounded-md border bg-background px-2 text-xs">
                    <option value="MT5">MT5</option>
                    <option value="MT4">MT4</option>
                    <option value="DXTrade">DXTrade</option>
                    <option value="cTrader">cTrader</option>
                  </select>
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
              <div className="space-y-1">
                <Label htmlFor="srv-route" className="text-xs">Initial Book Routing</Label>
                <select id="srv-route" value={srvRouting} onChange={(e) => setSrvRouting(e.target.value as BookRoutingMode)} className="h-8 w-full rounded-md border bg-background px-2 text-xs">
                  <option value="A-Book (STP)">A-Book (STP)</option>
                  <option value="B-Book (Internal)">B-Book (Internal)</option>
                  <option value="Hybrid Threshold">Hybrid Threshold</option>
                </select>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setAddOpen(false)}>Cancel</Button>
              <Button size="sm" onClick={handleAddServer}>Provision Server</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* A/B Book Routing modal */}
        <Dialog open={!!routingTarget} onOpenChange={(o) => !o && setRoutingTarget(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Execution Routing Policy: {routingTarget?.name}</DialogTitle>
              <DialogDescription>Configure A-Book STP hedging vs internal B-Book warehousing and spread markup.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-1">
              <div className="space-y-1">
                <Label htmlFor="route-mode" className="text-xs">Book Routing Mode</Label>
                <select id="route-mode" value={routingMode} onChange={(e) => setRoutingMode(e.target.value as BookRoutingMode)} className="h-8 w-full rounded-md border bg-background px-2 text-xs">
                  <option value="A-Book (STP)">A-Book (STP)</option>
                  <option value="B-Book (Internal)">B-Book (Internal)</option>
                  <option value="Hybrid Threshold">Hybrid Threshold</option>
                </select>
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
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Connection Probe Passed: {diagServer?.name}
              </DialogTitle>
              <DialogDescription>{diagServer?.endpoint}</DialogDescription>
            </DialogHeader>
            {diagServer && (
              <div className="space-y-2 text-xs py-2">
                <div className="flex justify-between rounded border p-2">
                  <span className="text-muted-foreground">DNS & TLS 1.3 Handshake</span>
                  <span className="font-mono font-semibold text-emerald-600">Verified (4ms)</span>
                </div>
                <div className="flex justify-between rounded border p-2">
                  <span className="text-muted-foreground">Bridge FIX Session Probe</span>
                  <span className="font-mono font-semibold text-emerald-600">Authenticated ({diagServer.latencyMs}ms RTT)</span>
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
  const [brokerGroups, setBrokerGroups] = useState<BrokerGroupMapping[]>(() =>
    loadDemoState(BROKER_GROUPS_SLOT, brokerGroupsSchema, DEFAULT_BROKER_GROUPS),
  );
  const persistGroups = (next: BrokerGroupMapping[]) => {
    setBrokerGroups(next);
    saveDemoState(BROKER_GROUPS_SLOT, next);
  };
  const [groupOpen, setGroupOpen] = useState(false);
  const [bgChallenge, setBgChallenge] = useState("$100K 2-Step Pro");
  const [bgPhase, setBgPhase] = useState<BrokerGroupMapping["phase"]>("Funded");
  const [bgPlatform, setBgPlatform] = useState<BrokerGroupMapping["platform"]>("TradeLocker");
  const [bgServer, setBgServer] = useState(() => store.servers[0]?.name ?? "Terra-LD4-01");
  const [bgGroupName, setBgGroupName] = useState("");
  const [bgMarkup, setBgMarkup] = useState("0.2");
  const [bgComm, setBgComm] = useState("3.5");
  const [bgLev, setBgLev] = useState("1:100");
  const [bgSwapFree, setBgSwapFree] = useState(false);

  const handleAddBrokerGroup = () => {
    if (!bgGroupName.trim()) {
      toast({ title: "Group name required", description: "Enter a broker group path.", variant: "destructive" });
      return;
    }
    const created: BrokerGroupMapping = {
      id: `bg-${Date.now().toString(36)}`,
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
    persistGroups([created, ...brokerGroups]);
    recordAudit({
      action: "Created broker group mapping",
      entity: "broker-group",
      entityId: created.id,
      summary: `${created.challenge} (${created.phase} · ${created.platform}) → ${created.server} / ${created.groupName}`,
      module: "trading",
    });
    setBgGroupName("");
    setGroupOpen(false);
    toast({ title: "Broker group mapped", description: `${created.groupName} saved for ${created.platform}.` });
  };
  const [statusFilter, setStatusFilter] = useState<"all" | SyncStatus>("all");
  const [detailRun, setDetailRun] = useState<BridgeSyncRun | null>(null);

  const filtered = useMemo(
    () => (statusFilter === "all" ? store.syncRuns : store.syncRuns.filter((r) => r.status === statusFilter)),
    [store.syncRuns, statusFilter],
  );

  const completedCount = store.syncRuns.filter((r) => r.status === "completed").length;
  const partialCount = store.syncRuns.filter((r) => r.status === "partial").length;
  const failedCount = store.syncRuns.filter((r) => r.status === "failed").length;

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
              <RefreshCw className="mr-1 h-3 w-3" /> Replay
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
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate("server-catalog")}>
              <Server className="mr-1 h-3.5 w-3.5" /> Server Catalog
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
              <Download className="mr-1 h-3.5 w-3.5" /> Export CSV
            </Button>
          </div>
        }
      />

      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Sync Batches" value={store.syncRuns.length} icon={RefreshCw} />
          <MetricCard label="Completed" value={completedCount} icon={CheckCircle2} tone="positive" />
          <MetricCard label="Partial" value={partialCount} icon={AlertTriangle} tone={partialCount > 0 ? "warning" : "default"} />
          <MetricCard label="Failed" value={failedCount} icon={XCircle} tone={failedCount > 0 ? "negative" : "positive"} />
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
                  <RefreshCw className="mr-1 h-3.5 w-3.5" /> Replay Now
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}
