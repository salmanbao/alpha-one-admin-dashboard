"use client";

/**
 * R10-A4 — Add-On Entitlements Workbench (operator-facing).
 *
 * Interactive operator console over `add-on-entitlements-store`:
 *   • Properly formatted currency (fixes `$49 $USD` & raw revenue string).
 *   • Add / Toggle Add-On Product modal (`addAddOnProduct`, `updateAddOnProduct`).
 *   • Grant / Refund Add-On on an account (`purchaseAddOn`, `refundAddOn`).
 *   • Payout-Gate Entitlement Inspector (`getPayoutGateEntitlements`,
 *     `checkExpressPayoutEligibility`).
 */

import { useMemo, useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable } from "@/components/platform/data-table";
import { formatCurrency } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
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
import { recordAudit } from "@/lib/audit";
import { getTenantAccounts, getTenantTraders } from "@/lib/platform/mock-data";
import {
  addAddOnProduct,
  checkExpressPayoutEligibility,
  getAddOnProducts,
  getAddOnStats,
  getPayoutGateEntitlements,
  getPurchases,
  purchaseAddOn,
  refundAddOn,
  updateAddOnProduct,
  useAddOnVersion,
  type AddOnPurchase,
  type EntitlementType,
} from "@/lib/add-on-entitlements-store";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  Gift,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
} from "lucide-react";

const ENTITLEMENT_TYPES: EntitlementType[] = [
  "express-payout",
  "weekend-trading",
  "priority-support",
  "custom-leverage",
  "extended-drawdown",
];

export function AddOnEntitlementsPage() {
  const { runtime, user, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const actor = user?.name ?? "Product Ops";
  useAddOnVersion();

  const products = getAddOnProducts();
  const purchases = getPurchases();
  const stats = getAddOnStats();
  const traders = useMemo(() => getTenantTraders(tid), [tid]);
  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);

  // Add Product modal
  const [addOpen, setAddOpen] = useState(false);
  const [pName, setPName] = useState("");
  const [pDesc, setPDesc] = useState("");
  const [pType, setPType] = useState<EntitlementType>("express-payout");
  const [pPrice, setPPrice] = useState("49");
  const [pDuration, setPDuration] = useState("0");
  const [pMaxUses, setPMaxUses] = useState("0");

  // Grant Add-On modal (searchable trader & account dropdowns)
  const [grantOpen, setGrantOpen] = useState(false);
  const [grantSearch, setGrantSearch] = useState("");
  const [gTraderId, setGTraderId] = useState(() => traders[0]?.id ?? "tr-1");
  const [gAccountId, setGAccountId] = useState(() => accounts[0]?.id ?? "acc-1");
  const [gAddOnId, setGAddOnId] = useState(() => products[0]?.id ?? "");

  // Refund confirmation dialog + reason
  const [refundTarget, setRefundTarget] = useState<AddOnPurchase | null>(null);
  const [refundReason, setRefundReason] = useState("");

  const filteredGrantTraders = useMemo(() => {
    const q = grantSearch.trim().toLowerCase();
    if (!q) return traders.slice(0, 30);
    return traders
      .filter((t) => `${t.name} ${t.email} ${t.id}`.toLowerCase().includes(q))
      .slice(0, 30);
  }, [traders, grantSearch]);

  const filteredGrantAccounts = useMemo(() => {
    const traderAccounts = accounts.filter((a) => a.traderId === gTraderId);
    if (traderAccounts.length > 0) return traderAccounts;
    const q = grantSearch.trim().toLowerCase();
    if (!q) return accounts.slice(0, 30);
    return accounts
      .filter((a) => `${a.login} ${a.platform} ${a.id} ${a.traderName}`.toLowerCase().includes(q))
      .slice(0, 30);
  }, [accounts, gTraderId, grantSearch]);

  // Payout-Gate Entitlement Inspector
  const [inspectTraderId, setInspectTraderId] = useState(() => purchases[0]?.traderId ?? traders[0]?.id ?? "tr-1");
  const [inspectAccountId, setInspectAccountId] = useState(() => purchases[0]?.accountId ?? accounts[0]?.id ?? "acc-1");

  const inspectedGate = getPayoutGateEntitlements(inspectTraderId, inspectAccountId);
  const expressCheck = checkExpressPayoutEligibility(inspectTraderId, inspectAccountId);

  const handleAddProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pName.trim()) return;
    addAddOnProduct(
      {
        name: pName.trim(),
        description: pDesc.trim() || `Checkout add-on granting ${pType}`,
        entitlementType: pType,
        price: Math.max(1, Number(pPrice) || 49),
        currency,
        durationDays: Math.max(0, Number(pDuration) || 0),
        maxUses: Math.max(0, Number(pMaxUses) || 0),
        applicablePrograms: [],
        applicablePhases: ["phase-1", "phase-2", "funded"],
        enabled: true,
        order: products.length + 1,
      },
      actor,
    );
    setPName("");
    setPDesc("");
    setAddOpen(false);
    toast({ title: "Add-On Product Created", description: `${pName.trim()} is now live in the catalog.` });
  };

  const handleGrantAddOn = (e: React.FormEvent) => {
    e.preventDefault();
    const targetAddOn = gAddOnId || products[0]?.id;
    if (!targetAddOn) return;
    const res = purchaseAddOn(gTraderId, gAccountId, targetAddOn, {
      paymentReference: `OP-GRANT-${Date.now().toString(36).toUpperCase()}`,
      actor,
    });
    if (!res) {
      toast({
        title: "Unable to grant add-on",
        description: "Ensure the selected add-on product is enabled.",
        variant: "destructive",
      });
      return;
    }
    setInspectTraderId(gTraderId);
    setInspectAccountId(gAccountId);
    setGrantOpen(false);
    toast({
      title: "Add-On Granted",
      description: `Activated ${res.addOnName} on account ${gAccountId}.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Add-On Entitlements"
        description="Manage purchasable checkout add-ons, grant or refund account entitlements, and inspect real-time payout-gate permissions."
        icon={Sparkles}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate("economics-cockpit")}>
              <Calculator className="mr-1.5 h-3.5 w-3.5" /> Economics Cockpit
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("firm-exposure")}>
              <ShieldAlert className="mr-1.5 h-3.5 w-3.5" /> Firm Exposure
              <ArrowUpRight className="ml-1 h-3 w-3" />
            </Button>
            <Button size="sm" variant="outline" onClick={() => setGrantOpen(true)}>
              <Gift className="mr-1.5 h-3.5 w-3.5" /> Grant Add-On
            </Button>
            <Button size="sm" onClick={() => setAddOpen(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" /> New Add-On Product
            </Button>
          </div>
        }
      />
      <PageContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Catalog Products" value={stats.totalProducts} />
          <MetricCard label="Active Products" value={stats.activeProducts} tone="positive" />
          <MetricCard label="Total Revenue" value={formatCurrency(stats.totalRevenue, currency)} tone="positive" />
          <MetricCard label="Active Entitlements" value={stats.activeEntitlements} />
        </div>

        {/* Payout-Gate Entitlement Inspector */}
        <section className="rounded-lg border bg-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                <Search className="h-4 w-4 text-primary" />
                Payout-Gate Entitlement Inspector
              </h2>
              <p className="text-xs text-muted-foreground">
                Live lookup via <code className="font-mono text-[11px]">getPayoutGateEntitlements(traderId, accountId)</code>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={inspectTraderId}
                onChange={(e) => setInspectTraderId(e.target.value)}
                placeholder="Trader ID"
                className="h-8 w-36 font-mono text-xs"
              />
              <Input
                value={inspectAccountId}
                onChange={(e) => setInspectAccountId(e.target.value)}
                placeholder="Account ID"
                className="h-8 w-36 font-mono text-xs"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {(
              [
                { label: "Express Payout", active: inspectedGate.expressPayout },
                { label: "Weekend Trading", active: inspectedGate.weekendTrading },
                { label: "Priority Support", active: inspectedGate.prioritySupport },
                { label: "Custom Leverage", active: inspectedGate.customLeverage },
                { label: "Extended Drawdown", active: inspectedGate.extendedDrawdown },
              ] as const
            ).map((item) => (
              <div
                key={item.label}
                className={`flex items-center justify-between rounded-md border px-3 py-2 text-xs ${
                  item.active
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
                    : "bg-muted/30 text-muted-foreground"
                }`}
              >
                <span className="font-medium">{item.label}</span>
                {item.active ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <span className="text-[10px]">Off</span>
                )}
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Express Payout Gate:{" "}
            <strong className="text-foreground">
              {expressCheck.eligible ? "Eligible for 4h priority rail" : expressCheck.reason ?? "Standard payout SLA"}
            </strong>
          </p>
        </section>

        {/* Add-On Catalog */}
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 text-sm font-semibold">Add-On Catalog</h2>
          <DataTable
            columns={[
              {
                key: "name",
                header: "Product",
                cell: (p) => (
                  <div>
                    <p className="font-medium text-xs">{p.name}</p>
                    <p className="text-[11px] text-muted-foreground">{p.description}</p>
                  </div>
                ),
              },
              { key: "type", header: "Entitlement", cell: (p) => <Badge variant="outline" className="font-mono text-[10px]">{p.entitlementType}</Badge> },
              { key: "price", header: "Price", cell: (p) => <span className="font-mono text-xs font-semibold">{formatCurrency(p.price, p.currency)}</span> },
              { key: "duration", header: "Duration", cell: (p) => <span className="text-xs">{p.durationDays === 0 ? "Lifetime" : `${p.durationDays}d`}</span> },
              { key: "uses", header: "Max Uses", cell: (p) => <span className="text-xs">{p.maxUses === 0 ? "∞" : String(p.maxUses)}</span> },
              {
                key: "enabled",
                header: "Active",
                cell: (p) => (
                  <Switch
                    checked={p.enabled}
                    onCheckedChange={(v) => {
                      updateAddOnProduct(p.id, { enabled: v }, actor);
                      toast({ title: v ? "Add-On Enabled" : "Add-On Disabled", description: p.name });
                    }}
                  />
                ),
              },
            ]}
            data={products}
            rowKey={(p) => p.id}
            pageSize={8}
          />
        </section>

        {/* Purchases & Grants */}
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 text-sm font-semibold">Active Purchases &amp; Grants ({purchases.length})</h2>
          <DataTable
            columns={[
              { key: "addOnName", header: "Add-On", cell: (p) => <span className="font-medium text-xs">{p.addOnName}</span> },
              { key: "traderId", header: "Trader / Account", cell: (p) => <span className="font-mono text-xs">{p.traderId} · {p.accountId}</span> },
              { key: "price", header: "Amount", cell: (p) => <span className="font-mono text-xs">{formatCurrency(p.price, p.currency)}</span> },
              {
                key: "status",
                header: "Status",
                cell: (p) => (
                  <Badge variant={p.status === "active" ? "secondary" : p.status === "refunded" ? "destructive" : "outline"} className="text-[10px] capitalize">
                    {p.status}
                  </Badge>
                ),
              },
              { key: "usesRemaining", header: "Uses Left", cell: (p) => <span className="text-xs">{p.usesRemaining === 0 ? "∞" : String(p.usesRemaining)}</span> },
              {
                key: "actions",
                header: "Actions",
                cell: (p) => (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs text-rose-600"
                    disabled={p.status === "refunded"}
                    onClick={() => {
                      setRefundReason("");
                      setRefundTarget(p);
                    }}
                  >
                    <RotateCcw className="mr-1 h-3 w-3" /> Refund
                  </Button>
                ),
              },
            ]}
            data={purchases}
            rowKey={(p) => p.id}
            pageSize={8}
          />
        </section>
      </PageContent>

      {/* New Add-On Product Modal */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New Add-On Product</DialogTitle>
            <DialogDescription>Add a checkout upgrade backed by live payout-gate entitlements.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddProduct} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Product Name</Label>
              <Input value={pName} onChange={(e) => setPName(e.target.value)} placeholder="e.g. 90% Profit Split Booster" required />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Description</Label>
              <Input value={pDesc} onChange={(e) => setPDesc(e.target.value)} placeholder="Unlocks priority payout rail on funded accounts" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Entitlement Type</Label>
                <Select value={pType} onValueChange={(v) => setPType(v as EntitlementType)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ENTITLEMENT_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>{t}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Price ({currency})</Label>
                <Input type="number" min={1} value={pPrice} onChange={(e) => setPPrice(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Duration Days (0 = lifetime)</Label>
                <Input type="number" min={0} value={pDuration} onChange={(e) => setPDuration(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Max Uses (0 = unlimited)</Label>
                <Input type="number" min={0} value={pMaxUses} onChange={(e) => setPMaxUses(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
              <Button type="submit">Create Product</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Grant Add-On Modal */}
      <Dialog open={grantOpen} onOpenChange={setGrantOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Grant Add-On to Account</DialogTitle>
            <DialogDescription>Activate an entitlement directly on a trader account and emit addon.purchased.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleGrantAddOn} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Add-On Product</Label>
              <Select value={gAddOnId || products[0]?.id || ""} onValueChange={setGAddOnId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} ({formatCurrency(p.price, p.currency)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Filter Tenant Traders &amp; Accounts</Label>
              <Input
                value={grantSearch}
                onChange={(e) => setGrantSearch(e.target.value)}
                placeholder="Search by trader name, email, or account..."
                className="h-8 text-xs"
              />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Trader</Label>
                <Select
                  value={gTraderId}
                  onValueChange={(v) => {
                    setGTraderId(v);
                    const firstAcc = accounts.find((a) => a.traderId === v);
                    if (firstAcc) setGAccountId(firstAcc.id);
                  }}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Select trader..." />
                  </SelectTrigger>
                  <SelectContent>
                    {filteredGrantTraders.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name} ({t.id})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Trading Account</Label>
                <Select value={gAccountId} onValueChange={setGAccountId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Select account..." />
                  </SelectTrigger>
                  <SelectContent>
                    {filteredGrantAccounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.login} · {a.platform} ({a.phase})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setGrantOpen(false)}>Cancel</Button>
              <Button type="submit">Grant Entitlement</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Refund Add-On Confirmation AlertDialog */}
      <AlertDialog
        open={!!refundTarget}
        onOpenChange={(o) => {
          if (!o) {
            setRefundTarget(null);
            setRefundReason("");
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Refund {refundTarget?.addOnName} ({refundTarget ? formatCurrency(refundTarget.price, refundTarget.currency) : ""})?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This revokes the active entitlement on account{" "}
              <span className="font-mono font-semibold">{refundTarget?.accountId}</span> and logs the refund reason to the compliance audit trail.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5 py-1">
            <Label htmlFor="addon-refund-reason" className="text-xs">
              Refund Reason (required, min 5 chars)
            </Label>
            <Textarea
              id="addon-refund-reason"
              rows={2}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="e.g. Duplicate checkout add-on purchase — approved by support lead."
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={refundReason.trim().length < 5}
              className="bg-rose-600 text-white hover:bg-rose-700"
              onClick={() => {
                if (!refundTarget) return;
                if (refundAddOn(refundTarget.id, actor)) {
                  recordAudit({
                    action: "Refunded add-on entitlement",
                    entity: "add-on",
                    entityId: refundTarget.id,
                    summary: `${actor} refunded ${refundTarget.addOnName} (${formatCurrency(refundTarget.price, refundTarget.currency)}) on ${refundTarget.accountId}: ${refundReason.trim()}`,
                    severity: "warning",
                    module: "economics",
                  });
                  toast({
                    title: "Add-On Refunded",
                    description: `${refundTarget.addOnName} refunded & audited for ${refundTarget.accountId}.`,
                    variant: "destructive",
                  });
                }
                setRefundTarget(null);
                setRefundReason("");
              }}
            >
              Confirm Refund
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
