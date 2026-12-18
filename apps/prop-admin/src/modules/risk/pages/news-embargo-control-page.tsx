"use client";

import { useEffect, useState } from "react";
import {
  CalendarClock,
  Globe2,
  Plus,
  ShieldAlert,
  Sliders,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import {
  addNewsEmbargo,
  readPlatformMarketCalendarBroadcasts,
  updateNewsEmbargo,
  useTraderDeskStore,
  type PlatformCalendarBroadcast,
} from "@/lib/platform/trader-desk-store";

export function NewsEmbargoControlPage() {
  const store = useTraderDeskStore();
  const [broadcasts, setBroadcasts] = useState<PlatformCalendarBroadcast[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);

  const [title, setTitle] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [scheduledUtc, setScheduledUtc] = useState("2026-12-22T13:30:00Z");
  const [windowMinutes, setWindowMinutes] = useState<"2" | "5">("2");
  const [enforcement, setEnforcement] = useState<"auto_deduct" | "hard_breach">("auto_deduct");
  const [reducedLeverage, setReducedLeverage] = useState("1:30");

  useEffect(() => {
    setBroadcasts(readPlatformMarketCalendarBroadcasts());
  }, []);

  const activeCount = store.newsEmbargoes.filter((e) => e.active).length;
  const leverageDropCount = store.newsEmbargoes.filter((e) => e.active && e.preNewsLeverageDrop).length;
  const hardBreachCount = store.newsEmbargoes.filter((e) => e.active && e.enforcement === "hard_breach").length;

  const handleAddEvent = () => {
    if (!title.trim()) {
      toast({
        title: "Event title required",
        description: "Enter an economic release title (e.g., US Core PCE).",
        variant: "destructive",
      });
      return;
    }
    addNewsEmbargo({
      title: title.trim(),
      currency,
      impact: "high",
      scheduledUtc,
      windowMinutes: windowMinutes === "5" ? 5 : 2,
      enforcement,
      affectedTiers: ["2-Step Funded", "Instant Funding"],
      preNewsLeverageDrop: true,
      reducedLeverage,
      active: true,
    });
    toast({
      title: "News Embargo Scheduled",
      description: `${title.trim()} (${currency}) armed with ±${windowMinutes}m ${enforcement.replace("_", " ")} window.`,
    });
    setTitle("");
    setDialogOpen(false);
  };

  return (
    <Page>
      <PageHeader
        title="News Embargo Calendar & Volatility Leverage Controller"
        description="Configure ±2m/±5m high-impact news blackouts per challenge tier, toggle auto-deduct vs. hard-breach enforcement, and schedule pre-news leverage drops."
        icon={CalendarClock}
        actions={
          <Button size="sm" onClick={() => setDialogOpen(true)} className="h-8 gap-1.5 text-xs">
            <Plus className="h-3.5 w-3.5" />
            Add Embargo Event
          </Button>
        }
      />
      <PageContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Active Red-Folder Embargoes"
            value={activeCount}
            deltaLabel={`${store.newsEmbargoes.length} scheduled events`}
            tone="warning"
            icon={CalendarClock}
          />
          <MetricCard
            label="Pre-News Leverage Drops"
            value={leverageDropCount}
            deltaLabel="Auto step-down 1:100 -> 1:30"
            tone="default"
            icon={Sliders}
          />
          <MetricCard
            label="Hard-Breach Windows"
            value={hardBreachCount}
            deltaLabel="Remainder set to Auto-Deduct"
            tone={hardBreachCount > 0 ? "warning" : "positive"}
            icon={ShieldAlert}
          />
          <MetricCard
            label="Platform Calendar Sync"
            value={broadcasts.length > 0 ? `${broadcasts.length} live` : "Synced"}
            deltaLabel="pfaas:shared:market-calendar"
            tone="positive"
            icon={Globe2}
          />
        </div>

        {broadcasts.length > 0 ? (
          <Card className="border-primary/30 bg-primary/5">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Globe2 className="h-4 w-4 text-primary" />
                Platform Super Admin Market Calendar Broadcasts ({broadcasts.length})
              </CardTitle>
              <CardDescription className="text-xs">
                Inherited global holidays and liquidity blackout schedules pushed from Platform Super Admin.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {broadcasts.map((b) => (
                <Badge key={b.id} variant="outline" className="bg-background font-mono text-[11px]">
                  {b.currency} · {b.title} ({b.scheduledUtc.slice(0, 10)})
                </Badge>
              ))}
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Red-Folder Economic Embargo Schedule</CardTitle>
            <CardDescription className="text-xs">
              Toggle window duration (±2m vs. ±5m), enforcement severity, and automatic pre-news leverage reduction per event.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Release &amp; UTC Time</th>
                    <th className="px-4 py-2.5">Blackout Window</th>
                    <th className="px-4 py-2.5">Enforcement Policy</th>
                    <th className="px-4 py-2.5">Pre-News Leverage Drop</th>
                    <th className="px-4 py-2.5 text-right">Armed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {store.newsEmbargoes.map((ev) => (
                    <tr key={ev.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="border-rose-500/40 font-mono text-[10px] text-rose-700 dark:text-rose-400">
                            {ev.currency}
                          </Badge>
                          <span className="font-semibold text-foreground">{ev.title}</span>
                        </div>
                        <div className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">
                          {ev.scheduledUtc} · Tiers: {ev.affectedTiers.join(", ")}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant={ev.windowMinutes === 2 ? "default" : "outline"}
                            className="h-7 px-2 font-mono text-[11px]"
                            onClick={() => updateNewsEmbargo(ev.id, { windowMinutes: 2 })}
                          >
                            ±2m
                          </Button>
                          <Button
                            size="sm"
                            variant={ev.windowMinutes === 5 ? "default" : "outline"}
                            className="h-7 px-2 font-mono text-[11px]"
                            onClick={() => updateNewsEmbargo(ev.id, { windowMinutes: 5 })}
                          >
                            ±5m
                          </Button>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Select
                          value={ev.enforcement}
                          onValueChange={(v) => {
                            updateNewsEmbargo(ev.id, {
                              enforcement: v as "auto_deduct" | "hard_breach",
                            });
                            toast({
                              title: `Enforcement Updated · ${ev.title}`,
                              description: `Set to ${v === "hard_breach" ? "Hard Breach" : "Auto-Deduct Profit"}.`,
                            });
                          }}
                        >
                          <SelectTrigger className="h-8 w-40 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="auto_deduct">Auto-Deduct Profit</SelectItem>
                            <SelectItem value="hard_breach">Hard Breach</SelectItem>
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Switch
                            checked={ev.preNewsLeverageDrop}
                            onCheckedChange={(checked) =>
                              updateNewsEmbargo(ev.id, { preNewsLeverageDrop: checked })
                            }
                          />
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {ev.preNewsLeverageDrop ? `1:100 -> ${ev.reducedLeverage}` : "Disabled"}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Switch
                          checked={ev.active}
                          onCheckedChange={(checked) => {
                            updateNewsEmbargo(ev.id, { active: checked });
                            toast({
                              title: checked ? "Embargo Armed" : "Embargo Disarmed",
                              description: `${ev.title} (${ev.currency})`,
                            });
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Schedule Red-Folder News Embargo</DialogTitle>
              <DialogDescription>
                Define blackout duration, enforcement mode, and pre-news leverage drop on broker groups.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <Label htmlFor="news-title" className="text-xs">Economic Release Title</Label>
                <Input
                  id="news-title"
                  placeholder="e.g., US Core PCE Price Index"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Currency</Label>
                  <Select value={currency} onValueChange={setCurrency}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="USD">USD</SelectItem>
                      <SelectItem value="EUR">EUR</SelectItem>
                      <SelectItem value="GBP">GBP</SelectItem>
                      <SelectItem value="JPY">JPY</SelectItem>
                      <SelectItem value="XAU">XAU / Gold</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="news-utc" className="text-xs">Release Timestamp (UTC)</Label>
                  <Input
                    id="news-utc"
                    value={scheduledUtc}
                    onChange={(e) => setScheduledUtc(e.target.value)}
                    className="h-9 font-mono text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Window</Label>
                  <Select value={windowMinutes} onValueChange={(v) => setWindowMinutes(v as "2" | "5")}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="2">±2 Minutes</SelectItem>
                      <SelectItem value="5">±5 Minutes</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Enforcement</Label>
                  <Select
                    value={enforcement}
                    onValueChange={(v) => setEnforcement(v as "auto_deduct" | "hard_breach")}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto_deduct">Auto-Deduct</SelectItem>
                      <SelectItem value="hard_breach">Hard Breach</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Pre-News Leverage</Label>
                  <Select value={reducedLeverage} onValueChange={setReducedLeverage}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1:20">1:20</SelectItem>
                      <SelectItem value="1:30">1:30</SelectItem>
                      <SelectItem value="1:50">1:50</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleAddEvent}>Schedule Embargo</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}
