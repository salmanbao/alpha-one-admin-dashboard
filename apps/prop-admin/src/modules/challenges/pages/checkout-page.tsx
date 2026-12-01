"use client";

/**
 * Checkout — order review + payment for a new challenge.
 *
 * Dynamically resolves payment methods provisioned by Platform Admin AND
 * enabled by the Prop Firm Admin (`useActiveTraderMethods`), respecting
 * currency, order amount limits, custom labels, fee pass-through, and KYC gates.
 */

import { useEffect, useRef, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { useActiveTraderMethods } from "@/lib/platform/checkout-methods-hook";
import { Page, PageHeader, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/components/platform/status";
import {
  ShoppingCart,
  ShieldCheck,
  ArrowRight,
  Check,
  AlertTriangle,
  RotateCcw,
  CreditCard,
  LifeBuoy,
  Settings2,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import type { CheckoutMethodId } from "@pfaas/platform-core";

const paymentFailureReasons = [
  {
    code: "insufficient_funds",
    title: "Insufficient funds",
    detail: "Your card or account doesn't have enough balance to cover this purchase.",
    fix: "Check your balance, or pick a different payment method below.",
  },
  {
    code: "card_declined",
    title: "Card declined",
    detail: "Your bank or card issuer declined this transaction.",
    fix: "Contact your bank to approve the charge, or try another card.",
  },
  {
    code: "expired_card",
    title: "Card expired",
    detail: "The expiry date on the card has passed, so the issuer rejected the charge.",
    fix: "Update the expiry date (and CVC) to the current values on your card, then pay again.",
  },
  {
    code: "network_timeout",
    title: "Network timeout",
    detail: "The payment didn't complete because the connection dropped.",
    fix: "Check your internet connection and try again — your card was not charged.",
  },
] as const;

type PaymentFailureCode = (typeof paymentFailureReasons)[number]["code"];

function PaymentFailurePanel({
  reason,
  methodLabel,
  amountLabel,
  orderLabel,
  onRetrySameMethod,
  onChangeMethod,
  onContactSupport,
}: {
  reason: PaymentFailureCode;
  methodLabel: string;
  amountLabel: string;
  orderLabel: string;
  onRetrySameMethod: () => void;
  onChangeMethod: () => void;
  onContactSupport: () => void;
}) {
  const info = paymentFailureReasons.find((r) => r.code === reason)!;

  return (
    <Card className="border-rose-500/40 bg-rose-50/60 dark:bg-rose-950/20">
      <CardContent className="space-y-4 p-4">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-100 dark:bg-rose-950/40">
            <AlertTriangle className="h-5 w-5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-rose-700 dark:text-rose-400">
                Payment failed — {info.title}
              </p>
              <Badge variant="outline" className="font-mono text-[10px] text-rose-600 dark:text-rose-400">
                {reason}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {info.detail} — your account was not charged.
            </p>
            <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Order</dt>
                <dd className="font-medium">{orderLabel}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Amount</dt>
                <dd className="font-medium tabular-nums">{amountLabel}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Payment method</dt>
                <dd className="font-medium">{methodLabel}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Failure code</dt>
                <dd className="font-mono">{reason}</dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="rounded-md border border-rose-500/20 bg-background/60 p-3">
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            How to fix this
          </p>
          <ol className="space-y-1.5">
            {[
              { title: info.fix, note: "Most failures clear on retry or with a different method." },
              {
                title: "Try a different payment method",
                note: "Switch to another enabled payment option below — a different issuer or network often works.",
              },
              {
                title: "Contact support if it persists",
                note: "We'll verify the payment manually and provision your challenge.",
              },
            ].map((s, i) => (
              <li key={s.title} className="flex items-start gap-2 text-xs">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-bold">
                  {i + 1}
                </span>
                <div>
                  <p className="font-medium">{s.title}</p>
                  <p className="text-muted-foreground">{s.note}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={onRetrySameMethod}>
            <RotateCcw className="mr-1 h-4 w-4" /> Try again with {methodLabel}
          </Button>
          <Button size="sm" variant="outline" onClick={onChangeMethod}>
            <CreditCard className="mr-1 h-4 w-4" /> Change payment method
          </Button>
          <Button size="sm" variant="outline" onClick={onContactSupport}>
            <LifeBuoy className="mr-1 h-4 w-4" /> Contact support
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function MethodSpecificFields({
  methodId,
  cryptoAsset,
  onCryptoAssetChange,
  apmChoice,
  onApmChoiceChange,
}: {
  methodId: CheckoutMethodId;
  cryptoAsset: string;
  onCryptoAssetChange: (v: string) => void;
  apmChoice: string;
  onApmChoiceChange: (v: string) => void;
}) {
  if (methodId === "card") {
    return (
      <div className="space-y-2 rounded-md border bg-muted/20 p-3">
        <div>
          <Label className="text-xs">Card number</Label>
          <Input placeholder="4242 4242 4242 4242" className="text-sm" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label className="text-xs">Expiry</Label>
            <Input placeholder="12/28" className="text-sm" />
          </div>
          <div>
            <Label className="text-xs">CVC</Label>
            <Input placeholder="123" className="text-sm" />
          </div>
        </div>
      </div>
    );
  }

  if (methodId === "crypto") {
    return (
      <div className="space-y-2 rounded-md border bg-muted/20 p-3">
        <Label className="text-xs">Network / Asset</Label>
        <div className="flex flex-wrap gap-2">
          {["USDT (TRC-20)", "USDC (ERC-20)", "BTC", "SOL"].map((asset) => (
            <Button
              key={asset}
              type="button"
              size="sm"
              variant={cryptoAsset === asset ? "default" : "outline"}
              className="h-7 text-xs"
              onClick={() => onCryptoAssetChange(asset)}
            >
              {asset}
            </Button>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">
          Locked exchange quote generated for 15 minutes after clicking Pay.
        </p>
      </div>
    );
  }

  if (methodId === "paypal" || methodId === "skrill") {
    return (
      <div className="space-y-2 rounded-md border bg-muted/20 p-3">
        <div>
          <Label className="text-xs">
            {methodId === "paypal" ? "PayPal Account Email" : "Skrill Wallet Email"}
          </Label>
          <Input
            type="email"
            placeholder="trader@example.com"
            className="text-sm"
          />
        </div>
        <p className="text-[11px] text-muted-foreground">
          You will authorize the charge in a secure {methodId === "paypal" ? "PayPal" : "Skrill"} window.
        </p>
      </div>
    );
  }

  if (methodId === "apple_google_pay") {
    return (
      <div className="rounded-md border bg-muted/20 p-3 text-xs text-muted-foreground">
        Biometric Apple Pay / Google Pay token sheet launches when you proceed to payment.
      </div>
    );
  }

  if (methodId === "bank_transfer") {
    return (
      <div className="space-y-2 rounded-md border bg-muted/20 p-3">
        <div>
          <Label className="text-xs">Account Holder / Wire Reference</Label>
          <Input placeholder="Full legal name matching KYC" className="text-sm" />
        </div>
        <p className="text-[11px] text-muted-foreground">
          Dedicated IBAN / SWIFT instructions and unique reference code are issued immediately after order creation.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-md border bg-muted/20 p-3">
      <Label className="text-xs">Regional Payment Method</Label>
      <div className="flex flex-wrap gap-2">
        {["iDEAL", "PIX", "Klarna", "Bancontact"].map((opt) => (
          <Button
            key={opt}
            type="button"
            size="sm"
            variant={apmChoice === opt ? "default" : "outline"}
            className="h-7 text-xs"
            onClick={() => onApmChoiceChange(opt)}
          >
            {opt}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function CheckoutPage() {
  const { runtime, navigate, router } = usePlatform();
  const tenantId = runtime.tenant?.id ?? "tenant-alpha";
  const tenantName = runtime.tenant?.name ?? "Alpha Capital";
  const currency = runtime.tenant?.currency ?? "USD";

  const challenge = {
    name: (router.params?.challengeName as string) || "2-Step Standard",
    accountSize: Number(router.params?.accountSize) || 100000,
    price: Number(router.params?.price) || 990,
  };

  const [promo, setPromo] = useState("");
  const discount =
    promo.toUpperCase() === "WELCOME10" ? Math.round(challenge.price * 0.1) : 0;
  const tax = Math.round((challenge.price - discount) * 0.05);
  const baseTotal = challenge.price - discount + tax;

  const activeMethods = useActiveTraderMethods(tenantId, currency, baseTotal);

  const [method, setMethod] = useState<CheckoutMethodId | "">(
    activeMethods[0]?.id ?? "",
  );
  const [cryptoAsset, setCryptoAsset] = useState("USDT (TRC-20)");
  const [apmChoice, setApmChoice] = useState("iDEAL");

  // Keep selected method aligned with currently enabled methods
  const selectedMethod =
    activeMethods.find((m) => m.id === method) ?? activeMethods[0] ?? null;
  const activeMethodId = selectedMethod?.id ?? "";

  useEffect(() => {
    if (activeMethodId && activeMethodId !== method) {
      setMethod(activeMethodId);
    }
  }, [activeMethodId, method]);

  const surcharge = selectedMethod?.passFeeToTrader
    ? Math.round(baseTotal * (selectedMethod.traderFeeSurchargePct / 100) * 100) /
      100
    : 0;
  const total = baseTotal + surcharge;

  const [processing, setProcessing] = useState(false);
  const [paymentFailed, setPaymentFailed] = useState<{
    reason: PaymentFailureCode;
  } | null>(null);

  const methodCardRef = useRef<HTMLDivElement>(null);
  const [methodFocusNonce, setMethodFocusNonce] = useState(0);
  useEffect(() => {
    if (methodFocusNonce === 0) return;
    methodCardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    methodCardRef.current?.focus({ preventScroll: true });
  }, [methodFocusNonce]);

  const methodLabel = selectedMethod?.displayLabel ?? "Unavailable";
  const amountLabel = formatCurrency(total, currency);
  const orderLabel = `${challenge.name} · ${formatCurrency(challenge.accountSize, currency)}`;

  function pay() {
    if (!selectedMethod) {
      toast({
        title: "No payment method available",
        description:
          "Contact the firm administrator to enable a checkout payment method.",
        variant: "destructive",
      });
      return;
    }
    setPaymentFailed(null);
    setProcessing(true);
    setTimeout(() => {
      setProcessing(false);
      if (Math.random() > 0.75) {
        const picked =
          paymentFailureReasons[
            Math.floor(Math.random() * paymentFailureReasons.length)
          ];
        setPaymentFailed({ reason: picked.code });
      } else {
        navigate("purchase-completed", {
          orderId: `ORD-${Math.floor(40000 + Math.random() * 50000)}`,
          amount: String(total),
          method: methodLabel,
          challengeName: challenge.name,
        });
      }
    }, 900);
  }

  return (
    <Page>
      <PageHeader
        title="Checkout"
        description={`Review your ${tenantName} order and select an enabled payment method.`}
        icon={ShoppingCart}
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigate("checkout-providers")}
          >
            <Settings2 className="mr-1.5 h-3.5 w-3.5" />
            Manage Payment Methods
          </Button>
        }
      />
      <PageContent>
        {paymentFailed && (
          <div className="mb-4">
            <PaymentFailurePanel
              reason={paymentFailed.reason}
              methodLabel={methodLabel}
              amountLabel={amountLabel}
              orderLabel={orderLabel}
              onRetrySameMethod={() => pay()}
              onChangeMethod={() => {
                setPaymentFailed(null);
                setMethodFocusNonce((n) => n + 1);
                toast({
                  title: "Choose a different payment method",
                  description: `${methodLabel} is still selected — pick another, then pay again.`,
                });
              }}
              onContactSupport={() => {
                const info = paymentFailureReasons.find(
                  (r) => r.code === paymentFailed.reason,
                )!;
                navigate("support-tickets");
                toast({
                  title: "Support tickets opened",
                  description:
                    "Reference this failed payment when you file the ticket: " +
                    info.title +
                    ".",
                });
              }}
            />
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
          <div className="space-y-4">
            {/* Order summary */}
            <Card>
              <CardHeader className="pb-2">
                <span className="text-sm font-medium">Order summary</span>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Challenge</span>
                  <span className="font-medium">{challenge.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Account size</span>
                  <span className="font-medium tabular-nums">
                    {formatCurrency(challenge.accountSize, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Price</span>
                  <span className="font-medium tabular-nums">
                    {formatCurrency(challenge.price, currency)}
                  </span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-emerald-600">
                    <span>Discount (WELCOME10)</span>
                    <span className="tabular-nums">
                      -{formatCurrency(discount, currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Taxes &amp; platform fees</span>
                  <span className="font-medium tabular-nums">
                    {formatCurrency(tax, currency)}
                  </span>
                </div>
                {surcharge > 0 && selectedMethod && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">
                      {selectedMethod.displayLabel} processing fee (
                      {selectedMethod.traderFeeSurchargePct}%)
                    </span>
                    <span className="font-medium tabular-nums">
                      {formatCurrency(surcharge, currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t pt-2 text-base font-bold">
                  <span>Total</span>
                  <span className="tabular-nums">
                    {formatCurrency(total, currency)}
                  </span>
                </div>
              </CardContent>
            </Card>

            {/* Payment method */}
            <div
              ref={methodCardRef}
              tabIndex={-1}
              aria-label="Payment method — choose how to pay"
              className="rounded-md outline-none"
            >
              <Card>
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <span className="text-sm font-medium">Payment method</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {activeMethods.length} enabled for {currency}
                  </span>
                </CardHeader>
                <CardContent className="space-y-3">
                  {activeMethods.length === 0 ? (
                    <div className="space-y-3 rounded-lg border border-amber-500/40 bg-amber-50/40 p-4 dark:bg-amber-950/20">
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                        <div className="space-y-1">
                          <p className="text-sm font-semibold text-foreground">
                            No checkout payment methods enabled
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {tenantName} currently has no active payment methods eligible for{" "}
                            {formatCurrency(baseTotal, currency)}. Enable a platform-provisioned method in Checkout Payment Methods or contact support.
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => navigate("checkout-providers")}
                        >
                          <Settings2 className="mr-1.5 h-3.5 w-3.5" />
                          Configure Payment Methods
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => navigate("support-tickets")}
                        >
                          <LifeBuoy className="mr-1.5 h-3.5 w-3.5" />
                          Contact Support
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {activeMethods.map((m) => {
                          const isSelected = selectedMethod?.id === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setMethod(m.id)}
                              className={`flex flex-col items-start gap-1 rounded-md border p-3 text-left transition ${
                                isSelected
                                  ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                                  : "hover:bg-muted/40"
                              }`}
                            >
                              <div className="flex w-full items-center justify-between gap-2">
                                <span className="flex items-center gap-1.5 text-sm font-medium">
                                  {isSelected && (
                                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                                  )}
                                  {m.displayLabel}
                                </span>
                                {m.badgeText && (
                                  <Badge
                                    variant="secondary"
                                    className="px-1.5 py-0 text-[10px]"
                                  >
                                    {m.badgeText}
                                  </Badge>
                                )}
                              </div>
                              <span className="text-[11px] text-muted-foreground">
                                {m.subtitle}
                              </span>
                              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[10px] text-muted-foreground">
                                <span>{m.processorName}</span>
                                {m.environment === "sandbox" && (
                                  <Badge
                                    variant="outline"
                                    className="px-1 py-0 text-[9px] text-amber-600"
                                  >
                                    Sandbox
                                  </Badge>
                                )}
                                {m.kycRequiredBeforeCheckout && (
                                  <Badge
                                    variant="outline"
                                    className="px-1 py-0 text-[9px]"
                                  >
                                    KYC Required
                                  </Badge>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {selectedMethod && (
                        <MethodSpecificFields
                          methodId={selectedMethod.id}
                          cryptoAsset={cryptoAsset}
                          onCryptoAssetChange={setCryptoAsset}
                          apmChoice={apmChoice}
                          onApmChoiceChange={setApmChoice}
                        />
                      )}
                    </>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Promo code */}
            <Card>
              <CardContent className="flex items-center gap-2 p-3">
                <Input
                  placeholder="Promo code (try WELCOME10)"
                  value={promo}
                  onChange={(e) => setPromo(e.target.value)}
                  className="text-sm"
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    toast({
                      title: discount > 0 ? "Promo applied!" : "Invalid code",
                      description:
                        discount > 0 ? "10% discount applied" : "Try WELCOME10",
                    })
                  }
                >
                  Apply
                </Button>
              </CardContent>
            </Card>
          </div>

          {/* Trust + CTA */}
          <div className="space-y-4">
            <Card className="border-emerald-500/20 bg-emerald-50/30 dark:bg-emerald-950/10">
              <CardContent className="space-y-2 p-4">
                <p className="flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="h-4 w-4" /> Secure payment
                </p>
                <p className="text-xs text-muted-foreground">
                  Your payment is routed through {selectedMethod ? selectedMethod.processorName : "an encrypted PSP rail"}. We never store raw card credentials.
                </p>
                <div className="space-y-1 text-xs text-muted-foreground">
                  <p>· Challenge terms accepted at checkout</p>
                  <p>· Refund available before account activation</p>
                  <p>· 30-day evaluation period starts on first trade</p>
                </div>
              </CardContent>
            </Card>

            <Button
              size="lg"
              className="w-full"
              onClick={pay}
              disabled={processing || !selectedMethod}
            >
              {processing
                ? "Processing payment…"
                : !selectedMethod
                  ? "No payment method enabled"
                  : paymentFailed
                    ? `Try again — ${amountLabel}`
                    : `Pay ${amountLabel} & Start Challenge`}
              {!processing && selectedMethod && (
                <ArrowRight className="ml-1 h-4 w-4" />
              )}
            </Button>
            <p className="text-center text-[11px] text-muted-foreground">
              {paymentFailed
                ? `Retries with ${methodLabel} — switch methods on the left if it fails again.`
                : "You'll only be charged once — failed attempts are never billed."}
            </p>
          </div>
        </div>
      </PageContent>
    </Page>
  );
}
