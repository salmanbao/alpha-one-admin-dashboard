"use client";

import { useMemo, useState } from "react";
import {
  CalendarClock,
  CheckCircle2,
  OctagonAlert,
  Plus,
  Radio,
  ShieldOff,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePlatform } from "@/lib/platform/platform-context";
import { toast } from "@/hooks/use-toast";
import {
  addMarketScheduleEvent,
  broadcastMarketScheduleEvent,
  toggleEmergencySymbolHalt,
  useEnterpriseFleet,
  type MarketScheduleEvent,
} from "@/lib/platform/enterprise-fleet-store";

export function GlobalMarketCalendarPage() {
  const { user } = usePlatform();
  const { marketEvents, symbolHalts } = useEnterpriseFleet();

  const [eventDialogOpen, setEventDialogOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [venue, setVenue] = useState<MarketScheduleEvent["venue"]>("CME");
  const [category, setCategory] = useState<MarketScheduleEvent["category"]>("holiday");
  const [startsAt, setStartsAt] = useState("2026-12-24T18:00:00Z");
  const [endsAt, setEndsAt] = useState("2026-12-26T00:00:00Z");
  const [symbolsText, setSymbolsText] = useState("ES, NQ, GC, XAUUSD");
  const [embargoMins, setEmbargoMins] = useState("15");

  const stats = useMemo(() => {
    const broadcasted = marketEvents.filter((e) => e.broadcasted).length;
    const activeHalts = symbolHalts.filter((h) => h.halted).length;
    const embargoes = marketEvents.filter((e) => e.category === "news_embargo").length;
    return { broadcasted, activeHalts, embargoes };
  }, [marketEvents, symbolHalts]);

  const handleAddEvent = () => {
    if (!title.trim()) {
      toast({
        title: "Missing event title",
        description: "Enter a holiday, early close, DST rollover, or news embargo title.",
        variant: "destructive",
      });
      return;
    }
    const symbols = symbolsText
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const created = addMarketScheduleEvent(
      {
        title: title.trim(),
        venue,
        category,
        startsAt,
        endsAt,
        affectedSymbols: symbols.length > 0 ? symbols : ["ALL"],
        embargoMinutesBefore: Number(embargoMins) || 0,
        embargoMinutesAfter: Number(embargoMins) || 0,
      },
      user.name,
    );
    toast({
      title: "Market schedule event broadcasted",
      description: `"${created.title}" published atomically to all Prop Admin and Trader economic calendars.`,
    });
    setTitle("");
    setEventDialogOpen(false);
  };

  return (
    <Page>
      <PageHeader
        title="Global Market Hours, Holiday & Symbol-Halt Broadcaster"
        description="Authoritative fleet calendar for CME/FX/Indices/Crypto holidays, early closes, DST rollovers, news embargo windows, and 1-click emergency symbol halts synced across Prop Admin and Trader portals."
        icon={CalendarClock}
        actions={
          <Button size="sm" onClick={() => setEventDialogOpen(true)}>
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Publish Schedule Event
          </Button>
        }
      />

      <PageContent>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Scheduled Market Events"
            value={marketEvents.length}
            deltaLabel={`${stats.broadcasted} synced fleet-wide`}
            icon={CalendarClock}
          />
          <MetricCard
            label="Active Symbol Halts"
            value={stats.activeHalts}
            deltaLabel="Real-time order-routing blocks"
            icon={OctagonAlert}
            tone={stats.activeHalts > 0 ? "negative" : "positive"}
          />
          <MetricCard
            label="News Embargo Windows"
            value={stats.embargoes}
            deltaLabel="Pre/post catalyst blackout rules"
            icon={Radio}
            tone="warning"
          />
          <MetricCard
            label="Cross-App Calendar Sync"
            value="Atomic"
            deltaLabel="Prop Admin + Trader Portal live"
            icon={CheckCircle2}
            tone="positive"
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Emergency Symbol Halt Kill-Switches</CardTitle>
            <CardDescription>
              Halting a symbol broadcasts an immediate global banner and blocks new orders across every tenant in scope during liquidity blackouts or geopolitical shocks.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Symbol</TableHead>
                  <TableHead>Scope</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Operational Reason</TableHead>
                  <TableHead>Updated By</TableHead>
                  <TableHead className="text-right">Emergency Control</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {symbolHalts.map((halt) => (
                  <TableRow key={halt.id}>
                    <TableCell className="font-mono font-semibold">{halt.symbol}</TableCell>
                    <TableCell className="text-xs uppercase text-muted-foreground">
                      {halt.scope.replace(/_/g, " ")}
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={halt.halted ? "danger" : "success"}>
                        {halt.halted ? "HALTED" : "TRADING"}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{halt.reason}</TableCell>
                    <TableCell className="text-xs">{halt.updatedBy}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant={halt.halted ? "outline" : "destructive"}
                        onClick={() => {
                          toggleEmergencySymbolHalt(
                            halt.id,
                            halt.halted
                              ? "Liquidity restored — trading resumed by Platform Ops"
                              : "Emergency halt engaged from Global Market Calendar",
                            user.name,
                          );
                          toast({
                            title: halt.halted ? `Resumed ${halt.symbol}` : `HALTED ${halt.symbol} fleet-wide`,
                            description: halt.halted
                              ? "Global halt banner cleared and execution resumed."
                              : "Atomic halt pushed to Prop Admin and Trader portals.",
                          });
                        }}
                      >
                        <ShieldOff className="mr-1.5 h-3.5 w-3.5" />
                        {halt.halted ? "Resume Trading" : "Halt Symbol"}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Authoritative Holidays, Early Closes & News Embargoes</CardTitle>
            <CardDescription>
              Eliminates per-tenant misconfiguration on CME early closes, DST server clock rollovers, and high-impact CPI/NFP news windows.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Event & Venue</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>UTC Window</TableHead>
                  <TableHead>Affected Symbols</TableHead>
                  <TableHead>Broadcast Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {marketEvents.map((ev) => (
                  <TableRow key={ev.id}>
                    <TableCell>
                      <div className="font-medium">{ev.title}</div>
                      <div className="text-xs text-muted-foreground">{ev.venue}</div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={ev.category === "news_embargo" ? "warning" : "info"}>
                        {ev.category.replace(/_/g, " ")}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="font-mono text-xs tabular-nums">
                      <div>{ev.startsAt.replace("T", " ").replace("Z", " UTC")}</div>
                      <div className="text-muted-foreground">
                        Embargo ±{ev.embargoMinutesBefore}m
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{ev.affectedSymbols.join(", ")}</TableCell>
                    <TableCell>
                      <StatusBadge tone={ev.broadcasted ? "success" : "muted"}>
                        {ev.broadcasted ? "Synced Fleet-Wide" : "Draft / Pending"}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant={ev.broadcasted ? "outline" : "default"}
                        onClick={() => {
                          broadcastMarketScheduleEvent(ev.id, user.name);
                          toast({
                            title: "Broadcast pushed to all apps",
                            description: `"${ev.title}" synced to Prop Admin & Trader economic calendars.`,
                          });
                        }}
                      >
                        <Radio className="mr-1.5 h-3.5 w-3.5" />
                        {ev.broadcasted ? "Re-Broadcast" : "Broadcast Now"}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </PageContent>

      <Dialog open={eventDialogOpen} onOpenChange={setEventDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Publish Global Market Schedule Event</DialogTitle>
            <DialogDescription>
              Broadcast an exchange holiday, early close, DST shift, or macro news blackout window to all tenants.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="mc-title">Event Title</Label>
              <Input
                id="mc-title"
                placeholder="e.g. Christmas Eve CME Early Close"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Exchange / Venue</Label>
                <Select value={venue} onValueChange={(v) => setVenue(v as MarketScheduleEvent["venue"])}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CME">CME (Futures)</SelectItem>
                    <SelectItem value="FX / London-NY">FX / London-NY (CFD)</SelectItem>
                    <SelectItem value="US Indices">US Indices</SelectItem>
                    <SelectItem value="US Equities / Options">US Equities / Options</SelectItem>
                    <SelectItem value="Energy / Commodities">Energy / Commodities</SelectItem>
                    <SelectItem value="Crypto">Crypto (24/7)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Category</Label>
                <Select value={category} onValueChange={(v) => setCategory(v as MarketScheduleEvent["category"])}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="holiday">Market Holiday</SelectItem>
                    <SelectItem value="early_close">Early Close</SelectItem>
                    <SelectItem value="dst_rollover">DST Rollover</SelectItem>
                    <SelectItem value="news_embargo">News Embargo</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="mc-start">Starts At (UTC ISO)</Label>
                <Input id="mc-start" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="mc-end">Ends At (UTC ISO)</Label>
                <Input id="mc-end" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2 space-y-1">
                <Label htmlFor="mc-syms">Affected Symbols (comma-separated)</Label>
                <Input id="mc-syms" value={symbolsText} onChange={(e) => setSymbolsText(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="mc-embargo">Embargo (±min)</Label>
                <Input id="mc-embargo" type="number" value={embargoMins} onChange={(e) => setEmbargoMins(e.target.value)} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEventDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleAddEvent}>Publish & Broadcast</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
