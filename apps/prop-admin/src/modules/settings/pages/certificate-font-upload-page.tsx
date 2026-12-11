"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { formatCertDate, type CertFontRecord } from "@pfaas/platform-core";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  triggerTextFileDownload,
} from "@pfaas/ui";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/audit";
import {
  addPropCertFont,
  deletePropCertFont,
  getPropCertsServerSnapshot,
  getPropCertsSnapshot,
  subscribePropCerts,
  togglePropCertFont,
} from "@/lib/certificates-store";
import { Page, PageContent, PageHeader } from "@/components/platform/page";
import { toast } from "@/hooks/use-toast";
import { ArrowLeft, Download, Paintbrush, Trash2, Type, Upload } from "lucide-react";

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "System";
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function CertificateFontUploadPage() {
  const { user, navigate } = usePlatform();
  const actorName = user?.name ?? "Firm Administrator";

  const state = useSyncExternalStore(
    subscribePropCerts,
    getPropCertsSnapshot,
    getPropCertsServerSnapshot,
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState("");
  const [family, setFamily] = useState("");
  const [weight, setWeight] = useState<"400" | "500" | "600" | "700">("700");
  const [style, setStyle] = useState<"normal" | "italic">("normal");
  const [format, setFormat] = useState<"TTF" | "OTF" | "WOFF" | "WOFF2">("WOFF2");
  const [sizeBytes, setSizeBytes] = useState(0);
  const [dataUrl, setDataUrl] = useState<string | undefined>(undefined);
  const [specimenText, setSpecimenText] = useState(
    "ELENA ROSTOVA · $100,000 FUNDED TRADER",
  );
  const [deleteTarget, setDeleteTarget] = useState<CertFontRecord | null>(null);
  const [error, setError] = useState("");

  const uploadedFontCss = useMemo(() => {
    return state.fonts
      .filter((f) => f.source === "uploaded" && f.dataUrl)
      .map(
        (f) =>
          `@font-face { font-family: '${f.family.replace(/'/g, "")}'; src: url('${f.dataUrl}'); font-weight: ${f.weight}; font-style: ${f.style}; }`,
      )
      .join("\n");
  }, [state.fonts]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split(".").pop()?.toUpperCase();
    if (!ext || !["TTF", "OTF", "WOFF", "WOFF2"].includes(ext)) {
      setError("Unsupported font format. Upload .ttf, .otf, .woff, or .woff2.");
      return;
    }
    const baseName = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
    setFormat(ext as "TTF" | "OTF" | "WOFF" | "WOFF2");
    setSizeBytes(file.size);
    if (!name.trim()) setName(baseName);
    if (!family.trim()) setFamily(baseName);
    setError("");

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = addPropCertFont({
      name,
      family: family || name,
      style,
      weight,
      format,
      sizeBytes: sizeBytes || 42_000,
      dataUrl,
      actor: actorName,
    });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    recordAudit({
      action: "Uploaded certificate font",
      entity: "certificate",
      entityId: res.font.id,
      summary: `Registered ${res.font.name} (${res.font.format}, weight ${res.font.weight}) for Certificate Designer.`,
    });
    setName("");
    setFamily("");
    setSizeBytes(0);
    setDataUrl(undefined);
    setError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
    toast({
      title: "Font registered",
      description: `"${res.font.name}" is now live inside the Visual Certificate Designer.`,
    });
  };

  const handleDownloadFont = (font: CertFontRecord) => {
    if (font.dataUrl) {
      const a = document.createElement("a");
      a.href = font.dataUrl;
      a.download = `${font.name.replace(/[^a-zA-Z0-9_-]+/g, "_")}.${font.format.toLowerCase()}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast({
        title: "Font file downloaded",
        description: `Downloaded ${font.name} (${font.format}).`,
      });
      return;
    }
    triggerTextFileDownload(
      JSON.stringify(
        {
          id: font.id,
          name: font.name,
          cssFamily: font.family,
          weight: font.weight,
          style: font.style,
          format: font.format,
          source: font.source,
        },
        null,
        2,
      ),
      `${font.name.replace(/[^a-zA-Z0-9_-]+/g, "_")}.font-manifest.json`,
      "application/json;charset=utf-8",
    );
    toast({
      title: "Font manifest downloaded",
      description: `Exported CSS typography spec for ${font.name}.`,
    });
  };

  return (
    <Page>
      {uploadedFontCss ? <style>{uploadedFontCss}</style> : null}

      <PageHeader
        title="Certificate Typography & Fonts"
        description="Upload custom brand fonts (.ttf, .otf, .woff, .woff2) and manage active typefaces synced directly to the Visual Certificate Designer."
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("certificate-management")}
            >
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Hub
            </Button>
            <Button
              size="sm"
              onClick={() => navigate("certificate-template-designer")}
            >
              <Paintbrush className="mr-1.5 h-4 w-4" />
              Open Visual Designer
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Upload Form */}
          <form
            onSubmit={handleSubmit}
            className="rounded-lg border border-border bg-card p-5 space-y-4 lg:col-span-5"
          >
            <div className="flex items-center gap-2">
              <Upload className="h-4 w-4 text-muted-foreground" />
              <h2 className="text-sm font-semibold">Register Brand Font</h2>
            </div>

            {!state.policy.allowFirmCustomFonts ? (
              <div className="rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                Custom font uploads are currently restricted by Platform Certificate Policy.
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="font-file">Font File (.ttf, .otf, .woff, .woff2)</Label>
              <Input
                ref={fileInputRef}
                id="font-file"
                type="file"
                accept=".ttf,.otf,.woff,.woff2"
                disabled={!state.policy.allowFirmCustomFonts}
                onChange={handleFileChange}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="font-name">Display Name</Label>
              <Input
                id="font-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Cormorant Garamond Bold"
                disabled={!state.policy.allowFirmCustomFonts}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="font-family">CSS Font Family</Label>
              <Input
                id="font-family"
                value={family}
                onChange={(e) => setFamily(e.target.value)}
                placeholder="e.g. Cormorant Garamond, Georgia, serif"
                disabled={!state.policy.allowFirmCustomFonts}
                required
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label>Weight</Label>
                <Select
                  value={weight}
                  onValueChange={(v) => setWeight(v as "400" | "500" | "600" | "700")}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="400">400</SelectItem>
                    <SelectItem value="500">500</SelectItem>
                    <SelectItem value="600">600</SelectItem>
                    <SelectItem value="700">700</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Style</Label>
                <Select
                  value={style}
                  onValueChange={(v) => setStyle(v as "normal" | "italic")}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="normal">Normal</SelectItem>
                    <SelectItem value="italic">Italic</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Format</Label>
                <Select
                  value={format}
                  onValueChange={(v) => setFormat(v as "TTF" | "OTF" | "WOFF" | "WOFF2")}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="WOFF2">WOFF2</SelectItem>
                    <SelectItem value="WOFF">WOFF</SelectItem>
                    <SelectItem value="TTF">TTF</SelectItem>
                    <SelectItem value="OTF">OTF</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {error ? <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p> : null}

            <Button
              type="submit"
              size="sm"
              className="w-full"
              disabled={!state.policy.allowFirmCustomFonts}
            >
              <Type className="mr-1.5 h-4 w-4" />
              Save &amp; Sync to Designer
            </Button>
          </form>

          {/* Live Specimen + Font Library */}
          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-lg border border-border bg-card p-4 space-y-2">
              <Label htmlFor="specimen-text" className="text-xs text-muted-foreground">
                Live Specimen Preview Text
              </Label>
              <Input
                id="specimen-text"
                value={specimenText}
                onChange={(e) => setSpecimenText(e.target.value)}
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-2.5">
              {state.fonts.map((font) => (
                <div
                  key={font.id}
                  className="rounded-lg border border-border bg-card p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">{font.name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {font.format} · {formatBytes(font.sizeBytes)} · Weight {font.weight} ·{" "}
                        {font.source === "builtin"
                          ? "Platform Built-in"
                          : `Uploaded ${formatCertDate(font.uploadedAt)}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={font.active}
                        aria-label={`Enable ${font.name}`}
                        onCheckedChange={(checked) => {
                          togglePropCertFont(font.id, checked);
                          toast({
                            title: checked ? "Font enabled" : "Font paused",
                            description: `${font.name} ${checked ? "synced to" : "removed from"} the Visual Designer.`,
                          });
                        }}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2"
                        aria-label={`Download ${font.name}`}
                        onClick={() => handleDownloadFont(font)}
                      >
                        <Download className="h-3.5 w-3.5" />
                      </Button>
                      {font.source === "uploaded" ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-rose-600 hover:text-rose-700"
                          aria-label={`Delete ${font.name}`}
                          onClick={() => setDeleteTarget(font)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  <div className="rounded-md border border-border/70 bg-muted/25 px-3 py-2.5 overflow-hidden">
                    <p
                      className="text-lg truncate"
                      style={{
                        fontFamily: font.family,
                        fontWeight: font.weight,
                        fontStyle: font.style,
                      }}
                    >
                      {specimenText || "ELENA ROSTOVA · $100,000 FUNDED TRADER"}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </PageContent>

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete custom font?</AlertDialogTitle>
            <AlertDialogDescription>
              Removes &ldquo;{deleteTarget?.name}&rdquo; from your firm typography library.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!deleteTarget) return;
                deletePropCertFont(deleteTarget.id);
                recordAudit({
                  action: "Deleted custom certificate font",
                  entity: "certificate",
                  entityId: deleteTarget.id,
                  summary: `Deleted font "${deleteTarget.name}".`,
                });
                toast({
                  title: "Font deleted",
                  description: `"${deleteTarget.name}" removed.`,
                });
                setDeleteTarget(null);
              }}
            >
              Delete Font
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
