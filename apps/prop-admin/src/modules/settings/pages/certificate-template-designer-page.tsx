"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  buildVerificationUrl,
  CERT_PLACEHOLDERS,
  CERT_THEMES,
  CERT_TRIGGER_LABELS,
  CERT_TYPE_LABELS,
  clampPercent,
  createDefaultCertFields,
  type CertDateFormat,
  type CertFieldLayout,
  type CertTemplateRecord,
  type CertTextAlign,
  type CertTextCase,
  type CertThemePreset,
  type CertTriggerEvent,
  type CertType,
} from "@pfaas/platform-core";
import {
  Button,
  CertificateCanvas,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from "@pfaas/ui";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/audit";
import {
  clonePropCertTemplate,
  getPropCertsServerSnapshot,
  getPropCertsSnapshot,
  savePropCertTemplate,
  subscribePropCerts,
} from "@/lib/certificates-store";
import { Page, PageContent, PageHeader } from "@/components/platform/page";
import { toast } from "@/hooks/use-toast";
import {
  ArrowLeft,
  Copy,
  Eye,
  EyeOff,
  ImagePlus,
  Move,
  Plus,
  QrCode,
  RotateCcw,
  Save,
  Trash2,
  Type,
} from "lucide-react";

function createBlankDraft(theme: CertThemePreset = "classic-gold"): CertTemplateRecord {
  return {
    id: "",
    name: "New Firm Certificate Template",
    description: "Custom white-label trader credential.",
    certType: "funded_trader",
    triggerEvent: "challenge.funded",
    theme,
    scope: "firm_local",
    publishedToFirms: false,
    version: 1,
    active: true,
    autoIssueOnTrigger: true,
    fields: createDefaultCertFields("funded_trader", theme),
    qr: { enabled: true, x: 83, y: 77, size: 112, showLabel: true },
    signatory: {
      enabled: true,
      name: "Claire Henderson",
      title: "Managing Director, Trader Allocations",
      signatureStyle: "script",
    },
    updatedAt: new Date().toISOString(),
    updatedBy: "Firm Admin",
  };
}

export function CertificateTemplateDesignerPage({
  params,
}: {
  params?: Record<string, string>;
}) {
  const { tenant, user, navigate } = usePlatform();
  const firmName = tenant?.name ?? "Alpha Capital Funding";
  const actorName = user?.name ?? "Firm Administrator";

  const state = useSyncExternalStore(
    subscribePropCerts,
    getPropCertsSnapshot,
    getPropCertsServerSnapshot,
  );

  const requestedId = params?.templateId ?? "";
  const isNewMode = params?.mode === "new";
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [draft, setDraft] = useState<CertTemplateRecord>(() => {
    if (isNewMode) return createBlankDraft();
    const initial =
      state.templates.find((t) => t.id === requestedId) ?? state.templates[0];
    return initial
      ? {
          ...initial,
          fields: initial.fields.map((f) => ({ ...f })),
          qr: { ...initial.qr },
          signatory: { ...initial.signatory },
        }
      : createBlankDraft();
  });

  const [selectedTarget, setSelectedTarget] = useState<string>(
    () => draft.fields[0]?.id ?? "__qr__",
  );
  const [inspectorTab, setInspectorTab] = useState("fields");

  // Live preview sample data
  const [sampleTrader, setSampleTrader] = useState("Elena Rostova");
  const [sampleAccountSize, setSampleAccountSize] = useState("$100,000");
  const [sampleChallenge, setSampleChallenge] = useState("2-Step Pro Evaluation");
  const [samplePayout, setSamplePayout] = useState("$14,820.00");
  const [sampleSplit, setSampleSplit] = useState("90%");

  useEffect(() => {
    if (isNewMode) {
      const fresh = createBlankDraft();
      setDraft(fresh);
      setSelectedTarget(fresh.fields[0]?.id ?? "__qr__");
      return;
    }
    if (requestedId) {
      const match = state.templates.find((t) => t.id === requestedId);
      if (match) {
        setDraft({
          ...match,
          fields: match.fields.map((f) => ({ ...f })),
          qr: { ...match.qr },
          signatory: { ...match.signatory },
        });
        setSelectedTarget(match.fields[0]?.id ?? "__qr__");
      }
    }
  }, [requestedId, isNewMode, state.templates]);

  const availableFonts = useMemo(
    () => state.fonts.filter((f) => f.active),
    [state.fonts],
  );

  const selectedField = useMemo(
    () => draft.fields.find((f) => f.id === selectedTarget) ?? null,
    [draft.fields, selectedTarget],
  );

  const sampleData = useMemo(
    () => ({
      traderName: sampleTrader || "Elena Rostova",
      accountSize: sampleAccountSize || "$100,000",
      challengeName: sampleChallenge || "2-Step Evaluation",
      payoutAmount: samplePayout || "$14,820.00",
      profitSplit: sampleSplit || "90%",
      issuedDateIso: new Date().toISOString(),
      verificationCode: "CERT-7A9C-4F12",
      firmName,
    }),
    [sampleTrader, sampleAccountSize, sampleChallenge, samplePayout, sampleSplit, firmName],
  );

  const updateField = (fieldId: string, patch: Partial<CertFieldLayout>) => {
    setDraft((prev) => ({
      ...prev,
      fields: prev.fields.map((f) => (f.id === fieldId ? { ...f, ...patch } : f)),
    }));
  };

  const handleMoveField = (fieldId: string, x: number, y: number) => {
    updateField(fieldId, { x: clampPercent(x), y: clampPercent(y) });
  };

  const handleMoveQr = (x: number, y: number) => {
    setDraft((prev) => ({
      ...prev,
      qr: { ...prev.qr, x: clampPercent(x), y: clampPercent(y) },
    }));
  };

  const handleThemeChange = (nextTheme: CertThemePreset) => {
    const palette = CERT_THEMES[nextTheme];
    setDraft((prev) => ({
      ...prev,
      theme: nextTheme,
      fields: prev.fields.map((f) => ({
        ...f,
        color:
          f.key === "firm_name" || f.key === "metric_highlight"
            ? palette.accent
            : f.key === "subtitle" || f.key === "issued_date" || f.key === "verification_code"
              ? palette.textMuted
              : palette.textPrimary,
      })),
    }));
  };

  const handleBackgroundUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast({
        title: "Invalid file type",
        description: "Upload a PNG, JPG, or WebP background image.",
        variant: "destructive",
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setDraft((prev) => ({ ...prev, customBackgroundDataUrl: reader.result as string }));
        toast({
          title: "Background uploaded",
          description: `Applied "${file.name}" to the certificate canvas.`,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAddField = () => {
    const palette = CERT_THEMES[draft.theme];
    const id = `fld-custom-${Date.now()}`;
    const nextField: CertFieldLayout = {
      id,
      key: "custom",
      label: `Custom Field ${draft.fields.length + 1}`,
      templateText: "Verified Account · {{account_size}}",
      x: 50,
      y: 66,
      fontFamily: availableFonts[0]?.family ?? "Inter, system-ui, sans-serif",
      fontSize: 18,
      fontWeight: "600",
      color: palette.textPrimary,
      align: "center",
      textCase: "preserve",
      maxChars: 64,
      visible: true,
    };
    setDraft((prev) => ({ ...prev, fields: [...prev.fields, nextField] }));
    setSelectedTarget(id);
    setInspectorTab("fields");
  };

  const handleDeleteField = (fieldId: string) => {
    if (draft.fields.length <= 1) {
      toast({
        title: "Cannot remove last field",
        description: "A certificate template must contain at least one text field.",
        variant: "destructive",
      });
      return;
    }
    setDraft((prev) => {
      const remaining = prev.fields.filter((f) => f.id !== fieldId);
      setSelectedTarget(remaining[0]?.id ?? "__qr__");
      return { ...prev, fields: remaining };
    });
  };

  const handleSave = () => {
    const res = savePropCertTemplate({
      id: draft.id || undefined,
      name: draft.name,
      description: draft.description,
      certType: draft.certType,
      triggerEvent: draft.triggerEvent,
      theme: draft.theme,
      active: draft.active,
      autoIssueOnTrigger: draft.autoIssueOnTrigger,
      customBackgroundDataUrl: draft.customBackgroundDataUrl,
      fields: draft.fields,
      qr: draft.qr,
      signatory: draft.signatory,
      actor: actorName,
    });
    if (!res.ok) {
      toast({
        title: "Validation failed",
        description: res.errors.join(" "),
        variant: "destructive",
      });
      return;
    }
    setDraft({
      ...res.template,
      fields: res.template.fields.map((f) => ({ ...f })),
      qr: { ...res.template.qr },
      signatory: { ...res.template.signatory },
    });
    recordAudit({
      action: draft.id ? "Updated certificate template design" : "Created certificate template",
      entity: "certificate",
      entityId: res.template.id,
      summary: `Saved "${res.template.name}" (v${res.template.version}) with ${res.template.fields.length} canvas fields.`,
    });
    toast({
      title: "Template saved",
      description: `"${res.template.name}" persisted as v${res.template.version}.`,
    });
  };

  const handleSwitchTemplate = (id: string) => {
    const found = state.templates.find((t) => t.id === id);
    if (!found) return;
    setDraft({
      ...found,
      fields: found.fields.map((f) => ({ ...f })),
      qr: { ...found.qr },
      signatory: { ...found.signatory },
    });
    setSelectedTarget(found.fields[0]?.id ?? "__qr__");
  };

  return (
    <Page>
      <PageHeader
        title="Visual Certificate Designer"
        description="Drag fields and the QR verification seal directly on the canvas, customize typography and signatory blocks, and export high-DPI samples."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("certificate-management")}
            >
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Hub
            </Button>
            {draft.id ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const copy = clonePropCertTemplate(draft.id, actorName);
                  if (copy) {
                    handleSwitchTemplate(copy.id);
                    toast({
                      title: "Cloned template",
                      description: `Now editing "${copy.name}".`,
                    });
                  }
                }}
              >
                <Copy className="mr-1.5 h-4 w-4" />
                Save as Copy
              </Button>
            ) : null}
            <Button size="sm" onClick={handleSave}>
              <Save className="mr-1.5 h-4 w-4" />
              Save Template
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-4">
        {/* Top selector bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Label className="text-xs text-muted-foreground whitespace-nowrap">Editing:</Label>
              <Select
                value={draft.id || "__new__"}
                onValueChange={(v) => {
                  if (v === "__new__") {
                    const fresh = createBlankDraft();
                    setDraft(fresh);
                    setSelectedTarget(fresh.fields[0]?.id ?? "__qr__");
                  } else {
                    handleSwitchTemplate(v);
                  }
                }}
              >
                <SelectTrigger className="h-8 w-[260px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__new__">+ New Blank Template</SelectItem>
                  {state.templates.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name} (v{t.version})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <span className="text-xs text-muted-foreground hidden sm:inline">
              <Move className="inline h-3.5 w-3.5 mr-1" />
              Drag any text layer or QR block on canvas · Snaps automatically to 50% center
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 text-xs"
            onClick={() => {
              setDraft((prev) => ({
                ...prev,
                fields: createDefaultCertFields(prev.certType, prev.theme),
                qr: { ...prev.qr, x: 83, y: 77, size: 112 },
              }));
              toast({
                title: "Layout reset",
                description: "Restored balanced default field coordinates.",
              });
            }}
          >
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            Reset Layout
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* LEFT: INTERACTIVE DRAG-AND-DROP CANVAS */}
          <div className="space-y-4 xl:col-span-7">
            <div className="rounded-lg border border-border bg-card p-4">
              <CertificateCanvas
                template={draft}
                data={sampleData}
                customFonts={state.fonts}
                verificationUrl={buildVerificationUrl(
                  sampleData.verificationCode,
                  state.policy.verificationDomainPattern,
                  firmName,
                )}
                fingerprint="PF-8A3F-92C1-4E7B-D015"
                showHashFooter={state.policy.showCryptographicHash}
                interactive
                selectedTargetId={selectedTarget}
                onSelectTarget={(id) => {
                  setSelectedTarget(id);
                  if (id === "__qr__") setInspectorTab("canvas");
                  else setInspectorTab("fields");
                }}
                onMoveField={handleMoveField}
                onMoveQr={handleMoveQr}
                showExportBar
                onExportComplete={(fmt) =>
                  toast({
                    title: `Sample ${fmt.toUpperCase()} downloaded`,
                    description: `Exported "${draft.name}" sample certificate.`,
                  })
                }
              />
            </div>

            {/* Layer chips bar for quick click selection */}
            <div className="rounded-lg border border-border bg-card p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-muted-foreground">Canvas Layers</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={handleAddField}
                >
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Add Text Field
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {draft.fields.map((f) => {
                  const active = selectedTarget === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setSelectedTarget(f.id);
                        setInspectorTab("fields");
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors ${
                        active
                          ? "border-emerald-600 bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 font-medium"
                          : "border-border bg-background hover:bg-muted/60 text-foreground"
                      }`}
                    >
                      <Type className="h-3 w-3 opacity-70" />
                      <span>{f.label}</span>
                      {!f.visible ? <EyeOff className="h-3 w-3 opacity-50" /> : null}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTarget("__qr__");
                    setInspectorTab("canvas");
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors ${
                    selectedTarget === "__qr__"
                      ? "border-emerald-600 bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 font-medium"
                      : "border-border bg-background hover:bg-muted/60 text-foreground"
                  }`}
                >
                  <QrCode className="h-3 w-3 opacity-70" />
                  <span>QR Seal</span>
                </button>
              </div>
            </div>
          </div>

          {/* RIGHT: PROPERTY INSPECTOR */}
          <div className="xl:col-span-5">
            <div className="rounded-lg border border-border bg-card p-4">
              <Tabs value={inspectorTab} onValueChange={setInspectorTab} className="space-y-4">
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger value="fields">Field Properties</TabsTrigger>
                  <TabsTrigger value="canvas">Theme &amp; Seal</TabsTrigger>
                  <TabsTrigger value="sample">Sample Data</TabsTrigger>
                </TabsList>

                {/* ─── INSPECTOR 1: SELECTED FIELD ─── */}
                <TabsContent value="fields" className="space-y-4">
                  {selectedField ? (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <div className="space-y-1 flex-1">
                          <Label htmlFor="fld-label">Layer Label</Label>
                          <Input
                            id="fld-label"
                            value={selectedField.label}
                            onChange={(e) =>
                              updateField(selectedField.id, { label: e.target.value })
                            }
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="flex items-center gap-1 pt-5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 px-2"
                            aria-label={selectedField.visible ? "Hide field" : "Show field"}
                            onClick={() =>
                              updateField(selectedField.id, { visible: !selectedField.visible })
                            }
                          >
                            {selectedField.visible ? (
                              <Eye className="h-3.5 w-3.5" />
                            ) : (
                              <EyeOff className="h-3.5 w-3.5" />
                            )}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 px-2 text-rose-600 hover:text-rose-700"
                            aria-label="Delete field"
                            onClick={() => handleDeleteField(selectedField.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="fld-template-text">Text / Variable Expression</Label>
                        <Input
                          id="fld-template-text"
                          value={selectedField.templateText}
                          onChange={(e) =>
                            updateField(selectedField.id, { templateText: e.target.value })
                          }
                          className="font-mono text-xs"
                        />
                        <div className="flex flex-wrap gap-1 pt-1">
                          {CERT_PLACEHOLDERS.map((p) => (
                            <button
                              key={p.token}
                              type="button"
                              onClick={() =>
                                updateField(selectedField.id, {
                                  templateText: `${selectedField.templateText} ${p.token}`.trim(),
                                })
                              }
                              className="rounded border border-border bg-muted/50 px-1.5 py-0.5 font-mono text-[10px] hover:bg-muted transition-colors"
                            >
                              +{p.token}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <Label>Font Family</Label>
                          <Select
                            value={selectedField.fontFamily}
                            onValueChange={(v) =>
                              updateField(selectedField.id, { fontFamily: v })
                            }
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {availableFonts.map((font) => (
                                <SelectItem key={font.id} value={font.family}>
                                  {font.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <Label>Weight</Label>
                          <Select
                            value={selectedField.fontWeight}
                            onValueChange={(v) =>
                              updateField(selectedField.id, {
                                fontWeight: v as CertFieldLayout["fontWeight"],
                              })
                            }
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="400">Regular (400)</SelectItem>
                              <SelectItem value="500">Medium (500)</SelectItem>
                              <SelectItem value="600">Semibold (600)</SelectItem>
                              <SelectItem value="700">Bold (700)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <Label htmlFor="fld-size">Size (px)</Label>
                          <Input
                            id="fld-size"
                            type="number"
                            min={10}
                            max={96}
                            value={selectedField.fontSize}
                            onChange={(e) =>
                              updateField(selectedField.id, {
                                fontSize: Math.max(10, Math.min(96, Number(e.target.value) || 16)),
                              })
                            }
                            className="h-8 text-xs tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="fld-x">X (%)</Label>
                          <Input
                            id="fld-x"
                            type="number"
                            step={0.5}
                            min={0}
                            max={100}
                            value={selectedField.x}
                            onChange={(e) =>
                              updateField(selectedField.id, {
                                x: clampPercent(Number(e.target.value)),
                              })
                            }
                            className="h-8 text-xs tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="fld-y">Y (%)</Label>
                          <Input
                            id="fld-y"
                            type="number"
                            step={0.5}
                            min={0}
                            max={100}
                            value={selectedField.y}
                            onChange={(e) =>
                              updateField(selectedField.id, {
                                y: clampPercent(Number(e.target.value)),
                              })
                            }
                            className="h-8 text-xs tabular-nums"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <Label htmlFor="fld-color">Color</Label>
                          <div className="flex items-center gap-1.5">
                            <input
                              id="fld-color"
                              type="color"
                              value={selectedField.color}
                              onChange={(e) =>
                                updateField(selectedField.id, { color: e.target.value })
                              }
                              className="h-8 w-8 rounded border border-border bg-transparent p-0.5 cursor-pointer"
                            />
                            <Input
                              value={selectedField.color}
                              onChange={(e) =>
                                updateField(selectedField.id, { color: e.target.value })
                              }
                              className="h-8 text-[11px] font-mono"
                            />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <Label>Align</Label>
                          <Select
                            value={selectedField.align}
                            onValueChange={(v) =>
                              updateField(selectedField.id, { align: v as CertTextAlign })
                            }
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="left">Left</SelectItem>
                              <SelectItem value="center">Center</SelectItem>
                              <SelectItem value="right">Right</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <Label>Case</Label>
                          <Select
                            value={selectedField.textCase}
                            onValueChange={(v) =>
                              updateField(selectedField.id, { textCase: v as CertTextCase })
                            }
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="preserve">Preserve</SelectItem>
                              <SelectItem value="uppercase">UPPERCASE</SelectItem>
                              <SelectItem value="capitalize">Title Case</SelectItem>
                              <SelectItem value="lowercase">lowercase</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <Label>Date Format</Label>
                          <Select
                            value={selectedField.dateFormat ?? "DD MMM YYYY"}
                            onValueChange={(v) =>
                              updateField(selectedField.id, {
                                dateFormat: v as CertDateFormat,
                              })
                            }
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="DD MMM YYYY">14 Apr 2026</SelectItem>
                              <SelectItem value="MMM DD, YYYY">Apr 14, 2026</SelectItem>
                              <SelectItem value="YYYY-MM-DD">2026-04-14</SelectItem>
                              <SelectItem value="DD/MM/YYYY">14/04/2026</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="fld-max-chars">Max Characters</Label>
                          <Input
                            id="fld-max-chars"
                            type="number"
                            min={0}
                            max={140}
                            value={selectedField.maxChars}
                            onChange={(e) =>
                              updateField(selectedField.id, {
                                maxChars: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="h-8 text-xs tabular-nums"
                          />
                        </div>
                      </div>
                    </>
                  ) : (
                    <p className="py-6 text-center text-xs text-muted-foreground">
                      Select any text layer on the canvas or layer bar to edit its typography and
                      coordinates.
                    </p>
                  )}
                </TabsContent>

                {/* ─── INSPECTOR 2: THEME, BACKGROUND, SIGNATORY & QR ─── */}
                <TabsContent value="canvas" className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="tpl-name">Template Name</Label>
                    <Input
                      id="tpl-name"
                      value={draft.name}
                      onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="tpl-desc">Description</Label>
                    <Textarea
                      id="tpl-desc"
                      rows={2}
                      value={draft.description}
                      onChange={(e) => setDraft((p) => ({ ...p, description: e.target.value }))}
                      className="text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Certificate Type</Label>
                      <Select
                        value={draft.certType}
                        onValueChange={(v) =>
                          setDraft((p) => ({ ...p, certType: v as CertType }))
                        }
                      >
                        <SelectTrigger className="h-8 text-xs">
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
                    <div className="space-y-1">
                      <Label>Milestone Trigger</Label>
                      <Select
                        value={draft.triggerEvent}
                        onValueChange={(v) =>
                          setDraft((p) => ({ ...p, triggerEvent: v as CertTriggerEvent }))
                        }
                      >
                        <SelectTrigger className="h-8 text-xs">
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
                  </div>

                  <div className="space-y-1.5">
                    <Label>Visual Theme Preset</Label>
                    <div className="grid grid-cols-2 gap-2">
                      {(Object.keys(CERT_THEMES) as CertThemePreset[]).map((k) => {
                        const t = CERT_THEMES[k];
                        const active = draft.theme === k;
                        return (
                          <button
                            key={k}
                            type="button"
                            onClick={() => handleThemeChange(k)}
                            className={`rounded-md border p-2 text-left transition-colors ${
                              active
                                ? "border-emerald-600 bg-emerald-600/10"
                                : "border-border hover:bg-muted/50"
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className="h-4 w-4 rounded-sm border border-border shrink-0"
                                style={{ backgroundColor: t.bgStart, borderColor: t.borderOuter }}
                              />
                              <span className="text-xs font-medium truncate">{t.label}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Custom Background Image */}
                  <div className="space-y-1.5">
                    <Label>Custom Background Artwork</Label>
                    <div className="flex items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleBackgroundUpload}
                        className="hidden"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs"
                        disabled={!state.policy.allowFirmCustomBackgrounds}
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <ImagePlus className="mr-1.5 h-3.5 w-3.5" />
                        Upload Image
                      </Button>
                      {draft.customBackgroundDataUrl ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 text-xs text-rose-600"
                          onClick={() =>
                            setDraft((p) => ({ ...p, customBackgroundDataUrl: undefined }))
                          }
                        >
                          Remove Image
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  <Separator />

                  {/* Signatory Block */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold">Executive Signatory</Label>
                      <Switch
                        checked={draft.signatory.enabled}
                        onCheckedChange={(v) =>
                          setDraft((p) => ({ ...p, signatory: { ...p.signatory, enabled: v } }))
                        }
                      />
                    </div>
                    {draft.signatory.enabled ? (
                      <div className="grid grid-cols-2 gap-2.5">
                        <Input
                          value={draft.signatory.name}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              signatory: { ...p.signatory, name: e.target.value },
                            }))
                          }
                          placeholder="Signatory Name"
                          className="h-8 text-xs"
                        />
                        <Input
                          value={draft.signatory.title}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              signatory: { ...p.signatory, title: e.target.value },
                            }))
                          }
                          placeholder="Signatory Title"
                          className="h-8 text-xs"
                        />
                      </div>
                    ) : null}
                  </div>

                  <Separator />

                  {/* QR Code Seal */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div>
                        <Label className="text-xs font-semibold">QR Verification Seal</Label>
                        {state.policy.mandatoryQrSeal ? (
                          <p className="text-[10px] text-muted-foreground">
                            Enforced by Platform Trust Policy
                          </p>
                        ) : null}
                      </div>
                      <Switch
                        checked={state.policy.mandatoryQrSeal ? true : draft.qr.enabled}
                        disabled={state.policy.mandatoryQrSeal}
                        onCheckedChange={(v) =>
                          setDraft((p) => ({ ...p, qr: { ...p.qr, enabled: v } }))
                        }
                      />
                    </div>
                    {draft.qr.enabled ? (
                      <div className="grid grid-cols-3 gap-2">
                        <div className="space-y-1">
                          <Label className="text-[11px]">X (%)</Label>
                          <Input
                            type="number"
                            value={draft.qr.x}
                            onChange={(e) =>
                              handleMoveQr(Number(e.target.value), draft.qr.y)
                            }
                            className="h-8 text-xs tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px]">Y (%)</Label>
                          <Input
                            type="number"
                            value={draft.qr.y}
                            onChange={(e) =>
                              handleMoveQr(draft.qr.x, Number(e.target.value))
                            }
                            className="h-8 text-xs tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px]">Size (px)</Label>
                          <Input
                            type="number"
                            min={64}
                            max={180}
                            value={draft.qr.size}
                            onChange={(e) =>
                              setDraft((p) => ({
                                ...p,
                                qr: {
                                  ...p.qr,
                                  size: Math.max(64, Math.min(180, Number(e.target.value) || 112)),
                                },
                              }))
                            }
                            className="h-8 text-xs tabular-nums"
                          />
                        </div>
                      </div>
                    ) : null}
                  </div>
                </TabsContent>

                {/* ─── INSPECTOR 3: LIVE SAMPLE DATA ─── */}
                <TabsContent value="sample" className="space-y-3">
                  <p className="text-xs text-muted-foreground">
                    Test long trader names, large payouts, and program labels live on the canvas.
                  </p>
                  <div className="space-y-1">
                    <Label htmlFor="sample-trader">Sample Trader Name</Label>
                    <Input
                      id="sample-trader"
                      value={sampleTrader}
                      onChange={(e) => setSampleTrader(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="sample-acct">Account Size</Label>
                      <Input
                        id="sample-acct"
                        value={sampleAccountSize}
                        onChange={(e) => setSampleAccountSize(e.target.value)}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="sample-split">Profit Split</Label>
                      <Input
                        id="sample-split"
                        value={sampleSplit}
                        onChange={(e) => setSampleSplit(e.target.value)}
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="sample-challenge">Challenge Program</Label>
                    <Input
                      id="sample-challenge"
                      value={sampleChallenge}
                      onChange={(e) => setSampleChallenge(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="sample-payout">Payout Amount</Label>
                    <Input
                      id="sample-payout"
                      value={samplePayout}
                      onChange={(e) => setSamplePayout(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                </TabsContent>
              </Tabs>
            </div>
          </div>
        </div>
      </PageContent>
    </Page>
  );
}
