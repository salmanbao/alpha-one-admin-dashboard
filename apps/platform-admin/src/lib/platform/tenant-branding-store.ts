"use client";

import { useMemo, useSyncExternalStore } from "react";
import { updatePlatformGovernance } from "@pfaas/platform-core";
import { recordAudit } from "@/lib/platform/console-store";
import { readTenants, updateTenant, useTenants } from "./tenant-store";
import type { TenantContext } from "./types";

const STORAGE_KEY = "pfaas:platform-admin:tenant-branding";

export type SslStatus = "Issued" | "Pending CNAME" | "Expiring" | "Failed";
export type DmarcPolicy = "none" | "quarantine" | "reject";

export interface TenantBrandingConfig {
  tenantId: string;
  tenantName: string;
  customDomain: string;
  cnameTarget: string;
  cnameVerified: boolean;
  sslStatus: SslStatus;
  sslExpiresAt?: string;
  sslIssuer?: string;
  customCertActive?: boolean;
  emailSenderDomain: string;
  emailDkimVerified: boolean;
  emailSpfVerified: boolean;
  dmarcPolicy: DmarcPolicy;
  brandAccentColor: string;
  logoUrl: string;
  portalTitle: string;
  updatedAt: string;
}

const SEED_OVERRIDES: Record<string, Partial<TenantBrandingConfig>> = {
  "tenant-alpha": {
    customDomain: "alpha.alpha1.io",
    cnameTarget: "edge-us.pfaas-gateway.net",
    cnameVerified: true,
    sslStatus: "Issued",
    sslExpiresAt: "2027-02-18",
    sslIssuer: "Let's Encrypt Authority X3",
    customCertActive: false,
    emailSenderDomain: "mail.alpha1.io",
    emailDkimVerified: true,
    emailSpfVerified: true,
    dmarcPolicy: "quarantine",
    portalTitle: "Alpha Capital Trader Portal",
    updatedAt: "2026-11-20T14:00:00.000Z",
  },
  "tenant-beta": {
    customDomain: "beta.beta1.io",
    cnameTarget: "edge-eu.pfaas-gateway.net",
    cnameVerified: true,
    sslStatus: "Issued",
    sslExpiresAt: "2027-01-29",
    sslIssuer: "DigiCert Global Root CA",
    customCertActive: true,
    emailSenderDomain: "mail.beta1.io",
    emailDkimVerified: true,
    emailSpfVerified: true,
    dmarcPolicy: "reject",
    portalTitle: "Beta Trading Portal",
    updatedAt: "2026-11-22T09:30:00.000Z",
  },
  "tenant-gamma": {
    customDomain: "gamma.gamma1.io",
    cnameTarget: "edge-ap.pfaas-gateway.net",
    cnameVerified: false,
    sslStatus: "Pending CNAME",
    sslIssuer: "Let's Encrypt (Pending)",
    customCertActive: false,
    emailSenderDomain: "mail.gamma1.io",
    emailDkimVerified: false,
    emailSpfVerified: true,
    dmarcPolicy: "none",
    portalTitle: "Gamma Futures Trader Console",
    updatedAt: "2026-11-27T16:45:00.000Z",
  },
};

function defaultBrandingForTenant(t: TenantContext): TenantBrandingConfig {
  const seed = SEED_OVERRIDES[t.id];
  const rootHost = t.domain?.includes(".")
    ? t.domain.split(".").slice(-2).join(".")
    : `${t.slug}.pfaas.io`;
  return {
    tenantId: t.id,
    tenantName: t.name,
    customDomain: seed?.customDomain ?? t.domain ?? `app.${rootHost}`,
    cnameTarget: seed?.cnameTarget ?? "edge.pfaas-gateway.net",
    cnameVerified: seed?.cnameVerified ?? t.status === "active",
    sslStatus: seed?.sslStatus ?? (t.status === "active" ? "Issued" : "Pending CNAME"),
    sslExpiresAt: seed?.sslExpiresAt,
    emailSenderDomain: seed?.emailSenderDomain ?? `mail.${rootHost}`,
    emailDkimVerified: seed?.emailDkimVerified ?? t.status === "active",
    emailSpfVerified: seed?.emailSpfVerified ?? t.status === "active",
    dmarcPolicy: seed?.dmarcPolicy ?? "quarantine",
    sslIssuer: seed?.sslIssuer ?? "Let's Encrypt Authority X3",
    customCertActive: seed?.customCertActive ?? false,
    brandAccentColor: seed?.brandAccentColor ?? t.branding?.primaryColor ?? "#4a7c59",
    logoUrl: seed?.logoUrl ?? t.branding?.logoUrl ?? "",
    portalTitle: seed?.portalTitle ?? `${t.branding?.name || t.name} Portal`,
    updatedAt: seed?.updatedAt ?? t.createdAt,
  };
}

type StoredBrandingMap = Record<string, Partial<TenantBrandingConfig>>;

function readStoredOverrides(): StoredBrandingMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as StoredBrandingMap;
    }
    if (Array.isArray(parsed)) {
      const map: StoredBrandingMap = {};
      for (const item of parsed) {
        if (item && typeof item.tenantId === "string") {
          map[item.tenantId] = item as Partial<TenantBrandingConfig>;
        }
      }
      return map;
    }
  } catch {
    /* ignore */
  }
  return {};
}

function writeStoredOverrides(next: StoredBrandingMap): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore quota */
  }
  notify();
}

const listeners = new Set<() => void>();
function notify() {
  listeners.forEach((l) => l());
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  if (typeof window !== "undefined") {
    window.addEventListener("storage", cb);
  }
  return () => {
    listeners.delete(cb);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", cb);
    }
  };
}

export function mergeTenantBrandingConfigs(
  tenants: TenantContext[],
  overrides: StoredBrandingMap,
): TenantBrandingConfig[] {
  return tenants
    .filter((t) => t.id !== "platform")
    .map((t) => {
      const base = defaultBrandingForTenant(t);
      const ov = overrides[t.id];
      if (!ov) return base;
      return {
        ...base,
        ...ov,
        tenantId: t.id,
        tenantName: t.name,
      };
    });
}

export function readTenantBrandingConfigs(): TenantBrandingConfig[] {
  return mergeTenantBrandingConfigs(readTenants(), readStoredOverrides());
}

export function useTenantBrandingConfigs(): TenantBrandingConfig[] {
  const tenants = useTenants();
  const snapshot = useSyncExternalStore(
    subscribe,
    () => JSON.stringify(readStoredOverrides()),
    () => "{}",
  );
  return useMemo(() => {
    let overrides: StoredBrandingMap = {};
    try {
      overrides = JSON.parse(snapshot) as StoredBrandingMap;
    } catch {
      overrides = {};
    }
    return mergeTenantBrandingConfigs(tenants, overrides);
  }, [tenants, snapshot]);
}

const HOSTNAME_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

export function updateTenantBranding(
  tenantId: string,
  patch: Partial<TenantBrandingConfig>,
  actor: string = "Console operator",
): { ok: boolean; title: string; description: string } {
  const tenants = readTenants();
  const tenant = tenants.find((t) => t.id === tenantId);
  if (!tenant) {
    return {
      ok: false,
      title: "Tenant not found",
      description: `No tenant record found for ${tenantId}.`,
    };
  }

  const overrides = readStoredOverrides();
  const current = mergeTenantBrandingConfigs([tenant], overrides)[0];
  const candidate: TenantBrandingConfig = {
    ...current,
    ...patch,
    tenantId: tenant.id,
    tenantName: tenant.name,
    customDomain: (patch.customDomain ?? current.customDomain).trim().toLowerCase(),
    emailSenderDomain: (patch.emailSenderDomain ?? current.emailSenderDomain).trim().toLowerCase(),
    brandAccentColor: (patch.brandAccentColor ?? current.brandAccentColor).trim(),
    portalTitle: (patch.portalTitle ?? current.portalTitle).trim(),
    updatedAt: new Date().toISOString(),
  };

  if (!HOSTNAME_RE.test(candidate.customDomain)) {
    return {
      ok: false,
      title: "Invalid domain hostname",
      description: "Enter a valid FQDN such as app.propfirm.com.",
    };
  }
  if (!HOSTNAME_RE.test(candidate.emailSenderDomain)) {
    return {
      ok: false,
      title: "Invalid email sender domain",
      description: "Enter a valid sender domain such as mail.propfirm.com.",
    };
  }
  if (!HEX_COLOR_RE.test(candidate.brandAccentColor)) {
    return {
      ok: false,
      title: "Invalid brand color",
      description: "Use a valid hex color such as #4a7c59.",
    };
  }
  if (!candidate.portalTitle) {
    return {
      ok: false,
      title: "Portal title required",
      description: "Provide a white-label portal title.",
    };
  }

  writeStoredOverrides({
    ...overrides,
    [tenant.id]: candidate,
  });

  // Sync primary domain & brand primary color into tenant-store
  updateTenant(tenant.id, {
    domain: candidate.customDomain,
    branding: {
      ...tenant.branding,
      primaryColor: candidate.brandAccentColor,
      logoUrl: candidate.logoUrl || tenant.branding.logoUrl,
    },
  });

  // Propagate tenant branding overrides cross-app via shared governance snapshot
  updatePlatformGovernance((g) => ({
    ...g,
    tenantBranding: {
      ...g.tenantBranding,
      [tenant.id]: {
        brandTitle: candidate.portalTitle,
        primaryColor: candidate.brandAccentColor,
        customDomain: candidate.customDomain,
        updatedAt: candidate.updatedAt,
      },
    },
  }));

  recordAudit({
    actor,
    action: "tenant.branding_updated",
    target: tenant.id,
    tenantId: tenant.id,
    severity: candidate.sslStatus === "Failed" ? "warning" : "info",
    detail: `Updated white-label config for ${tenant.name}: domain=${candidate.customDomain}, CNAME=${candidate.cnameVerified ? "verified" : "pending"}, SSL=${candidate.sslStatus}, DKIM=${candidate.emailDkimVerified ? "verified" : "pending"}.`,
  });

  return {
    ok: true,
    title: "Branding & Domain Updated",
    description: `White-label settings and custom domain updated for ${tenant.name}.`,
  };
}

export function verifyTenantDnsAndSsl(
  tenantId: string,
  actor: string = "Console operator",
): {
  ok: boolean;
  title: string;
  description: string;
} {
  const nextExpiry = new Date();
  nextExpiry.setFullYear(nextExpiry.getFullYear() + 1);
  return updateTenantBranding(
    tenantId,
    {
      cnameVerified: true,
      sslStatus: "Issued",
      sslExpiresAt: nextExpiry.toISOString().slice(0, 10),
    },
    actor,
  );
}

export function verifyTenantEmailAuth(
  tenantId: string,
  actor: string = "Console operator",
): {
  ok: boolean;
  title: string;
  description: string;
} {
  return updateTenantBranding(
    tenantId,
    {
      emailDkimVerified: true,
      emailSpfVerified: true,
    },
    actor,
  );
}

export interface TenantDnsRecordSpec {
  id: string;
  label: string;
  type: "CNAME" | "TXT";
  host: string;
  value: string;
  category: "dns" | "email";
}

export function buildTenantDnsRecords(input: {
  tenantId: string;
  customDomain: string;
  cnameTarget: string;
  emailSenderDomain: string;
  dmarcPolicy: DmarcPolicy;
}): TenantDnsRecordSpec[] {
  const domain = input.customDomain.trim() || "app.propfirm.com";
  const mailDomain = input.emailSenderDomain.trim() || "mail.propfirm.com";
  const hostPrefix = domain.split(".").length > 2 ? domain.split(".")[0] : "@";
  const dkimSuffix = input.tenantId.replace(/[^a-z0-9]/gi, "").slice(0, 12).toUpperCase() || "PFAAS2026";
  return [
    {
      id: "cname",
      label: "Portal Edge Routing",
      type: "CNAME",
      host: hostPrefix,
      value: input.cnameTarget.trim() || "edge.pfaas-gateway.net",
      category: "dns",
    },
    {
      id: "validation-txt",
      label: "Domain Ownership Validation",
      type: "TXT",
      host: `_pfaas-validation.${domain}`,
      value: `pfaas-verify=${input.tenantId}`,
      category: "dns",
    },
    {
      id: "dkim-txt",
      label: "DKIM Signing Key",
      type: "TXT",
      host: `pfaas._domainkey.${mailDomain}`,
      value: `v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A${dkimSuffix}IDAQAB`,
      category: "email",
    },
    {
      id: "spf-txt",
      label: "SPF Sender Authorization",
      type: "TXT",
      host: mailDomain,
      value: "v=spf1 include:mail.pfaas.io ~all",
      category: "email",
    },
    {
      id: "dmarc-txt",
      label: "DMARC Policy Record",
      type: "TXT",
      host: `_dmarc.${mailDomain}`,
      value: `v=DMARC1; p=${input.dmarcPolicy}; rua=mailto:dmarc@pfaas.io; adkim=s; aspf=s`,
      category: "email",
    },
  ];
}

export function completeDomainDnsDkimSslWizard(
  tenantId: string,
  input: {
    customDomain: string;
    cnameTarget: string;
    emailSenderDomain: string;
    dmarcPolicy: DmarcPolicy;
    sslIssuer?: string;
  },
  actor: string = "Console operator",
): { ok: boolean; title: string; description: string; sslExpiresAt: string } {
  const nextExpiry = new Date();
  nextExpiry.setFullYear(nextExpiry.getFullYear() + 1);
  const sslExpiresAt = nextExpiry.toISOString().slice(0, 10);
  const res = updateTenantBranding(
    tenantId,
    {
      customDomain: input.customDomain,
      cnameTarget: input.cnameTarget,
      cnameVerified: true,
      emailSenderDomain: input.emailSenderDomain,
      emailDkimVerified: true,
      emailSpfVerified: true,
      dmarcPolicy: input.dmarcPolicy,
      sslStatus: "Issued",
      sslIssuer: input.sslIssuer ?? "Let's Encrypt Authority X3 (TLS 1.3)",
      sslExpiresAt,
    },
    actor,
  );
  return { ...res, sslExpiresAt };
}
