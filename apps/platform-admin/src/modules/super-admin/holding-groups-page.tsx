"use client";

import { useMemo, useState } from "react";
import {
  Building2,
  Download,
  ExternalLink,
  Layers,
  Plus,
  Receipt,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCompact, formatCurrency } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
import { useTenants } from "@/lib/platform/tenant-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import {
  assignTenantToHoldingGroup,
  createHoldingGroup,
  toggleHoldingGroupSetting,
  useEnterpriseFleet,
} from "@/lib/platform/enterprise-fleet-store";
import { computeHoldingGroupRollup } from "@/lib/platform/enterprise-fleet-logic";

export function HoldingGroupsPage() {
  const { user, navigate } = usePlatform();
  const tenants = useTenants();
  const { holdingGroups } = useEnterpriseFleet();

  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [assignGroupId, setAssignGroupId] = useState<string | null>(null);
  const [selectedTenantToAssign, setSelectedTenantToAssign] = useState<string>("none");

  const [groupName, setGroupName] = useState("");
  const [legalEntity, setLegalEntity] = useState("");
  const [hqCountry, setHqCountry] = useState("United Arab Emirates");
  const [billingEmail, setBillingEmail] = useState("");
  const [consolidatedInvoicing, setConsolidatedInvoicing] = useState(true);
  const [sharedOperatorSso, setSharedOperatorSso] = useState(true);

  const propTenants = useMemo(
    () => tenants.filter((t) => t.id !== "platform"),
    [tenants],
  );

  const tenantMap = useMemo(
    () => new Map(propTenants.map((t) => [t.id, t])),
    [propTenants],
  );

  const enrichedGroups = useMemo(
    () =>
      holdingGroups.map((g) => {
        const children = g.childTenantIds.map((tid) => {
          const fin = g.childFinancials[tid] ?? {
            monthlyGmvUsd: 950_000,
            monthlyFeeUsd: 3_500,
            activeTraders: 850,
          };
          return {
            tenantId: tid,
            tenantName: tenantMap.get(tid)?.name ?? tid,
            ...fin,
          };
        });
        return {
          group: g,
          children,
          rollup: computeHoldingGroupRollup(children),
        };
      }),
    [holdingGroups, tenantMap],
  );

  const totals = useMemo(() => {
    const totalGmv = enrichedGroups.reduce((s, g) => s + g.rollup.aggregateGmvUsd, 0);
    const totalNetFees = enrichedGroups.reduce((s, g) => s + g.rollup.netConsolidatedInvoiceUsd, 0);
    const linkedBrands = enrichedGroups.reduce((s, g) => s + g.rollup.childCount, 0);
    const ssoEnabled = holdingGroups.filter((g) => g.sharedOperatorSso).length;
    return { totalGmv, totalNetFees, linkedBrands, ssoEnabled };
  }, [enrichedGroups, holdingGroups]);

  const handleCreateGroup = () => {
    if (!groupName.trim() || !legalEntity.trim() || !billingEmail.trim()) {
      toast({
        title: "Missing holding group details",
        description: "Provide parent name, legal entity, and consolidated billing email.",
        variant: "destructive",
      });
      return;
    }
    const created = createHoldingGroup(
      {
        name: groupName.trim(),
        legalEntity: legalEntity.trim(),
        hqCountry: hqCountry.trim() || "United States",
        billingEmail: billingEmail.trim(),
        consolidatedInvoicing,
        sharedOperatorSso,
        childTenantIds: [],
      },
      user.name,
    );
    toast({
      title: "Holding group created",
      description: `${created.name} is ready for child brand assignment and consolidated billing.`,
    });
    setGroupName("");
    setLegalEntity("");
    setBillingEmail("");
    setCreateDialogOpen(false);
  };

  const handleAssignTenant = () => {
    if (!assignGroupId || selectedTenantToAssign === "none") return;
    assignTenantToHoldingGroup(assignGroupId, selectedTenantToAssign, user.name);
    const targetName = tenantMap.get(selectedTenantToAssign)?.name ?? selectedTenantToAssign;
    toast({
      title: "Brand assigned to holding group",
      description: `${targetName} now rolls up into parent GMV discount and invoicing.`,
    });
    setAssignGroupId(null);
    setSelectedTenantToAssign("none");
  };

  const handleExport = () => {
    exportToCsv(
      enrichedGroups,
      [
        { key: "name", header: "Holding Group", value: (r) => r.group.name },
        { key: "entity", header: "Legal Entity", value: (r) => r.group.legalEntity },
        { key: "brands", header: "Child Brands", value: (r) => r.rollup.childCount },
        { key: "gmv", header: "Aggregate Monthly GMV (USD)", value: (r) => r.rollup.aggregateGmvUsd },
        { key: "discount", header: "Volume Discount (%)", value: (r) => r.rollup.volumeDiscountPct },
        { key: "net", header: "Consolidated Invoice (USD)", value: (r) => r.rollup.netConsolidatedInvoiceUsd },
        { key: "sso", header: "Shared Operator SSO", value: (r) => (r.group.sharedOperatorSso ? "Enabled" : "Disabled") },
      ],
      "holding-groups-rollup.csv",
    );
  };

  return (
    <Page>
      <PageHeader
        title="Parent Holding Groups & Multi-Brand Hierarchy"
        description="Group multi-brand prop conglomerates under a parent legal entity for consolidated invoicing, shared operator SSO, and aggregate GMV volume discounts."
        icon={Layers}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleExport}>
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export Rollup CSV
            </Button>
            <Button size="sm" onClick={() => setCreateDialogOpen(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              New Holding Group
            </Button>
          </>
        }
      />

      <PageContent>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Parent Holding Groups"
            value={holdingGroups.length}
            deltaLabel={`${totals.linkedBrands} linked child brands`}
            icon={Layers}
          />
          <MetricCard
            label="Aggregate Monthly GMV"
            value={`$${formatCompact(totals.totalGmv)}`}
            deltaLabel="Qualifies for volume tiering"
            icon={Building2}
            tone="positive"
          />
          <MetricCard
            label="Consolidated Net Billing"
            value={formatCurrency(totals.totalNetFees)}
            deltaLabel="After multi-brand GMV discounts"
            icon={Receipt}
          />
          <MetricCard
            label="Shared Operator SSO"
            value={`${totals.ssoEnabled} / ${holdingGroups.length}`}
            deltaLabel="Cross-brand identity federation"
            icon={ShieldCheck}
          />
        </div>

        <div className="space-y-4">
          {enrichedGroups.map(({ group, children, rollup }) => (
            <Card key={group.id}>
              <CardHeader className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-base">{group.name}</CardTitle>
                    <StatusBadge tone={rollup.volumeDiscountPct >= 18 ? "success" : "info"}>
                      {rollup.tierLabel}
                    </StatusBadge>
                    <StatusBadge tone={group.consolidatedInvoicing ? "info" : "muted"}>
                      {group.consolidatedInvoicing ? "Consolidated Parent Invoice" : "Per-Brand Invoicing"}
                    </StatusBadge>
                  </div>
                  <CardDescription className="mt-1">
                    {group.legalEntity} · HQ: {group.hqCountry} · Billing: {group.billingEmail}
                  </CardDescription>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs">
                    <span className="text-muted-foreground">Consolidated Invoice</span>
                    <Switch
                      checked={group.consolidatedInvoicing}
                      onCheckedChange={() => {
                        toggleHoldingGroupSetting(group.id, "consolidatedInvoicing", user.name);
                        toast({
                          title: "Invoicing mode updated",
                          description: `${group.name} invoicing preference persisted and audit-logged.`,
                        });
                      }}
                    />
                  </div>
                  <div className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs">
                    <span className="text-muted-foreground">Shared SSO</span>
                    <Switch
                      checked={group.sharedOperatorSso}
                      onCheckedChange={() => {
                        toggleHoldingGroupSetting(group.id, "sharedOperatorSso", user.name);
                        toast({
                          title: "Shared Operator SSO updated",
                          description: `Cross-brand SSO toggle saved for ${group.name}.`,
                        });
                      }}
                    />
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setAssignGroupId(group.id);
                      setSelectedTenantToAssign("none");
                    }}
                  >
                    <Plus className="mr-1.5 h-3.5 w-3.5" />
                    Assign Brand
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="grid gap-3 rounded-md border bg-muted/20 p-3 sm:grid-cols-4">
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Aggregate GMV</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                      {formatCurrency(rollup.aggregateGmvUsd)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Gross Platform Fees</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                      {formatCurrency(rollup.grossPlatformFeeUsd)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                      Volume Discount ({rollup.volumeDiscountPct}%)
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-emerald-600">
                      -{formatCurrency(rollup.grossPlatformFeeUsd - rollup.netConsolidatedInvoiceUsd)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Net Parent Invoice</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                      {formatCurrency(rollup.netConsolidatedInvoiceUsd)}
                    </p>
                  </div>
                </div>

                {children.length === 0 ? (
                  <p className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
                    No child brands assigned yet. Use &quot;Assign Brand&quot; to attach an existing prop firm tenant.
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Child Prop Brand</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Active Traders</TableHead>
                        <TableHead className="text-right">Monthly GMV</TableHead>
                        <TableHead className="text-right">Base Platform Fee</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {children.map((child) => {
                        const t = tenantMap.get(child.tenantId);
                        return (
                          <TableRow key={child.tenantId}>
                            <TableCell className="font-medium">
                              <div>{child.tenantName}</div>
                              <div className="text-xs text-muted-foreground">{t?.domain ?? child.tenantId}</div>
                            </TableCell>
                            <TableCell>
                              <StatusBadge tone={t?.status === "active" ? "success" : "warning"}>
                                {t?.status ?? "active"}
                              </StatusBadge>
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums">
                              <span className="inline-flex items-center gap-1">
                                <Users className="h-3 w-3 text-muted-foreground" />
                                {child.activeTraders.toLocaleString()}
                              </span>
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums">
                              {formatCurrency(child.monthlyGmvUsd)}
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums">
                              {formatCurrency(child.monthlyFeeUsd)}
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => navigate("tenants")}
                              >
                                Inspect
                                <ExternalLink className="ml-1 h-3 w-3" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      </PageContent>

      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Parent Holding Group</DialogTitle>
            <DialogDescription>
              Establish a multi-brand parent entity for consolidated billing, GMV discount pooling, and cross-brand operator SSO.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="hg-name">Holding Group Name</Label>
              <Input
                id="hg-name"
                placeholder="e.g. Summit Global Trading Holdings"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="hg-entity">Parent Legal Entity</Label>
              <Input
                id="hg-entity"
                placeholder="e.g. Summit Holdings Ltd. (ADGM)"
                value={legalEntity}
                onChange={(e) => setLegalEntity(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="hg-country">HQ Jurisdiction</Label>
                <Input
                  id="hg-country"
                  value={hqCountry}
                  onChange={(e) => setHqCountry(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="hg-email">Consolidated Billing Email</Label>
                <Input
                  id="hg-email"
                  type="email"
                  placeholder="billing@holding.com"
                  value={billingEmail}
                  onChange={(e) => setBillingEmail(e.target.value)}
                />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <p className="text-sm font-medium">Consolidated Parent Invoicing</p>
                <p className="text-xs text-muted-foreground">Roll all child brand fees into one monthly parent invoice</p>
              </div>
              <Switch checked={consolidatedInvoicing} onCheckedChange={setConsolidatedInvoicing} />
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <p className="text-sm font-medium">Shared Operator SSO</p>
                <p className="text-xs text-muted-foreground">Allow parent staff to switch across sister brands with one SAML login</p>
              </div>
              <Switch checked={sharedOperatorSso} onCheckedChange={setSharedOperatorSso} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateGroup}>Create Holding Group</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!assignGroupId} onOpenChange={(o) => !o && setAssignGroupId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign Child Brand Tenant</DialogTitle>
            <DialogDescription>
              Link an existing prop firm tenant under this holding group for aggregate GMV discount calculation.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Select Tenant</Label>
            <Select value={selectedTenantToAssign} onValueChange={setSelectedTenantToAssign}>
              <SelectTrigger>
                <SelectValue placeholder="Choose a tenant" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Select a prop firm...</SelectItem>
                {propTenants.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name} ({t.domain})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignGroupId(null)}>Cancel</Button>
            <Button disabled={selectedTenantToAssign === "none"} onClick={handleAssignTenant}>
              Assign to Group
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
