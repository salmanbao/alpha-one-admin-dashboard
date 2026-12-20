"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  DEFAULT_FUTURES_BILLING_STATE,
  computeCmeMonthlyFeeUsd,
  getFuturesBillingVersion,
  publishCrossAppEvent,
  readFuturesBillingState,
  recordFuturesCmeAttestation,
  subscribeFuturesBilling,
  type FuturesSubscriberType,
} from "@pfaas/platform-core";
import { ArrowLeft, CheckCircle2, CreditCard, Database, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { KpiMetricCard, PageHeader } from "@/components/trader/shared";

const TRADER_ID = "TR-1001";
const TRADER_NAME = "Alex Rivera";
const TRADER_EMAIL = "alex.rivera@apexmarkets.io";

const VENDOR_BUNDLES = [
  { id: "RITHMIC-L1", label: "Rithmic Level 1 CME Bundle (Top-of-Book)", feeUsd: 0 },
  { id: "RITHMIC-L2", label: "Rithmic Level 2 Market Depth (DOM)", feeUsd: 29 },
  { id: "TRADOVATE-PRO", label: "Tradovate + CME Depth Add-On", feeUsd: 35 },
  { id: "CQG-DIRECT", label: "CQG Multi-Exchange Direct Feed", feeUsd: 49 },
];

export function ExchangeDataOnboardingPage() {
  const { toast } = useToast();
  const isHydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const version = useSyncExternalStore(subscribeFuturesBilling, getFuturesBillingVersion, () => 0);
  const billingState = (() => {
    void version;
    return isHydrated ? readFuturesBillingState() : DEFAULT_FUTURES_BILLING_STATE;
  })();
  const saved = billingState.attestations[TRADER_ID] ?? DEFAULT_FUTURES_BILLING_STATE.attestations[TRADER_ID];

  const [subscriberType, setSubscriberType] = useState<FuturesSubscriberType>(saved.subscriberType);
  const [exchanges, setExchanges] = useState<string[]>(saved.exchanges);
  const [vendorBundle, setVendorBundle] = useState<string>("RITHMIC-L1");

  const activeBundle = VENDOR_BUNDLES.find((b) => b.id === vendorBundle) ?? VENDOR_BUNDLES[0];
  const exchangeFeeUsd = computeCmeMonthlyFeeUsd(subscriberType, exchanges);
  const totalMonthlyUsd = exchangeFeeUsd + activeBundle.feeUsd;

  const toggleExchange = (ex: string) => {
    setExchanges((prev) => (prev.includes(ex) ? prev.filter((x) => x !== ex) : [...prev, ex]));
  };

  const handleActivate = () => {
    if (exchanges.length === 0) {
      toast({
        title: "Exchange Selection Required",
        description: "Select at least one CME Group exchange (CME, CBOT, NYMEX, or COMEX).",
        variant: "destructive",
      });
      return;
    }
    recordFuturesCmeAttestation({
      traderId: TRADER_ID,
      traderName: TRADER_NAME,
      traderEmail: TRADER_EMAIL,
      subscriberType,
      exchanges,
    });
    emitLifecycle({
      entity: { kind: "futures", id: "cme-data-onboarding" },
      name: "futures.attestation-signed",
      actor: "trader",
      payload: { subscriberType, exchanges, vendorBundle, totalMonthlyUsd },
      key: `cme:${subscriberType}:${vendorBundle}`,
    });
    publishCrossAppEvent({
      type: "futures.billing-updated",
      source: "trader",
      tenantId: "tenant-alpha",
      actor: TRADER_NAME,
      severity: "info",
      title: `Exchange Data Activated (${activeBundle.id})`,
      detail: `${TRADER_NAME} signed ${subscriberType} CME attestation (${exchanges.join(", ")}) at $${totalMonthlyUsd}/mo.`,
      targetView: "futures-economics",
    });
    toast({
      title: "Exchange Data Entitlement Active",
      description: `${activeBundle.label} activated (${exchanges.join(", ")}) at $${totalMonthlyUsd}/mo.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Exchange Data Onboarding & CME Attestation"
        description="Complete CME Group Non-Professional vs. Professional self-certification and activate Rithmic, Tradovate, or CQG market-data routing."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/futures-hub">
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              Back to Futures Hub
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label="CME Attestation"
          value={saved.signed ? "Verified" : "Pending"}
          hint={`${subscriberType === "non_professional" ? "Non-Professional" : "Professional"} status`}
          tone={saved.signed ? "positive" : "warning"}
          icon={<ShieldCheck className="h-4 w-4 text-emerald-500" />}
        />
        <KpiMetricCard
          label="Data Vendor Feed"
          value={activeBundle.id}
          hint={activeBundle.label}
          icon={<Database className="h-4 w-4 text-primary" />}
        />
        <KpiMetricCard
          label="Monthly Pass-Through"
          value={`$${totalMonthlyUsd}/mo`}
          hint={`Exchange $${exchangeFeeUsd} + Vendor $${activeBundle.feeUsd}`}
          icon={<CreditCard className="h-4 w-4 text-primary" />}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Step 1 · CME Subscriber Classification</CardTitle>
          <CardDescription>
            Required prior to unlocking live Globex order routing on Rithmic, Tradovate, or ProjectX.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setSubscriberType("non_professional")}
              className={`rounded-xl border p-4 text-left transition ${
                subscriberType === "non_professional"
                  ? "border-primary bg-primary/10"
                  : "border-border hover:bg-muted/30"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Non-Professional Trader</span>
                <Badge variant="secondary">$0/mo Exchange Fee</Badge>
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Individual trading proprietary evaluation or personal funds; not registered with CFTC, NFA, FINRA, or SEC.
              </p>
            </button>
            <button
              type="button"
              onClick={() => setSubscriberType("professional")}
              className={`rounded-xl border p-4 text-left transition ${
                subscriberType === "professional"
                  ? "border-primary bg-primary/10"
                  : "border-border hover:bg-muted/30"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Professional Subscriber</span>
                <Badge variant="outline">$135/mo per Exchange</Badge>
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Institutional desk, RIA, or regulated entity subject to CME professional exchange tariff schedules.
              </p>
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-foreground">Step 2 · Exchange Entitlements</div>
              <div className="flex flex-wrap gap-2">
                {(["CME", "CBOT", "NYMEX", "COMEX"] as const).map((ex) => {
                  const selected = exchanges.includes(ex);
                  return (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => toggleExchange(ex)}
                      className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-semibold transition ${
                        selected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      {ex}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-foreground">Step 3 · Data Vendor Routing Bundle</div>
              <Select value={vendorBundle} onValueChange={setVendorBundle}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VENDOR_BUNDLES.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.label} (${b.feeUsd}/mo)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/25 p-4 text-xs">
            <div>
              <div className="font-semibold text-foreground">
                Total Monthly Market-Data Pass-Through: ${totalMonthlyUsd}/mo
              </div>
              <div className="text-muted-foreground">
                Exchanges: {exchanges.join(", ") || "None"} · Vendor: {activeBundle.label}
              </div>
            </div>
            <Button onClick={handleActivate} className="gap-1.5">
              <CheckCircle2 className="h-4 w-4" />
              Certify &amp; Activate Market Data
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
