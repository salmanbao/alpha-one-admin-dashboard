"use client";

/**
 * R10-B2 — Pre-Trade Restrictions Workbench (operator-facing).
 *
 * Interactive operator view over `pre-trade-restriction-store`:
 *   • CRUD modals for News Windows, Symbol Restrictions, and Holiday Calendar.
 *   • Trading Hours table & Leverage Tiers table.
 *   • Blocked Trades Enforcement Log (`getBlockedTrades()`).
 *   • Interactive Dry-Run Trade Validator calling `validateTrade()`.
 */

import { useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable } from "@/components/platform/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import {
  addHoliday,
  addNewsWindow,
  addSymbolRestriction,
  getBlockedTrades,
  getHolidayCalendar,
  getLeverageTiers,
  getNewsWindows,
  getPreTradeStats,
  getSymbolRestrictions,
  getTradingHours,
  recordBlockedTrade,
  removeHoliday,
  removeNewsWindow,
  removeSymbolRestriction,
  updateNewsWindow,
  updateSymbolRestriction,
  usePreTradeVersion,
  validateTrade,
  type ValidationResult,
} from "@/lib/pre-trade-restriction-store";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  CheckCircle2,
  FlaskConical,
  Plus,
  ShieldBan,
  Trash2,
  XCircle,
} from "lucide-react";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function PreTradeRestrictionsPage() {
  const { user } = usePlatform();
  const actor = user?.name ?? "Risk Officer";
  usePreTradeVersion();

  const newsWindows = getNewsWindows();
  const tradingHours = getTradingHours();
  const symbolRestrictions = getSymbolRestrictions();
  const leverageTiers = getLeverageTiers();
  const holidays = getHolidayCalendar();
  const blockedTrades = getBlockedTrades();
  const stats = getPreTradeStats();

  // News Window modal
  const [newsOpen, setNewsOpen] = useState(false);
  const [nwName, setNwName] = useState("");
  const [nwSymbol, setNwSymbol] = useState("XAUUSD");
  const [nwSeverity, setNwSeverity] = useState<"high" | "medium" | "low">("high");
  const [nwDurationMin, setNwDurationMin] = useState("10");

  // Symbol Restriction modal
  const [symOpen, setSymOpen] = useState(false);
  const [srName, setSrName] = useState("");
  const [srSymbols, setSrSymbols] = useState("EXOTICUSD, USDMXN");
  const [srAction, setSrAction] = useState<"deny" | "allow">("deny");
  const [srReason, setSrReason] = useState("High-spread exotic pair restricted on evaluation accounts");

  // Holiday modal
  const [holOpen, setHolOpen] = useState(false);
  const [holName, setHolName] = useState("");
  const [holDate, setHolDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [holRegion, setHolRegion] = useState("US / Global");

  // Dry-Run Trade Validator state
  const [dryAccountId, setDryAccountId] = useState("ACC-100K-402");
  const [drySymbol, setDrySymbol] = useState("XAUUSD");
  const [drySide, setDrySide] = useState<"buy" | "sell">("buy");
  const [dryVolume, setDryVolume] = useState("2.5");
  const [dryLeverage, setDryLeverage] = useState("100");
  const [dryPhase, setDryPhase] = useState("phase-1");
  const [dryResult, setDryResult] = useState<ValidationResult | null>(null);

  const handleAddNews = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nwName.trim()) return;
    const now = Date.now();
    const mins = Math.max(2, Number(nwDurationMin) || 10);
    addNewsWindow(
      {
        name: nwName.trim(),
        symbol: nwSymbol.trim().toUpperCase() || "*",
        startTime: new Date(now - 60_000).toISOString(),
        endTime: new Date(now + mins * 60_000).toISOString(),
        severity: nwSeverity,
        description: `Restricted ±${Math.round(mins / 2)}m news blackout window`,
        enabled: true,
      },
      actor,
    );
    setNwName("");
    setNewsOpen(false);
    toast({ title: "News blackout window added", description: `${nwName.trim()} is now active.` });
  };

  const handleAddSymbolRestriction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!srName.trim() || !srSymbols.trim()) return;
    addSymbolRestriction(
      {
        name: srName.trim(),
        symbols: srSymbols.trim().toUpperCase(),
        action: srAction,
        appliesToPrograms: [],
        reason: srReason.trim() || "Operator symbol policy",
        enabled: true,
      },
      actor,
    );
    setSrName("");
    setSymOpen(false);
    toast({ title: "Symbol restriction created", description: `${srSymbols.trim().toUpperCase()} (${srAction}).` });
  };

  const handleAddHoliday = (e: React.FormEvent) => {
    e.preventDefault();
    if (!holName.trim() || !holDate) return;
    addHoliday(
      {
        name: holName.trim(),
        date: holDate,
        description: "Market holiday trading halt",
        region: holRegion.trim() || "Global",
        enabled: true,
      },
      actor,
    );
    setHolName("");
    setHolOpen(false);
    toast({ title: "Holiday added", description: `${holName.trim()} (${holDate}) added to halt calendar.` });
  };

  const runDryValidation = (recordIfBlocked: boolean) => {
    const req = {
      accountId: dryAccountId.trim() || "ACC-DRY-RUN",
      symbol: drySymbol.trim().toUpperCase() || "EURUSD",
      side: drySide,
      volume: Number(dryVolume) || 1,
      leverage: Number(dryLeverage) || 100,
      phase: dryPhase,
    };
    const res = validateTrade(req);
    setDryResult(res);
    if (!res.allowed && recordIfBlocked) {
      recordBlockedTrade(req, res);
      toast({
        title: "Simulated trade blocked & logged",
        description: res.reason,
        variant: "destructive",
      });
    }
  };

  return (
    <Page>
      <PageHeader
        title="Pre-Trade Restrictions"
        description="Configure trade-time guardrails (news windows, symbol allow/deny, trading hours, leverage tiers, holidays) and test orders live against validateTrade()."
        icon={ShieldBan}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setNewsOpen(true)}>
              <Plus className="mr-1 h-3.5 w-3.5" /> News Window
            </Button>
            <Button size="sm" variant="outline" onClick={() => setSymOpen(true)}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Symbol Rule
            </Button>
            <Button size="sm" onClick={() => setHolOpen(true)}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Holiday
            </Button>
          </div>
        }
      />
      <PageContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard label="News Windows" value={stats.activeNewsWindows} />
          <MetricCard label="Symbol Rules" value={stats.activeSymbolRestrictions} />
          <MetricCard label="Leverage Tiers" value={stats.activeLeverageTiers} />
          <MetricCard label="Holidays" value={stats.holidays} />
          <MetricCard
            label="Blocked Trades"
            value={stats.totalBlockedTrades}
            tone={stats.totalBlockedTrades > 0 ? "warning" : "default"}
          />
        </div>

        {/* Interactive Dry-Run Trade Validator */}
        <section className="rounded-lg border bg-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                <FlaskConical className="h-4 w-4 text-primary" />
                Dry-Run Trade Validator (<code className="font-mono text-xs">validateTrade()</code>)
              </h2>
              <p className="text-xs text-muted-foreground">
                Test any simulated order against active news windows, symbol restrictions, trading hours, leverage caps, and market holidays.
              </p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => runDryValidation(false)}>
                Validate Order
              </Button>
              <Button size="sm" onClick={() => runDryValidation(true)}>
                Validate &amp; Log Enforcement
              </Button>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="space-y-1">
              <Label className="text-[11px]">Account ID</Label>
              <Input value={dryAccountId} onChange={(e) => setDryAccountId(e.target.value)} className="h-8 text-xs" />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Symbol</Label>
              <Input value={drySymbol} onChange={(e) => setDrySymbol(e.target.value.toUpperCase())} className="h-8 text-xs font-mono" />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Side</Label>
              <Select value={drySide} onValueChange={(v) => setDrySide(v as "buy" | "sell")}>
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="buy">BUY</SelectItem>
                  <SelectItem value="sell">SELL</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Volume (Lots)</Label>
              <Input type="number" step="0.1" value={dryVolume} onChange={(e) => setDryVolume(e.target.value)} className="h-8 text-xs" />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Leverage (1:X)</Label>
              <Input type="number" value={dryLeverage} onChange={(e) => setDryLeverage(e.target.value)} className="h-8 text-xs" />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Phase</Label>
              <Select value={dryPhase} onValueChange={setDryPhase}>
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="phase-1">Phase 1</SelectItem>
                  <SelectItem value="phase-2">Phase 2</SelectItem>
                  <SelectItem value="funded">Funded</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          {dryResult ? (
            <div
              className={`flex items-center gap-2 rounded-md border p-2.5 text-xs ${
                dryResult.allowed
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
                  : "border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-300"
              }`}
            >
              {dryResult.allowed ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <XCircle className="h-4 w-4 shrink-0" />
              )}
              <span>
                <strong>{dryResult.allowed ? "ALLOWED" : `BLOCKED (${dryResult.restrictionType})`}</strong>
                {dryResult.reason ? ` — ${dryResult.reason}` : " — Order passes all active pre-trade restriction gates."}
              </span>
            </div>
          ) : null}
        </section>

        {/* News Windows */}
        <section className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">News Windows</h2>
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setNewsOpen(true)}>
              <Plus className="mr-1 h-3 w-3" /> Add Window
            </Button>
          </div>
          <DataTable
            columns={[
              { key: "name", header: "Name", cell: (n) => <span className="font-medium">{n.name}</span> },
              { key: "symbol", header: "Symbol", cell: (n) => <Badge variant="outline" className="font-mono text-[10px]">{n.symbol}</Badge> },
              { key: "severity", header: "Severity", cell: (n) => <Badge variant={n.severity === "high" ? "destructive" : "secondary"} className="text-[10px] capitalize">{n.severity}</Badge> },
              {
                key: "enabled",
                header: "Active",
                cell: (n) => (
                  <Switch
                    checked={n.enabled}
                    onCheckedChange={(v) => updateNewsWindow(n.id, { enabled: v }, actor)}
                  />
                ),
              },
              {
                key: "actions",
                header: "",
                cell: (n) => (
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-rose-600" onClick={() => removeNewsWindow(n.id, actor)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                ),
              },
            ]}
            data={newsWindows}
            rowKey={(n) => n.id}
            pageSize={8}
          />
        </section>

        {/* Symbol Restrictions */}
        <section className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Symbol Restrictions</h2>
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setSymOpen(true)}>
              <Plus className="mr-1 h-3 w-3" /> Add Symbol Rule
            </Button>
          </div>
          <DataTable
            columns={[
              { key: "name", header: "Name", cell: (s) => <span className="font-medium">{s.name}</span> },
              { key: "action", header: "Action", cell: (s) => <Badge variant={s.action === "deny" ? "destructive" : "secondary"} className="text-[10px] uppercase">{s.action}</Badge> },
              { key: "symbols", header: "Symbols", cell: (s) => <span className="font-mono text-xs">{s.symbols}</span> },
              {
                key: "enabled",
                header: "Active",
                cell: (s) => (
                  <Switch
                    checked={s.enabled}
                    onCheckedChange={(v) => updateSymbolRestriction(s.id, { enabled: v }, actor)}
                  />
                ),
              },
              {
                key: "actions",
                header: "",
                cell: (s) => (
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-rose-600" onClick={() => removeSymbolRestriction(s.id, actor)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                ),
              },
            ]}
            data={symbolRestrictions}
            rowKey={(s) => s.id}
            pageSize={8}
          />
        </section>

        {/* Trading Hours & Leverage Tiers */}
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-lg border bg-card p-4">
            <h2 className="mb-3 text-sm font-semibold">Trading Hours</h2>
            <DataTable
              columns={[
                { key: "name", header: "Session", cell: (h) => <span className="font-medium">{h.name}</span> },
                { key: "days", header: "Days", cell: (h) => <span className="text-xs">{h.days.map((d) => DAY_NAMES[d] ?? d).join(", ")}</span> },
                { key: "window", header: "Window", cell: (h) => <span className="font-mono text-xs">{h.startTime}–{h.endTime} {h.timezone}</span> },
                { key: "enabled", header: "Active", cell: (h) => <Badge variant={h.enabled ? "secondary" : "outline"} className="text-[10px]">{h.enabled ? "Active" : "Off"}</Badge> },
              ]}
              data={tradingHours}
              rowKey={(h) => h.id}
              pageSize={6}
            />
          </section>

          <section className="rounded-lg border bg-card p-4">
            <h2 className="mb-3 text-sm font-semibold">Leverage Tiers</h2>
            <DataTable
              columns={[
                { key: "name", header: "Name", cell: (l) => <span className="font-medium">{l.name}</span> },
                { key: "maxLeverage", header: "Max Leverage", cell: (l) => <span className="font-mono text-xs">1:{l.maxLeverage}</span> },
                { key: "phases", header: "Phases", cell: (l) => <span className="text-xs">{l.appliesToPhases.join(", ")}</span> },
              ]}
              data={leverageTiers}
              rowKey={(l) => l.id}
              pageSize={6}
            />
          </section>
        </div>

        {/* Holiday Calendar */}
        <section className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Holiday Calendar</h2>
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setHolOpen(true)}>
              <Plus className="mr-1 h-3 w-3" /> Add Holiday
            </Button>
          </div>
          <DataTable
            columns={[
              { key: "name", header: "Holiday", cell: (h) => <span className="font-medium">{h.name}</span> },
              { key: "date", header: "Date", cell: (h) => <span className="font-mono text-xs">{h.date}</span> },
              { key: "region", header: "Region", cell: (h) => <span className="text-xs">{h.region}</span> },
              {
                key: "actions",
                header: "",
                cell: (h) => (
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-rose-600" onClick={() => removeHoliday(h.id, actor)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                ),
              },
            ]}
            data={holidays}
            rowKey={(h) => h.id}
            pageSize={8}
          />
        </section>

        {/* Blocked Trades Enforcement Log */}
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 text-sm font-semibold">Blocked Trades Enforcement Log ({blockedTrades.length})</h2>
          <DataTable
            columns={[
              { key: "time", header: "Time", cell: (b) => <span className="font-mono text-xs">{new Date(b.timestamp).toLocaleString()}</span> },
              { key: "account", header: "Account", cell: (b) => <span className="font-mono text-xs font-medium">{b.accountId}</span> },
              { key: "order", header: "Order", cell: (b) => <span className="font-mono text-xs uppercase">{b.side} {b.volume} {b.symbol}</span> },
              { key: "type", header: "Gate", cell: (b) => <Badge variant="destructive" className="text-[10px] uppercase">{b.restrictionType}</Badge> },
              { key: "reason", header: "Reason", cell: (b) => <span className="text-xs text-muted-foreground">{b.reason}</span> },
            ]}
            data={blockedTrades}
            rowKey={(b) => b.id}
            pageSize={8}
            emptyTitle="No blocked trades recorded yet"
            emptyDescription="Use the Dry-Run Trade Validator above with 'Validate & Log Enforcement' to test live enforcement."
          />
        </section>
      </PageContent>

      {/* News Window Modal */}
      <Dialog open={newsOpen} onOpenChange={setNewsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add News Blackout Window</DialogTitle>
            <DialogDescription>Block new order execution during high-impact macro releases.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddNews} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Event Name</Label>
              <Input value={nwName} onChange={(e) => setNwName(e.target.value)} placeholder="e.g. US CPI Flash Release" required />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Symbol / *</Label>
                <Input value={nwSymbol} onChange={(e) => setNwSymbol(e.target.value)} className="font-mono" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Severity</Label>
                <Select value={nwSeverity} onValueChange={(v) => setNwSeverity(v as "high" | "medium" | "low")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="low">Low</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Duration (min)</Label>
                <Input type="number" min={2} value={nwDurationMin} onChange={(e) => setNwDurationMin(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNewsOpen(false)}>Cancel</Button>
              <Button type="submit">Add Window</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Symbol Restriction Modal */}
      <Dialog open={symOpen} onOpenChange={setSymOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Symbol Restriction</DialogTitle>
            <DialogDescription>Allow or deny trading on specific instruments.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddSymbolRestriction} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Rule Name</Label>
              <Input value={srName} onChange={(e) => setSrName(e.target.value)} placeholder="e.g. Block Low-Liquidity Exotics" required />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Symbols (comma-separated)</Label>
                <Input value={srSymbols} onChange={(e) => setSrSymbols(e.target.value)} className="font-mono" required />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Action</Label>
                <Select value={srAction} onValueChange={(v) => setSrAction(v as "deny" | "allow")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="deny">Deny</SelectItem>
                    <SelectItem value="allow">Allow Only</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Reason</Label>
              <Input value={srReason} onChange={(e) => setSrReason(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSymOpen(false)}>Cancel</Button>
              <Button type="submit">Create Rule</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Holiday Calendar Modal */}
      <Dialog open={holOpen} onOpenChange={setHolOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Market Holiday</DialogTitle>
            <DialogDescription>Halt order validation on exchange holidays.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddHoliday} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Holiday Name</Label>
              <Input value={holName} onChange={(e) => setHolName(e.target.value)} placeholder="e.g. Christmas Market Closure" required />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Date</Label>
                <Input type="date" value={holDate} onChange={(e) => setHolDate(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Region</Label>
                <Input value={holRegion} onChange={(e) => setHolRegion(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setHolOpen(false)}>Cancel</Button>
              <Button type="submit">Add Holiday</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
