"use client";

import { useMemo, useState } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  detectLoginRangeCollision,
  evaluateLoginRangeCapacity,
  type LoginRangeBlock,
} from "@pfaas/platform-core";
import {
  AlertTriangle,
  KeyRound,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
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
import { recordAudit } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";

const SERVERS = [
  { id: "MT5-LD4-CLUSTER-01", engine: "MetaTrader 5", licenseCap: 100_000, managerKeyAgeDays: 14 },
  { id: "CTRADER-NY4-02", engine: "cTrader", licenseCap: 50_000, managerKeyAgeDays: 42 },
  { id: "RITHMIC-CME-CHI-01", engine: "Rithmic Futures", licenseCap: 25_000, managerKeyAgeDays: 9 },
  { id: "TRADELOCKER-EU-01", engine: "TradeLocker", licenseCap: 75_000, managerKeyAgeDays: 63 },
];

const INITIAL_BLOCKS: LoginRangeBlock[] = [
  {
    id: "RNG-101",
    serverId: "MT5-LD4-CLUSTER-01",
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital Markets",
    startLogin: 100_000,
    endLogin: 119_999,
    activeLogins: 17_420,
  },
  {
    id: "RNG-102",
    serverId: "MT5-LD4-CLUSTER-01",
    tenantId: "tenant-beta",
    tenantName: "Beta Funded LLC",
    startLogin: 120_000,
    endLogin: 149_999,
    activeLogins: 21_100,
  },
  {
    id: "RNG-103",
    serverId: "CTRADER-NY4-02",
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital Markets",
    startLogin: 500_000,
    endLogin: 509_999,
    activeLogins: 8_450,
  },
  {
    id: "RNG-104",
    serverId: "RITHMIC-CME-CHI-01",
    tenantId: "tenant-delta",
    tenantName: "Delta Institutional Futures",
    startLogin: 900_000,
    endLogin: 904_999,
    activeLogins: 2_310,
  },
];

export function BrokerShardingPage() {
  const { user } = usePlatform();
  const [blocks, setBlocks] = useState<LoginRangeBlock[]>(INITIAL_BLOCKS);
  const [keyAges, setKeyAges] = useState<Record<string, number>>(
    Object.fromEntries(SERVERS.map((s) => [s.id, s.managerKeyAgeDays])),
  );

  // Allocate new login range dialog
  const [allocOpen, setAllocOpen] = useState(false);
  const [newServerId, setNewServerId] = useState(SERVERS[0].id);
  const [newTenantName, setNewTenantName] = useState("Omega Prop Capital");
  const [newStart, setNewStart] = useState("150000");
  const [newEnd, setNewEnd] = useState("159999");

  const collision = useMemo(
    () =>
      detectLoginRangeCollision(blocks, {
        serverId: newServerId,
        startLogin: Number(newStart) || 0,
        endLogin: Number(newEnd) || 0,
      }),
    [blocks, newEnd, newServerId, newStart],
  );

  const exhaustionCount = useMemo(
    () => blocks.filter((b) => evaluateLoginRangeCapacity(b).exhaustionWarning).length,
    [blocks],
  );

  const handleAllocateBlock = () => {
    const startLogin = Number(newStart);
    const endLogin = Number(newEnd);
    if (!Number.isFinite(startLogin) || !Number.isFinite(endLogin) || endLogin <= startLogin) {
      toast({
        title: "Invalid login range",
        description: "End login must be strictly greater than start login.",
        variant: "destructive",
      });
      return;
    }
    if (collision) {
      toast({
        title: "Login Range Collision Blocked",
        description: `Overlaps existing block ${collision.id} (${collision.tenantName}: ${collision.startLogin}–${collision.endLogin}).`,
        variant: "destructive",
      });
      return;
    }
    const created: LoginRangeBlock = {
      id: `RNG-${Math.floor(200 + Math.random() * 799)}`,
      serverId: newServerId,
      tenantId: `tenant-${newTenantName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      tenantName: newTenantName.trim() || "New Tenant",
      startLogin,
      endLogin,
      activeLogins: 0,
    };
    setBlocks((prev) => [created, ...prev]);
    recordAudit({
      actor: user.name,
      action: "broker_sharding.allocate_range",
      target: created.id,
      severity: "info",
      detail: `Allocated ${created.startLogin}–${created.endLogin} on ${created.serverId} to ${created.tenantName}.`,
    });
    toast({
      title: `Range Block ${created.id} Allocated`,
      description: `Reserved ${(endLogin - startLogin + 1).toLocaleString()} non-overlapping logins on ${newServerId}.`,
    });
    setAllocOpen(false);
  };

  const handleExpandRange = (block: LoginRangeBlock) => {
    const candidateEnd = block.endLogin + 10_000;
    const hit = detectLoginRangeCollision(blocks, {
      id: block.id,
      serverId: block.serverId,
      startLogin: block.startLogin,
      endLogin: candidateEnd,
    });
    if (hit) {
      toast({
        title: "Adjacent Block Collision Detected",
        description: `Cannot expand ${block.id} in-place because ${hit.id} (${hit.tenantName}) occupies ${hit.startLogin}–${hit.endLogin}. Allocate a secondary shard block instead.`,
        variant: "destructive",
      });
      return;
    }
    setBlocks((prev) =>
      prev.map((b) => (b.id === block.id ? { ...b, endLogin: candidateEnd } : b)),
    );
    toast({
      title: `Expanded ${block.id} by +10,000 Logins`,
      description: `New range: ${block.startLogin.toLocaleString()}–${candidateEnd.toLocaleString()}.`,
    });
  };

  const handleRotateManagerKey = (serverId: string) => {
    setKeyAges((prev) => ({ ...prev, [serverId]: 0 }));
    emitLifecycle({
      entity: { kind: "compliance", id: serverId },
      name: "security.event",
      actor: "platform-admin",
      payload: { eventType: "manager-key-rotated", serverId, actorName: user.name },
      key: `keyrot:${serverId}:${Date.now()}`,
    });
    recordAudit({
      actor: user.name,
      action: "broker_sharding.rotate_manager_key",
      target: serverId,
      severity: "warning",
      detail: `Rotated Manager API key for ${serverId} with vault seal.`,
    });
    toast({
      title: `Manager API Key Rotated (${serverId})`,
      description: "New encrypted credential synced to Vault and active bridge workers.",
    });
  };

  return (
    <Page>
      <PageHeader
        title="Broker Server Licensing & Login-Range Sharding"
        description="Allocate collision-free MT5/cTrader/TradeLocker/Rithmic login blocks across multi-tenant servers, monitor 80% exhaustion thresholds, and rotate Manager API keys."
        actions={
          <Button size="sm" onClick={() => setAllocOpen(true)}>
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Allocate Login Range Block
          </Button>
        }
      />
      <PageContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Managed Broker Clusters"
            value={String(SERVERS.length)}
            deltaLabel="MT5 · cTrader · TradeLocker · Rithmic"
            icon={Server}
          />
          <MetricCard
            label="Active Sharded Blocks"
            value={String(blocks.length)}
            deltaLabel="Zero overlapping login collisions"
            tone="positive"
            icon={ShieldCheck}
          />
          <MetricCard
            label="≥80% Exhaustion Alerts"
            value={String(exhaustionCount)}
            deltaLabel="Requires expansion or shard migration"
            tone={exhaustionCount > 0 ? "warning" : "positive"}
            icon={AlertTriangle}
          />
          <MetricCard
            label="Manager API Vault Health"
            value="100% Synced"
            deltaLabel="Auto-rotate policy: 90 days"
            icon={KeyRound}
          />
        </div>

        {/* Login Range Blocks Table */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tenant Login-Range Allocation Registry</CardTitle>
            <CardDescription>
              Every tenant receives isolated non-overlapping broker login ranges to prevent cross-firm ticket collisions.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Block / Server</th>
                    <th className="px-4 py-2.5">Tenant</th>
                    <th className="px-4 py-2.5">Login Range</th>
                    <th className="px-4 py-2.5">Capacity Utilization</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {blocks.map((block) => {
                    const cap = evaluateLoginRangeCapacity(block);
                    return (
                      <tr
                        key={block.id}
                        className={cap.exhaustionWarning ? "bg-amber-500/[0.06]" : "hover:bg-muted/20"}
                      >
                        <td className="px-4 py-3">
                          <div className="font-mono font-semibold text-foreground">{block.id}</div>
                          <div className="font-mono text-[10.5px] text-muted-foreground">
                            {block.serverId}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-medium text-foreground">{block.tenantName}</td>
                        <td className="px-4 py-3 font-mono tabular-nums">
                          {block.startLogin.toLocaleString()} – {block.endLogin.toLocaleString()}
                          <div className="text-[10px] text-muted-foreground">
                            {cap.totalSlots.toLocaleString()} slots
                          </div>
                        </td>
                        <td className="px-4 py-3 w-56">
                          <div className="flex items-center justify-between text-[11px] mb-1">
                            <span className="font-mono tabular-nums">
                              {block.activeLogins.toLocaleString()} active
                            </span>
                            <Badge
                              variant={cap.exhaustionWarning ? "destructive" : "outline"}
                              className="font-mono text-[10px]"
                            >
                              {cap.utilizationPct}%
                            </Badge>
                          </div>
                          <Progress value={Math.min(100, cap.utilizationPct)} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            onClick={() => handleExpandRange(block)}
                          >
                            Expand +10K
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Manager API Key Rotation Vault */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="h-4 w-4 text-primary" />
              Server License Caps &amp; Manager API Key Rotation
            </CardTitle>
            <CardDescription>
              Zero-downtime Manager API key rotation across platform broker clusters.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {SERVERS.map((srv) => {
              const age = keyAges[srv.id] ?? srv.managerKeyAgeDays;
              return (
                <div
                  key={srv.id}
                  className="rounded-lg border border-border bg-muted/20 p-3.5 text-xs space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-foreground">{srv.id}</span>
                    <Badge variant="outline" className="text-[10px]">
                      {srv.engine}
                    </Badge>
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    License Cap: <strong className="font-mono text-foreground">{srv.licenseCap.toLocaleString()}</strong>
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Manager Key Age: <strong className="font-mono text-foreground">{age}d</strong>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 w-full text-[11px]"
                    onClick={() => handleRotateManagerKey(srv.id)}
                  >
                    <RefreshCw className="mr-1.5 h-3 w-3" />
                    Rotate Manager Key
                  </Button>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Allocate Login Range Dialog */}
        <Dialog open={allocOpen} onOpenChange={setAllocOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Allocate Non-Overlapping Login Range Block</DialogTitle>
              <DialogDescription>
                Real-time collision detector prevents overlapping broker login ranges on the same cluster.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <Label className="text-xs">Target Broker Cluster</Label>
                <Select value={newServerId} onValueChange={setNewServerId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SERVERS.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.id} ({s.engine})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="shard-tenant" className="text-xs">Tenant Name</Label>
                <Input
                  id="shard-tenant"
                  value={newTenantName}
                  onChange={(e) => setNewTenantName(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="shard-start" className="text-xs">Start Login</Label>
                  <Input
                    id="shard-start"
                    type="number"
                    value={newStart}
                    onChange={(e) => setNewStart(e.target.value)}
                    className="h-9 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="shard-end" className="text-xs">End Login</Label>
                  <Input
                    id="shard-end"
                    type="number"
                    value={newEnd}
                    onChange={(e) => setNewEnd(e.target.value)}
                    className="h-9 font-mono text-xs"
                  />
                </div>
              </div>
              {collision ? (
                <div className="rounded-md border border-destructive/50 bg-destructive/10 p-2.5 text-[11px] text-destructive">
                  Collision detected with <strong>{collision.id}</strong> ({collision.tenantName}:{" "}
                  {collision.startLogin}–{collision.endLogin}).
                </div>
              ) : (
                <div className="rounded-md border border-emerald-500/35 bg-emerald-500/5 p-2.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                  Range verified collision-free on {newServerId}.
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setAllocOpen(false)}>
                Cancel
              </Button>
              <Button disabled={Boolean(collision)} onClick={handleAllocateBlock}>
                Reserve Range Block
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}
