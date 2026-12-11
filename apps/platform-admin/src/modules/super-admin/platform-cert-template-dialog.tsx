"use client";

import { useEffect, useState } from "react";
import {
  CERT_THEMES,
  CERT_TRIGGER_LABELS,
  CERT_TYPE_LABELS,
  createDefaultCertFields,
  type CertTemplateRecord,
  type CertThemePreset,
  type CertTriggerEvent,
  type CertType,
} from "@pfaas/platform-core";
import {
  Button,
  CertificateCanvas,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
} from "@pfaas/ui";

const SAMPLE_PREVIEW_DATA = {
  traderName: "Elena Rostova",
  accountSize: "$100,000",
  challengeName: "2-Step Pro Evaluation",
  payoutAmount: "$14,820.00",
  profitSplit: "90%",
  issuedDateIso: "2026-04-14T10:30:00.000Z",
  verificationCode: "CERT-7A9C-4F12",
  firmName: "Alpha Capital Funding",
};

interface PlatformCertTemplateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingTemplate: CertTemplateRecord | null;
  mandatoryQrSeal: boolean;
  onSave: (draft: {
    id?: string;
    name: string;
    description: string;
    certType: CertType;
    triggerEvent: CertTriggerEvent;
    theme: CertThemePreset;
    publishedToFirms: boolean;
    autoIssueOnTrigger: boolean;
    signatoryName: string;
    signatoryTitle: string;
    signatoryStyle: "script" | "serif" | "minimal";
    qrEnabled: boolean;
  }) => void;
}

export function PlatformCertTemplateDialog({
  open,
  onOpenChange,
  editingTemplate,
  mandatoryQrSeal,
  onSave,
}: PlatformCertTemplateDialogProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [certType, setCertType] = useState<CertType>("funded_trader");
  const [triggerEvent, setTriggerEvent] = useState<CertTriggerEvent>("challenge.funded");
  const [theme, setTheme] = useState<CertThemePreset>("classic-gold");
  const [publishedToFirms, setPublishedToFirms] = useState(true);
  const [autoIssueOnTrigger, setAutoIssueOnTrigger] = useState(true);
  const [signatoryName, setSignatoryName] = useState("Marcus Vance");
  const [signatoryTitle, setSignatoryTitle] = useState("Chief Risk & Allocation Officer");
  const [signatoryStyle, setSignatoryStyle] = useState<"script" | "serif" | "minimal">("script");
  const [qrEnabled, setQrEnabled] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    if (editingTemplate) {
      setName(editingTemplate.name);
      setDescription(editingTemplate.description);
      setCertType(editingTemplate.certType);
      setTriggerEvent(editingTemplate.triggerEvent);
      setTheme(editingTemplate.theme);
      setPublishedToFirms(editingTemplate.publishedToFirms);
      setAutoIssueOnTrigger(editingTemplate.autoIssueOnTrigger);
      setSignatoryName(editingTemplate.signatory.name);
      setSignatoryTitle(editingTemplate.signatory.title);
      setSignatoryStyle(editingTemplate.signatory.signatureStyle);
      setQrEnabled(mandatoryQrSeal ? true : editingTemplate.qr.enabled);
    } else {
      setName("");
      setDescription("");
      setCertType("funded_trader");
      setTriggerEvent("challenge.funded");
      setTheme("classic-gold");
      setPublishedToFirms(true);
      setAutoIssueOnTrigger(true);
      setSignatoryName("Marcus Vance");
      setSignatoryTitle("Chief Risk & Allocation Officer");
      setSignatoryStyle("script");
      setQrEnabled(true);
    }
  }, [open, editingTemplate, mandatoryQrSeal]);

  const previewTemplate: CertTemplateRecord = {
    id: editingTemplate?.id ?? "preview-global",
    name: name.trim() || "Untitled Global Template",
    description,
    certType,
    triggerEvent,
    theme,
    scope: "platform_global",
    publishedToFirms,
    version: editingTemplate?.version ?? 1,
    active: true,
    autoIssueOnTrigger,
    fields: createDefaultCertFields(certType, theme),
    qr: {
      enabled: mandatoryQrSeal ? true : qrEnabled,
      x: 83,
      y: 77,
      size: 112,
      showLabel: true,
    },
    signatory: {
      enabled: true,
      name: signatoryName.trim() || "Authorized Signatory",
      title: signatoryTitle.trim() || "Executive Director",
      signatureStyle: signatoryStyle,
    },
    updatedAt: new Date().toISOString(),
    updatedBy: "Super Admin",
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError("Template name must be at least 2 characters.");
      return;
    }
    onSave({
      id: editingTemplate?.id,
      name: name.trim(),
      description: description.trim(),
      certType,
      triggerEvent,
      theme,
      publishedToFirms,
      autoIssueOnTrigger,
      signatoryName: signatoryName.trim() || "Marcus Vance",
      signatoryTitle: signatoryTitle.trim() || "Chief Risk Officer",
      signatoryStyle,
      qrEnabled: mandatoryQrSeal ? true : qrEnabled,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {editingTemplate ? "Edit Global Master Template" : "Create Global Master Template"}
          </DialogTitle>
          <DialogDescription>
            Configure layout theme, trigger milestone, signatory block, and white-label distribution
            across prop firm workspaces.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <div className="space-y-1.5">
              <Label htmlFor="gtpl-name">Template Name</Label>
              <Input
                id="gtpl-name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError("");
                }}
                placeholder="e.g. Official Funded Trader (Gold)"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gtpl-desc">Description</Label>
              <Textarea
                id="gtpl-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="When and why this credential is awarded..."
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Certificate Type</Label>
                <Select value={certType} onValueChange={(v) => setCertType(v as CertType)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(CERT_TYPE_LABELS) as CertType[]).map((k) => (
                      <SelectItem key={k} value={k}>
                        {CERT_TYPE_LABELS[k]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Visual Theme</Label>
                <Select value={theme} onValueChange={(v) => setTheme(v as CertThemePreset)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(CERT_THEMES) as CertThemePreset[]).map((k) => (
                      <SelectItem key={k} value={k}>
                        {CERT_THEMES[k].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Issuance Trigger</Label>
              <Select
                value={triggerEvent}
                onValueChange={(v) => setTriggerEvent(v as CertTriggerEvent)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(CERT_TRIGGER_LABELS) as CertTriggerEvent[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {CERT_TRIGGER_LABELS[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="gtpl-sig-name">Signatory Name</Label>
                <Input
                  id="gtpl-sig-name"
                  value={signatoryName}
                  onChange={(e) => setSignatoryName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="gtpl-sig-title">Signatory Title</Label>
                <Input
                  id="gtpl-sig-title"
                  value={signatoryTitle}
                  onChange={(e) => setSignatoryTitle(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Signature Style</Label>
              <Select
                value={signatoryStyle}
                onValueChange={(v) => setSignatoryStyle(v as "script" | "serif" | "minimal")}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="script">Calligraphic Script</SelectItem>
                  <SelectItem value="serif">Executive Serif</SelectItem>
                  <SelectItem value="minimal">Clean Institutional</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2.5 rounded-lg border border-border p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium">Publish to Prop Firms</p>
                  <p className="text-[11px] text-muted-foreground">
                    Syncs into every tenant&apos;s certificate studio
                  </p>
                </div>
                <Switch checked={publishedToFirms} onCheckedChange={setPublishedToFirms} />
              </div>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium">Auto-Issue on Trigger</p>
                  <p className="text-[11px] text-muted-foreground">
                    Mint automatically when milestone fires
                  </p>
                </div>
                <Switch checked={autoIssueOnTrigger} onCheckedChange={setAutoIssueOnTrigger} />
              </div>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium">Scannable QR Verification Seal</p>
                  <p className="text-[11px] text-muted-foreground">
                    {mandatoryQrSeal
                      ? "Required by global trust policy"
                      : "Embed verifiable QR code on certificate"}
                  </p>
                </div>
                <Switch
                  checked={mandatoryQrSeal ? true : qrEnabled}
                  disabled={mandatoryQrSeal}
                  onCheckedChange={setQrEnabled}
                />
              </div>
            </div>

            {error ? <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p> : null}
          </div>

          <div className="space-y-3 lg:col-span-7">
            <p className="text-xs font-medium text-muted-foreground">
              Live Vector Preview (1120 × 792 · Sample Trader Data)
            </p>
            <CertificateCanvas
              template={previewTemplate}
              data={SAMPLE_PREVIEW_DATA}
              fingerprint="PF-8A3F-92C1-4E7B-D015"
              showHashFooter
            />
          </div>

          <DialogFooter className="lg:col-span-12">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">
              {editingTemplate ? "Save Global Template" : "Create Template"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
