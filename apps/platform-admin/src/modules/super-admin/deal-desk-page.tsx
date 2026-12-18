"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  FileSignature,
  Plus,
  Rocket,
  ShieldAlert,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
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
import type { TenantContext } from "@/lib/platform/types";
import { toast } from "@/hooks/use-toast";
import {
  advanceQuoteStatus,
  convertQuoteToTenant,
  createDealDeskQuote,
  useEnterpriseFleet,
  type EnterpriseQuote,
} from "@/lib/platform/enterprise-fleet-store";
import { evaluateDealDeskQuote } from "@/lib/platform/enterprise-fleet-logic";

export function DealDeskPage() {
  const { user, navigate } = usePlatform();
  const { quotes } = useEnterpriseFleet();

  const [builderDialogOpen, setBuilderDialogOpen] = useState(false);
  const [prospectName, setProspectName] = useState("");
  const [prospectSlug, setProspectSlug] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [plan, setPlan] = useState<TenantContext["plan"]>("enterprise");
  const [listSetupFeeUsd, setListSetupFeeUsd] = useState("25000");
  const [quotedSetupFeeUsd, setQuotedSetupFeeUsd] = useState("20000");
  const [listMonthlyFeeUsd, setListMonthlyFeeUsd] = useState("12000");
  const [quotedMonthlyFeeUsd, setQuotedMonthlyFeeUsd] = useState("9200");
  const [gmvRevShareBps, setGmvRevShareBps] = useState("35");
  const [includedServers, setIncludedServers] = useState("3");
  const [kycPassThroughUsd, setKycPassThroughUsd] = useState("1.85");
  const [termMonths, setTermMonths] = useState("24");

  const liveEval = useMemo(
    () =>
      evaluateDealDeskQuote({
        listSetupFeeUsd: Number(listSetupFeeUsd) || 0,
        quotedSetupFeeUsd: Number(quotedSetupFeeUsd) || 0,
        listMonthlyFeeUsd: Number(listMonthlyFeeUsd) || 0,
        quotedMonthlyFeeUsd: Number(quotedMonthlyFeeUsd) || 0,
        gmvRevShareBps: Number(gmvRevShareBps) || 0,
        includedServers: Number(includedServers) || 1,
        kycPassThroughUsd: Number(kycPassThroughUsd) || 1.85,
        termMonths: Number(termMonths) || 12,
      }),
    [
      listSetupFeeUsd,
      quotedSetupFeeUsd,
      listMonthlyFeeUsd,
      quotedMonthlyFeeUsd,
      gmvRevShareBps,
      includedServers,
      kycPassThroughUsd,
      termMonths,
    ],
  );

  const metrics = useMemo(() => {
    const pipelineAcv = quotes.reduce(
      (s, q) => s + evaluateDealDeskQuote(q).annualContractValueUsd,
      0,
    );
    const pendingApproval = quotes.filter((q) => q.msaStatus === "pending_approval").length;
    const readyToProvision = quotes.filter((q) => q.msaStatus === "signed").length;
    const provisioned = quotes.filter((q) => q.msaStatus === "provisioned").length;
    return { pipelineAcv, pendingApproval, readyToProvision, provisioned };
  }, [quotes]);

  const handleCreateQuote = () => {
    if (!prospectName.trim() || !prospectSlug.trim() || !contactEmail.trim()) {
      toast({
        title: "Missing prospect fields",
        description: "Provide prospect firm name, subdomain slug, and executive contact email.",
        variant: "destructive",
      });
      return;
    }
    const created = createDealDeskQuote(
      {
        prospectName: prospectName.trim(),
        prospectSlug: prospectSlug.trim(),
        contactName: contactName.trim() || "Executive Sponsor",
        contactEmail: contactEmail.trim(),
        plan,
        listSetupFeeUsd: Number(listSetupFeeUsd) || 0,
        quotedSetupFeeUsd: Number(quotedSetupFeeUsd) || 0,
        listMonthlyFeeUsd: Number(listMonthlyFeeUsd) || 0,
        quotedMonthlyFeeUsd: Number(quotedMonthlyFeeUsd) || 0,
        gmvRevShareBps: Number(gmvRevShareBps) || 35,
        includedServers: Number(includedServers) || 2,
        kycPassThroughUsd: Number(kycPassThroughUsd) || 1.85,
        termMonths: Number(termMonths) || 12,
        createdBy: user.name,
      },
      { id: user.id, name: user.name },
    );

    toast({
      title: created.msaStatus === "pending_approval"
        ? "Quote routed to Approval Center"
        : "Enterprise quote sent for MSA e-Sign",
      description:
        created.msaStatus === "pending_approval"
          ? `${created.id} exceeds the 20% discount threshold and requires two-operator Finance approval.`
          : `${created.id} dispatched to ${created.contactEmail} for e-signature.`,
    });
    setProspectName("");
    setProspectSlug("");
    setContactName("");
    setContactEmail("");
    setBuilderDialogOpen(false);
  };

  const handleConvert = (quote: EnterpriseQuote) => {
    const tenant = convertQuoteToTenant(quote.id, user.name);
    if (!tenant) return;
    toast({
      title: "Signed MSA converted to tenant",
      description: `${tenant.name} (${tenant.domain}) provisioned with ${formatCurrency(quote.quotedMonthlyFeeUsd)}/mo custom contract.`,
    });
  };

  const statusTone = (status: EnterpriseQuote["msaStatus"]) => {
    switch (status) {
      case "provisioned":
        return "success" as const;
      case "signed":
        return "info" as const;
      case "pending_approval":
        return "warning" as const;
      default:
        return "muted" as const;
    }
  };

  return (
    <Page>
      <PageHeader
        title="B2B Sales Deal Desk & Enterprise Quote Builder"
        description="Configure custom setup fees, tiered GMV rev-share, included MT5/TradeLocker servers, and KYC pass-through pricing. Discounts over 20% automatically route to the Approval Center."
        icon={Briefcase}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => navigate("approval-center")}>
              <ShieldAlert className="mr-1.5 h-3.5 w-3.5" />
              Approval Center
            </Button>
            <Button size="sm" onClick={() => setBuilderDialogOpen(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Build Enterprise Quote
            </Button>
          </>
        }
      />

      <PageContent>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Deal Desk Pipeline ACV"
            value={formatCurrency(metrics.pipelineAcv)}
            deltaLabel={`${quotes.length} active enterprise quotes`}
            icon={Briefcase}
          />
          <MetricCard
            label="Awaiting Finance Approval"
            value={metrics.pendingApproval}
            deltaLabel="Discounts > 20% guardrail"
            icon={AlertTriangle}
            tone={metrics.pendingApproval > 0 ? "warning" : "default"}
          />
          <MetricCard
            label="Signed MSAs Ready"
            value={metrics.readyToProvision}
            deltaLabel="1-click tenant provisioning"
            icon={FileSignature}
            tone="positive"
          />
          <MetricCard
            label="Provisioned Tenants"
            value={metrics.provisioned}
            deltaLabel="Converted directly to roster"
            icon={CheckCircle2}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Enterprise Quotes & MSA Conversion Queue</CardTitle>
            <CardDescription>
              Signed MSAs convert in one click into a live onboarding tenant with price overrides and contract terms pre-populated.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Quote & Prospect</TableHead>
                  <TableHead>Commercial Terms</TableHead>
                  <TableHead className="text-right">Discount</TableHead>
                  <TableHead className="text-right">ACV</TableHead>
                  <TableHead>MSA Status</TableHead>
                  <TableHead className="text-right">Workflow Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {quotes.map((q) => {
                  const ev = evaluateDealDeskQuote(q);
                  return (
                    <TableRow key={q.id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-muted-foreground">{q.id}</span>
                          <span className="font-medium">{q.prospectName}</span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {q.contactName} ({q.contactEmail}) · {q.plan} · {q.termMonths}m term
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs tabular-nums">
                        <div>
                          Setup {formatCurrency(q.quotedSetupFeeUsd)} · {formatCurrency(q.quotedMonthlyFeeUsd)}/mo
                        </div>
                        <div className="text-muted-foreground">
                          {q.gmvRevShareBps} bps GMV · {q.includedServers} servers · ${q.kycPassThroughUsd.toFixed(2)}/KYC
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        <StatusBadge tone={ev.requiresApprovalCenter ? "warning" : "muted"}>
                          {ev.blendedDiscountPct}% off
                        </StatusBadge>
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold tabular-nums">
                        {formatCurrency(ev.annualContractValueUsd)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge tone={statusTone(q.msaStatus)}>
                          {q.msaStatus.replace(/_/g, " ")}
                        </StatusBadge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1.5">
                          {q.msaStatus === "pending_approval" && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => navigate("approval-center")}
                            >
                              Review Approval
                            </Button>
                          )}
                          {q.msaStatus === "sent_for_esign" && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                advanceQuoteStatus(q.id, "signed", user.name);
                                toast({
                                  title: "MSA countersigned",
                                  description: `${q.prospectName} MSA is now signed and ready for 1-click provisioning.`,
                                });
                              }}
                            >
                              Mark Signed
                            </Button>
                          )}
                          {q.msaStatus === "signed" && (
                            <Button size="sm" onClick={() => handleConvert(q)}>
                              <Rocket className="mr-1.5 h-3.5 w-3.5" />
                              Provision Tenant
                            </Button>
                          )}
                          {q.msaStatus === "provisioned" && (
                            <Button variant="ghost" size="sm" onClick={() => navigate("tenants")}>
                              View Tenant
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </PageContent>

      <Dialog open={builderDialogOpen} onOpenChange={setBuilderDialogOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Enterprise Deal Desk Quote Builder</DialogTitle>
            <DialogDescription>
              Configure custom SaaS pricing, server bundle, and GMV rev-share. Discounts exceeding 20% automatically generate a two-operator Finance approval request.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="dd-name">Prospect Prop Firm</Label>
                <Input
                  id="dd-name"
                  placeholder="e.g. Borealis Funding"
                  value={prospectName}
                  onChange={(e) => setProspectName(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dd-slug">Subdomain Slug</Label>
                <Input
                  id="dd-slug"
                  placeholder="borealis"
                  value={prospectSlug}
                  onChange={(e) => setProspectSlug(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="dd-contact">Executive Contact</Label>
                <Input
                  id="dd-contact"
                  placeholder="Alex Rivera"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dd-email">Contact Email</Label>
                <Input
                  id="dd-email"
                  type="email"
                  placeholder="ceo@firm.com"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Plan Tier</Label>
                <Select value={plan} onValueChange={(v) => setPlan(v as TenantContext["plan"])}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="growth">Growth</SelectItem>
                    <SelectItem value="scale">Scale</SelectItem>
                    <SelectItem value="enterprise">Enterprise</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label htmlFor="dd-lsetup">List Setup ($)</Label>
                <Input id="dd-lsetup" type="number" value={listSetupFeeUsd} onChange={(e) => setListSetupFeeUsd(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dd-qsetup">Quoted Setup ($)</Label>
                <Input id="dd-qsetup" type="number" value={quotedSetupFeeUsd} onChange={(e) => setQuotedSetupFeeUsd(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dd-lmo">List Monthly ($)</Label>
                <Input id="dd-lmo" type="number" value={listMonthlyFeeUsd} onChange={(e) => setListMonthlyFeeUsd(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dd-qmo">Quoted Monthly ($)</Label>
                <Input id="dd-qmo" type="number" value={quotedMonthlyFeeUsd} onChange={(e) => setQuotedMonthlyFeeUsd(e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label htmlFor="dd-bps">GMV Share (bps)</Label>
                <Input id="dd-bps" type="number" value={gmvRevShareBps} onChange={(e) => setGmvRevShareBps(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dd-srv">Servers Incl.</Label>
                <Input id="dd-srv" type="number" value={includedServers} onChange={(e) => setIncludedServers(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dd-kyc">KYC Rate ($)</Label>
                <Input id="dd-kyc" type="number" step="0.05" value={kycPassThroughUsd} onChange={(e) => setKycPassThroughUsd(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="dd-term">Term (Months)</Label>
                <Input id="dd-term" type="number" value={termMonths} onChange={(e) => setTermMonths(e.target.value)} />
              </div>
            </div>

            <div className="rounded-md border bg-muted/30 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  Calculated ACV: <span className="font-mono">{formatCurrency(liveEval.annualContractValueUsd)}</span> · Blended Discount:{" "}
                  <span className="font-mono">{liveEval.blendedDiscountPct}%</span>
                </span>
                <StatusBadge tone={liveEval.requiresApprovalCenter ? "warning" : "success"}>
                  {liveEval.requiresApprovalCenter ? "Requires Finance Approval (>20%)" : "Auto-Approved Pricing"}
                </StatusBadge>
              </div>
              {liveEval.approvalReason ? (
                <p className="mt-1 text-amber-700 dark:text-amber-400">{liveEval.approvalReason}</p>
              ) : null}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setBuilderDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateQuote}>
              {liveEval.requiresApprovalCenter ? "Submit to Approval Center" : "Send Quote for e-Sign"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
