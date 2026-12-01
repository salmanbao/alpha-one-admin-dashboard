"use client";

import { useMemo, useState } from "react";
import { z } from "zod";
import { usePlatform } from "@/lib/platform/platform-context";
import { buildIpRecords, type IpRecord } from "@/lib/ip-records";
import { loadDemoState, saveDemoState } from "@/lib/platform/demo-persistence";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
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
import { toast } from "@/hooks/use-toast";
import {
  ShieldAlert,
  ShieldCheck,
  Server,
  Globe,
  Ban,
  CheckCircle2,
  Download,
  Network,
  Eye,
} from "lucide-react";

type Verdict = "flagged" | "blocked" | "allowlisted";

const blockStateSchema = z.object({
  verdicts: z.record(
    z.string(),
    z.object({
      verdict: z.enum(["blocked", "allowlisted"]),
      reason: z.string(),
      updatedAt: z.string(),
      actor: z.string(),
    }),
  ),
});

type BlockStore = z.infer<typeof blockStateSchema>;
const SLOT = "vpn-proxy-blocks";

function hashStr(s: string): number {
  let h = 13;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

const ASN_POOL = [
  { asn: "AS14061", org: "DigitalOcean, LLC", vector: "Datacenter VPS" },
  { asn: "AS16509", org: "Amazon AWS EC2", vector: "Cloud Hosting" },
  { asn: "AS39351", org: "31173 Services / Mullvad", vector: "Commercial VPN" },
  { asn: "AS24940", org: "Hetzner Online GmbH", vector: "Datacenter VPS" },
  { asn: "AS9009", org: "M247 Europe SRL", vector: "VPN / Anonymizer" },
];

export interface VpnDetectionRow extends IpRecord {
  asn: string;
  org: string;
  vector: string;
  riskScore: number;
  rttMs: number;
  sharedAccountsCount: number;
  verdict: Verdict;
  verdictReason?: string;
}

export function VpnProxyDetectionPage() {
  const { runtime, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const operatorName = runtime.user?.name ?? "risk-operator";

  const [store, setStore] = useState<BlockStore>(() =>
    loadDemoState(SLOT, blockStateSchema, { verdicts: {} }),
  );
  const [search, setSearch] = useState("");
  const [vectorFilter, setVectorFilter] = useState<"all" | "high-risk" | "blocked" | "shared">("all");
  const [selectedIps, setSelectedIps] = useState<Set<string>>(new Set());
  const [inspectRow, setInspectRow] = useState<VpnDetectionRow | null>(null);
  const [blockTargets, setBlockTargets] = useState<VpnDetectionRow[]>([]);
  const [blockReason, setBlockReason] = useState("Violates prohibited VPN / shared VPS arbitrage policy");

  const rows = useMemo<VpnDetectionRow[]>(() => {
    const raw = buildIpRecords(tid);
    const ipCounts = new Map<string, number>();
    for (const r of raw) ipCounts.set(r.ipAddress, (ipCounts.get(r.ipAddress) ?? 0) + 1);

    return raw
      .map((r) => {
        const h = hashStr(`${r.id}-${r.ipAddress}`);
        const sharedCount = ipCounts.get(r.ipAddress) ?? 1;
        const flagged = r.isProxy === "yes" || r.isHosting === "yes" || sharedCount > 1;
        const asnMeta = flagged
          ? ASN_POOL[h % ASN_POOL.length]
          : { asn: "AS7922", org: "Residential Broadband ISP", vector: r.isMobile === "yes" ? "Mobile Carrier" : "Residential" };
        const riskScore = Math.min(
          99,
          (r.isProxy === "yes" ? 44 : 10) +
            (r.isHosting === "yes" ? 32 : 0) +
            (sharedCount > 1 ? 22 : 0) +
            (h % 14),
        );
        const persisted = store.verdicts[r.ipAddress];
        const verdict: Verdict = persisted?.verdict ?? "flagged";
        return {
          ...r,
          asn: asnMeta.asn,
          org: asnMeta.org,
          vector: asnMeta.vector,
          riskScore,
          rttMs: flagged ? 18 + (h % 95) : 9 + (h % 25),
          sharedAccountsCount: sharedCount,
          verdict,
          verdictReason: persisted?.reason,
        };
      })
      .filter((r) => r.isProxy === "yes" || r.isHosting === "yes" || r.sharedAccountsCount > 1 || r.riskScore >= 45)
      .sort((a, b) => b.riskScore - a.riskScore);
  }, [tid, store]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (vectorFilter === "high-risk" && r.riskScore < 75) return false;
      if (vectorFilter === "blocked" && r.verdict !== "blocked") return false;
      if (vectorFilter === "shared" && r.sharedAccountsCount < 2) return false;
      if (q && !`${r.ipAddress} ${r.traderName} ${r.accountLogin} ${r.org} ${r.country}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [rows, search, vectorFilter]);

  const applyVerdict = (targets: VpnDetectionRow[], verdict: "blocked" | "allowlisted", reason: string) => {
    const now = new Date().toISOString();
    const nextVerdicts = { ...store.verdicts };
    for (const row of targets) {
      nextVerdicts[row.ipAddress] = {
        verdict,
        reason: reason.trim() || `Operator ${verdict}`,
        updatedAt: now,
        actor: operatorName,
      };
    }
    const nextStore = { verdicts: nextVerdicts };
    setStore(nextStore);
    saveDemoState(SLOT, nextStore);

    recordAudit({
      action: verdict === "blocked" ? "Blocked VPN/Proxy IP endpoint" : "Allowlisted IP endpoint",
      entity: "risk-ip-surveillance",
      entityId: targets.length === 1 ? targets[0].ipAddress : `batch-${targets.length}`,
      summary: `${targets.length} IP(s) marked ${verdict} by ${operatorName}: ${reason}`,
      severity: verdict === "blocked" ? "warning" : "info",
    });
  };

  const handleConfirmBlock = () => {
    if (blockTargets.length === 0) return;
    applyVerdict(blockTargets, "blocked", blockReason);
    setSelectedIps((prev) => {
      const next = new Set(prev);
      blockTargets.forEach((t) => next.delete(t.ipAddress));
      return next;
    });
    toast({
      title: blockTargets.length === 1 ? `Blocked ${blockTargets[0].ipAddress}` : `Blocked ${blockTargets.length} IP endpoints`,
      description: "Sessions from flagged VPN/datacenter nodes will be rejected and flagged in audit logs.",
    });
    setBlockTargets([]);
  };

  const toggleSelect = (ip: string) => {
    setSelectedIps((prev) => {
      const next = new Set(prev);
      if (next.has(ip)) next.delete(ip);
      else next.add(ip);
      return next;
    });
  };

  const blockedCount = rows.filter((r) => r.verdict === "blocked").length;
  const criticalCount = rows.filter((r) => r.riskScore >= 75 && r.verdict !== "allowlisted").length;
  const sharedIpCount = rows.filter((r) => r.sharedAccountsCount > 1).length;

  const columns: Column<VpnDetectionRow>[] = [
    {
      key: "select",
      header: (
        <Checkbox
          aria-label="Select all flagged IPs"
          checked={filtered.length > 0 && selectedIps.size === filtered.length}
          onCheckedChange={() =>
            setSelectedIps((prev) =>
              prev.size === filtered.length ? new Set() : new Set(filtered.map((r) => r.ipAddress)),
            )
          }
        />
      ),
      cell: (r) => (
        <Checkbox
          aria-label={`Select ${r.ipAddress}`}
          checked={selectedIps.has(r.ipAddress)}
          onCheckedChange={() => toggleSelect(r.ipAddress)}
        />
      ),
    },
    {
      key: "ip",
      header: "IP & ASN",
      cell: (r) => (
        <div>
          <div className="font-mono text-xs font-semibold text-foreground">{r.ipAddress}</div>
          <div className="text-[11px] text-muted-foreground">{r.asn} · {r.org}</div>
        </div>
      ),
      sortValue: (r) => r.ipAddress,
    },
    {
      key: "account",
      header: "Account & Trader",
      cell: (r) => (
        <div>
          <button
            type="button"
            className="font-mono text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
            onClick={(e) => {
              e.stopPropagation();
              navigate("trader-detail", { id: r.traderId });
            }}
          >
            #{r.accountLogin}
          </button>
          <div className="text-[11px] text-muted-foreground">{r.traderName} · {r.city}, {r.country}</div>
        </div>
      ),
      sortValue: (r) => r.traderName,
    },
    {
      key: "vector",
      header: "Vector",
      cell: (r) => (
        <div className="flex flex-wrap items-center gap-1">
          <Badge variant="outline" className="text-[10px]">{r.vector}</Badge>
          {r.sharedAccountsCount > 1 && (
            <Badge variant="destructive" className="text-[10px]">
              {r.sharedAccountsCount}x shared
            </Badge>
          )}
        </div>
      ),
      sortValue: (r) => r.vector,
    },
    {
      key: "riskScore",
      header: "Risk Score",
      cell: (r) => (
        <StatusBadge tone={r.riskScore >= 80 ? "danger" : r.riskScore >= 60 ? "warning" : "info"}>
          {r.riskScore}/100
        </StatusBadge>
      ),
      sortValue: (r) => r.riskScore,
    },
    {
      key: "verdict",
      header: "Status",
      cell: (r) => (
        <StatusBadge
          tone={r.verdict === "blocked" ? "danger" : r.verdict === "allowlisted" ? "success" : "warning"}
          className="capitalize"
        >
          {r.verdict}
        </StatusBadge>
      ),
      sortValue: (r) => r.verdict,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (r) => (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setInspectRow(r)}>
            <Eye className="mr-1 h-3 w-3" /> Inspect
          </Button>
          {r.verdict !== "blocked" ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs text-rose-600 border-rose-200 hover:bg-rose-50 dark:hover:bg-rose-950/40"
              onClick={() => {
                setBlockTargets([r]);
                setBlockReason(`Flagged ${r.vector} (${r.asn}) with risk score ${r.riskScore}`);
              }}
            >
              <Ban className="mr-1 h-3 w-3" /> Block
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              onClick={() => {
                applyVerdict([r], "allowlisted", "Verified legitimate trader travel / static VPS exemption");
                toast({ title: "IP Allowlisted", description: `${r.ipAddress} exempted from VPN block.` });
              }}
            >
              <CheckCircle2 className="mr-1 h-3 w-3" /> Allow
            </Button>
          )}
        </div>
      ),
    },
  ];

  const selectedRows = filtered.filter((r) => selectedIps.has(r.ipAddress));

  return (
    <Page>
      <PageHeader
        title="VPN, Proxy & Datacenter Surveillance"
        description="Detect masked residential proxies, shared VPS endpoints, and multi-account IP collisions."
        icon={ShieldAlert}
        actions={
          <div className="flex items-center gap-2">
            {selectedRows.length > 0 && (
              <Button
                size="sm"
                variant="destructive"
                onClick={() => {
                  setBlockTargets(selectedRows);
                  setBlockReason(`Bulk block of ${selectedRows.length} flagged VPN/hosting IPs`);
                }}
              >
                <Ban className="mr-1 h-3.5 w-3.5" /> Block Selected ({selectedRows.length})
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => navigate("account-ip-addresses")}>
              <Network className="mr-1 h-3.5 w-3.5" /> Full IP Log
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                exportToCsv(
                  filtered,
                  [
                    { key: "ip", header: "IP Address", value: (r) => r.ipAddress },
                    { key: "asn", header: "ASN", value: (r) => r.asn },
                    { key: "org", header: "Provider", value: (r) => r.org },
                    { key: "account", header: "Account", value: (r) => r.accountLogin },
                    { key: "trader", header: "Trader", value: (r) => r.traderName },
                    { key: "vector", header: "Vector", value: (r) => r.vector },
                    { key: "riskScore", header: "Risk Score", value: (r) => r.riskScore },
                    { key: "verdict", header: "Status", value: (r) => r.verdict },
                  ],
                  `vpn-proxy-surveillance-${tid}.csv`,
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
          <MetricCard label="Flagged Endpoints" value={rows.length} icon={Globe} tone={rows.length > 0 ? "warning" : "default"} />
          <MetricCard label="High Risk (>=75)" value={criticalCount} icon={ShieldAlert} tone={criticalCount > 0 ? "negative" : "positive"} />
          <MetricCard label="Shared IP Collisions" value={sharedIpCount} icon={Server} tone={sharedIpCount > 0 ? "warning" : "default"} />
          <MetricCard label="Blocked Endpoints" value={blockedCount} icon={ShieldCheck} tone="info" />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `All Flagged (${rows.length})` },
                { id: "high-risk", label: `High Risk (${criticalCount})` },
                { id: "shared", label: `Shared IPs (${sharedIpCount})` },
                { id: "blocked", label: `Blocked (${blockedCount})` },
              ] as const
            ).map((tab) => (
              <Button
                key={tab.id}
                size="sm"
                variant={vectorFilter === tab.id ? "default" : "outline"}
                className="h-7 text-xs"
                onClick={() => setVectorFilter(tab.id)}
              >
                {tab.label}
              </Button>
            ))}
          </div>
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search IP, ASN, trader, country…"
            className="h-8 w-full sm:w-64 text-xs"
          />
        </div>

        <DataTable
          columns={columns}
          data={filtered}
          rowKey={(r) => r.id}
          onRowClick={(r) => setInspectRow(r)}
          emptyTitle="No flagged VPN/proxy endpoints"
          emptyDescription="Adjust filters or inspect the complete IP log."
        />

        {/* Telemetry inspection dialog */}
        <Dialog open={!!inspectRow} onOpenChange={(o) => !o && setInspectRow(null)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                <ShieldAlert className="h-4 w-4 text-amber-600" />
                Endpoint Telemetry: {inspectRow?.ipAddress}
              </DialogTitle>
              <DialogDescription>
                ASN fingerprint, geo-velocity delta, and multi-account overlap assessment.
              </DialogDescription>
            </DialogHeader>
            {inspectRow && (
              <div className="space-y-3 text-xs py-2">
                <div className="grid grid-cols-2 gap-2 rounded-md border p-3">
                  <div>
                    <span className="text-muted-foreground">ASN / Org</span>
                    <div className="font-semibold">{inspectRow.asn} — {inspectRow.org}</div>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Classification</span>
                    <div className="font-semibold">{inspectRow.vector}</div>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Location</span>
                    <div className="font-semibold">{inspectRow.city}, {inspectRow.country}</div>
                  </div>
                  <div>
                    <span className="text-muted-foreground">TCP SYN / WebSocket RTT</span>
                    <div className="font-mono font-semibold">{inspectRow.rttMs}ms</div>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Linked Account</span>
                    <div className="font-mono font-semibold">#{inspectRow.accountLogin} ({inspectRow.traderName})</div>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Overlap Count</span>
                    <div className="font-semibold">{inspectRow.sharedAccountsCount} account(s) on subnet</div>
                  </div>
                </div>
                {inspectRow.verdictReason && (
                  <div className="rounded-md bg-muted/50 p-2.5">
                    <span className="font-semibold">Recorded Decision:</span> {inspectRow.verdictReason}
                  </div>
                )}
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setInspectRow(null)}>Close</Button>
              {inspectRow && inspectRow.verdict !== "allowlisted" && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    applyVerdict([inspectRow], "allowlisted", "Verified legitimate trader connection");
                    setInspectRow(null);
                    toast({ title: "IP Allowlisted" });
                  }}
                >
                  Allowlist IP
                </Button>
              )}
              {inspectRow && inspectRow.verdict !== "blocked" && (
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => {
                    const target = inspectRow;
                    setInspectRow(null);
                    setBlockTargets([target]);
                    setBlockReason(`Blocked ${target.vector} (${target.asn})`);
                  }}
                >
                  Block Endpoint
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Block confirmation AlertDialog */}
        <AlertDialog open={blockTargets.length > 0} onOpenChange={(o) => !o && setBlockTargets([])}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Block {blockTargets.length === 1 ? blockTargets[0].ipAddress : `${blockTargets.length} Flagged Endpoints`}?
              </AlertDialogTitle>
              <AlertDialogDescription>
                Blocked IPs cannot authenticate trader terminals or submit withdrawal requests until allowlisted by a risk officer.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="py-2 space-y-1.5">
              <Label htmlFor="vpn-block-reason" className="text-xs">Audit Justification</Label>
              <Input
                id="vpn-block-reason"
                value={blockReason}
                onChange={(e) => setBlockReason(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => setBlockTargets([])}>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleConfirmBlock} className="bg-rose-600 hover:bg-rose-700 text-white">
                Confirm Block
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PageContent>
    </Page>
  );
}
