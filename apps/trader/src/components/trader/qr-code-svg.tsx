"use client";

import { useMemo } from "react";

const MATRIX_SIZE = 21;

function hashCode(str: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function isFinderCell(row: number, col: number, originR: number, originC: number): boolean | null {
  const dr = row - originR;
  const dc = col - originC;
  if (dr < -1 || dr > 7 || dc < -1 || dc > 7) return null;
  if (dr === -1 || dr === 7 || dc === -1 || dc === 7) return false;
  if (dr === 0 || dr === 6 || dc === 0 || dc === 6) return true;
  if (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4) return true;
  return false;
}

export function buildQrMatrix(value: string): boolean[][] {
  const seedA = hashCode(value || "pfaas-verify", 0x811c9dc5);
  const seedB = hashCode(`${value}:qr`, 0x9e3779b9);
  const grid: boolean[][] = [];

  for (let r = 0; r < MATRIX_SIZE; r += 1) {
    const row: boolean[] = [];
    for (let c = 0; c < MATRIX_SIZE; c += 1) {
      const topLeft = isFinderCell(r, c, 0, 0);
      if (topLeft !== null) {
        row.push(topLeft);
        continue;
      }
      const topRight = isFinderCell(r, c, 0, MATRIX_SIZE - 7);
      if (topRight !== null) {
        row.push(topRight);
        continue;
      }
      const bottomLeft = isFinderCell(r, c, MATRIX_SIZE - 7, 0);
      if (bottomLeft !== null) {
        row.push(bottomLeft);
        continue;
      }
      if (r === 6 || c === 6) {
        row.push((r + c) % 2 === 0);
        continue;
      }
      const mix = hashCode(`${seedA}:${r}:${c}:${seedB}`);
      row.push((mix & 1) === 1 || (mix % 5 === 0));
    }
    grid.push(row);
  }
  return grid;
}

export function buildQrSvgString(value: string, size = 160): string {
  const matrix = buildQrMatrix(value);
  const quiet = 2;
  const totalModules = MATRIX_SIZE + quiet * 2;
  const rects: string[] = [];
  for (let r = 0; r < MATRIX_SIZE; r += 1) {
    for (let c = 0; c < MATRIX_SIZE; c += 1) {
      if (matrix[r][c]) {
        rects.push(`<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1" fill="#111827" />`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${totalModules} ${totalModules}" shape-rendering="crispEdges"><rect width="${totalModules}" height="${totalModules}" fill="#FFFFFF" />${rects.join("")}</svg>`;
}

export function buildQrSvgDataUrl(value: string, size = 160): string {
  const svg = buildQrSvgString(value, size);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function QrCodeSvg({
  value,
  size = 148,
  label = "Verification QR code",
  className,
}: {
  value: string;
  size?: number;
  label?: string;
  className?: string;
}) {
  const matrix = useMemo(() => buildQrMatrix(value), [value]);
  const quiet = 2;
  const totalModules = MATRIX_SIZE + quiet * 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${totalModules} ${totalModules}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={label}
      className={className}
    >
      <rect width={totalModules} height={totalModules} fill="#FFFFFF" />
      {matrix.map((row, r) =>
        row.map((on, c) =>
          on ? (
            <rect
              key={`${r}-${c}`}
              x={c + quiet}
              y={r + quiet}
              width={1}
              height={1}
              fill="#111827"
            />
          ) : null,
        ),
      )}
    </svg>
  );
}
