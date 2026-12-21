"use client";

/**
 * Churn Prevention Page — Proactive churn rules & at-risk interventions (M13 Automation).
 *
 * Stitch screen: (new)
 * Tier 3 — At-risk account detection, intervention rules, saved-revenue tracking.
 */

import { useState, useMemo, useEffect } from "react";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  triggerTextFileDownload,
} from "@pfaas/ui";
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  TrendingDown,
  Users,
  HeartHandshake,
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  Send,
  Pause,
  Play,
  Gift,
  Pencil,
  Trash2,
  ExternalLink,
  Search,
} from "lucide-react";
import { useTenants } from "@/lib/platform/tenant-store";
import { tenantForecast, type TenantForecast } from "@/lib/platform/tenant-health";
import { computeChurnSummary } from "@/lib/platform/dashboard-flow-helpers";
import { readPlans } from "@/lib/platform/plan-catalog-store";
import {
  createChurnRule,
  updateChurnRule,
  deleteChurnRule,
  listChurnRules,
  toggleChurnRule,
  useChurnRulesVersion,
  type ChurnRule,
} from "@/lib/platform/churn-rules-store";
import type { TenantContext } from "@/lib/platform/types";

const stageTones: Record<string, "success" | "warning" | "info" | "danger"> = {
  "at-risk": "danger",
  "intervention-sent": "warning",
  monitoring: "info",
  recovered: "success",
};

const riskColor = (score: number) => (score >= 80 ? "#b83230" : score >= 60 ? "#705c30" : "#4a7c59");

const CHURN_INTERVENED_KEY = "pfaas:platform-admin:churn-intervened";

/** Map every live tenant to an at-risk view row using tenantForecast (live signals — replaces the hardcoded demoAtRisk array). */
function toAtRiskRow(tenant: TenantContext, forecast: TenantForecast) {
  const signals: string[] = [];
  if (tenant.status !== "active") signals.push(`Status: ${tenant.status}`);
  if (tenant.enabledModules.length < 5) signals.push(`Only ${tenant.enabledModules.length} module${tenant.enabledModules.length === 1 ? "" : "s"} enabled`);
  if (forecast.nearLimit) signals.push(`At ${forecast.peakUtilization}% of ${tenant.plan} ceiling`);
  if (forecast.underutilized) signals.push("Consumption flat across every metric");
  if (signals.length === 0) signals.push("No live churn signals");
  return {
    id: `t-${tenant.id}`,
    name: tenant.name,
    tenant: tenant.name,
    tenantId: tenant.id,
    mrr: getPlanPrice(tenant.plan),
    riskScore: forecast.churnScore,
    signals,
    lastActive: tenant.liveAt ?? tenant.createdAt,
    stage: forecast.churnRisk === "high" ? "at-risk" : forecast.churnRisk === "medium" ? "monitoring" : "recovered",
    savedValue: 0,
  };
}

/** Get the base plan price for a tenant (shared with BillingTab pattern). */
function getPlanPrice(plan: TenantContext["plan"]): number {
  return readPlans().find((p) => p.id === plan)?.priceMonthly ?? 0;
}

export function ChurnPreventionPage() {
  const { navigate, user } = usePlatform();
  const allTenants = useTenants();
  const tenants = useMemo(() => allTenants.filter((t) => t.id !== "platform"), [allTenants]);
  const forecasts = useMemo(() => tenants.map((t) => ({ tenant: t, forecast: tenantForecast(t) })), [tenants]);

  const [stageFilter, setStageFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [intervenedIds, setIntervenedIds] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CHURN_INTERVENED_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setIntervenedIds(parsed);
      }
    } catch {
      /* ignore malformed storage */
    }
  }, []);

  useChurnRulesVersion();
  const rules = listChurnRules();

  const filtered = useMemo(() => {
    return forecasts.map(({ tenant, forecast }) => {
      const row = toAtRiskRow(tenant, forecast);
      const effectiveStage =
        intervenedIds.includes(row.tenantId) && row.stage !== "recovered"
          ? "intervention-sent"
          : row.stage;
      return {
        ...row,
        stage: effectiveStage,
        savedValue: effectiveStage === "intervention-sent" ? row.mrr : 0,
      };
    });
  }, [forecasts, intervenedIds]);

  const stats = useMemo(
    () =>
      computeChurnSummary(
        filtered,
        intervenedIds,
        rules.filter((r) => r.status === "active").length,
      ),
    [filtered, intervenedIds, rules],
  );

  const stageFiltered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return filtered.filter((u) => {
      if (stageFilter !== "all" && u.stage !== stageFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.signals.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [filtered, stageFilter, searchQuery]);

  const [interventionDialogOpen, setInterventionDialogOpen] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState<{ name: string; tenantId: string; mrr: number } | null>(null);
  const [inspectedRow, setInspectedRow] = useState<ReturnType<typeof toAtRiskRow> | null>(null);
  const [outreachChannel, setOutreachChannel] = useState<"email" | "slack" | "call">("email");
  const [interventionNote, setInterventionNote] = useState("");
  const [offerDialogOpen, setOfferDialogOpen] = useState(false);
  const [offerDiscountPct, setOfferDiscountPct] = useState("10");
  const [offerDurationMonths, setOfferDurationMonths] = useState("3");
  const [offerReason, setOfferReason] = useState("Proactive retention credit for at-risk prop firm");
  const [newRuleOpen, setNewRuleOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<ChurnRule | null>(null);
  const [deletingRule, setDeletingRule] = useState<ChurnRule | null>(null);
  const [ruleName, setRuleName] = useState("");
  const [ruleTrigger, setRuleTrigger] = useState("");
  const [ruleAction, setRuleAction] = useState("");
  const [reportOpen, setReportOpen] = useState(false);

  const recordIntervention = (account: string, tenantId: string, action: string, note: string) => {
    recordAudit({
      actor: user.name,
      action: "console.churn_intervention",
      target: account,
      tenantId,
      severity: "info",
      detail: `${action}: ${note}`,
    });
    setIntervenedIds((prev) => {
      const next = prev.includes(tenantId) ? prev : [...prev, tenantId];
      try {
        localStorage.setItem(CHURN_INTERVENED_KEY, JSON.stringify(next));
      } catch {
        /* ignore storage quota */
      }
      return next;
    });
    toast({ title: "Intervention recorded", description: `${action} for ${account} — audit row written.` });
  };

  const handleToggleRule = (id: string) => {
    const rule = toggleChurnRule(id, user.name);
    if (!rule) return;
    toast({
      title: rule.status === "active" ? "Rule resumed" : "Rule paused",
      description: `${rule.name} is now ${rule.status}.`,
    });
  };

  const handleSubmitOutreach = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount || interventionNote.trim().length < 5) return;
    recordIntervention(
      selectedAccount.name,
      selectedAccount.tenantId,
      `Outreach (${outreachChannel})`,
      interventionNote.trim(),
    );
    setInterventionNote("");
    setInterventionDialogOpen(false);
  };

  const handleSubmitOffer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount) return;
    recordIntervention(
      selectedAccount.name,
      selectedAccount.tenantId,
      `Retention offer (${offerDiscountPct}% × ${offerDurationMonths}mo)`,
      offerReason.trim() || "Retention credit applied",
    );
    setOfferDialogOpen(false);
  };

  const handleSubmitNewRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim() || !ruleTrigger.trim() || !ruleAction.trim()) return;
    const created = createChurnRule(
      { name: ruleName, trigger: ruleTrigger, action: ruleAction },
      user.name,
    );
    toast({ title: "Intervention rule created", description: `"${created.name}" is now active.` });
    setRuleName("");
    setRuleTrigger("");
    setRuleAction("");
    setNewRuleOpen(false);
  };

  const handleDownloadRetentionCsv = () => {
    const rows = [
      ["Tenant", "MRR (USD)", "Risk Score", "Stage", "Signals"],
      ...filtered.map((u) => [
        u.name,
        String(u.mrr),
        String(u.riskScore),
        intervenedIds.includes(u.tenantId) ? "intervention-sent" : u.stage,
        u.signals.join("; "),
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    triggerTextFileDownload(
      `retention-report-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
      "text/csv;charset=utf-8",
    );
    recordAudit({
      actor: user.name,
      action: "churn.retention_report",
      target: "retention",
      severity: "info",
      detail: `Exported retention report CSV across ${filtered.length} tenants`,
    });
    toast({ title: "Retention report downloaded", description: "CSV report exported and audited." });
    setReportOpen(false);
  };

  return (
    <Page>
      <PageHeader
        title="Churn Prevention"
        description="At-risk account detection, intervention rules, and saved revenue."
        icon={TrendingDown}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setReportOpen(true)}>
              <DollarSign className="me-1 h-4 w-4" /> Retention Report
            </Button>
            <Button size="sm" onClick={() => setNewRuleOpen(true)}>
              <Play className="me-1 h-4 w-4" /> New Rule
            </Button>
          </>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={false}
          error={undefined}
          onRetry={() => {}}
          hasData={true}
          loadingLabel="Loading churn data…"
        >
          {/* Stats */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard label="At-Risk Accounts" value={stats.atRiskCount} icon={AlertTriangle} tone="negative" />
            <MetricCard label="MRR at Risk" value={formatCurrency(stats.mrrAtRisk)} icon={TrendingDown} tone="warning" />
            <MetricCard label="Revenue Saved (30d)" value={formatCurrency(stats.savedRevenue)} icon={HeartHandshake} tone="positive" />
            <MetricCard label="Active Rules" value={stats.activeRules} icon={CheckCircle2} />
          </div>

          {/* Search & Stage filter */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-muted-foreground me-1">Stage:</span>
              {[
                { key: "all", label: "All" },
                { key: "at-risk", label: "At-Risk" },
                { key: "intervention-sent", label: "Intervention Sent" },
                { key: "monitoring", label: "Monitoring" },
                { key: "recovered", label: "Recovered" },
              ].map((opt) => (
                <Button
                  key={opt.key}
                  size="sm"
                  variant={stageFilter === opt.key ? "default" : "outline"}
                  onClick={() => setStageFilter(opt.key)}
                  className="h-7 px-2.5 text-xs"
                >
                  {opt.label}
                </Button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search at-risk firms or signals…"
                className="h-8 ps-8 text-xs"
              />
            </div>
          </div>

          {/* At-risk accounts */}
          <Card>
            <CardHeader className="pb-2">
              <h2 className="text-base font-semibold">At-Risk Accounts</h2>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Account</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Tenant</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">MRR</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Risk</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Signals</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Stage</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {stageFiltered.map((u) => (
                      <tr
                        key={u.id}
                        className="hover:bg-muted/30 transition-colors cursor-pointer"
                        onClick={() => setInspectedRow(u)}
                      >
                        <td className="px-4 py-3">
                          <div>
                            <p className="text-sm font-medium">{u.name}</p>
                            <p className="text-xs text-muted-foreground">Active {new Date(u.lastActive).toLocaleDateString()}</p>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm">{u.tenant}</td>
                        <td className="px-4 py-3 text-sm font-semibold">${u.mrr}</td>
                        <td className="px-4 py-3">
                          <Badge variant="outline" className="text-[10px] font-bold" style={{ borderColor: riskColor(u.riskScore), color: riskColor(u.riskScore) }}>
                            {u.riskScore}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1 max-w-[260px]">
                            {u.signals.map((sig) => (
                              <Badge key={sig} variant="secondary" className="text-[9px]">{sig}</Badge>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge tone={stageTones[u.stage] ?? "info"}>
                            {u.stage}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center gap-1">
                            <Button size="sm" variant="ghost" className="h-7 px-2 text-[10px]" onClick={() => {
                              setSelectedAccount({ name: u.name, tenantId: u.tenantId, mrr: u.mrr });
                              setInterventionNote(`Checking in on ${u.name}'s platform utilization and offering onboarding support.`);
                              setInterventionDialogOpen(true);
                            }}>
                              <Send className="h-3 w-3" /> Outreach
                            </Button>
                            <Button size="sm" variant="outline" className="h-7 px-2 text-[10px]" onClick={() => {
                              setSelectedAccount({ name: u.name, tenantId: u.tenantId, mrr: u.mrr });
                              setOfferDialogOpen(true);
                            }}>
                              <Gift className="h-3 w-3" /> Offer
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {stageFiltered.length === 0 && (
                      <tr>
                        <td colSpan={7} className="p-8 text-center">
                          <div className="flex flex-col items-center justify-center">
                            <Users className="h-8 w-8 text-muted-foreground" />
                            <p className="mt-2 font-medium">No accounts in this stage</p>
                            <p className="text-sm text-muted-foreground">Try a different stage filter.</p>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* Automation rules */}
          <Card>
            <CardHeader className="pb-2">
              <h2 className="text-base font-semibold">Intervention Rules</h2>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Rule</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Trigger</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Action</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Triggered (30d)</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Saved (30d)</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Status</th>
                      <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {rules.map((rule) => (
                      <tr key={rule.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-3 text-sm font-medium">{rule.name}</td>
                        <td className="px-4 py-3 text-xs"><code className="bg-muted px-1.5 py-0.5 rounded">{rule.trigger}</code></td>
                        <td className="px-4 py-3 text-xs text-muted-foreground max-w-[260px]">{rule.action}</td>
                        <td className="px-4 py-3 text-sm">{rule.triggered30d}</td>
                        <td className="px-4 py-3 text-sm font-semibold text-emerald-600">{rule.saved30d.toLocaleString()}</td>
                        <td className="px-4 py-3">
                          <StatusBadge tone={rule.status === "active" ? "success" : "warning"}>{rule.status}</StatusBadge>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-[10px]"
                              onClick={() => handleToggleRule(rule.id)}
                              aria-label={`${rule.status === "active" ? "Pause" : "Resume"} ${rule.name}`}
                            >
                              {rule.status === "active" ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-[10px]"
                              onClick={() => setEditingRule(rule)}
                              aria-label={`Edit ${rule.name}`}
                            >
                              <Pencil className="h-3 w-3" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-[10px] text-destructive hover:text-destructive"
                              onClick={() => setDeletingRule(rule)}
                              aria-label={`Delete ${rule.name}`}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Separator />
              <div className="px-4 py-3 text-xs text-muted-foreground">
                Rules run every 15 minutes against the risk-scoring pipeline. Interventions are recorded in the platform audit log.
              </div>
            </CardContent>
          </Card>
        </PageAsyncBoundary>
      </PageContent>

      {/* Outreach Dialog */}
      <Dialog open={interventionDialogOpen} onOpenChange={setInterventionDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send Success Outreach — {selectedAccount?.name}</DialogTitle>
            <DialogDescription>
              Log a proactive customer-success outreach touchpoint and move the tenant into Intervention Sent.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitOutreach} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Outreach Channel</Label>
              <Select value={outreachChannel} onValueChange={(v) => setOutreachChannel(v as "email" | "slack" | "call")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="email">Executive Email</SelectItem>
                  <SelectItem value="slack">Shared Slack Channel</SelectItem>
                  <SelectItem value="call">CSM Strategy Call</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Message / Intervention Note</Label>
              <Textarea
                rows={3}
                value={interventionNote}
                onChange={(e) => setInterventionNote(e.target.value)}
                placeholder="Describe outreach message and follow-up plan..."
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setInterventionDialogOpen(false)}>Cancel</Button>
              <Button type="submit">Send &amp; Record Audit</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Apply Retention Offer Dialog */}
      <Dialog open={offerDialogOpen} onOpenChange={setOfferDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Apply Retention Offer — {selectedAccount?.name}</DialogTitle>
            <DialogDescription>
              Configure a time-boxed subscription discount for this prop firm tenant (current MRR: ${selectedAccount?.mrr ?? 0}).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitOffer} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Discount (%)</Label>
                <Input type="number" min={5} max={50} value={offerDiscountPct} onChange={(e) => setOfferDiscountPct(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label>Duration (Months)</Label>
                <Input type="number" min={1} max={12} value={offerDurationMonths} onChange={(e) => setOfferDurationMonths(e.target.value)} required />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Commercial Justification</Label>
              <Textarea rows={2} value={offerReason} onChange={(e) => setOfferReason(e.target.value)} required />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOfferDialogOpen(false)}>Cancel</Button>
              <Button type="submit">Apply Retention Offer</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* New Intervention Rule Dialog */}
      <Dialog open={newRuleOpen} onOpenChange={setNewRuleOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Automated Churn Intervention Rule</DialogTitle>
            <DialogDescription>
              Define a trigger condition and automated action sequence evaluated every 15 minutes against live tenant signals.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitNewRule} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Rule Name</Label>
              <Input value={ruleName} onChange={(e) => setRuleName(e.target.value)} placeholder="e.g. Payout backlog SLA breach" required />
            </div>
            <div className="space-y-1.5">
              <Label>Trigger Condition</Label>
              <Input value={ruleTrigger} onChange={(e) => setRuleTrigger(e.target.value)} placeholder="e.g. Active traders -35% WoW or 3+ failed invoices" required />
            </div>
            <div className="space-y-1.5">
              <Label>Action Sequence</Label>
              <Textarea rows={2} value={ruleAction} onChange={(e) => setRuleAction(e.target.value)} placeholder="e.g. Alert CSM on Slack → send 15% 2-month retention offer" required />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNewRuleOpen(false)}>Cancel</Button>
              <Button type="submit">Publish Active Rule</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Retention Report Preview & Export Dialog */}
      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Monthly Retention &amp; Churn Risk Report</DialogTitle>
            <DialogDescription>
              Review fleet risk totals before downloading the CSV report for executive review.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-muted-foreground">At-Risk Tenants</p>
              <p className="mt-1 text-lg font-bold">{stats.atRiskCount}</p>
            </div>
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-muted-foreground">MRR Exposed</p>
              <p className="mt-1 text-lg font-bold">{formatCurrency(stats.mrrAtRisk)}</p>
            </div>
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-muted-foreground">Active Automation Rules</p>
              <p className="mt-1 text-lg font-bold">{rules.filter((r) => r.status === "active").length}</p>
            </div>
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="text-muted-foreground">Interventions Logged (Session)</p>
              <p className="mt-1 text-lg font-bold">{intervenedIds.length}</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReportOpen(false)}>Close</Button>
            <Button onClick={handleDownloadRetentionCsv}>Download CSV Report</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Intervention Rule Dialog */}
      <Dialog open={editingRule !== null} onOpenChange={(o) => !o && setEditingRule(null)}>
        <DialogContent>
          {editingRule && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!editingRule.name.trim() || !editingRule.trigger.trim() || !editingRule.action.trim()) return;
                updateChurnRule(editingRule.id, {
                  name: editingRule.name,
                  trigger: editingRule.trigger,
                  action: editingRule.action,
                }, user.name);
                toast({ title: "Rule updated", description: `Saved changes to "${editingRule.name}".` });
                setEditingRule(null);
              }}
              className="space-y-3"
            >
              <DialogHeader>
                <DialogTitle>Edit Intervention Rule</DialogTitle>
                <DialogDescription>Modify the rule trigger condition or automated action sequence.</DialogDescription>
              </DialogHeader>
              <div className="space-y-1.5">
                <Label>Rule Name</Label>
                <Input value={editingRule.name} onChange={(e) => setEditingRule({ ...editingRule, name: e.target.value })} required />
              </div>
              <div className="space-y-1.5">
                <Label>Trigger Condition</Label>
                <Input value={editingRule.trigger} onChange={(e) => setEditingRule({ ...editingRule, trigger: e.target.value })} required />
              </div>
              <div className="space-y-1.5">
                <Label>Action Sequence</Label>
                <Textarea rows={2} value={editingRule.action} onChange={(e) => setEditingRule({ ...editingRule, action: e.target.value })} required />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditingRule(null)}>Cancel</Button>
                <Button type="submit">Save Rule</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Rule Confirmation */}
      <AlertDialog open={deletingRule !== null} onOpenChange={(o) => !o && setDeletingRule(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &ldquo;{deletingRule?.name}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              Removes this automated churn intervention rule from the 15-minute scoring pipeline and records an audit entry.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (!deletingRule) return;
                deleteChurnRule(deletingRule.id, user.name);
                toast({ title: "Rule deleted", description: `Removed "${deletingRule.name}".` });
                setDeletingRule(null);
              }}
            >
              Delete Rule
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Account Risk Breakdown Sheet */}
      <Sheet open={inspectedRow !== null} onOpenChange={(o) => !o && setInspectedRow(null)}>
        <SheetContent className="sm:max-w-md">
          {inspectedRow && (
            <>
              <SheetHeader>
                <SheetTitle>{inspectedRow.name}</SheetTitle>
                <SheetDescription>
                  MRR: ${inspectedRow.mrr} · Churn risk score: {inspectedRow.riskScore}
                </SheetDescription>
              </SheetHeader>
              <div className="mt-4 space-y-4 text-sm">
                <div className="rounded-lg border bg-muted/40 p-3 space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">Observed Risk Signals</p>
                  <div className="flex flex-wrap gap-1.5">
                    {inspectedRow.signals.map((sig) => (
                      <Badge key={sig} variant="secondary" className="text-xs">{sig}</Badge>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 border-t pt-4">
                  <Button
                    size="sm"
                    onClick={() => {
                      setSelectedAccount({ name: inspectedRow.name, tenantId: inspectedRow.tenantId, mrr: inspectedRow.mrr });
                      setInterventionNote(`Checking in on ${inspectedRow.name}'s platform utilization and offering onboarding support.`);
                      setInspectedRow(null);
                      setInterventionDialogOpen(true);
                    }}
                  >
                    <Send className="me-1.5 h-3.5 w-3.5" /> Send Outreach
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelectedAccount({ name: inspectedRow.name, tenantId: inspectedRow.tenantId, mrr: inspectedRow.mrr });
                      setInspectedRow(null);
                      setOfferDialogOpen(true);
                    }}
                  >
                    <Gift className="me-1.5 h-3.5 w-3.5" /> Apply Offer
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      const tid = inspectedRow.tenantId;
                      setInspectedRow(null);
                      navigate("tenant-detail", { id: tid });
                    }}
                  >
                    <ExternalLink className="me-1.5 h-3.5 w-3.5" /> View Tenant
                  </Button>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </Page>
  );
}