"use client";

import { useMemo, useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/platform/console-store";
import { readTenants } from "./tenant-store";

const STORAGE_KEY = "pfaas:platform-admin:tenant-branding";

export interface TenantBrandingConfig {
  tenantId: string;
  tenantName: string;
  customDomain: string;
  cnameVerified: boolean;
  sslStatus: "Issued" | "Pending CNAME" | "Expiring" | "Failed";
  emailSenderDomain: string;
  emailDkimVerified: boolean;
  brandAccentColor: string;
  logoUrl: string;
  portalTitle: string;
  updatedAt: string;
}

const DEFAULT_BRANDING: TenantBrandingConfig[] = [
  {
    tenantId: "tenant-apex-01",
    tenantName: "Apex Trader Funded",
    customDomain: "app.apexfunded.com",
    cnameVerified: true,
    sslStatus: "Issued",
    emailSenderDomain: "notifications.apexfunded.com",
    emailDkimVerified: true,
    brandAccentColor: "#2563eb",
    logoUrl: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=100&h=100&fit=crop",
    portalTitle: "Apex Trader Funding Portal",
    updatedAt: "2026-11-20T14:00:00.000Z",
  },
  {
    tenantId: "tenant-ftmo-02",
    tenantName: "Global Prop Elite",
    customDomain: "trader.globalpropelite.io",
    cnameVerified: true,
    sslStatus: "Issued",
    emailSenderDomain: "mail.globalpropelite.io",
    emailDkimVerified: true,
    brandAccentColor: "#059669",
    logoUrl: "https://images.unsplash.com/photo-1639762681485-074b7f938ba0?w=100&h=100&fit=crop",
    portalTitle: "Global Prop Elite Portal",
    updatedAt: "2026-11-22T09:30:00.000Z",
  },
];

function readRaw(): TenantBrandingConfig[] {
  if (typeof window === "undefined") return DEFAULT_BRANDING;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_BRANDING;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    /* fallback */
  }
  return DEFAULT_BRANDING;
}

function writeRaw(configs: TenantBrandingConfig[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(configs));
  } catch {
    /* ignore */
  }
  notify();
}

const listeners = new Set<() => void>();
function notify() {
  listeners.forEach((l) => l());
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export function readTenantBrandingConfigs(): TenantBrandingConfig[] {
  const configs = readRaw();
  const tenants = readTenants();
  const map = new Map(configs.map((c) => [c.tenantId, c]));
  let mutated = false;

  for (const t of tenants) {
    if (!map.has(t.id)) {
      map.set(t.id, {
        tenantId: t.id,
        tenantName: t.name,
        customDomain: `app.${t.id.replace("tenant-", "")}.com`,
        cnameVerified: false,
        sslStatus: "Pending CNAME",
        emailSenderDomain: `mail.${t.id.replace("tenant-", "")}.com`,
        emailDkimVerified: false,
        brandAccentColor: "#4f46e5",
        logoUrl: "",
        portalTitle: `${t.name} Portal`,
        updatedAt: new Date().toISOString(),
      });
      mutated = true;
    }
  }

  if (mutated) {
    const next = [...map.values()];
    writeRaw(next);
    return next;
  }
  return configs;
}

export function useTenantBrandingConfigs() {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => JSON.stringify(readRaw()),
    () => JSON.stringify(DEFAULT_BRANDING),
  );
  return useMemo(() => {
    try {
      return JSON.parse(snapshot) as TenantBrandingConfig[];
    } catch {
      return DEFAULT_BRANDING;
    }
  }, [snapshot]);
}

export function updateTenantBranding(
  tenantId: string,
  patch: Partial<TenantBrandingConfig>,
): { title: string; description: string } {
  const configs = readRaw();
  const idx = configs.findIndex((c) => c.tenantId === tenantId);
  const now = new Date().toISOString();

  if (idx < 0) {
    const newConfig: TenantBrandingConfig = {
      tenantId,
      tenantName: tenantId,
      customDomain: patch.customDomain || `app.${tenantId}.com`,
      cnameVerified: patch.cnameVerified ?? false,
      sslStatus: patch.sslStatus ?? "Pending CNAME",
      emailSenderDomain: patch.emailSenderDomain || `mail.${tenantId}.com`,
      emailDkimVerified: patch.emailDkimVerified ?? false,
      brandAccentColor: patch.brandAccentColor || "#4f46e5",
      logoUrl: patch.logoUrl || "",
      portalTitle: patch.portalTitle || `${tenantId} Portal`,
      updatedAt: now,
      ...patch,
    };
    writeRaw([...configs, newConfig]);
    recordAudit({
      actor: "Console operator",
      action: "tenant.branding_created",
      target: tenantId,
      severity: "info",
      detail: `Created branding & custom domain config for ${tenantId}.`,
    });
    return { title: "Branding Created", description: `Custom domain and white-label settings saved for ${tenantId}.` };
  }

  const updated: TenantBrandingConfig = {
    ...configs[idx],
    ...patch,
    updatedAt: now,
  };
  const next = [...configs.slice(0, idx), updated, ...configs.slice(idx + 1)];
  writeRaw(next);

  recordAudit({
    actor: "Console operator",
    action: "tenant.branding_updated",
    target: tenantId,
    severity: "info",
    detail: `Updated branding/domain for ${updated.tenantName}: domain=${updated.customDomain}, SSL=${updated.sslStatus}.`,
  });

  return {
    title: "Branding & Domain Updated",
    description: `White-label settings and custom domain updated for ${updated.tenantName}.`,
  };
}
