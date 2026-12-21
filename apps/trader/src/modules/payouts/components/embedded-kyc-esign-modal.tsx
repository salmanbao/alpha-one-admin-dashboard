"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileCheck2,
  FileText,
  PenLine,
  ShieldCheck,
  Sparkles,
  Upload,
  UserCheck,
} from "lucide-react";
import { checkGlobalSanctionsMatch } from "@pfaas/platform-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { useToast } from "@/hooks/use-toast";
import {
  completeEmbeddedKycAndAgreement,
  useTraderStore,
  type KycState,
} from "@/lib/trader-store";

export function EmbeddedKycEsignModal({
  open,
  onOpenChange,
  onCompleted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCompleted?: () => void;
}) {
  const store = useTraderStore();
  const { toast } = useToast();

  const [fullName, setFullName] = useState(store.profile.fullName);
  const [dob, setDob] = useState("1992-06-14");
  const [country, setCountry] = useState(store.profile.country);
  const [residentialAddress, setResidentialAddress] = useState(
    store.profile.billingAddress || "",
  );
  const [docType, setDocType] = useState<KycState["documentType"]>(
    store.kyc.documentType,
  );
  const [idFront, setIdFront] = useState("");
  const [idBack, setIdBack] = useState("");
  const [poaDoc, setPoaDoc] = useState("");
  const [selfie, setSelfie] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [eSignName, setESignName] = useState("");

  const sanctionsCheck = checkGlobalSanctionsMatch({
    countryCode: country,
    email: store.profile.email,
  });

  const normalizedLegalName = fullName.trim().toLowerCase();
  const normalizedESign = eSignName.trim().toLowerCase();
  const signatureMatches =
    normalizedLegalName.length >= 2 && normalizedESign === normalizedLegalName;

  const canSubmit =
    !sanctionsCheck.blocked &&
    fullName.trim().length >= 2 &&
    dob.trim().length >= 8 &&
    country.trim().length >= 2 &&
    residentialAddress.trim().length >= 6 &&
    Boolean(idFront) &&
    Boolean(idBack) &&
    Boolean(poaDoc) &&
    Boolean(selfie) &&
    agreed &&
    signatureMatches;

  const handleFileChange = (
    setter: (name: string) => void,
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (file) setter(file.name);
  };

  const handleAutofillDemo = () => {
    setIdFront("passport-front-verified.jpg");
    setIdBack("passport-back-verified.jpg");
    setPoaDoc("utility-statement-recent.pdf");
    setSelfie("liveness-selfie-pass.jpg");
    if (!residentialAddress.trim()) {
      setResidentialAddress("420 Bishopsgate, London EC2N 4AH");
    }
    if (!dob.trim()) {
      setDob("1992-06-14");
    }
    toast({
      title: "Sample verification documents attached (Demo)",
      description: "Review the Funded Trader Agreement and type your exact legal name to sign.",
    });
  };

  const handleComplete = (e: React.FormEvent) => {
    e.preventDefault();
    if (sanctionsCheck.blocked) {
      toast({
        title: "Jurisdiction Compliance Hold",
        description: sanctionsCheck.reason,
        variant: "destructive",
      });
      return;
    }
    if (!signatureMatches) {
      toast({
        title: "Signature must match legal name",
        description: `Type "${fullName.trim()}" exactly in the e-signature field.`,
        variant: "destructive",
      });
      return;
    }
    if (!canSubmit) {
      toast({
        title: "Incomplete verification details",
        description:
          "Complete DOB, residential address, ID front/back, Proof of Address, biometric selfie, and Funded Agreement e-signature.",
        variant: "destructive",
      });
      return;
    }
    completeEmbeddedKycAndAgreement({
      fullName,
      country,
      documentType: docType,
      idFrontName: idFront,
      idBackName: `${idBack}, POA: ${poaDoc}`,
      selfieName: selfie,
      eSignedName: eSignName,
    });
    toast({
      title: "KYC Verified & Funded Agreement E-Signed",
      description: "Your payout eligibility is now unlocked immediately.",
    });
    onOpenChange(false);
    onCompleted?.();
  };

  const docSlots = [
    {
      id: "ekyc-front",
      label: "Government ID (Front)",
      file: idFront,
      setter: setIdFront,
      sample: "id-front-scan.jpg",
    },
    {
      id: "ekyc-back",
      label: "Government ID (Back)",
      file: idBack,
      setter: setIdBack,
      sample: "id-back-scan.jpg",
    },
    {
      id: "ekyc-poa",
      label: "Proof of Address (last 90 days)",
      file: poaDoc,
      setter: setPoaDoc,
      sample: "utility-bill-poa.pdf",
    },
    {
      id: "ekyc-selfie",
      label: "Biometric Liveness Selfie",
      file: selfie,
      setter: setSelfie,
      sample: "selfie-liveness.jpg",
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <UserCheck className="h-4 w-4 text-primary" />
            Embedded KYC Verification &amp; Funded Agreement E-Sign
          </DialogTitle>
          <DialogDescription>
            Verify identity (ID + Proof of Address + Biometric Liveness via Sumsub) and counter-sign your {store.profile.tenantName} Funded Trader Agreement.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleComplete} className="space-y-4">
          {sanctionsCheck.blocked ? (
            <div className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-semibold">Sanctions &amp; Restricted Jurisdiction Hold</div>
                <p className="mt-0.5">{sanctionsCheck.reason}</p>
              </div>
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="ekyc-name" className="text-xs">Legal Full Name (As on ID)</Label>
              <Input
                id="ekyc-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ekyc-dob" className="text-xs">Date of Birth</Label>
              <Input
                id="ekyc-dob"
                type="date"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="h-8 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ekyc-country" className="text-xs">Country / ISO Code</Label>
              <Input
                id="ekyc-country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="e.g. United Kingdom or GB"
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Government ID Type</Label>
              <Select
                value={docType}
                onValueChange={(v) => setDocType(v as KycState["documentType"])}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Passport">Passport</SelectItem>
                  <SelectItem value="National ID">National ID</SelectItem>
                  <SelectItem value="Driver License">Driver License</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="ekyc-address" className="text-xs">Residential Street Address</Label>
              <Input
                id="ekyc-address"
                value={residentialAddress}
                onChange={(e) => setResidentialAddress(e.target.value)}
                placeholder="Street, City, Postal Code (must match Proof of Address)"
                className="h-8 text-xs"
              />
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border border-border/80 bg-muted/25 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-foreground">
                1. Identity, Proof of Address &amp; Biometric Selfie
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 px-2 text-[11px]"
                onClick={handleAutofillDemo}
              >
                <Sparkles className="me-1 h-3 w-3 text-primary" />
                Autofill Sample Docs (Demo)
              </Button>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {docSlots.map((slot) => (
                <div
                  key={slot.id}
                  className="flex flex-col justify-between gap-2 rounded-lg border border-border bg-background p-2.5 text-xs"
                >
                  <div className="font-medium text-foreground">{slot.label}</div>
                  {slot.file ? (
                    <div className="flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                      <FileCheck2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate font-mono">{slot.file}</span>
                    </div>
                  ) : (
                    <span className="text-[11px] text-amber-700 dark:text-amber-400">
                      Required — not uploaded
                    </span>
                  )}
                  <div className="flex items-center gap-1">
                    <label
                      htmlFor={slot.id}
                      className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted"
                    >
                      <Upload className="h-3 w-3" />
                      {slot.file ? "Replace File" : "Upload File"}
                      <input
                        id={slot.id}
                        type="file"
                        accept="image/*,.pdf"
                        className="sr-only"
                        onChange={(e) => handleFileChange(slot.setter, e)}
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-border/80 bg-muted/25 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <PenLine className="h-3.5 w-3.5 text-primary" />
                2. Funded Trader Independent Contractor Agreement
              </div>
              <Badge variant="outline" className="font-mono text-[10px]">
                <FileText className="me-1 h-3 w-3" />
                v2026.4
              </Badge>
            </div>

            <div className="max-h-36 space-y-2 overflow-y-auto rounded-lg border border-border bg-background p-3 text-[11px] leading-relaxed text-muted-foreground">
              <p className="font-semibold text-foreground">
                {store.profile.tenantName} — Independent Contractor Funded Trader Agreement
              </p>
              <p>
                <strong>1. Relationship of Parties:</strong> Trader operates strictly as an independent contractor and not as an employee, partner, or fiduciary of {store.profile.tenantName}. Trader is solely responsible for reporting and remitting income taxes in their jurisdiction of residence.
              </p>
              <p>
                <strong>2. Profit Split &amp; Settlement:</strong> Eligible realized profits generated in full compliance with daily loss, maximum drawdown, and consistency guardrails shall be split at the account&apos;s designated ratio (70%–90%). Evaluation fee refunds apply upon approval of the first funded withdrawal.
              </p>
              <p>
                <strong>3. Prohibited Execution &amp; Risk Controls:</strong> Latency arbitrage, reverse/group hedging across multiple profiles, third-party account management, tick scalping, and unapproved ±5 min high-impact news executions on funded accounts constitute grounds for profit forfeiture and contract termination.
              </p>
              <p>
                <strong>4. AML / KYC &amp; Beneficiary Matching:</strong> All payouts via Bank Wire, Riseworks, Wise, or stablecoin rails must match the verified legal identity and beneficial ownership details submitted in Section 1.
              </p>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 text-xs">
              <Checkbox
                checked={agreed}
                onCheckedChange={(v) => setAgreed(Boolean(v))}
                className="mt-0.5"
              />
              <span className="leading-relaxed text-muted-foreground">
                I certify that my identity and Proof of Address documents are authentic and accept the{" "}
                <strong className="text-foreground">Funded Trader Independent Contractor Agreement</strong>, tax contractor disclosures (W-8BEN / W-9), and AML payout beneficiary policy.
              </span>
            </label>
            <div className="space-y-1">
              <Label htmlFor="ekyc-esign" className="text-xs">
                Electronic Signature (Type Exact Legal Name: <span className="font-mono font-semibold text-foreground">{fullName.trim() || "—"}</span>)
              </Label>
              <Input
                id="ekyc-esign"
                value={eSignName}
                onChange={(e) => setESignName(e.target.value)}
                placeholder={`Type "${fullName.trim() || "Full Legal Name"}"`}
                className="font-serif italic"
              />
              {eSignName.trim().length > 0 && !signatureMatches ? (
                <p className="text-[11px] text-destructive">
                  Signature must exactly match your legal full name ({fullName.trim()}).
                </p>
              ) : signatureMatches ? (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  Signature verified against legal full name.
                </p>
              ) : null}
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              <ShieldCheck className="me-1.5 h-4 w-4" />
              Verify KYC &amp; Unlock Payouts
              <CheckCircle2 className="ms-1.5 h-3.5 w-3.5" />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
