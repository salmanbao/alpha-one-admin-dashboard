"use client";

import { useState } from "react";
import { CheckCircle2, FileCheck2, PenLine, ShieldCheck, Upload, UserCheck } from "lucide-react";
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
  const [country, setCountry] = useState(store.profile.country);
  const [docType, setDocType] = useState<KycState["documentType"]>(store.kyc.documentType);
  const [idFront, setIdFront] = useState("passport-front-verified.jpg");
  const [idBack, setIdBack] = useState("passport-back-verified.jpg");
  const [selfie, setSelfie] = useState("liveness-selfie-pass.jpg");
  const [agreed, setAgreed] = useState(false);
  const [eSignName, setESignName] = useState(store.profile.fullName);

  const canSubmit =
    fullName.trim().length >= 2 &&
    country.trim().length >= 2 &&
    Boolean(idFront) &&
    Boolean(idBack) &&
    Boolean(selfie) &&
    agreed &&
    eSignName.trim().length >= 3;

  const handleFileChange = (
    setter: (name: string) => void,
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (file) setter(file.name);
  };

  const handleComplete = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) {
      toast({
        title: "Incomplete verification details",
        description: "Attach ID front, ID back, selfie liveness, and e-sign the Funded Agreement.",
        variant: "destructive",
      });
      return;
    }
    completeEmbeddedKycAndAgreement({
      fullName,
      country,
      documentType: docType,
      idFrontName: idFront,
      idBackName: idBack,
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <UserCheck className="h-4 w-4 text-primary" />
            Embedded KYC Verification &amp; Funded Agreement E-Sign
          </DialogTitle>
          <DialogDescription>
            Complete identity verification (ID + Selfie liveness) and counter-sign your Funded Trader Agreement without leaving the payout wizard.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleComplete} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1 sm:col-span-1">
              <Label htmlFor="ekyc-name" className="text-xs">Legal Full Name</Label>
              <Input
                id="ekyc-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1 sm:col-span-1">
              <Label htmlFor="ekyc-country" className="text-xs">Country</Label>
              <Input
                id="ekyc-country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1 sm:col-span-1">
              <Label className="text-xs">ID Document Type</Label>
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
          </div>

          <div className="space-y-2 rounded-xl border border-border/80 bg-muted/25 p-3.5">
            <div className="text-xs font-semibold text-foreground">
              1. Identity Documents &amp; Biometric Selfie
            </div>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {[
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
                  id: "ekyc-selfie",
                  label: "Liveness Selfie",
                  file: selfie,
                  setter: setSelfie,
                  sample: "selfie-liveness.jpg",
                },
              ].map((slot) => (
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
                    <span className="text-[11px] text-muted-foreground">Not uploaded</span>
                  )}
                  <div className="flex items-center gap-1">
                    <label
                      htmlFor={slot.id}
                      className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted"
                    >
                      <Upload className="h-3 w-3" />
                      Upload
                      <input
                        id={slot.id}
                        type="file"
                        accept="image/*,.pdf"
                        className="sr-only"
                        onChange={(e) => handleFileChange(slot.setter, e)}
                      />
                    </label>
                    {!slot.file ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-6 px-1.5 text-[10px]"
                        onClick={() => slot.setter(slot.sample)}
                      >
                        Sample
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-border/80 bg-muted/25 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <PenLine className="h-3.5 w-3.5 text-primary" />
              2. Funded Trader Independent Contractor Agreement
            </div>
            <label className="flex cursor-pointer items-start gap-2.5 text-xs">
              <Checkbox
                checked={agreed}
                onCheckedChange={(v) => setAgreed(Boolean(v))}
                className="mt-0.5"
              />
              <span className="leading-relaxed text-muted-foreground">
                I certify my identity documents are genuine and accept the{" "}
                <strong className="text-foreground">Funded Trader Profit-Split Agreement</strong>, tax contractor disclosures (W-8BEN / W-9), and AML payout verification policy.
              </span>
            </label>
            <div className="space-y-1">
              <Label htmlFor="ekyc-esign" className="text-xs">
                Electronic Signature (Type Full Legal Name)
              </Label>
              <Input
                id="ekyc-esign"
                value={eSignName}
                onChange={(e) => setESignName(e.target.value)}
                placeholder="Type full legal name"
                className="font-serif italic"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              <ShieldCheck className="mr-1.5 h-4 w-4" />
              Verify KYC &amp; Unlock Payouts
              <CheckCircle2 className="ml-1.5 h-3.5 w-3.5" />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
