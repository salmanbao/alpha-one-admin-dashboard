"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Download,
  FileCheck2,
  FileText,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
  Unlock,
} from "lucide-react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  DEFAULT_ESIGN_TAX_STATE,
  computeSaltedAuditHash,
  getEsignTaxVersion,
  getSignedAgreementsVersion,
  publishCrossAppEvent,
  readEsignTaxState,
  readSignedAgreements,
  saveSignedAgreement,
  subscribeEsignTax,
  subscribeSignedAgreements,
  syncTraderAgreementToEsignEnvelope,
  validateTaxSubmission,
  type SignedAgreementRecord,
} from "@pfaas/platform-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { PageHeader, formatUsd } from "@/components/trader/shared";
import { getActiveAccount, useTraderStore } from "@/lib/trader-store";

const CONTRACT_VERSION = "FTA-2026.4-REV2";

const TAX_COUNTRIES = [
  "United States",
  "United Kingdom",
  "Germany",
  "United Arab Emirates",
  "Canada",
  "Australia",
  "Singapore",
  "Netherlands",
  "France",
  "Spain",
];

export function FundedAgreementPage() {
  const store = useTraderStore();
  const activeAccount = getActiveAccount(store);
  const { toast } = useToast();

  const isHydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const agreementsVersion = useSyncExternalStore(
    subscribeSignedAgreements,
    getSignedAgreementsVersion,
    () => 0,
  );
  const signedMap = useMemo(() => {
    if (!isHydrated) return {};
    void agreementsVersion;
    return readSignedAgreements();
  }, [agreementsVersion, isHydrated]);

  const esignVersion = useSyncExternalStore(
    subscribeEsignTax,
    getEsignTaxVersion,
    () => 0,
  );
  const esignConfig = useMemo(() => {
    void esignVersion;
    return isHydrated ? readEsignTaxState() : DEFAULT_ESIGN_TAX_STATE;
  }, [esignVersion, isHydrated]);
  const esignProviderLabel =
    esignConfig.provider === "docusign"
      ? "DocuSign"
      : esignConfig.provider === "pandadoc"
        ? "PandaDoc"
        : "Dropbox Sign";

  const eligibleAccounts = useMemo(() => {
    const funded = store.accounts.filter(
      (a) => a.phase === "funded" || a.status === "passed" || a.id === activeAccount.id,
    );
    return funded.length > 0 ? funded : store.accounts;
  }, [store.accounts, activeAccount.id]);

  const [selectedAccountId, setSelectedAccountId] = useState(
    eligibleAccounts[0]?.id ?? activeAccount.id,
  );
  const selectedAccount =
    eligibleAccounts.find((a) => a.id === selectedAccountId) ?? activeAccount;
  const existingSigned: SignedAgreementRecord | undefined = signedMap[selectedAccount.id];

  const [signerName, setSignerName] = useState(store.profile.fullName || "Alex Rivera");
  const [agreeContractor, setAgreeContractor] = useState(true);
  const [agreeRiskRules, setAgreeRiskRules] = useState(true);
  const [agreeTaxCompliance, setAgreeTaxCompliance] = useState(true);

  const [residencyMode, setResidencyMode] = useState<"us" | "non_us">("non_us");
  const [taxCountry, setTaxCountry] = useState<string>(() => {
    const profileCountry = store.profile.country;
    return TAX_COUNTRIES.includes(profileCountry) && profileCountry !== "United States"
      ? profileCountry
      : "United Kingdom";
  });
  const [tinValue, setTinValue] = useState("");
  const [treatyArticle, setTreatyArticle] = useState("Article 7 — Business Profits (0% Withholding)");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSignAndUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (signerName.trim().length < 3) {
      setErrorMsg("Enter your full legal name matching your verified KYC identity.");
      return;
    }
    if (!agreeContractor || !agreeRiskRules || !agreeTaxCompliance) {
      setErrorMsg("You must acknowledge all three legal & compliance clauses to proceed.");
      return;
    }

    const taxValidation = validateTaxSubmission({
      isUsPerson: residencyMode === "us",
      legalName: signerName,
      country: residencyMode === "us" ? "United States" : taxCountry,
      tinOrSsn: tinValue,
      treatyCountry: residencyMode === "non_us" ? taxCountry : undefined,
    });

    if (!taxValidation.valid) {
      setErrorMsg(taxValidation.error ?? "Invalid tax identification details.");
      return;
    }

    const signedAt = new Date().toISOString();
    const ipAddress = "185.214.42.19";
    const auditHash = computeSaltedAuditHash(
      `${selectedAccount.id}|${CONTRACT_VERSION}|${signerName}|${taxValidation.formType}|${signedAt}`,
      "pfaas-contract-seal",
    );

    const record: SignedAgreementRecord = {
      accountId: selectedAccount.id,
      contractVersion: CONTRACT_VERSION,
      signerFullName: signerName.trim(),
      signerEmail: store.profile.email,
      signedAt,
      ipAddress,
      auditHash,
      taxFormType: taxValidation.formType,
      taxCountry: residencyMode === "us" ? "United States" : taxCountry,
      taxTinMasked: taxValidation.maskedTin,
      taxSubmittedAt: signedAt,
      credentialsUnlocked: true,
    };

    saveSignedAgreement(record);
    syncTraderAgreementToEsignEnvelope({
      accountId: selectedAccount.id,
      traderName: record.signerFullName,
      traderEmail: record.signerEmail,
      taxFormType: record.taxFormType,
    });

    emitLifecycle({
      entity: { kind: "contract", id: selectedAccount.id },
      name: "contract.signed",
      actor: "trader",
      payload: {
        contractVersion: CONTRACT_VERSION,
        auditHash,
        signerFullName: record.signerFullName,
      },
      key: `${CONTRACT_VERSION}:${selectedAccount.id}`,
    });

    emitLifecycle({
      entity: { kind: "contract", id: selectedAccount.id },
      name: "tax-form.submitted",
      actor: "trader",
      payload: {
        taxFormType: record.taxFormType,
        taxCountry: record.taxCountry,
        taxTinMasked: record.taxTinMasked,
      },
      key: `tax:${record.taxFormType}:${selectedAccount.id}`,
    });

    publishCrossAppEvent({
      type: "contract.signed",
      source: "trader",
      tenantId: "tenant-alpha",
      actor: record.signerFullName,
      title: `Funded Agreement & ${record.taxFormType} Signed (${selectedAccount.id})`,
      detail: `Audit hash ${auditHash.slice(0, 14)}… archived; funded credentials unlocked.`,
      severity: "info",
      targetView: "kyc-reviews",
    });

    toast({
      title: "Funded Trader Agreement Signed & Credentials Unlocked",
      description: `${record.taxFormType} verified and sealed under SHA-256 audit hash ${auditHash.slice(0, 12)}…`,
    });
  };

  const handleDownloadReceipt = () => {
    if (!existingSigned) return;
    const text = [
      "APEX MARKETS — SIGNED FUNDED TRADER AGREEMENT & TAX ATTESTATION",
      "===============================================================",
      `Account ID:        ${existingSigned.accountId}`,
      `Contract Version:  ${existingSigned.contractVersion}`,
      `Legal Signatory:   ${existingSigned.signerFullName} (${existingSigned.signerEmail})`,
      `Signed At (UTC):   ${existingSigned.signedAt}`,
      `Client IP Address: ${existingSigned.ipAddress}`,
      `Tax Form Filed:    ${existingSigned.taxFormType} (${existingSigned.taxCountry})`,
      `Masked TIN/FTIN:   ${existingSigned.taxTinMasked}`,
      `SHA-256 Audit Seal: ${existingSigned.auditHash}`,
      `Credentials State: UNLOCKED`,
    ].join("\n");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ApexMarkets-${existingSigned.accountId}-${existingSigned.taxFormType}-Receipt.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Funded Trader Agreement & Tax Compliance Gate"
        description="Execute your Independent Contractor Agreement and IRS W-9 / W-8BEN tax form to unlock funded account trading credentials and enable profit-split disbursements."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/trading-credentials">
                <KeyRound className="me-1.5 h-3.5 w-3.5" />
                Platform Credentials
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/documents">
                <FileText className="me-1.5 h-3.5 w-3.5" />
                Document Vault
              </Link>
            </Button>
          </div>
        }
      />

      {/* Account Selector & Gate Status */}
      <Card>
        <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <Label htmlFor="agreement-account" className="text-xs text-muted-foreground">
              Select Evaluation / Funded Account
            </Label>
            <Select value={selectedAccount.id} onValueChange={setSelectedAccountId}>
              <SelectTrigger id="agreement-account" className="w-full sm:w-80">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {eligibleAccounts.map((acc) => (
                  <SelectItem key={acc.id} value={acc.id}>
                    {acc.id} · {acc.label} ({formatUsd(acc.startingBalance)})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-lg border border-border/80 bg-muted/30 px-3 py-2 text-xs">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                E-Sign Connector
              </div>
              <div className="font-mono font-semibold text-foreground">
                {esignProviderLabel} · {esignConfig.templateId}
              </div>
            </div>
            <div className="rounded-lg border border-border/80 bg-muted/30 px-3 py-2 text-xs">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Contract Version
              </div>
              <div className="font-mono font-semibold text-foreground">{esignConfig.templateVersion}</div>
            </div>
            <div className="rounded-lg border border-border/80 bg-muted/30 px-3 py-2 text-xs">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Credentials Gate
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 font-semibold">
                {existingSigned ? (
                  <>
                    <Unlock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-emerald-700 dark:text-emerald-400">Unlocked</span>
                  </>
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                    <span className="text-amber-700 dark:text-amber-400">Awaiting E-Sign &amp; Tax</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {existingSigned ? (
        <Card className="border-emerald-500/40 bg-emerald-500/[0.04]">
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                  <FileCheck2 className="h-5 w-5" />
                </div>
                <div>
                  <CardTitle className="text-base">
                    Agreement Executed &amp; {existingSigned.taxFormType} Archived
                  </CardTitle>
                  <CardDescription>
                    Signed by {existingSigned.signerFullName} on{" "}
                    {new Date(existingSigned.signedAt).toLocaleString()} UTC
                  </CardDescription>
                </div>
              </div>
              <Badge className="bg-emerald-600 text-white">Credentials Unlocked</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border bg-card p-3">
                <div className="text-[11px] text-muted-foreground">Tax Form Filed</div>
                <div className="mt-1 font-mono text-sm font-semibold">
                  {existingSigned.taxFormType} · {existingSigned.taxCountry}
                </div>
              </div>
              <div className="rounded-lg border bg-card p-3">
                <div className="text-[11px] text-muted-foreground">Masked TIN / FTIN</div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                  {existingSigned.taxTinMasked}
                </div>
              </div>
              <div className="rounded-lg border bg-card p-3">
                <div className="text-[11px] text-muted-foreground">Signing IP</div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                  {existingSigned.ipAddress}
                </div>
              </div>
              <div className="rounded-lg border bg-card p-3">
                <div className="text-[11px] text-muted-foreground">SHA-256 Audit Seal</div>
                <div className="mt-1 truncate font-mono text-xs font-semibold">
                  {existingSigned.auditHash}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Button onClick={handleDownloadReceipt} variant="outline" size="sm">
                <Download className="me-1.5 h-3.5 w-3.5" />
                Download Signed Audit Receipt
              </Button>
              <Button asChild size="sm">
                <Link href="/trading-credentials">
                  <KeyRound className="me-1.5 h-3.5 w-3.5" />
                  View Unlocked Funded Credentials
                </Link>
              </Button>
              <Button asChild variant="secondary" size="sm">
                <Link href="/payout-request">Request First Payout</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <form onSubmit={handleSignAndUnlock} className="grid gap-6 lg:grid-cols-12">
          {/* Left: Legal Contract Preview */}
          <Card className="min-w-0 lg:col-span-7">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileText className="h-4 w-4 text-primary" />
                Independent Contractor Funded Trader Agreement ({CONTRACT_VERSION})
              </CardTitle>
              <CardDescription>
                Review the key commercial, risk-engine, and payout settlement covenants before signing.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="max-h-80 space-y-3 overflow-y-auto rounded-lg border bg-muted/25 p-4 text-xs leading-relaxed text-muted-foreground">
                <p className="font-semibold text-foreground">
                  1. Independent Contractor Relationship &amp; Simulated-to-Live Allocation
                </p>
                <p>
                  Apex Markets Capital Ltd. (&ldquo;Firm&rdquo;) engages Trader as an independent
                  contractor to execute market strategies on virtual funded account{" "}
                  <strong className="font-mono text-foreground">{selectedAccount.id}</strong>{" "}
                  ({formatUsd(selectedAccount.startingBalance)}). Firm retains sole discretion to
                  mirror or graduate Trader&apos;s order flow to institutional A-Book liquidity
                  venues under Section 8.
                </p>
                <p className="font-semibold text-foreground">
                  2. Profit Split, Payout Schedule &amp; High-Water Mark
                </p>
                <p>
                  Trader receives <strong className="text-foreground">{selectedAccount.profitSplitPct}%</strong>{" "}
                  of eligible net realized gains generated above starting capital, subject to daily
                  loss ({selectedAccount.maxDailyLossPct}%) and maximum drawdown ({selectedAccount.maxDrawdownPct}%)
                  guardrails. Payouts settle within 24–48 business hours following compliance review.
                </p>
                <p className="font-semibold text-foreground">
                  3. Prohibited Execution Practices &amp; Chargeback Covenant
                </p>
                <p>
                  Latency arbitrage, cross-account opposing hedging across separate Trader accounts,
                  third-party account management, or bad-faith payment disputes/chargebacks trigger
                  immediate account termination, profit forfeiture, and reporting to industry
                  consortium fraud registries.
                </p>
                <p className="font-semibold text-foreground">
                  4. Tax Reporting (IRS Form 1099-NEC / W-8BEN Certificate of Foreign Status)
                </p>
                <p>
                  Trader assumes sole tax liability for contractor disbursements in their jurisdiction
                  of residence and certifies under penalties of perjury that the W-9 or W-8BEN
                  information submitted concurrently is accurate.
                </p>
              </div>

              <div className="space-y-2.5 pt-1">
                <label className="flex items-start gap-2.5 text-xs">
                  <Checkbox
                    checked={agreeContractor}
                    onCheckedChange={(v) => setAgreeContractor(Boolean(v))}
                    aria-label="Acknowledge independent contractor terms"
                  />
                  <span>
                    I have read and accept the Independent Contractor Funded Trader Agreement ({CONTRACT_VERSION}).
                  </span>
                </label>
                <label className="flex items-start gap-2.5 text-xs">
                  <Checkbox
                    checked={agreeRiskRules}
                    onCheckedChange={(v) => setAgreeRiskRules(Boolean(v))}
                    aria-label="Acknowledge drawdown and anti-hedging rules"
                  />
                  <span>
                    I acknowledge the drawdown limits, news-window rules, and cross-account hedging prohibition.
                  </span>
                </label>
                <label className="flex items-start gap-2.5 text-xs">
                  <Checkbox
                    checked={agreeTaxCompliance}
                    onCheckedChange={(v) => setAgreeTaxCompliance(Boolean(v))}
                    aria-label="Certify tax status under penalties of perjury"
                  />
                  <span>
                    Under penalties of perjury, I certify that the tax residency and TIN/FTIN provided are true and complete.
                  </span>
                </label>
              </div>
            </CardContent>
          </Card>

          {/* Right: Conditional W-9 / W-8BEN + E-Signature */}
          <Card className="min-w-0 lg:col-span-5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4 text-primary" />
                Tax Status (W-9 / W-8BEN) &amp; E-Signature
              </CardTitle>
              <CardDescription>
                Required before funded credentials are released.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs">Tax Residency Classification</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setResidencyMode("non_us");
                      if (taxCountry === "United States") setTaxCountry("United Kingdom");
                    }}
                    className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                      residencyMode === "non_us"
                        ? "border-primary bg-primary/10 font-semibold text-foreground"
                        : "border-border text-muted-foreground hover:bg-muted/40"
                    }`}
                  >
                    <div>Non-US Individual</div>
                    <div className="font-mono text-[10px] text-muted-foreground">Form W-8BEN</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setResidencyMode("us");
                      setTaxCountry("United States");
                    }}
                    className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                      residencyMode === "us"
                        ? "border-primary bg-primary/10 font-semibold text-foreground"
                        : "border-border text-muted-foreground hover:bg-muted/40"
                    }`}
                  >
                    <div>US Person / Entity</div>
                    <div className="font-mono text-[10px] text-muted-foreground">Form W-9</div>
                  </button>
                </div>
              </div>

              {residencyMode === "non_us" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="tax-country" className="text-xs">
                    Country of Tax Residence
                  </Label>
                  <Select value={taxCountry} onValueChange={setTaxCountry}>
                    <SelectTrigger id="tax-country" className="w-full">
                      <SelectValue placeholder="Select country" />
                    </SelectTrigger>
                    <SelectContent>
                      {TAX_COUNTRIES.filter((c) => c !== "United States").map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor="tax-tin" className="text-xs">
                  {residencyMode === "us"
                    ? "US Social Security Number (SSN) or EIN (9 digits)"
                    : "Foreign Tax Identifying Number (FTIN)"}
                </Label>
                <Input
                  id="tax-tin"
                  value={tinValue}
                  onChange={(e) => setTinValue(e.target.value)}
                  placeholder={residencyMode === "us" ? "e.g. 123-45-6789" : "e.g. GB9812345"}
                  className="font-mono text-xs"
                  required
                />
              </div>

              {residencyMode === "non_us" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="tax-treaty" className="text-xs">
                    Tax Treaty Withholding Claim (Optional)
                  </Label>
                  <Input
                    id="tax-treaty"
                    value={treatyArticle}
                    onChange={(e) => setTreatyArticle(e.target.value)}
                    className="text-xs"
                  />
                </div>
              ) : null}

              <div className="space-y-1.5 border-t pt-3">
                <Label htmlFor="signer-name" className="text-xs">
                  Electronic Signature (Type Full Legal Name)
                </Label>
                <Input
                  id="signer-name"
                  value={signerName}
                  onChange={(e) => setSignerName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="font-serif text-base italic"
                  required
                />
                <p className="text-[11px] text-muted-foreground">
                  Sealed with UTC timestamp, IP audit log, and deterministic SHA-256 verification hash.
                </p>
              </div>

              {errorMsg ? (
                <div
                  role="alert"
                  className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                >
                  {errorMsg}
                </div>
              ) : null}

              <Button type="submit" className="h-auto w-full gap-2 whitespace-normal py-2.5 text-center">
                <Sparkles className="h-4 w-4 shrink-0" />
                <span>Sign Agreement &amp; Submit {residencyMode === "us" ? "W-9" : "W-8BEN"}</span>
              </Button>
            </CardContent>
          </Card>
        </form>
      )}
    </div>
  );
}
