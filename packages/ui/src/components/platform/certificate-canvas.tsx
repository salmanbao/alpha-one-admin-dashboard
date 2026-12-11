"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { jsPDF } from "jspdf";
import {
  buildCertificateSvg,
  buildVerificationUrl,
  CERT_CANVAS_HEIGHT,
  CERT_CANVAS_WIDTH,
  CERT_THEMES,
  clampPercent,
  interpolateCertText,
  type CertFontRecord,
  type CertSampleData,
  type CertTemplateRecord,
} from "@pfaas/platform-core";
import { Button } from "../ui/button";
import { Download, FileText, Image as ImageIcon, Loader2, QrCode } from "lucide-react";
import { cn } from "../../lib/utils";

export interface CertificateExportOptions {
  template: CertTemplateRecord;
  data: CertSampleData;
  verificationUrl?: string;
  fingerprint?: string;
  showHashFooter?: boolean;
  fileBaseName?: string;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function generateQrDataUrl(text: string, size = 240): Promise<string> {
  return QRCode.toDataURL(text, {
    width: size,
    margin: 1,
    errorCorrectionLevel: "M",
    color: {
      dark: "#111827",
      light: "#FFFFFF",
    },
  });
}

async function renderSvgToCanvasDataUrl(svgString: string, scale = 2): Promise<string> {
  const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
  const svgUrl = URL.createObjectURL(svgBlob);
  try {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Unable to rasterize certificate SVG"));
      img.src = svgUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = CERT_CANVAS_WIDTH * scale;
    canvas.height = CERT_CANVAS_HEIGHT * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, CERT_CANVAS_WIDTH, CERT_CANVAS_HEIGHT);
    return canvas.toDataURL("image/png", 1.0);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

export async function downloadCertificateSvg(opts: CertificateExportOptions): Promise<void> {
  const verifyUrl =
    opts.verificationUrl ??
    buildVerificationUrl(opts.data.verificationCode, undefined, opts.data.firmName);
  const qrDataUrl = opts.template.qr.enabled ? await generateQrDataUrl(verifyUrl, 240) : undefined;
  const svg = buildCertificateSvg(opts.template, opts.data, {
    qrDataUrl,
    showHashFooter: opts.showHashFooter,
    fingerprint: opts.fingerprint,
    verificationUrl: verifyUrl,
  });
  const base = (opts.fileBaseName ?? opts.data.verificationCode ?? "certificate")
    .replace(/[^a-zA-Z0-9_-]+/g, "_");
  triggerBlobDownload(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }), `${base}.svg`);
}

export async function downloadCertificatePng(opts: CertificateExportOptions): Promise<void> {
  const verifyUrl =
    opts.verificationUrl ??
    buildVerificationUrl(opts.data.verificationCode, undefined, opts.data.firmName);
  const qrDataUrl = opts.template.qr.enabled ? await generateQrDataUrl(verifyUrl, 280) : undefined;
  const svg = buildCertificateSvg(opts.template, opts.data, {
    qrDataUrl,
    showHashFooter: opts.showHashFooter,
    fingerprint: opts.fingerprint,
    verificationUrl: verifyUrl,
  });
  const pngDataUrl = await renderSvgToCanvasDataUrl(svg, 2);
  const res = await fetch(pngDataUrl);
  const blob = await res.blob();
  const base = (opts.fileBaseName ?? opts.data.verificationCode ?? "certificate")
    .replace(/[^a-zA-Z0-9_-]+/g, "_");
  triggerBlobDownload(blob, `${base}.png`);
}

export async function downloadCertificatePdf(opts: CertificateExportOptions): Promise<void> {
  const verifyUrl =
    opts.verificationUrl ??
    buildVerificationUrl(opts.data.verificationCode, undefined, opts.data.firmName);
  const qrDataUrl = opts.template.qr.enabled ? await generateQrDataUrl(verifyUrl, 280) : undefined;
  const svg = buildCertificateSvg(opts.template, opts.data, {
    qrDataUrl,
    showHashFooter: opts.showHashFooter,
    fingerprint: opts.fingerprint,
    verificationUrl: verifyUrl,
  });
  const pngDataUrl = await renderSvgToCanvasDataUrl(svg, 2);
  const pdf = new jsPDF({
    orientation: "landscape",
    unit: "pt",
    format: [840, 594],
    compress: true,
  });
  pdf.setProperties({
    title: `${opts.template.name} — ${opts.data.traderName}`,
    subject: `Verified Certificate ${opts.data.verificationCode}`,
    author: opts.data.firmName,
    creator: "PFaaS Certificate Verification Engine",
  });
  pdf.addImage(pngDataUrl, "PNG", 0, 0, 840, 594, undefined, "FAST");
  const base = (opts.fileBaseName ?? opts.data.verificationCode ?? "certificate")
    .replace(/[^a-zA-Z0-9_-]+/g, "_");
  pdf.save(`${base}.pdf`);
}

export function triggerTextFileDownload(
  content: string,
  filename: string,
  mimeType = "text/csv;charset=utf-8",
): void {
  triggerBlobDownload(new Blob([content], { type: mimeType }), filename);
}

export interface CertificateCanvasProps {
  template: CertTemplateRecord;
  data: CertSampleData;
  verificationUrl?: string;
  fingerprint?: string;
  showHashFooter?: boolean;
  customFonts?: CertFontRecord[];
  /** Enable direct drag-and-drop field/QR positioning on the canvas */
  interactive?: boolean;
  selectedTargetId?: string | null;
  onSelectTarget?: (targetId: string) => void;
  onMoveField?: (fieldId: string, x: number, y: number) => void;
  onMoveQr?: (x: number, y: number) => void;
  showExportBar?: boolean;
  className?: string;
  onExportComplete?: (format: "png" | "pdf" | "svg") => void;
}

export function CertificateCanvas({
  template,
  data,
  verificationUrl,
  fingerprint,
  showHashFooter = true,
  customFonts = [],
  interactive = false,
  selectedTargetId = null,
  onSelectTarget,
  onMoveField,
  onMoveQr,
  showExportBar = false,
  className,
  onExportComplete,
}: CertificateCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [exporting, setExporting] = useState<"png" | "pdf" | "svg" | null>(null);
  const [dragState, setDragState] = useState<{
    targetId: string;
    isQr: boolean;
    snapX: boolean;
    snapY: boolean;
  } | null>(null);

  const resolvedVerifyUrl = useMemo(
    () =>
      verificationUrl ??
      buildVerificationUrl(data.verificationCode, undefined, data.firmName),
    [verificationUrl, data.verificationCode, data.firmName],
  );

  useEffect(() => {
    let active = true;
    if (!template.qr.enabled) {
      setQrDataUrl("");
      return;
    }
    generateQrDataUrl(resolvedVerifyUrl, 240)
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [resolvedVerifyUrl, template.qr.enabled]);

  // Inject @font-face rules for any uploaded custom fonts
  const uploadedFontCss = useMemo(() => {
    return customFonts
      .filter((f) => f.source === "uploaded" && f.active && f.dataUrl)
      .map(
        (f) =>
          `@font-face { font-family: '${f.family.replace(/'/g, "")}'; src: url('${f.dataUrl}'); font-weight: ${f.weight}; font-style: ${f.style}; }`,
      )
      .join("\n");
  }, [customFonts]);

  const theme = CERT_THEMES[template.theme] ?? CERT_THEMES["classic-gold"];

  const monogram = useMemo(() => {
    const parts = data.firmName.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "PF";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0] ?? "P"}${parts[1][0] ?? "F"}`.toUpperCase();
  }, [data.firmName]);

  const handlePointerStart = (
    e: React.PointerEvent,
    targetId: string,
    isQr: boolean,
  ) => {
    if (!interactive) return;
    e.preventDefault();
    e.stopPropagation();
    onSelectTarget?.(targetId);
    const el = containerRef.current;
    if (!el) return;

    const updatePosition = (clientX: number, clientY: number) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      let rawX = clampPercent(((clientX - rect.left) / rect.width) * 100);
      let rawY = clampPercent(((clientY - rect.top) / rect.height) * 100);
      const snapX = Math.abs(rawX - 50) <= 1.2;
      const snapY = Math.abs(rawY - 50) <= 1.2;
      if (snapX) rawX = 50;
      if (snapY) rawY = 50;
      setDragState({ targetId, isQr, snapX, snapY });
      if (isQr) {
        onMoveQr?.(rawX, rawY);
      } else {
        onMoveField?.(targetId, rawX, rawY);
      }
    };

    const onMove = (ev: PointerEvent) => updatePosition(ev.clientX, ev.clientY);
    const onUp = () => {
      setDragState(null);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleExport = async (format: "png" | "pdf" | "svg") => {
    setExporting(format);
    try {
      const exportOpts: CertificateExportOptions = {
        template,
        data,
        verificationUrl: resolvedVerifyUrl,
        fingerprint,
        showHashFooter,
        fileBaseName: `${data.verificationCode || template.id}`,
      };
      if (format === "png") await downloadCertificatePng(exportOpts);
      else if (format === "pdf") await downloadCertificatePdf(exportOpts);
      else await downloadCertificateSvg(exportOpts);
      onExportComplete?.(format);
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className={cn("space-y-2.5", className)}>
      {uploadedFontCss ? <style>{uploadedFontCss}</style> : null}

      <div
        ref={containerRef}
        data-testid="certificate-canvas"
        className={cn(
          "relative w-full aspect-[1120/792] overflow-hidden rounded-lg border border-border select-none shadow-sm",
          interactive && "cursor-crosshair",
        )}
      >
        {/* Vector backdrop + frame */}
        <svg
          viewBox={`0 0 ${CERT_CANVAS_WIDTH} ${CERT_CANVAS_HEIGHT}`}
          className="h-full w-full block"
          aria-label={`${template.name} certificate preview for ${data.traderName}`}
        >
          <defs>
            <linearGradient id={`bg-${template.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={theme.bgStart} />
              <stop offset="100%" stopColor={theme.bgEnd} />
            </linearGradient>
          </defs>

          {template.customBackgroundDataUrl ? (
            <>
              <image
                href={template.customBackgroundDataUrl}
                x={0}
                y={0}
                width={CERT_CANVAS_WIDTH}
                height={CERT_CANVAS_HEIGHT}
                preserveAspectRatio="xMidYMid slice"
              />
              <rect
                x={0}
                y={0}
                width={CERT_CANVAS_WIDTH}
                height={CERT_CANVAS_HEIGHT}
                fill={theme.isDark ? "rgba(12,13,16,0.45)" : "rgba(255,253,249,0.32)"}
              />
            </>
          ) : (
            <>
              <rect
                x={0}
                y={0}
                width={CERT_CANVAS_WIDTH}
                height={CERT_CANVAS_HEIGHT}
                fill={`url(#bg-${template.id})`}
              />
              <circle
                cx={CERT_CANVAS_WIDTH / 2}
                cy={CERT_CANVAS_HEIGHT * 0.44}
                r={260}
                fill={theme.accent}
                fillOpacity={theme.isDark ? 0.06 : 0.045}
              />
            </>
          )}

          {/* Institutional double hairline frame */}
          <rect
            x={26}
            y={26}
            width={CERT_CANVAS_WIDTH - 52}
            height={CERT_CANVAS_HEIGHT - 52}
            fill="none"
            stroke={theme.borderOuter}
            strokeWidth={2.5}
          />
          <rect
            x={38}
            y={38}
            width={CERT_CANVAS_WIDTH - 76}
            height={CERT_CANVAS_HEIGHT - 76}
            fill="none"
            stroke={theme.borderInner}
            strokeWidth={1}
          />
          <path
            d={`M 38 72 L 38 38 L 72 38 M ${CERT_CANVAS_WIDTH - 72} 38 L ${CERT_CANVAS_WIDTH - 38} 38 L ${CERT_CANVAS_WIDTH - 38} 72 M 38 ${CERT_CANVAS_HEIGHT - 72} L 38 ${CERT_CANVAS_HEIGHT - 38} L 72 ${CERT_CANVAS_HEIGHT - 38} M ${CERT_CANVAS_WIDTH - 72} ${CERT_CANVAS_HEIGHT - 38} L ${CERT_CANVAS_WIDTH - 38} ${CERT_CANVAS_HEIGHT - 38} L ${CERT_CANVAS_WIDTH - 38} ${CERT_CANVAS_HEIGHT - 72}`}
            fill="none"
            stroke={theme.borderOuter}
            strokeWidth={3.5}
          />

          {/* Top crest seal */}
          <g transform={`translate(${CERT_CANVAS_WIDTH / 2}, 62)`}>
            <circle
              cx={0}
              cy={0}
              r={22}
              fill={theme.surface}
              stroke={theme.borderOuter}
              strokeWidth={1.75}
            />
            <circle
              cx={0}
              cy={0}
              r={17}
              fill="none"
              stroke={theme.borderInner}
              strokeWidth={0.9}
              strokeDasharray="2 2"
            />
            <text
              x={0}
              y={5}
              textAnchor="middle"
              fill={theme.accent}
              fontFamily="Georgia, serif"
              fontSize={14}
              fontWeight="700"
              letterSpacing={1}
            >
              {monogram}
            </text>
          </g>

          {/* Subtle center divider */}
          <line
            x1={CERT_CANVAS_WIDTH * 0.28}
            y1={CERT_CANVAS_HEIGHT * 0.505}
            x2={CERT_CANVAS_WIDTH * 0.72}
            y2={CERT_CANVAS_HEIGHT * 0.505}
            stroke={theme.borderInner}
            strokeWidth={1.25}
            strokeOpacity={0.7}
          />

          {/* Dynamic text fields */}
          {template.fields
            .filter((f) => f.visible)
            .map((f) => {
              const text = interpolateCertText(f.templateText, data, {
                textCase: f.textCase,
                maxChars: f.maxChars,
                dateFormat: f.dateFormat,
              });
              const px = (clampPercent(f.x) / 100) * CERT_CANVAS_WIDTH;
              const py = (clampPercent(f.y) / 100) * CERT_CANVAS_HEIGHT;
              const anchor =
                f.align === "left" ? "start" : f.align === "right" ? "end" : "middle";
              const letterSpacing =
                f.key === "subtitle" || f.key === "firm_name"
                  ? 3
                  : f.key === "headline"
                    ? 1.5
                    : 0;
              return (
                <text
                  key={f.id}
                  x={px}
                  y={py}
                  textAnchor={anchor}
                  fill={f.color}
                  fontFamily={f.fontFamily}
                  fontSize={f.fontSize}
                  fontWeight={f.fontWeight}
                  letterSpacing={letterSpacing}
                >
                  {text}
                </text>
              );
            })}

          {/* Signatory block */}
          {template.signatory.enabled ? (
            <g>
              <text
                x={CERT_CANVAS_WIDTH * 0.5}
                y={CERT_CANVAS_HEIGHT * 0.785 - 14}
                textAnchor="middle"
                fill={theme.textPrimary}
                fontFamily={
                  template.signatory.signatureStyle === "script"
                    ? "'Brush Script MT', 'Snell Roundhand', Georgia, cursive"
                    : template.signatory.signatureStyle === "serif"
                      ? "Georgia, serif"
                      : "Inter, system-ui, sans-serif"
                }
                fontStyle={template.signatory.signatureStyle === "script" ? "italic" : "normal"}
                fontSize={template.signatory.signatureStyle === "script" ? 30 : 20}
              >
                {template.signatory.name}
              </text>
              <line
                x1={CERT_CANVAS_WIDTH * 0.5 - 125}
                y1={CERT_CANVAS_HEIGHT * 0.785}
                x2={CERT_CANVAS_WIDTH * 0.5 + 125}
                y2={CERT_CANVAS_HEIGHT * 0.785}
                stroke={theme.borderInner}
                strokeWidth={1.2}
              />
              <text
                x={CERT_CANVAS_WIDTH * 0.5}
                y={CERT_CANVAS_HEIGHT * 0.785 + 20}
                textAnchor="middle"
                fill={theme.textPrimary}
                fontFamily="Inter, system-ui, sans-serif"
                fontSize={13}
                fontWeight="600"
              >
                {template.signatory.name}
              </text>
              <text
                x={CERT_CANVAS_WIDTH * 0.5}
                y={CERT_CANVAS_HEIGHT * 0.785 + 38}
                textAnchor="middle"
                fill={theme.textMuted}
                fontFamily="Inter, system-ui, sans-serif"
                fontSize={11}
              >
                {template.signatory.title}
              </text>
            </g>
          ) : null}

          {/* QR Verification Seal */}
          {template.qr.enabled ? (
            (() => {
              const size = Math.max(64, Math.min(180, template.qr.size || 112));
              const cx = (clampPercent(template.qr.x) / 100) * CERT_CANVAS_WIDTH;
              const cy = (clampPercent(template.qr.y) / 100) * CERT_CANVAS_HEIGHT;
              const x0 = cx - size / 2;
              const y0 = cy - size / 2;
              const pad = 8;
              return (
                <g>
                  <rect
                    x={x0 - pad}
                    y={y0 - pad}
                    width={size + pad * 2}
                    height={size + pad * 2}
                    rx={6}
                    fill="#FFFFFF"
                    stroke={theme.borderInner}
                    strokeWidth={1.25}
                  />
                  {qrDataUrl ? (
                    <image href={qrDataUrl} x={x0} y={y0} width={size} height={size} />
                  ) : (
                    <rect x={x0} y={y0} width={size} height={size} fill="#F3F4F6" />
                  )}
                  {template.qr.showLabel ? (
                    <text
                      x={cx}
                      y={y0 + size + pad + 14}
                      textAnchor="middle"
                      fill={theme.textMuted}
                      fontFamily="'JetBrains Mono', ui-monospace, monospace"
                      fontSize={10}
                      letterSpacing={1.2}
                    >
                      SCAN TO VERIFY
                    </text>
                  ) : null}
                </g>
              );
            })()
          ) : null}

          {/* Cryptographic verification footer */}
          {showHashFooter && (fingerprint || resolvedVerifyUrl) ? (
            <text
              x={CERT_CANVAS_WIDTH / 2}
              y={CERT_CANVAS_HEIGHT - 46}
              textAnchor="middle"
              fill={theme.textMuted}
              fontFamily="'JetBrains Mono', ui-monospace, monospace"
              fontSize={10.5}
              letterSpacing={0.8}
            >
              {[fingerprint ? `SEAL ${fingerprint}` : null, resolvedVerifyUrl]
                .filter(Boolean)
                .join("  ·  ")}
            </text>
          ) : null}
        </svg>

        {/* Interactive drag-and-drop handles overlay */}
        {interactive ? (
          <div className="pointer-events-none absolute inset-0">
            {dragState?.snapX ? (
              <div className="absolute inset-y-0 left-1/2 w-px bg-emerald-500/80" />
            ) : null}
            {dragState?.snapY ? (
              <div className="absolute inset-x-0 top-1/2 h-px bg-emerald-500/80" />
            ) : null}

            {template.fields
              .filter((f) => f.visible)
              .map((f) => {
                const isSelected = selectedTargetId === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    aria-label={`Drag ${f.label} (${f.x}%, ${f.y}%)`}
                    onPointerDown={(e) => handlePointerStart(e, f.id, false)}
                    style={{
                      left: `${clampPercent(f.x)}%`,
                      top: `${clampPercent(f.y)}%`,
                      transform:
                        f.align === "left"
                          ? "translate(0%, -65%)"
                          : f.align === "right"
                            ? "translate(-100%, -65%)"
                            : "translate(-50%, -65%)",
                    }}
                    className={cn(
                      "pointer-events-auto absolute min-w-[72px] min-h-[24px] rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors cursor-grab active:cursor-grabbing",
                      isSelected
                        ? "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/40"
                        : "border-transparent hover:border-amber-500/70 hover:bg-amber-500/10 text-transparent hover:text-amber-700 dark:hover:text-amber-300",
                    )}
                  >
                    <span className="sr-only">{f.label}</span>
                    {isSelected ? (
                      <span className="pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-medium text-white shadow-sm">
                        {f.label} · {f.x}%, {f.y}%
                      </span>
                    ) : null}
                  </button>
                );
              })}

            {template.qr.enabled ? (
              <button
                type="button"
                aria-label={`Drag QR Verification Seal (${template.qr.x}%, ${template.qr.y}%)`}
                onPointerDown={(e) => handlePointerStart(e, "__qr__", true)}
                style={{
                  left: `${clampPercent(template.qr.x)}%`,
                  top: `${clampPercent(template.qr.y)}%`,
                  width: `${((template.qr.size + 18) / CERT_CANVAS_WIDTH) * 100}%`,
                  height: `${((template.qr.size + 18) / CERT_CANVAS_HEIGHT) * 100}%`,
                  transform: "translate(-50%, -50%)",
                }}
                className={cn(
                  "pointer-events-auto absolute rounded-md border transition-colors cursor-grab active:cursor-grabbing",
                  selectedTargetId === "__qr__"
                    ? "border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/40"
                    : "border-transparent hover:border-amber-500/70",
                )}
              >
                {selectedTargetId === "__qr__" ? (
                  <span className="pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-medium text-white shadow-sm flex items-center gap-1">
                    <QrCode className="h-2.5 w-2.5" />
                    QR · {template.qr.x}%, {template.qr.y}%
                  </span>
                ) : null}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {showExportBar ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="font-mono text-[11px] truncate max-w-[340px]">
            {resolvedVerifyUrl}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs"
              disabled={exporting !== null}
              onClick={() => handleExport("png")}
            >
              {exporting === "png" ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <ImageIcon className="mr-1.5 h-3.5 w-3.5" />
              )}
              PNG
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs"
              disabled={exporting !== null}
              onClick={() => handleExport("pdf")}
            >
              {exporting === "pdf" ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileText className="mr-1.5 h-3.5 w-3.5" />
              )}
              PDF
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs"
              disabled={exporting !== null}
              onClick={() => handleExport("svg")}
            >
              {exporting === "svg" ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="mr-1.5 h-3.5 w-3.5" />
              )}
              SVG
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
