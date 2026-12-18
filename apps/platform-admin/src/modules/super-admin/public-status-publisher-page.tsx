"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  CalendarPlus,
  CheckCircle2,
  Download,
  FileText,
  Globe,
  Megaphone,
  Wrench,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import {
  effectiveSeverity,
  readIncidents,
  useIncidentCenter,
} from "@/lib/platform/incident-center-store";
import { toast } from "@/hooks/use-toast";
import {
  publishIncidentToStatusPage,
  publishRcaPostMortem,
  scheduleMaintenanceWindow,
  updatePublicStatusComponent,
  useEnterpriseFleet,
  type MaintenanceWindow,
  type PublicStatusComponent,
  type RcaPostMortem,
} from "@/lib/platform/enterprise-fleet-store";

function compTone(s: PublicStatusComponent["status"]) {
  if (s === "operational") return "success" as const;
  if (s === "degraded" || s === "maintenance") return "warning" as const;
  return "danger" as const;
}

export function PublicStatusPublisherPage() {
  const { user, navigate } = usePlatform();
  const incidentCenter = useIncidentCenter();
  const { statusComponents, maintenanceWindows, rcaReports } = useEnterpriseFleet();

  const [maintDialogOpen, setMaintDialogOpen] = useState(false);
  const [rcaDialogOpen, setRcaDialogOpen] = useState(false);

  const [maintTitle, setMaintTitle] = useState("");
  const [maintComp, setMaintComp] = useState("MT5 / TradeLocker Execution Bridges");
  const [maintStart, setMaintStart] = useState("2026-11-29T02:00:00Z");
  const [maintEnd, setMaintEnd] = useState("2026-11-29T03:00:00Z");
  const [maintImpact, setMaintImpact] = useState<MaintenanceWindow["impact"]>("brief_interruption");

  const [rcaIncidentId, setRcaIncidentId] = useState("INC-001");
  const [rcaTitle, setRcaTitle] = useState("");
  const [rcaRootCause, setRcaRootCause] = useState("");
  const [rcaImpact, setRcaImpact] = useState("");
  const [rcaActions, setRcaActions] = useState("");

  const openIncidents = useMemo(
    () =>
      readIncidents().filter(
        (inc) => effectiveSeverity(inc, incidentCenter.overrides) !== "resolved",
      ),
    [incidentCenter.overrides],
  );

  const operationalCount = statusComponents.filter((c) => c.status === "operational").length;
  const avgUptime = useMemo(() => {
    if (statusComponents.length === 0) return 100;
    const sum = statusComponents.reduce((s, c) => s + c.uptime30dPct, 0);
    return Math.round((sum / statusComponents.length) * 100) / 100;
  }, [statusComponents]);

  const handleScheduleMaint = () => {
    if (!maintTitle.trim()) {
      toast({
        title: "Missing maintenance title",
        description: "Specify the scheduled maintenance headline.",
        variant: "destructive",
      });
      return;
    }
    const created = scheduleMaintenanceWindow(
      {
        title: maintTitle.trim(),
        components: [maintComp],
        startsAtUtc: maintStart,
        endsAtUtc: maintEnd,
        timezoneNote: `UTC Window (${maintStart} → ${maintEnd})`,
        impact: maintImpact,
        publishedToStatusPage: true,
      },
      user.name,
    );
    toast({
      title: "Maintenance window published",
      description: `"${created.title}" is now visible on status.platform.com.`,
    });
    setMaintTitle("");
    setMaintDialogOpen(false);
  };

  const handlePublishRca = () => {
    if (!rcaTitle.trim() || !rcaRootCause.trim()) {
      toast({
        title: "Incomplete RCA fields",
        description: "Provide post-mortem title and root cause summary.",
        variant: "destructive",
      });
      return;
    }
    const created = publishRcaPostMortem(
      {
        incidentId: rcaIncidentId,
        title: rcaTitle.trim(),
        author: user.name,
        rootCause: rcaRootCause.trim(),
        customerImpact: rcaImpact.trim() || "Intermittent latency observed across affected tenants.",
        remediationItems: rcaActions
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean),
        status: "published",
      },
      user.name,
    );
    toast({
      title: `Post-mortem ${created.id} published`,
      description: "Downloadable customer RCA published to status.platform.com.",
    });
    setRcaTitle("");
    setRcaRootCause("");
    setRcaImpact("");
    setRcaActions("");
    setRcaDialogOpen(false);
  };

  const handleDownloadRca = (rca: RcaPostMortem) => {
    const text = [
      `POST-MORTEM REPORT: ${rca.id} (${rca.incidentId})`,
      `Title: ${rca.title}`,
      `Author: ${rca.author}`,
      `Published: ${rca.publishedAt}`,
      "",
      `ROOT CAUSE`,
      rca.rootCause,
      "",
      `CUSTOMER IMPACT`,
      rca.customerImpact,
      "",
      `REMEDIATION COMMITMENTS`,
      ...rca.remediationItems.map((item, idx) => `${idx + 1}. ${item}`),
    ].join("\n");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${rca.id}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast({
      title: `Downloaded ${rca.id}`,
      description: "Customer-ready RCA report saved locally.",
    });
  };

  return (
    <Page>
      <PageHeader
        title="Public Status Page, Maintenance & RCA Publisher"
        description="Control customer-facing status.platform.com component states, bridge internal incidents to public banners, schedule timezone-aware maintenance windows, and publish downloadable RCA post-mortems."
        icon={Globe}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => navigate("incident-center")}>
              Incident Control Center
            </Button>
            <Button variant="outline" size="sm" onClick={() => setMaintDialogOpen(true)}>
              <CalendarPlus className="mr-1.5 h-3.5 w-3.5" />
              Schedule Maintenance
            </Button>
            <Button size="sm" onClick={() => setRcaDialogOpen(true)}>
              <FileText className="mr-1.5 h-3.5 w-3.5" />
              Publish RCA
            </Button>
          </>
        }
      />

      <PageContent>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Operational Components"
            value={`${operationalCount} / ${statusComponents.length}`}
            deltaLabel="Live on status.platform.com"
            icon={CheckCircle2}
            tone={operationalCount === statusComponents.length ? "positive" : "warning"}
          />
          <MetricCard
            label="30-Day Fleet Uptime"
            value={`${avgUptime}%`}
            deltaLabel="Weighted across core surfaces"
            icon={Activity}
            tone="positive"
          />
          <MetricCard
            label="Scheduled Maintenance"
            value={maintenanceWindows.length}
            deltaLabel="Published upcoming windows"
            icon={Wrench}
          />
          <MetricCard
            label="Published RCAs"
            value={rcaReports.length}
            deltaLabel="Downloadable post-mortems"
            icon={FileText}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Public Status Component Matrix (status.platform.com)</CardTitle>
            <CardDescription>
              Change any public component state to immediately update tenant-facing status indicators and subscribe notifications.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Component</TableHead>
                  <TableHead>Group</TableHead>
                  <TableHead className="text-right">30d Uptime</TableHead>
                  <TableHead>Current Status</TableHead>
                  <TableHead className="text-right">Set Public State</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {statusComponents.map((comp) => (
                  <TableRow key={comp.id}>
                    <TableCell className="font-medium">
                      <div>{comp.name}</div>
                      {comp.linkedIncidentId ? (
                        <div className="font-mono text-xs text-muted-foreground">
                          Linked incident: {comp.linkedIncidentId}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{comp.group}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {comp.uptime30dPct.toFixed(2)}%
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={compTone(comp.status)}>
                        {comp.status.replace(/_/g, " ")}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-block w-44">
                        <Select
                          value={comp.status}
                          onValueChange={(val) => {
                            updatePublicStatusComponent(
                              comp.id,
                              val as PublicStatusComponent["status"],
                              user.name,
                            );
                            toast({
                              title: `Updated ${comp.name}`,
                              description: `Public status page now reports "${val.replace(/_/g, " ")}".`,
                            });
                          }}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="operational">Operational</SelectItem>
                            <SelectItem value="degraded">Degraded Performance</SelectItem>
                            <SelectItem value="partial_outage">Partial Outage</SelectItem>
                            <SelectItem value="major_outage">Major Outage</SelectItem>
                            <SelectItem value="maintenance">Maintenance</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Bridge Active Internal Incidents</CardTitle>
              <CardDescription>
                Push live open incidents from the Incident Control Center directly onto customer-facing status banners.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {openIncidents.map((inc) => (
                <div key={inc.id} className="flex items-start justify-between gap-3 rounded-lg border p-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold">{inc.id}</span>
                      <span className="text-sm font-medium">{inc.title}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{inc.currentImpact}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      publishIncidentToStatusPage(inc.id, inc.title, inc.currentImpact, user.name);
                      toast({
                        title: `Published ${inc.id} to status page`,
                        description: "Customer banner & webhook subscribers notified.",
                      });
                    }}
                  >
                    <Megaphone className="mr-1.5 h-3.5 w-3.5" />
                    Publish
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Scheduled Maintenance & RCA Library</CardTitle>
              <CardDescription>
                Published maintenance windows and customer-downloadable post-mortem RCA documents.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {maintenanceWindows.map((mw) => (
                <div key={mw.id} className="rounded-lg border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">{mw.title}</span>
                    <StatusBadge tone="info">{mw.impact.replace(/_/g, " ")}</StatusBadge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{mw.timezoneNote}</p>
                </div>
              ))}
              {rcaReports.map((rca) => (
                <div key={rca.id} className="flex items-start justify-between gap-3 rounded-lg border p-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold">{rca.id}</span>
                      <span className="text-sm font-medium">{rca.title}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{rca.rootCause}</p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => handleDownloadRca(rca)}>
                    <Download className="mr-1 h-3.5 w-3.5" />
                    RCA
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </PageContent>

      <Dialog open={maintDialogOpen} onOpenChange={setMaintDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Schedule Public Maintenance Window</DialogTitle>
            <DialogDescription>
              Notify prop firm operators and traders ahead of planned bridge or database upgrades.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="mw-title">Maintenance Headline</Label>
              <Input
                id="mw-title"
                placeholder="e.g. EU-Central Postgres Failover Drill"
                value={maintTitle}
                onChange={(e) => setMaintTitle(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Affected Component</Label>
                <Select value={maintComp} onValueChange={setMaintComp}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {statusComponents.map((c) => (
                      <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Expected Impact</Label>
                <Select value={maintImpact} onValueChange={(v) => setMaintImpact(v as MaintenanceWindow["impact"])}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="no_downtime">Zero Downtime</SelectItem>
                    <SelectItem value="brief_interruption">Brief Interruption</SelectItem>
                    <SelectItem value="read_only">Read-Only Portal</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="mw-start">Starts (UTC ISO)</Label>
                <Input id="mw-start" value={maintStart} onChange={(e) => setMaintStart(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="mw-end">Ends (UTC ISO)</Label>
                <Input id="mw-end" value={maintEnd} onChange={(e) => setMaintEnd(e.target.value)} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMaintDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleScheduleMaint}>Publish Window</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={rcaDialogOpen} onOpenChange={setRcaDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Publish Post-Mortem RCA</DialogTitle>
            <DialogDescription>
              Create a customer-facing Root Cause Analysis linked to an incident ID.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="rca-inc">Incident ID</Label>
                <Input id="rca-inc" value={rcaIncidentId} onChange={(e) => setRcaIncidentId(e.target.value)} />
              </div>
              <div className="col-span-2 space-y-1">
                <Label htmlFor="rca-title">RCA Title</Label>
                <Input
                  id="rca-title"
                  placeholder="e.g. MT5 Bridge Latency Post-Mortem"
                  value={rcaTitle}
                  onChange={(e) => setRcaTitle(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="rca-root">Root Cause</Label>
              <Textarea id="rca-root" rows={2} value={rcaRootCause} onChange={(e) => setRcaRootCause(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rca-imp">Customer Impact</Label>
              <Textarea id="rca-imp" rows={2} value={rcaImpact} onChange={(e) => setRcaImpact(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rca-rem">Remediation Actions (one per line)</Label>
              <Textarea id="rca-rem" rows={2} value={rcaActions} onChange={(e) => setRcaActions(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRcaDialogOpen(false)}>Cancel</Button>
            <Button onClick={handlePublishRca}>Publish Customer RCA</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
