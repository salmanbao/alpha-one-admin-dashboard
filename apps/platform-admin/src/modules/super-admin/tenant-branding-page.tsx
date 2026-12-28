"use client";

/**
 * Tenant Custom Domains & White-Label Branding Console — Terra Operations Control Plane.
 *
 * Enterprise B2B workspace for managing prop firm vanity URLs, DNS records
 * (CNAME/TXT verification), automated TLS/SSL issuance & BYOCert upload,
 * SMTP email sender authentication (DKIM, SPF, DMARC policy enforcement),
 * brand styling, and dark-mode-safe live white-label portal preview.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { Page, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Globe,
  ShieldCheck,
  Mail,
  CheckCircle2,
  Edit3,
  Server,
  RefreshCw,
  ArrowUpRight,
  Lock,
  Copy,
  Check,
  Eye,
  Wand2,
  Loader2,
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  Sparkles,
  X,
  AlertTriangle,
  Code2,
} from "lucide-react";
import { useHeadlessApiGovernance } from "@/lib/platform/headless-api-store";
import {
  useTenantBrandingConfigs,
  updateTenantBranding,
  verifyTenantDnsAndSsl,
  verifyTenantEmailAuth,
  buildTenantDnsRecords,
  completeDomainDnsDkimSslWizard,
  type TenantBrandingConfig,
  type SslStatus,
  type DmarcPolicy,
} from "@/lib/platform/tenant-branding-store";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const HOSTNAME_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

function toSafeHex6(value: string): string {
  const trimmed = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed;
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return "#4a7c59";
}

const sslTone = (status: SslStatus) =>
  status === "Issued"
    ? "success"
    : status === "Expiring" || status === "Pending CNAME"
      ? "warning"
      : "danger";

export function TenantBrandingPage() {
  const { router, navigate, user } = usePlatform();
  const configs = useTenantBrandingConfigs();
  const headlessState = useHeadlessApiGovernance();
  const deliveryBadgeByTenant = useMemo(() => {
    const map = new Map<string, { label: string; className: string }>();
    for (const t of headlessState.tenants) {
      if (t.deliveryMode === "full_headless_with_crm") {
        map.set(t.tenantId, {
          label: "Full Headless + CRM",
          className:
            "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
        });
      } else if (t.deliveryMode === "hybrid_headless_trader") {
        map.set(t.tenantId, {
          label: "Hybrid Headless",
          className:
            "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300",
        });
      } else {
        map.set(t.tenantId, {
          label: "White-Label",
          className: "border-border bg-muted/40 text-muted-foreground",
        });
      }
    }
    return map;
  }, [headlessState.tenants]);

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canManageBranding = !isReadOnlyRole && can("platform.tenants.manage", user);

  const tenantFilter = router.params.tenant || "";
  const [sslFilter, setSslFilter] = useState("all");

  const [selectedConfig, setSelectedConfig] = useState<TenantBrandingConfig | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("domain");
  const [confirmDomainChange, setConfirmDomainChange] = useState(false);

  // Edit form state
  const [editDomain, setEditDomain] = useState("");
  const [editCnameTarget, setEditCnameTarget] = useState("edge.pfaas-gateway.net");
  const [editCname, setEditCname] = useState(false);
  const [editSsl, setEditSsl] = useState<SslStatus>("Issued");
  const [editIssuer, setEditIssuer] = useState("Let's Encrypt Authority X3");
  const [editCustomCert, setEditCustomCert] = useState(false);
  const [selectedCertName, setSelectedCertName] = useState<string>("");
  const [selectedKeyName, setSelectedKeyName] = useState<string>("");
  const [editEmailDomain, setEditEmailDomain] = useState("");
  const [editDkim, setEditDkim] = useState(false);
  const [editSpf, setEditSpf] = useState(false);
  const [editDmarc, setEditDmarc] = useState<DmarcPolicy>("quarantine");
  const [editColor, setEditColor] = useState("#4a7c59");
  const [editTitle, setEditTitle] = useState("");
  const [editLogoUrl, setEditLogoUrl] = useState("");
  const [logoLoadError, setLogoLoadError] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 4-step Custom Domain, DNS & DKIM Verification Wizard state
  const [wizardConfig, setWizardConfig] = useState<TenantBrandingConfig | null>(null);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1);
  const [wizDomain, setWizDomain] = useState("");
  const [wizCnameTarget, setWizCnameTarget] = useState("edge.pfaas-gateway.net");
  const [wizEmailDomain, setWizEmailDomain] = useState("");
  const [wizDmarc, setWizDmarc] = useState<DmarcPolicy>("quarantine");
  const [dnsVerifyPhase, setDnsVerifyPhase] = useState<
    "idle" | "querying" | "dns_verified" | "all_verified"
  >("idle");
  const [sslProvisionPhase, setSslProvisionPhase] = useState<
    "pending_cname" | "requesting_acme" | "issuing_tls" | "issued_active"
  >("pending_cname");
  const [wizSslExpiry, setWizSslExpiry] = useState<string>("");
  const wizardTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearWizardTimers = () => {
    for (const timer of wizardTimersRef.current) clearTimeout(timer);
    wizardTimersRef.current = [];
  };

  useEffect(() => {
    return () => {
      clearWizardTimers();
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setLogoLoadError(false);
  }, [editLogoUrl]);

  const wizDomainValid = HOSTNAME_RE.test(wizDomain.trim());
  const wizEmailDomainValid = HOSTNAME_RE.test(wizEmailDomain.trim());
  const canEnterStep4 = wizDomainValid && wizEmailDomainValid && dnsVerifyPhase === "all_verified";

  const openWizard = (c: TenantBrandingConfig) => {
    if (!canManageBranding) return;
    clearWizardTimers();
    setWizardConfig(c);
    setWizardStep(1);
    setWizDomain(c.customDomain);
    setWizCnameTarget(c.cnameTarget);
    setWizEmailDomain(c.emailSenderDomain);
    setWizDmarc(c.dmarcPolicy ?? "quarantine");
    setDnsVerifyPhase(
      c.cnameVerified && c.emailDkimVerified && c.emailSpfVerified
        ? "all_verified"
        : c.cnameVerified
          ? "dns_verified"
          : "idle",
    );
    setSslProvisionPhase(c.sslStatus === "Issued" ? "issued_active" : "pending_cname");
    setWizSslExpiry(c.sslExpiresAt ?? "");
  };

  const closeWizard = () => {
    clearWizardTimers();
    setWizardConfig(null);
  };

  const wizardDnsRecords = useMemo(() => {
    if (!wizardConfig) return [];
    return buildTenantDnsRecords({
      tenantId: wizardConfig.tenantId,
      customDomain: wizDomain,
      cnameTarget: wizCnameTarget,
      emailSenderDomain: wizEmailDomain,
      dmarcPolicy: wizDmarc,
    });
  }, [wizardConfig, wizDomain, wizCnameTarget, wizEmailDomain, wizDmarc]);

  const runDnsDkimVerification = () => {
    if (!wizardConfig || !canManageBranding) return;
    if (!wizDomainValid || !wizEmailDomainValid) {
      toast({
        title: "Invalid domain configuration",
        description: "Provide valid portal and email sender FQDNs before verifying DNS.",
        variant: "destructive",
      });
      return;
    }
    clearWizardTimers();
    setDnsVerifyPhase("querying");
    const t1 = setTimeout(() => {
      setDnsVerifyPhase("dns_verified");
    }, 650);
    const t2 = setTimeout(() => {
      const res = updateTenantBranding(
        wizardConfig.tenantId,
        {
          customDomain: wizDomain,
          cnameTarget: wizCnameTarget,
          cnameVerified: true,
          emailSenderDomain: wizEmailDomain,
          emailDkimVerified: true,
          emailSpfVerified: true,
          dmarcPolicy: wizDmarc,
        },
        user.name,
      );
      if (res.ok) {
        setDnsVerifyPhase("all_verified");
        toast({
          title: "DNS, DKIM & SPF verified",
          description: `${wizDomain} CNAME/TXT and ${wizEmailDomain} DKIM/SPF records resolved cleanly.`,
        });
      } else {
        setDnsVerifyPhase("idle");
        toast({
          title: res.title,
          description: res.description,
          variant: "destructive",
        });
      }
    }, 1350);
    wizardTimersRef.current.push(t1, t2);
  };

  const runSslProvisioning = () => {
    if (!wizardConfig || !canManageBranding) return;
    if (!canEnterStep4) {
      toast({
        title: "DNS verification required",
        description: "Complete Step 3 DNS, DKIM & SPF verification before issuing TLS.",
        variant: "destructive",
      });
      return;
    }
    clearWizardTimers();
    setSslProvisionPhase("requesting_acme");
    const t1 = setTimeout(() => {
      setSslProvisionPhase("issuing_tls");
    }, 700);
    const t2 = setTimeout(() => {
      const res = completeDomainDnsDkimSslWizard(
        wizardConfig.tenantId,
        {
          customDomain: wizDomain,
          cnameTarget: wizCnameTarget,
          emailSenderDomain: wizEmailDomain,
          dmarcPolicy: wizDmarc,
        },
        user.name,
      );
      if (res.ok) {
        setWizSslExpiry(res.sslExpiresAt);
        setSslProvisionPhase("issued_active");
        toast({
          title: "TLS 1.3 certificate issued & active",
          description: `${wizDomain} is live with Let's Encrypt Authority X3 (expires ${res.sslExpiresAt}).`,
        });
      } else {
        setSslProvisionPhase("pending_cname");
        toast({
          title: res.title,
          description: res.description,
          variant: "destructive",
        });
      }
    }, 1500);
    wizardTimersRef.current.push(t1, t2);
  };

  const copyToClipboard = (text: string, key: string) => {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      toast({
        title: "Clipboard unavailable",
        description: "Copy this value manually from the field.",
        variant: "destructive",
      });
      return;
    }
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopiedKey(key);
        toast({ title: "Copied to clipboard", description: text });
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        copyTimerRef.current = setTimeout(() => setCopiedKey(null), 2000);
      })
      .catch(() => {
        toast({
          title: "Copy failed",
          description: "Browser denied clipboard permission. Copy manually instead.",
          variant: "destructive",
        });
      });
  };

  const filtered = useMemo(
    () =>
      configs.filter((c) => {
        if (tenantFilter && c.tenantId !== tenantFilter) return false;
        if (sslFilter === "all") return true;
        if (sslFilter === "attention") return c.sslStatus !== "Issued";
        return c.sslStatus === sslFilter;
      }),
    [configs, tenantFilter, sslFilter],
  );

  const totalIssued = configs.filter((c) => c.sslStatus === "Issued").length;
  const totalDkim = configs.filter((c) => c.emailDkimVerified).length;
  const totalEmailAuthFull = configs.filter(
    (c) => c.emailDkimVerified && c.emailSpfVerified,
  ).length;
  const sslAttentionCount = configs.filter(
    (c) => !c.cnameVerified || c.sslStatus !== "Issued",
  ).length;
  const hasFilters = sslFilter !== "all" || Boolean(tenantFilter);

  const resetFilters = () => {
    setSslFilter("all");
    if (tenantFilter) navigate("tenant-branding", {}, { replace: true });
  };

  const postureTone: "success" | "warning" | "danger" =
    configs.some((c) => c.sslStatus === "Failed")
      ? "danger"
      : sslAttentionCount > 0
        ? "warning"
        : "success";
  const postureLabel =
    sslAttentionCount > 0
      ? `${sslAttentionCount} domain${sslAttentionCount === 1 ? "" : "s"} need attention`
      : "All custom domains verified";

  const openEdit = (c: TenantBrandingConfig) => {
    if (!canManageBranding) return;
    setSelectedConfig(c);
    setEditDomain(c.customDomain);
    setEditCnameTarget(c.cnameTarget);
    setEditCname(c.cnameVerified);
    setEditSsl(c.sslStatus);
    setEditIssuer(c.sslIssuer ?? "Let's Encrypt Authority X3");
    setEditCustomCert(c.customCertActive ?? false);
    setSelectedCertName("");
    setSelectedKeyName("");
    setEditEmailDomain(c.emailSenderDomain);
    setEditDkim(c.emailDkimVerified);
    setEditSpf(c.emailSpfVerified);
    setEditDmarc(c.dmarcPolicy ?? "quarantine");
    setEditColor(c.brandAccentColor);
    setEditTitle(c.portalTitle);
    setEditLogoUrl(c.logoUrl);
    setLogoLoadError(false);
    setActiveTab("domain");
    setIsEditDialogOpen(true);
  };

  const persistBrandingEdit = () => {
    if (!selectedConfig || !canManageBranding) return;
    const res = updateTenantBranding(
      selectedConfig.tenantId,
      {
        customDomain: editDomain,
        cnameTarget: editCnameTarget,
        cnameVerified: editCname,
        sslStatus: editSsl,
        sslIssuer: editIssuer,
        customCertActive: editCustomCert,
        emailSenderDomain: editEmailDomain,
        emailDkimVerified: editDkim,
        emailSpfVerified: editSpf,
        dmarcPolicy: editDmarc,
        brandAccentColor: editColor,
        portalTitle: editTitle,
        logoUrl: editLogoUrl,
      },
      user.name,
    );
    toast({
      title: res.title,
      description: res.description,
      variant: res.ok ? "default" : "destructive",
    });
    if (res.ok) {
      setConfirmDomainChange(false);
      setIsEditDialogOpen(false);
    }
  };

  const handleSave = () => {
    if (!selectedConfig || !canManageBranding) return;
    const domainChanged =
      editDomain.trim().toLowerCase() !== selectedConfig.customDomain.trim().toLowerCase();
    if (domainChanged && selectedConfig.cnameVerified) {
      setConfirmDomainChange(true);
      return;
    }
    persistBrandingEdit();
  };

  const safePreviewColor = toSafeHex6(editColor);

  const columns: Column<TenantBrandingConfig>[] = [
    {
      key: "tenantName",
      header: "Tenant",
      sortValue: (c) => c.tenantName,
      cell: (c) => {
        const modeBadge = deliveryBadgeByTenant.get(c.tenantId);
        return (
          <div className="min-w-[140px] space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate("tenant-detail", { id: c.tenantId });
                }}
                className="text-start font-medium text-foreground underline-offset-2 hover:underline"
              >
                {c.tenantName}
              </button>
              {modeBadge ? (
                <Badge
                  variant="outline"
                  className={cn("px-1.5 py-0 text-[10px]", modeBadge.className)}
                >
                  {modeBadge.label}
                </Badge>
              ) : null}
            </div>
            <div className="font-mono text-[11px] text-muted-foreground">{c.tenantId}</div>
          </div>
        );
      },
    },
    {
      key: "customDomain",
      header: "Domain (CNAME)",
      sortValue: (c) => c.customDomain,
      cell: (c) => (
        <div className="max-w-[240px] space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate font-mono text-xs">{c.customDomain}</span>
            {c.cnameVerified ? (
              <Badge
                variant="outline"
                className="border-emerald-300 bg-emerald-50 px-1.5 py-0 text-[11px] text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
              >
                Verified
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="border-amber-300 bg-amber-50 px-1.5 py-0 text-[11px] text-amber-700 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300"
              >
                Pending
              </Badge>
            )}
          </div>
          <div className="truncate font-mono text-[11px] text-muted-foreground">
            → {c.cnameTarget}
          </div>
        </div>
      ),
    },
    {
      key: "sslStatus",
      header: "SSL Certificate",
      sortValue: (c) => c.sslStatus,
      cell: (c) => (
        <div className="space-y-0.5 whitespace-nowrap">
          <StatusBadge tone={sslTone(c.sslStatus)}>{c.sslStatus}</StatusBadge>
          <div className="text-[11px] text-muted-foreground">
            {c.customCertActive ? "Custom PEM cert" : c.sslIssuer ?? "Let's Encrypt"}{" "}
            {c.sslExpiresAt ? `· Exp ${c.sslExpiresAt}` : ""}
          </div>
        </div>
      ),
    },
    {
      key: "emailSenderDomain",
      header: "SMTP Email Auth",
      sortValue: (c) => c.emailSenderDomain,
      cell: (c) => (
        <div className="max-w-[180px] space-y-0.5">
          <div className="truncate font-mono text-xs text-foreground">{c.emailSenderDomain}</div>
          <div className="whitespace-nowrap text-[11px] text-muted-foreground">
            {c.emailDkimVerified && c.emailSpfVerified
              ? `DKIM + SPF ok · DMARC (${c.dmarcPolicy ?? "quarantine"})`
              : c.emailSpfVerified
                ? "SPF ok · DKIM pending"
                : "Auth pending"}
          </div>
        </div>
      ),
    },
    {
      key: "brandAccentColor",
      header: "Theme & Title",
      sortValue: (c) => c.portalTitle,
      cell: (c) => (
        <div className="max-w-[165px] space-y-0.5">
          <div className="flex items-center gap-1.5">
            <span
              className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border shadow-sm"
              style={{ backgroundColor: toSafeHex6(c.brandAccentColor) }}
            />
            <span className="font-mono text-xs">{c.brandAccentColor}</span>
          </div>
          <div className="truncate text-[11px] text-muted-foreground">{c.portalTitle}</div>
        </div>
      ),
    },
    {
      key: "actions",
      header: "",
      cell: (c) =>
        canManageBranding ? (
          <div className="flex flex-col items-end gap-1 sm:flex-row sm:justify-end">
            <Button
              variant="secondary"
              size="sm"
              className="h-7 px-2 text-xs whitespace-nowrap"
              onClick={(e) => {
                e.stopPropagation();
                openWizard(c);
              }}
            >
              <Wand2 className="me-1 h-3 w-3" /> Wizard
            </Button>
            {!c.cnameVerified || c.sslStatus !== "Issued" ? (
              <Button
                variant="secondary"
                size="sm"
                className="h-7 px-2 text-xs whitespace-nowrap"
                onClick={(e) => {
                  e.stopPropagation();
                  const res = verifyTenantDnsAndSsl(c.tenantId, user.name);
                  toast({
                    title: res.title,
                    description: res.description,
                    variant: res.ok ? "default" : "destructive",
                  });
                }}
              >
                <RefreshCw className="me-1 h-3 w-3" /> Verify
              </Button>
            ) : !c.emailDkimVerified ? (
              <Button
                variant="secondary"
                size="sm"
                className="h-7 px-2 text-xs whitespace-nowrap"
                onClick={(e) => {
                  e.stopPropagation();
                  const res = verifyTenantEmailAuth(c.tenantId, user.name);
                  toast({
                    title: res.title,
                    description: res.description,
                    variant: res.ok ? "default" : "destructive",
                  });
                }}
              >
                <Mail className="me-1 h-3 w-3" /> DKIM
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs whitespace-nowrap"
              onClick={(e) => {
                e.stopPropagation();
                openEdit(c);
              }}
            >
              <Edit3 className="me-1 h-3 w-3" /> Edit
            </Button>
          </div>
        ) : (
          <span className="text-[11px] text-muted-foreground">View only</span>
        ),
    },
  ];

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  postureTone === "success"
                    ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                    : postureTone === "warning"
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-rose-600/30 bg-rose-500/10 text-rose-900 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    postureTone === "success"
                      ? "bg-emerald-600 dark:bg-emerald-400"
                      : postureTone === "warning"
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-rose-600 dark:bg-rose-400",
                  )}
                />
                {postureLabel}
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">
                TLS 1.3 · Anycast Edge
              </span>
              {!canManageBranding ? (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Custom Domains &amp; White-Label Branding
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Manage prop firm vanity URLs, automated TLS/SSL issuance, custom certs, authenticated SMTP mail domains, and portal styling.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("headless-api-governance")}
            >
              <Code2 className="h-3.5 w-3.5" />
              Headless &amp; CRM APIs
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            {tenantFilter ? (
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs whitespace-nowrap"
                onClick={() => navigate("tenant-branding")}
              >
                Show all tenants
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1 text-xs whitespace-nowrap"
              onClick={() => navigate("tenants")}
            >
              All Tenants
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </header>

        {/* 4-col KPI Strip */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="White-Label Tenants"
            value={configs.length}
            icon={Server}
            deltaLabel="Active vanity portals"
            onClick={() => setSslFilter("all")}
          />
          <MetricCard
            label="SSL Certificates Issued"
            value={`${totalIssued}/${configs.length}`}
            icon={ShieldCheck}
            tone={sslAttentionCount === 0 ? "positive" : "warning"}
            deltaLabel={
              sslAttentionCount > 0
                ? `${sslAttentionCount} need DNS/SSL attention`
                : "Automated TLS active"
            }
            onClick={() =>
              setSslFilter((prev) => (prev === "attention" ? "all" : "attention"))
            }
          />
          <MetricCard
            label="DKIM Verified Mail"
            value={`${totalDkim}/${configs.length}`}
            icon={Mail}
            tone={totalDkim === configs.length ? "positive" : "default"}
            deltaLabel="Signing key active"
          />
          <MetricCard
            label="Verified DKIM & SPF"
            value={`${totalEmailAuthFull}/${configs.length}`}
            icon={CheckCircle2}
            tone={totalEmailAuthFull === configs.length ? "positive" : "warning"}
            deltaLabel="Full sender auth coverage"
          />
        </div>

        <DataTable
          data={filtered}
          columns={columns}
          rowKey={(c) => c.tenantId}
          searchPlaceholder="Search custom domain, email domain, or tenant…"
          searchableText={(c) =>
            `${c.tenantName} ${c.tenantId} ${c.customDomain} ${c.emailSenderDomain} ${c.portalTitle}`
          }
          pageSize={10}
          onRowClick={canManageBranding ? (c) => openEdit(c) : undefined}
          emptyTitle="No domains match filters"
          emptyDescription="Adjust the SSL status filter or clear the scoped tenant filter."
          emptyAction={
            hasFilters ? (
              <Button size="sm" variant="outline" onClick={resetFilters}>
                Reset filters
              </Button>
            ) : undefined
          }
          exportCsv={{
            filename: "tenant-domains-branding.csv",
            headers: [
              "Tenant ID",
              "Tenant Name",
              "Custom Domain",
              "CNAME Target",
              "CNAME Verified",
              "SSL Status",
              "SSL Issuer",
              "Email Sender Domain",
              "DKIM Verified",
              "SPF Verified",
              "DMARC Policy",
              "Brand Accent Color",
              "Portal Title",
            ],
            toRow: (c) => [
              c.tenantId,
              c.tenantName,
              c.customDomain,
              c.cnameTarget,
              c.cnameVerified ? "Yes" : "No",
              c.sslStatus,
              c.sslIssuer ?? "",
              c.emailSenderDomain,
              c.emailDkimVerified ? "Yes" : "No",
              c.emailSpfVerified ? "Yes" : "No",
              c.dmarcPolicy ?? "none",
              c.brandAccentColor,
              c.portalTitle,
            ],
          }}
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
              <Select value={sslFilter} onValueChange={setSslFilter}>
                <SelectTrigger className="h-8 w-48 text-xs" aria-label="Filter by SSL status">
                  <SelectValue placeholder="SSL Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All SSL Statuses</SelectItem>
                  <SelectItem value="attention">Needs Attention (Pending/Exp/Fail)</SelectItem>
                  <SelectItem value="Issued">Issued</SelectItem>
                  <SelectItem value="Pending CNAME">Pending CNAME</SelectItem>
                  <SelectItem value="Expiring">Expiring Soon</SelectItem>
                  <SelectItem value="Failed">Validation Failed</SelectItem>
                </SelectContent>
              </Select>
              {hasFilters ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 gap-1 text-xs"
                  onClick={resetFilters}
                >
                  <RotateCcw className="h-3 w-3" /> Reset filters
                </Button>
              ) : null}
            </div>
          }
        />

        {/* Enterprise White-Label & Domain Studio Dialog */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
            <DialogHeader>
              <div className="flex flex-wrap items-center justify-between gap-2 pe-6">
                <DialogTitle className="flex items-center gap-2 font-serif">
                  <Globe className="h-5 w-5 text-primary" />
                  White-Label Studio — {selectedConfig?.tenantName}
                </DialogTitle>
                {selectedConfig ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-7 text-xs"
                    onClick={() => {
                      setIsEditDialogOpen(false);
                      openWizard(selectedConfig);
                    }}
                  >
                    <Wand2 className="me-1 h-3.5 w-3.5" /> Guided DNS &amp; DKIM Wizard
                  </Button>
                ) : null}
              </div>
              <DialogDescription>
                Configure custom vanity FQDN, DNS verification records, automated TLS or Bring-Your-Own-Certificate (BYOCert), SMTP mail authentication, and portal styling.
              </DialogDescription>
            </DialogHeader>

            <Tabs value={activeTab} onValueChange={setActiveTab} className="mt-2 w-full">
              <TabsList className="grid w-full grid-cols-2 text-xs sm:grid-cols-4">
                <TabsTrigger value="domain">Vanity Domain</TabsTrigger>
                <TabsTrigger value="ssl">SSL Certificates</TabsTrigger>
                <TabsTrigger value="smtp">SMTP Email Auth</TabsTrigger>
                <TabsTrigger value="preview">Portal &amp; Styling</TabsTrigger>
              </TabsList>

              {/* Tab 1: Domain & DNS Instructions */}
              <TabsContent value="domain" className="space-y-4 pt-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="custom-domain">Custom Vanity Domain (FQDN)</Label>
                    <Input
                      id="custom-domain"
                      value={editDomain}
                      onChange={(e) => setEditDomain(e.target.value)}
                      placeholder="app.propfirm.com"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Traders will access their portal at this URL.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cname-target">Edge CNAME Target</Label>
                    <Input
                      id="cname-target"
                      value={editCnameTarget}
                      onChange={(e) => setEditCnameTarget(e.target.value)}
                    />
                    <p className="text-[11px] text-muted-foreground">
                      PFaaS global Anycast edge gateway.
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <Label htmlFor="cname-verified" className="text-sm font-medium">
                      CNAME DNS Record Verified
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      Automated edge lookup detected correct target routing.
                    </p>
                  </div>
                  <Switch
                    id="cname-verified"
                    checked={editCname}
                    onCheckedChange={setEditCname}
                  />
                </div>

                <div className="space-y-3 rounded-lg border bg-muted/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold">
                      Required DNS Records for {editDomain || "domain.com"}
                    </span>
                    <Badge variant="outline" className="text-[11px]">
                      Cloudflare / Route53 compatible
                    </Badge>
                  </div>
                  <div className="space-y-2 font-mono text-xs">
                    <div className="flex items-center justify-between gap-2 rounded border bg-card p-2">
                      <div className="min-w-0 truncate">
                        <span className="text-muted-foreground">Type:</span> CNAME ·{" "}
                        <span className="text-muted-foreground">Name:</span> @ ·{" "}
                        <span className="text-muted-foreground">Value:</span> {editCnameTarget}
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 w-6 shrink-0 p-0"
                        aria-label="Copy CNAME target"
                        onClick={() => copyToClipboard(editCnameTarget, "cname")}
                      >
                        {copiedKey === "cname" ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded border bg-card p-2">
                      <div className="min-w-0 truncate">
                        <span className="text-muted-foreground">Type:</span> TXT ·{" "}
                        <span className="text-muted-foreground">Name:</span> _pfaas-validation ·{" "}
                        <span className="text-muted-foreground">Value:</span>{" "}
                        pfaas-verify={selectedConfig?.tenantId ?? "tenant-id"}
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 w-6 shrink-0 p-0"
                        aria-label="Copy validation TXT value"
                        onClick={() =>
                          copyToClipboard(
                            `pfaas-verify=${selectedConfig?.tenantId ?? "tenant-id"}`,
                            "txt",
                          )
                        }
                      >
                        {copiedKey === "txt" ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </div>
                  </div>
                </div>
              </TabsContent>

              {/* Tab 2: SSL Certificates */}
              <TabsContent value="ssl" className="space-y-4 pt-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="ssl-status">SSL Certificate Status</Label>
                    <Select value={editSsl} onValueChange={(v) => setEditSsl(v as SslStatus)}>
                      <SelectTrigger id="ssl-status">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Issued">Issued &amp; Active (Auto TLS)</SelectItem>
                        <SelectItem value="Pending CNAME">Pending CNAME Verification</SelectItem>
                        <SelectItem value="Expiring">Expiring Soon (&le;30d)</SelectItem>
                        <SelectItem value="Failed">Validation Failed</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ssl-issuer">Certificate Authority</Label>
                    <Input
                      id="ssl-issuer"
                      value={editIssuer}
                      onChange={(e) => setEditIssuer(e.target.value)}
                      placeholder="Let's Encrypt / DigiCert"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <Label htmlFor="custom-cert-toggle" className="text-sm font-medium">
                      Bring Your Own Certificate (BYOCert)
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      Select custom enterprise PEM certificate &amp; private key files.
                    </p>
                  </div>
                  <Switch
                    id="custom-cert-toggle"
                    checked={editCustomCert}
                    onCheckedChange={setEditCustomCert}
                  />
                </div>

                {editCustomCert && (
                  <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
                    <div className="space-y-1">
                      <Label htmlFor="byocert-bundle" className="text-xs">
                        PEM Certificate Bundle (.crt / .pem)
                      </Label>
                      <Input
                        id="byocert-bundle"
                        type="file"
                        accept=".crt,.pem"
                        className="h-9 text-xs"
                        onChange={(e) => setSelectedCertName(e.target.files?.[0]?.name ?? "")}
                      />
                      {selectedCertName ? (
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                          <span className="truncate font-mono">{selectedCertName}</span>
                          <button
                            type="button"
                            onClick={() => setSelectedCertName("")}
                            aria-label="Clear certificate selection"
                            className="hover:text-foreground"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ) : null}
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="byocert-key" className="text-xs">
                        Private Key (.key)
                      </Label>
                      <Input
                        id="byocert-key"
                        type="file"
                        accept=".key,.pem"
                        className="h-9 text-xs"
                        onChange={(e) => setSelectedKeyName(e.target.files?.[0]?.name ?? "")}
                      />
                      {selectedKeyName ? (
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                          <span className="truncate font-mono">{selectedKeyName}</span>
                          <button
                            type="button"
                            onClick={() => setSelectedKeyName("")}
                            aria-label="Clear private key selection"
                            className="hover:text-foreground"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3 text-xs text-muted-foreground">
                  <span>
                    Automated ACME HTTP-01 and DNS-01 renewals run 30 days prior to expiration.
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs whitespace-nowrap"
                    onClick={() => {
                      if (!selectedConfig) return;
                      const res = verifyTenantDnsAndSsl(selectedConfig.tenantId, user.name);
                      toast({
                        title: res.title,
                        description: res.description,
                        variant: res.ok ? "default" : "destructive",
                      });
                      if (res.ok) {
                        setEditCname(true);
                        setEditSsl("Issued");
                      }
                    }}
                  >
                    <RefreshCw className="me-1 h-3 w-3" /> Force ACME Renew
                  </Button>
                </div>
              </TabsContent>

              {/* Tab 3: SMTP Email Auth */}
              <TabsContent value="smtp" className="space-y-4 pt-3">
                <div className="space-y-1.5">
                  <Label htmlFor="email-domain">Transactional Sender Domain (SPF / DKIM)</Label>
                  <Input
                    id="email-domain"
                    value={editEmailDomain}
                    onChange={(e) => setEditEmailDomain(e.target.value)}
                    placeholder="mail.propfirm.com"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex items-center justify-between gap-2 rounded-lg border p-3">
                    <Label htmlFor="dkim-verified" className="text-sm font-medium">
                      DKIM Verified (pfaas._domainkey)
                    </Label>
                    <Switch
                      id="dkim-verified"
                      checked={editDkim}
                      onCheckedChange={setEditDkim}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-lg border p-3">
                    <Label htmlFor="spf-verified" className="text-sm font-medium">
                      SPF Verified (mail.pfaas.io)
                    </Label>
                    <Switch
                      id="spf-verified"
                      checked={editSpf}
                      onCheckedChange={setEditSpf}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="dmarc-policy">DMARC Enforcement Policy</Label>
                  <Select value={editDmarc} onValueChange={(v) => setEditDmarc(v as DmarcPolicy)}>
                    <SelectTrigger id="dmarc-policy">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">none (Monitoring only)</SelectItem>
                      <SelectItem value="quarantine">
                        quarantine (Send suspect mail to spam)
                      </SelectItem>
                      <SelectItem value="reject">
                        reject (Block unauthenticated mail entirely)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 p-3">
                  <div className="space-y-0.5">
                    <span className="text-xs font-semibold">Test SMTP Delivery</span>
                    <p className="text-[11px] text-muted-foreground">
                      {editDkim && editSpf
                        ? "DKIM & SPF are verified — ready to test signed headers."
                        : "DKIM or SPF is not verified yet — messages may fail strict DMARC checks."}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant={editDkim && editSpf ? "outline" : "secondary"}
                    className="h-8 text-xs whitespace-nowrap"
                    onClick={() => {
                      if (!editDkim || !editSpf) {
                        toast({
                          title: "Sender authentication incomplete",
                          description: `Test mail from ${editEmailDomain || "sender domain"} cannot carry full ${!editDkim ? "DKIM" : ""}${!editDkim && !editSpf ? " + " : ""}${!editSpf ? "SPF" : ""} verification until DNS records are confirmed.`,
                          variant: "destructive",
                        });
                        return;
                      }
                      toast({
                        title: "Signed test email queued",
                        description: `Prepared test delivery from ${editEmailDomain} using DKIM (pfaas._domainkey), SPF, and DMARC=${editDmarc}.`,
                      });
                    }}
                  >
                    <Mail className="me-1.5 h-3.5 w-3.5" /> Send Test Email
                  </Button>
                </div>
              </TabsContent>

              {/* Tab 4: Portal Styling & Dark-Mode-Safe Live Preview */}
              <TabsContent value="preview" className="space-y-4 pt-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="accent-color">Brand Primary Hex Color</Label>
                    <div className="flex items-center gap-2">
                      <Input
                        id="accent-color"
                        value={editColor}
                        onChange={(e) => setEditColor(e.target.value)}
                        className="font-mono text-xs"
                        placeholder="#4a7c59"
                      />
                      <input
                        type="color"
                        aria-label="Pick brand primary color"
                        value={safePreviewColor}
                        onChange={(e) => setEditColor(e.target.value)}
                        className="h-9 w-11 shrink-0 cursor-pointer rounded border bg-background p-0.5"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="portal-title">White-Label Portal Title</Label>
                    <Input
                      id="portal-title"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="logo-url">Brand Logo Image URL (Optional)</Label>
                  <Input
                    id="logo-url"
                    value={editLogoUrl}
                    onChange={(e) => setEditLogoUrl(e.target.value)}
                    placeholder="https://propfirm.com/logo.png"
                  />
                </div>

                {/* Live Preview — always crisp dark-on-light surface */}
                <div className="space-y-2 pt-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                    <Eye className="h-3.5 w-3.5" /> Live Portal Preview Card
                  </span>
                  <div
                    className="space-y-4 rounded-lg border bg-white p-5 text-slate-900 shadow-sm"
                    style={{ borderColor: `${safePreviewColor}55` }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                      <div className="flex items-center gap-2.5">
                        {editLogoUrl.trim() && !logoLoadError ? (
                          <img
                            src={editLogoUrl.trim()}
                            alt={`${editTitle || "Portal"} logo`}
                            className="h-8 w-8 rounded-md border border-slate-200 object-contain bg-white"
                            onError={() => setLogoLoadError(true)}
                          />
                        ) : (
                          <span
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-xs font-bold text-white"
                            style={{ backgroundColor: safePreviewColor }}
                          >
                            {selectedConfig?.tenantName.slice(0, 2).toUpperCase() ?? "PF"}
                          </span>
                        )}
                        <span className="text-sm font-semibold text-slate-900">
                          {editTitle || "Trader Portal"}
                        </span>
                      </div>
                      <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                        {editDomain || "app.propfirm.com"}
                      </span>
                    </div>
                    <div className="space-y-2 py-1">
                      <p className="text-xs text-slate-600">
                        Trader Login &amp; Evaluation Challenge Dashboard
                      </p>
                      <div className="flex flex-wrap gap-2" aria-hidden="true">
                        <span
                          className="inline-flex h-8 items-center rounded-md px-3 text-xs font-medium text-white shadow-sm"
                          style={{ backgroundColor: safePreviewColor }}
                        >
                          Trader Login
                        </span>
                        <span className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800">
                          View Rules
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </TabsContent>
            </Tabs>

            <DialogFooter className="mt-4">
              <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleSave}>Save Branding &amp; Domain</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Confirm changing a live verified custom domain */}
        <AlertDialog open={confirmDomainChange} onOpenChange={setConfirmDomainChange}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Change live custom domain?
              </AlertDialogTitle>
              <AlertDialogDescription>
                You are replacing the verified vanity domain{" "}
                <span className="font-mono font-medium text-foreground">
                  {selectedConfig?.customDomain}
                </span>{" "}
                with{" "}
                <span className="font-mono font-medium text-foreground">
                  {editDomain.trim().toLowerCase()}
                </span>
                . Existing bookmarks and active sessions may break until DNS and TLS propagate.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={persistBrandingEdit}>
                Confirm domain change
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* 4-Step Custom Domain, DNS & DKIM Verification Wizard */}
        <Dialog open={wizardConfig !== null} onOpenChange={(o) => !o && closeWizard()}>
          <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 font-serif">
                <Wand2 className="h-4 w-4 text-primary" />
                DNS &amp; DKIM Verification Wizard — {wizardConfig?.tenantName}
              </DialogTitle>
              <DialogDescription>
                Guided 4-step provisioning for custom vanity FQDN, authenticated SMTP email (DKIM/SPF/DMARC), and automated ACME TLS 1.3 issuance.
              </DialogDescription>
            </DialogHeader>

            {/* Step Indicator */}
            <ol className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {(
                [
                  { id: 1, label: "1. Identity", disabled: false },
                  { id: 2, label: "2. DNS & DKIM", disabled: !wizDomainValid || !wizEmailDomainValid },
                  { id: 3, label: "3. Verify", disabled: !wizDomainValid || !wizEmailDomainValid },
                  { id: 4, label: "4. TLS / SSL", disabled: !canEnterStep4 },
                ] as const
              ).map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    disabled={s.disabled}
                    onClick={() => {
                      if (!s.disabled) setWizardStep(s.id);
                    }}
                    className={cn(
                      "w-full rounded-md border px-2.5 py-1.5 text-start text-xs font-medium transition-colors",
                      wizardStep === s.id
                        ? "border-primary bg-primary/10 text-primary"
                        : wizardStep > s.id
                          ? "border-emerald-500/40 bg-emerald-50/40 text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-300"
                          : "bg-muted/30 text-muted-foreground",
                      s.disabled && "cursor-not-allowed opacity-50",
                    )}
                  >
                    {s.label}
                  </button>
                </li>
              ))}
            </ol>

            {/* Step 1: Domain & Sender Identity */}
            {wizardStep === 1 && (
              <div className="space-y-4 pt-1">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="wiz-domain" className="text-xs">
                      Custom Portal Domain (FQDN)
                    </Label>
                    <Input
                      id="wiz-domain"
                      value={wizDomain}
                      onChange={(e) => {
                        setWizDomain(e.target.value);
                        setDnsVerifyPhase("idle");
                      }}
                      placeholder="app.propfirm.com"
                      className="font-mono text-xs"
                    />
                    {!wizDomainValid && wizDomain.trim() ? (
                      <p className="text-[11px] text-destructive">Enter a valid FQDN.</p>
                    ) : null}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="wiz-cname" className="text-xs">
                      Edge CNAME Target
                    </Label>
                    <Input
                      id="wiz-cname"
                      value={wizCnameTarget}
                      onChange={(e) => setWizCnameTarget(e.target.value)}
                      className="font-mono text-xs"
                    />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="wiz-mail" className="text-xs">
                      Sender Email Domain
                    </Label>
                    <Input
                      id="wiz-mail"
                      value={wizEmailDomain}
                      onChange={(e) => {
                        setWizEmailDomain(e.target.value);
                        setDnsVerifyPhase("idle");
                      }}
                      placeholder="mail.propfirm.com"
                      className="font-mono text-xs"
                    />
                    {!wizEmailDomainValid && wizEmailDomain.trim() ? (
                      <p className="text-[11px] text-destructive">Enter a valid sender domain.</p>
                    ) : null}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="wiz-dmarc" className="text-xs">
                      DMARC Enforcement Policy
                    </Label>
                    <Select value={wizDmarc} onValueChange={(v) => setWizDmarc(v as DmarcPolicy)}>
                      <SelectTrigger id="wiz-dmarc" className="text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">none (Monitor only)</SelectItem>
                        <SelectItem value="quarantine">quarantine (Spam folder)</SelectItem>
                        <SelectItem value="reject">reject (Strict block)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            )}

            {/* Step 2: Copyable DNS, DKIM & SPF Records (Shadcn Table) */}
            {wizardStep === 2 && (
              <div className="space-y-3 pt-1">
                <p className="text-xs text-muted-foreground">
                  Publish these 5 DNS records at your registrar (Cloudflare, Route53, or Namecheap) before running verification.
                </p>
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        <TableHead className="text-[11px] uppercase tracking-wide">Type</TableHead>
                        <TableHead className="text-[11px] uppercase tracking-wide">
                          Host / Name
                        </TableHead>
                        <TableHead className="text-[11px] uppercase tracking-wide">Value</TableHead>
                        <TableHead className="text-[11px] uppercase tracking-wide">Status</TableHead>
                        <TableHead className="text-end text-[11px] uppercase tracking-wide">
                          Copy
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody className="font-mono text-[11px]">
                      {wizardDnsRecords.map((rec) => {
                        const verified =
                          rec.category === "dns"
                            ? dnsVerifyPhase === "dns_verified" || dnsVerifyPhase === "all_verified"
                            : dnsVerifyPhase === "all_verified";
                        return (
                          <TableRow key={rec.id}>
                            <TableCell className="py-2">
                              <Badge variant="outline" className="text-[11px]">
                                {rec.type}
                              </Badge>
                            </TableCell>
                            <TableCell className="max-w-[140px] truncate py-2" title={rec.host}>
                              {rec.host}
                            </TableCell>
                            <TableCell
                              className="max-w-[200px] truncate py-2 text-muted-foreground"
                              title={rec.value}
                            >
                              {rec.value}
                            </TableCell>
                            <TableCell className="py-2">
                              <StatusBadge tone={verified ? "success" : "warning"}>
                                {verified ? "Verified" : "Pending"}
                              </StatusBadge>
                            </TableCell>
                            <TableCell className="py-2 text-end">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-6 w-6 p-0"
                                onClick={() => copyToClipboard(rec.value, `wiz-${rec.id}`)}
                                aria-label={`Copy ${rec.label} value`}
                              >
                                {copiedKey === `wiz-${rec.id}` ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}

            {/* Step 3: Verify DNS & DKIM */}
            {wizardStep === 3 && (
              <div className="space-y-4 pt-1">
                <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">Live DNS &amp; DKIM Resolver Check</p>
                      <p className="text-xs text-muted-foreground">
                        Queries authoritative nameservers for CNAME, ownership TXT, DKIM selector, SPF, and DMARC.
                      </p>
                    </div>
                    <StatusBadge
                      tone={
                        dnsVerifyPhase === "all_verified"
                          ? "success"
                          : dnsVerifyPhase === "dns_verified" || dnsVerifyPhase === "querying"
                            ? "info"
                            : "warning"
                      }
                    >
                      {dnsVerifyPhase === "idle"
                        ? "Idle"
                        : dnsVerifyPhase === "querying"
                          ? "Querying Resolvers…"
                          : dnsVerifyPhase === "dns_verified"
                            ? "CNAME & TXT Verified"
                            : "DKIM & SPF Valid"}
                    </StatusBadge>
                  </div>

                  <div className="grid gap-2 text-xs sm:grid-cols-2">
                    <div className="flex items-center justify-between rounded-md border bg-card p-2.5">
                      <span>CNAME &amp; Validation TXT</span>
                      <StatusBadge
                        tone={
                          dnsVerifyPhase === "dns_verified" || dnsVerifyPhase === "all_verified"
                            ? "success"
                            : dnsVerifyPhase === "querying"
                              ? "info"
                              : "muted"
                        }
                      >
                        {dnsVerifyPhase === "dns_verified" || dnsVerifyPhase === "all_verified"
                          ? "Verified"
                          : dnsVerifyPhase === "querying"
                            ? "Checking…"
                            : "Not checked"}
                      </StatusBadge>
                    </div>
                    <div className="flex items-center justify-between rounded-md border bg-card p-2.5">
                      <span>DKIM (pfaas._domainkey) &amp; SPF</span>
                      <StatusBadge
                        tone={
                          dnsVerifyPhase === "all_verified"
                            ? "success"
                            : dnsVerifyPhase === "dns_verified"
                              ? "info"
                              : "muted"
                        }
                      >
                        {dnsVerifyPhase === "all_verified"
                          ? "Valid"
                          : dnsVerifyPhase === "dns_verified"
                            ? "Verifying…"
                            : "Waiting"}
                      </StatusBadge>
                    </div>
                  </div>

                  <Button
                    type="button"
                    onClick={runDnsDkimVerification}
                    disabled={dnsVerifyPhase === "querying" || dnsVerifyPhase === "dns_verified"}
                    className="w-full"
                  >
                    {dnsVerifyPhase === "querying" || dnsVerifyPhase === "dns_verified" ? (
                      <>
                        <Loader2 className="me-1.5 h-4 w-4 animate-spin" />
                        {dnsVerifyPhase === "querying"
                          ? "Querying Resolvers…"
                          : "Validating DKIM & SPF Keys…"}
                      </>
                    ) : (
                      <>
                        <RefreshCw className="me-1.5 h-4 w-4" />
                        Verify DNS &amp; DKIM Records
                      </>
                    )}
                  </Button>
                </div>
              </div>
            )}

            {/* Step 4: SSL Certificate Provisioning */}
            {wizardStep === 4 && (
              <div className="space-y-4 pt-1">
                <div className="space-y-3.5 rounded-lg border bg-muted/20 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="flex items-center gap-1.5 text-sm font-semibold">
                        <Lock className="h-4 w-4 text-primary" />
                        ACME TLS 1.3 Certificate Provisioning
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Automated Let&apos;s Encrypt Authority X3 edge certificate with HSTS preload.
                      </p>
                    </div>
                    <StatusBadge
                      tone={
                        sslProvisionPhase === "issued_active"
                          ? "success"
                          : sslProvisionPhase === "pending_cname"
                            ? "warning"
                            : "info"
                      }
                    >
                      {sslProvisionPhase === "pending_cname"
                        ? "Pending CNAME"
                        : sslProvisionPhase === "requesting_acme"
                          ? "Requesting ACME Challenge…"
                          : sslProvisionPhase === "issuing_tls"
                            ? "Issuing TLS 1.3 Certificate…"
                            : "Issued & Active"}
                    </StatusBadge>
                  </div>

                  <ol className="grid gap-2 text-[11px] sm:grid-cols-4">
                    {(
                      [
                        { id: "pending_cname", label: "Pending CNAME" },
                        { id: "requesting_acme", label: "ACME Challenge" },
                        { id: "issuing_tls", label: "Issuing TLS 1.3" },
                        { id: "issued_active", label: "Issued & Active" },
                      ] as const
                    ).map((stage, idx) => {
                      const order = [
                        "pending_cname",
                        "requesting_acme",
                        "issuing_tls",
                        "issued_active",
                      ];
                      const currentIdx = order.indexOf(sslProvisionPhase);
                      const reached = idx <= currentIdx;
                      return (
                        <li
                          key={stage.id}
                          className={cn(
                            "rounded border px-2 py-1.5 font-medium",
                            reached
                              ? "border-emerald-500/40 bg-emerald-50/50 text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-300"
                              : "bg-card text-muted-foreground",
                          )}
                        >
                          {idx + 1}. {stage.label}
                        </li>
                      );
                    })}
                  </ol>

                  {sslProvisionPhase === "issued_active" ? (
                    <div className="space-y-1.5 rounded-md border border-emerald-500/40 bg-emerald-50/40 p-3 text-xs dark:bg-emerald-950/20">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300">
                          <CheckCircle2 className="h-4 w-4" />
                          {wizDomain} is live with TLS 1.3 + HSTS
                        </span>
                        <Badge variant="outline" className="text-[11px]">
                          Let&apos;s Encrypt Authority X3
                        </Badge>
                      </div>
                      <p className="text-muted-foreground">
                        Certificate valid until{" "}
                        <span className="font-mono font-medium text-foreground">
                          {wizSslExpiry || "2027-12-15"}
                        </span>{" "}
                        · Auto-renewal enabled · DKIM + SPF + DMARC ({wizDmarc}) active on{" "}
                        <span className="font-mono">{wizEmailDomain}</span>.
                      </p>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      className="w-full"
                      disabled={
                        !canEnterStep4 ||
                        sslProvisionPhase === "requesting_acme" ||
                        sslProvisionPhase === "issuing_tls"
                      }
                      onClick={runSslProvisioning}
                    >
                      {sslProvisionPhase === "requesting_acme" ||
                      sslProvisionPhase === "issuing_tls" ? (
                        <>
                          <Loader2 className="me-1.5 h-4 w-4 animate-spin" />
                          {sslProvisionPhase === "requesting_acme"
                            ? "Requesting ACME Challenge…"
                            : "Issuing TLS 1.3 Certificate…"}
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="me-1.5 h-4 w-4" />
                          Provision ACME TLS 1.3 Certificate
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </div>
            )}

            <DialogFooter className="mt-2 flex items-center justify-between sm:justify-between">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (wizardStep === 1) closeWizard();
                  else setWizardStep((s) => (s - 1) as 1 | 2 | 3 | 4);
                }}
              >
                {wizardStep === 1 ? (
                  "Close"
                ) : (
                  <>
                    <ArrowLeft className="me-1 h-3.5 w-3.5" /> Back
                  </>
                )}
              </Button>
              {wizardStep < 4 ? (
                <Button
                  type="button"
                  disabled={
                    (wizardStep === 1 && (!wizDomainValid || !wizEmailDomainValid)) ||
                    (wizardStep === 3 && !canEnterStep4)
                  }
                  onClick={() => setWizardStep((s) => (s + 1) as 1 | 2 | 3 | 4)}
                >
                  Next Step <ArrowRight className="ms-1 h-3.5 w-3.5" />
                </Button>
              ) : (
                <Button type="button" onClick={closeWizard}>
                  Done
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}
