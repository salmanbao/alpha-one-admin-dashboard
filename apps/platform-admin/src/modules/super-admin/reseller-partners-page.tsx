"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Download,
  Handshake,
  Link2,
  Plus,
  Wallet,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCompact, formatCurrency } from "@/components/platform/status";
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
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import {
  createResellerPartner,
  settleResellerCommission,
  useEnterpriseFleet,
  type ResellerPartner,
} from "@/lib/platform/enterprise-fleet-store";
import {
  buildResellerIntakeUrl,
  computeResellerMonthlyCommission,
} from "@/lib/platform/enterprise-fleet-logic";

export function ResellerPartnersPage() {
  const { user } = usePlatform();
  const { resellers } = useEnterpriseFleet();

  const [onboardDialogOpen, setOnboardDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [tier, setTier] = useState<ResellerPartner["tier"]>("gold");
  const [contactEmail, setContactEmail] = useState("");
  const [feeSharePct, setFeeSharePct] = useState("18");
  const [gmvBps, setGmvBps] = useState("8");

  const summary = useMemo(() => {
    const activeCount = resellers.filter((r) => r.status === "active").length;
    const totalSubTenants = resellers.reduce((s, r) => s + r.subTenantIds.length, 0);
    const pendingPayout = resellers.reduce((s, r) => s + r.pendingPayoutUsd, 0);
    const channelGmv = resellers.reduce((s, r) => s + r.subTenantMonthlyGmvUsd, 0);
    return { activeCount, totalSubTenants, pendingPayout, channelGmv };
  }, [resellers]);

  const handleOnboard = () => {
    if (!name.trim() || !slug.trim() || !contactEmail.trim()) {
      toast({
        title: "Missing reseller details",
        description: "Enter agency name, partner slug, and contact email.",
        variant: "destructive",
      });
      return;
    }
    const created = createResellerPartner(
      {
        name,
        slug,
        tier,
        contactEmail,
        feeSharePct: Number(feeSharePct) || 15,
        gmvBps: Number(gmvBps) || 5,
      },
      user.name,
    );
    toast({
      title: "Reseller partner onboarded",
      description: `${created.name} is active with co-branded intake link /apply?partner=${created.slug}.`,
    });
    setName("");
    setSlug("");
    setContactEmail("");
    setOnboardDialogOpen(false);
  };

  const handleCopyIntakeLink = (partner: ResellerPartner) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "https://platform.alpha1.io";
    const url = buildResellerIntakeUrl(origin, partner.slug);
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(url);
    }
    toast({
      title: "Co-branded intake URL copied",
      description: url,
    });
  };

  const handleSettle = (partner: ResellerPartner) => {
    const paid = settleResellerCommission(partner.id, user.name);
    if (paid <= 0) {
      toast({
        title: "No commission balance due",
        description: `${partner.name} has $0.00 pending settlement.`,
      });
      return;
    }
    toast({
      title: "Partner commission settled",
      description: `Disbursed ${formatCurrency(paid)} to ${partner.name} and logged to treasury audit.`,
    });
  };

  const handleExport = () => {
    exportToCsv(
      resellers,
      [
        { key: "name", header: "Partner", value: (r) => r.name },
        { key: "tier", header: "Tier", value: (r) => r.tier },
        { key: "subTenants", header: "Sub-Tenants", value: (r) => r.subTenantIds.length },
        { key: "feeShare", header: "Fee Share (%)", value: (r) => r.feeSharePct },
        { key: "gmvBps", header: "GMV Share (bps)", value: (r) => r.gmvBps },
        { key: "pending", header: "Pending Payout (USD)", value: (r) => r.pendingPayoutUsd },
        { key: "lifetime", header: "Lifetime Paid (USD)", value: (r) => r.lifetimePaidUsd },
      ],
      "reseller-commission-ledger.csv",
    );
  };

  return (
    <Page>
      <PageHeader
        title="White-Label Reseller & Agency Partner Console"
        description="Manage turnkey prop-firm agencies, broker tech resellers, wholesale fee/GMV pricing tiers, co-branded /apply intake links, and recurring commission settlements."
        icon={Handshake}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleExport}>
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export Ledger CSV
            </Button>
            <Button size="sm" onClick={() => setOnboardDialogOpen(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Onboard Partner
            </Button>
          </>
        }
      />

      <PageContent>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Active Channel Partners"
            value={summary.activeCount}
            deltaLabel={`${resellers.length} total agencies`}
            icon={Handshake}
          />
          <MetricCard
            label="Reseller Sub-Tenants"
            value={summary.totalSubTenants}
            deltaLabel="Assigned across partner tree"
            icon={Link2}
          />
          <MetricCard
            label="Channel Monthly GMV"
            value={`$${formatCompact(summary.channelGmv)}`}
            deltaLabel="Tracked for bps rev-share"
            icon={CheckCircle2}
            tone="positive"
          />
          <MetricCard
            label="Pending Partner Payouts"
            value={formatCurrency(summary.pendingPayout)}
            deltaLabel="Ready for monthly settlement"
            icon={Wallet}
            tone={summary.pendingPayout > 0 ? "warning" : "default"}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Partner Directory & Recurring Commission Ledger</CardTitle>
            <CardDescription>
              Each partner receives a co-branded intake route (/apply?partner=&lt;slug&gt;) that automatically tags new tenant applications into their commission tree.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Agency / Partner</TableHead>
                  <TableHead>Tier & Status</TableHead>
                  <TableHead>Wholesale Pricing</TableHead>
                  <TableHead className="text-right">Sub-Tenants</TableHead>
                  <TableHead className="text-right">Est. Monthly Comm.</TableHead>
                  <TableHead className="text-right">Pending Payout</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {resellers.map((partner) => {
                  const est = computeResellerMonthlyCommission({
                    subTenantMonthlyFeesUsd: partner.subTenantMonthlyFeesUsd,
                    subTenantMonthlyGmvUsd: partner.subTenantMonthlyGmvUsd,
                    feeSharePct: partner.feeSharePct,
                    gmvBps: partner.gmvBps,
                  });
                  return (
                    <TableRow key={partner.id}>
                      <TableCell>
                        <div className="font-medium">{partner.name}</div>
                        <div className="font-mono text-xs text-muted-foreground">
                          /apply?partner={partner.slug} · {partner.contactEmail}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <StatusBadge tone={partner.tier === "platinum" ? "info" : partner.tier === "gold" ? "warning" : "muted"}>
                            {partner.tier}
                          </StatusBadge>
                          <StatusBadge tone={partner.status === "active" ? "success" : "muted"}>
                            {partner.status}
                          </StatusBadge>
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs tabular-nums">
                        {partner.feeSharePct}% SaaS + {partner.gmvBps} bps GMV
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {partner.subTenantIds.length}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatCurrency(est.totalCommissionUsd)}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold tabular-nums">
                        <div>{formatCurrency(partner.pendingPayoutUsd)}</div>
                        <div className="text-[11px] font-normal text-muted-foreground">
                          Paid YTD: {formatCurrency(partner.lifetimePaidUsd)}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleCopyIntakeLink(partner)}
                          >
                            <Copy className="mr-1 h-3 w-3" />
                            Intake Link
                          </Button>
                          <Button
                            size="sm"
                            disabled={partner.pendingPayoutUsd <= 0}
                            onClick={() => handleSettle(partner)}
                          >
                            Settle
                          </Button>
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

      <Dialog open={onboardDialogOpen} onOpenChange={setOnboardDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Onboard White-Label Reseller Partner</DialogTitle>
            <DialogDescription>
              Configure wholesale seat/GMV rev-share and mint a co-branded tenant intake link.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="res-name">Partner / Agency Name</Label>
              <Input
                id="res-name"
                placeholder="e.g. Meridian Liquidity Solutions"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="res-slug">Intake Link Slug</Label>
                <Input
                  id="res-slug"
                  placeholder="meridian-wl"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Partner Tier</Label>
                <Select value={tier} onValueChange={(v) => setTier(v as ResellerPartner["tier"])}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="silver">Silver (15% / 5 bps)</SelectItem>
                    <SelectItem value="gold">Gold (18% / 8 bps)</SelectItem>
                    <SelectItem value="platinum">Platinum (22% / 12 bps)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="res-email">Partner Finance Email</Label>
              <Input
                id="res-email"
                type="email"
                placeholder="channel@agency.com"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="res-fee">SaaS Fee Share (%)</Label>
                <Input
                  id="res-fee"
                  type="number"
                  value={feeSharePct}
                  onChange={(e) => setFeeSharePct(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="res-bps">GMV Commission (bps)</Label>
                <Input
                  id="res-bps"
                  type="number"
                  value={gmvBps}
                  onChange={(e) => setGmvBps(e.target.value)}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOnboardDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleOnboard}>Create Partner</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
