"use client";

/**
 * Tenant Custom Domains & White-Label Branding Console.
 *
 * Enterprise B2B workspace for managing prop firm vanity URLs, DNS records
 * (CNAME/TXT verification), automated TLS/SSL issuance & BYOCert upload,
 * SMTP email sender authentication (DKIM, SPF, DMARC policy enforcement),
 * brand styling, and live white-label portal preview.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
} from "lucide-react";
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

const sslTone = (status: SslStatus) =>
  status === "Issued"
    ? "success"
    : status === "Expiring" || status === "Pending CNAME"
      ? "warning"
      : "danger";

export function TenantBrandingPage() {
  const { router, navigate } = usePlatform();
  const configs = useTenantBrandingConfigs();
  const tenantFilter = router.params.tenant || "";
  const [sslFilter, setSslFilter] = useState("all");

  const [selectedConfig, setSelectedConfig] = useState<TenantBrandingConfig | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("domain");

  // Edit form state
  const [editDomain, setEditDomain] = useState("");
  const [editCnameTarget, setEditCnameTarget] = useState("edge.pfaas-gateway.net");
  const [editCname, setEditCname] = useState(false);
  const [editSsl, setEditSsl] = useState<SslStatus>("Issued");
  const [editIssuer, setEditIssuer] = useState("Let's Encrypt Authority X3");
  const [editCustomCert, setEditCustomCert] = useState(false);
  const [editEmailDomain, setEditEmailDomain] = useState("");
  const [editDkim, setEditDkim] = useState(false);
  const [editSpf, setEditSpf] = useState(false);
  const [editDmarc, setEditDmarc] = useState<DmarcPolicy>("quarantine");
  const [editColor, setEditColor] = useState("#4a7c59");
  const [editTitle, setEditTitle] = useState("");
  const [editLogoUrl, setEditLogoUrl] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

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

  useEffect(() => clearWizardTimers, []);

  const openWizard = (c: TenantBrandingConfig) => {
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
    if (!wizardConfig) return;
    clearWizardTimers();
    setDnsVerifyPhase("querying");
    const t1 = setTimeout(() => {
      setDnsVerifyPhase("dns_verified");
    }, 650);
    const t2 = setTimeout(() => {
      setDnsVerifyPhase("all_verified");
      updateTenantBranding(wizardConfig.tenantId, {
        customDomain: wizDomain,
        cnameTarget: wizCnameTarget,
        cnameVerified: true,
        emailSenderDomain: wizEmailDomain,
        emailDkimVerified: true,
        emailSpfVerified: true,
        dmarcPolicy: wizDmarc,
      });
      toast({
        title: "DNS, DKIM & SPF verified",
        description: `${wizDomain} CNAME/TXT and ${wizEmailDomain} DKIM/SPF records resolved cleanly.`,
      });
    }, 1350);
    wizardTimersRef.current.push(t1, t2);
  };

  const runSslProvisioning = () => {
    if (!wizardConfig) return;
    clearWizardTimers();
    setSslProvisionPhase("requesting_acme");
    const t1 = setTimeout(() => {
      setSslProvisionPhase("issuing_tls");
    }, 700);
    const t2 = setTimeout(() => {
      const res = completeDomainDnsDkimSslWizard(wizardConfig.tenantId, {
        customDomain: wizDomain,
        cnameTarget: wizCnameTarget,
        emailSenderDomain: wizEmailDomain,
        dmarcPolicy: wizDmarc,
      });
      setWizSslExpiry(res.sslExpiresAt);
      setSslProvisionPhase("issued_active");
      toast({
        title: "TLS 1.3 certificate issued & active",
        description: `${wizDomain} is live with Let's Encrypt Authority X3 (expires ${res.sslExpiresAt}).`,
      });
    }, 1500);
    wizardTimersRef.current.push(t1, t2);
  };

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast({ title: "Copied to clipboard", description: text });
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const filtered = useMemo(
    () =>
      configs.filter((c) => {
        if (tenantFilter && c.tenantId !== tenantFilter) return false;
        const matchesSsl = sslFilter === "all" || c.sslStatus === sslFilter;
        return matchesSsl;
      }),
    [configs, tenantFilter, sslFilter],
  );

  const totalIssued = configs.filter((c) => c.sslStatus === "Issued").length;
  const totalDkim = configs.filter((c) => c.emailDkimVerified).length;
  const pendingDns = configs.filter((c) => !c.cnameVerified || c.sslStatus !== "Issued").length;

  const openEdit = (c: TenantBrandingConfig) => {
    setSelectedConfig(c);
    setEditDomain(c.customDomain);
    setEditCnameTarget(c.cnameTarget);
    setEditCname(c.cnameVerified);
    setEditSsl(c.sslStatus);
    setEditIssuer(c.sslIssuer ?? "Let's Encrypt Authority X3");
    setEditCustomCert(c.customCertActive ?? false);
    setEditEmailDomain(c.emailSenderDomain);
    setEditDkim(c.emailDkimVerified);
    setEditSpf(c.emailSpfVerified);
    setEditDmarc(c.dmarcPolicy ?? "quarantine");
    setEditColor(c.brandAccentColor);
    setEditTitle(c.portalTitle);
    setEditLogoUrl(c.logoUrl);
    setActiveTab("domain");
    setIsEditDialogOpen(true);
  };

  const handleSave = () => {
    if (!selectedConfig) return;
    const res = updateTenantBranding(selectedConfig.tenantId, {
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
    });
    toast({
      title: res.title,
      description: res.description,
      variant: res.ok ? "default" : "destructive",
    });
    if (res.ok) {
      setIsEditDialogOpen(false);
    }
  };

  const columns: Column<TenantBrandingConfig>[] = [
    {
      key: "tenantName",
      header: "Tenant",
      sortValue: (c) => c.tenantName,
      cell: (c) => (
        <div className="min-w-[120px]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate("tenant-detail", { id: c.tenantId });
            }}
            className="font-medium text-foreground underline-offset-2 hover:underline text-left"
          >
            {c.tenantName}
          </button>
          <div className="text-[11px] text-muted-foreground font-mono">{c.tenantId}</div>
        </div>
      ),
    },
    {
      key: "customDomain",
      header: "Domain (CNAME)",
      sortValue: (c) => c.customDomain,
      cell: (c) => (
        <div className="space-y-0.5 max-w-[230px]">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-mono text-xs truncate">{c.customDomain}</span>
            {c.cnameVerified ? (
              <Badge
                variant="outline"
                className="text-[10px] px-1.5 py-0 border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
              >
                Verified
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="text-[10px] px-1.5 py-0 border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300"
              >
                Pending
              </Badge>
            )}
          </div>
          <div className="text-[11px] text-muted-foreground font-mono truncate">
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
          <div className="text-[10px] text-muted-foreground">
            {c.customCertActive ? "Custom PEM cert" : c.sslIssuer ?? "Let's Encrypt"} {c.sslExpiresAt ? `· Exp ${c.sslExpiresAt}` : ""}
          </div>
        </div>
      ),
    },
    {
      key: "emailSenderDomain",
      header: "SMTP Email Auth",
      sortValue: (c) => c.emailSenderDomain,
      cell: (c) => (
        <div className="space-y-0.5 max-w-[165px]">
          <div className="font-mono text-xs text-foreground truncate">{c.emailSenderDomain}</div>
          <div className="text-[11px] text-muted-foreground whitespace-nowrap">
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
        <div className="space-y-0.5 max-w-[165px]">
          <div className="flex items-center gap-1.5">
            <span
              className="inline-block h-3.5 w-3.5 rounded-full border shadow-sm shrink-0"
              style={{ backgroundColor: c.brandAccentColor }}
            />
            <span className="font-mono text-xs">{c.brandAccentColor}</span>
          </div>
          <div className="text-[11px] text-muted-foreground truncate">
            {c.portalTitle}
          </div>
        </div>
      ),
    },
    {
      key: "actions",
      header: "",
      cell: (c) => (
        <div className="flex justify-end gap-1.5 whitespace-nowrap">
          <Button
            variant="secondary"
            size="sm"
            className="h-7 px-2 text-xs whitespace-nowrap"
            onClick={(e) => {
              e.stopPropagation();
              openWizard(c);
            }}
          >
            <Wand2 className="h-3 w-3 mr-1" /> DNS &amp; SSL Wizard
          </Button>
          {!c.cnameVerified || c.sslStatus !== "Issued" ? (
            <Button
              variant="secondary"
              size="sm"
              className="h-7 px-2 text-xs whitespace-nowrap"
              onClick={(e) => {
                e.stopPropagation();
                const res = verifyTenantDnsAndSsl(c.tenantId);
                toast({
                  title: res.title,
                  description: res.description,
                  variant: res.ok ? "default" : "destructive",
                });
              }}
            >
              <RefreshCw className="h-3 w-3 mr-1" /> Verify DNS
            </Button>
          ) : !c.emailDkimVerified ? (
            <Button
              variant="secondary"
              size="sm"
              className="h-7 px-2 text-xs whitespace-nowrap"
              onClick={(e) => {
                e.stopPropagation();
                const res = verifyTenantEmailAuth(c.tenantId);
                toast({
                  title: res.title,
                  description: res.description,
                  variant: res.ok ? "default" : "destructive",
                });
              }}
            >
              <Mail className="h-3 w-3 mr-1" /> Verify DKIM
            </Button>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            className="h-7 px-2.5 text-xs whitespace-nowrap"
            onClick={(e) => {
              e.stopPropagation();
              openEdit(c);
            }}
          >
            <Edit3 className="h-3 w-3 mr-1" /> Configure
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Custom Domains & White-Label Branding"
        description="Manage prop firm vanity URLs, automated TLS/SSL issuance, custom certs, authenticated SMTP mail domains, and portal styling."
        icon={Globe}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {tenantFilter && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("tenant-branding")}
              >
                Show all tenants
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => navigate("tenants")}>
              All Tenants
              <ArrowUpRight className="h-3.5 w-3.5 ml-1" />
            </Button>
          </div>
        }
      />
      <PageContent>
        <div className="grid gap-4 md:grid-cols-4">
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
            tone={pendingDns === 0 ? "positive" : "warning"}
            deltaLabel={
              pendingDns > 0
                ? `${pendingDns} pending DNS verification`
                : "Automated TLS active"
            }
            onClick={() =>
              setSslFilter((prev) =>
                prev === "Pending CNAME" ? "all" : "Pending CNAME",
              )
            }
          />
          <MetricCard
            label="DKIM Verified Mail"
            value={`${totalDkim}/${configs.length}`}
            icon={Mail}
            tone={totalDkim === configs.length ? "positive" : "default"}
            deltaLabel="Transactional email auth"
          />
          <MetricCard
            label="Edge Anycast Routing"
            value="Global"
            icon={CheckCircle2}
            tone="positive"
            deltaLabel="TLS 1.3 + HSTS enforced"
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
          onRowClick={(c) => openEdit(c)}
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
            <Select value={sslFilter} onValueChange={setSslFilter}>
              <SelectTrigger className="h-8 w-44 text-xs" aria-label="Filter by SSL status">
                <SelectValue placeholder="SSL Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All SSL Statuses</SelectItem>
                <SelectItem value="Issued">Issued</SelectItem>
                <SelectItem value="Pending CNAME">Pending CNAME</SelectItem>
                <SelectItem value="Expiring">Expiring Soon</SelectItem>
                <SelectItem value="Failed">Validation Failed</SelectItem>
              </SelectContent>
            </Select>
          }
        />

        {/* Enterprise White-Label & Domain Studio Dialog */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
                <DialogTitle className="flex items-center gap-2">
                  <Globe className="h-5 w-5 text-primary" />
                  White-Label Studio &amp; Domain Config — {selectedConfig?.tenantName}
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
                    <Wand2 className="mr-1 h-3.5 w-3.5" /> Guided DNS &amp; DKIM Wizard
                  </Button>
                ) : null}
              </div>
              <DialogDescription>
                Configure custom vanity FQDN, DNS verification records, automated TLS or Bring-Your-Own-Certificate (BYOCert), SMTP mail authentication, and portal styling.
              </DialogDescription>
            </DialogHeader>

            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full mt-2">
              <TabsList className="grid w-full grid-cols-4 text-xs">
                <TabsTrigger value="domain">Vanity Domain &amp; DNS</TabsTrigger>
                <TabsTrigger value="ssl">SSL Certificates</TabsTrigger>
                <TabsTrigger value="smtp">SMTP Email Auth</TabsTrigger>
                <TabsTrigger value="preview">Portal &amp; Styling</TabsTrigger>
              </TabsList>

              {/* Tab 1: Domain & DNS Instructions */}
              <TabsContent value="domain" className="space-y-4 pt-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="custom-domain">Custom Vanity Domain (FQDN)</Label>
                    <Input
                      id="custom-domain"
                      value={editDomain}
                      onChange={(e) => setEditDomain(e.target.value)}
                      placeholder="app.propfirm.com"
                    />
                    <p className="text-[10px] text-muted-foreground">Traders will access their portal at this URL.</p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cname-target">Edge CNAME Target</Label>
                    <Input
                      id="cname-target"
                      value={editCnameTarget}
                      onChange={(e) => setEditCnameTarget(e.target.value)}
                    />
                    <p className="text-[10px] text-muted-foreground">PFaaS global Anycast edge gateway.</p>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <Label htmlFor="cname-verified" className="text-sm font-medium">
                      CNAME DNS Record Verified
                    </Label>
                    <p className="text-[11px] text-muted-foreground">Automated edge lookup detected correct target routing.</p>
                  </div>
                  <Switch
                    id="cname-verified"
                    checked={editCname}
                    onCheckedChange={setEditCname}
                  />
                </div>

                <div className="rounded-lg border bg-muted/40 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">Required DNS Records for {editDomain || "domain.com"}</span>
                    <Badge variant="outline" className="text-[10px]">Cloudflare / Route53 compatible</Badge>
                  </div>
                  <div className="space-y-2 font-mono text-xs">
                    <div className="flex items-center justify-between rounded bg-card p-2 border">
                      <div>
                        <span className="text-muted-foreground">Type:</span> CNAME &nbsp;|&nbsp;
                        <span className="text-muted-foreground">Name:</span> @ (or sub) &nbsp;|&nbsp;
                        <span className="text-muted-foreground">Value:</span> {editCnameTarget}
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 w-6 p-0"
                        onClick={() => copyToClipboard(editCnameTarget, "cname")}
                      >
                        {copiedKey === "cname" ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      </Button>
                    </div>
                    <div className="flex items-center justify-between rounded bg-card p-2 border">
                      <div>
                        <span className="text-muted-foreground">Type:</span> TXT &nbsp;|&nbsp;
                        <span className="text-muted-foreground">Name:</span> _pfaas-validation &nbsp;|&nbsp;
                        <span className="text-muted-foreground">Value:</span> pfaas-verify={selectedConfig?.tenantId ?? "tenant-id"}
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 w-6 p-0"
                        onClick={() => copyToClipboard(`pfaas-verify=${selectedConfig?.tenantId ?? "tenant-id"}`, "txt")}
                      >
                        {copiedKey === "txt" ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      </Button>
                    </div>
                  </div>
                </div>
              </TabsContent>

              {/* Tab 2: SSL Certificates */}
              <TabsContent value="ssl" className="space-y-4 pt-3">
                <div className="grid grid-cols-2 gap-3">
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
                    <p className="text-[11px] text-muted-foreground">Upload custom enterprise PEM certificate &amp; private key.</p>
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
                      <Label className="text-xs">PEM Certificate Bundle (.crt / .pem)</Label>
                      <Input type="file" className="text-xs h-9" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Private Key (.key)</Label>
                      <Input type="file" className="text-xs h-9" />
                    </div>
                  </div>
                )}

                <div className="rounded-lg border bg-card p-3 text-xs text-muted-foreground flex items-center justify-between">
                  <span>Automated ACME HTTP-01 and DNS-01 renewals run 30 days prior to expiration.</span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => {
                      const res = verifyTenantDnsAndSsl(selectedConfig!.tenantId);
                      toast({ title: res.title, description: res.description });
                    }}
                  >
                    <RefreshCw className="h-3 w-3 mr-1" /> Force ACME Renew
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

                <div className="grid grid-cols-2 gap-3">
                  <div className="flex items-center justify-between rounded-lg border p-3">
                    <Label htmlFor="dkim-verified" className="text-sm font-medium">
                      DKIM Verified (pfaas._domainkey)
                    </Label>
                    <Switch
                      id="dkim-verified"
                      checked={editDkim}
                      onCheckedChange={setEditDkim}
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-lg border p-3">
                    <Label htmlFor="spf-verified" className="text-sm font-medium">
                      SPF Verified (v=spf1 include:mail.pfaas.io)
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
                      <SelectItem value="quarantine">quarantine (Send suspect mail to spam)</SelectItem>
                      <SelectItem value="reject">reject (Block unauthenticated mail entirely)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="rounded-lg border bg-muted/40 p-3 flex items-center justify-between">
                  <div className="space-y-0.5">
                    <span className="text-xs font-semibold">Test SMTP Delivery</span>
                    <p className="text-[11px] text-muted-foreground">Send a test email to verify DKIM signature headers.</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs"
                    onClick={() => {
                      toast({ title: "Test email sent", description: `Dispatched test mail from ${editEmailDomain} with valid DKIM header signature.` });
                    }}
                  >
                    <Mail className="h-3.5 w-3.5 mr-1.5" /> Send Test Email
                  </Button>
                </div>
              </TabsContent>

              {/* Tab 4: Portal Styling & Live Preview */}
              <TabsContent value="preview" className="space-y-4 pt-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="accent-color">Brand Primary Hex Color</Label>
                    <div className="flex items-center gap-2">
                      <Input
                        id="accent-color"
                        value={editColor}
                        onChange={(e) => setEditColor(e.target.value)}
                        className="font-mono text-xs"
                      />
                      <input
                        type="color"
                        value={editColor}
                        onChange={(e) => setEditColor(e.target.value)}
                        className="h-9 w-11 rounded border cursor-pointer"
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

                {/* Live Responsive Preview Card */}
                <div className="space-y-2 pt-2">
                  <span className="text-xs font-semibold flex items-center gap-1.5 text-muted-foreground">
                    <Eye className="h-3.5 w-3.5" /> Live Portal Preview Card
                  </span>
                  <div
                    className="rounded-lg border p-5 shadow-sm space-y-4"
                    style={{ background: "#ffffff", borderColor: `${editColor}40` }}
                  >
                    <div className="flex items-center justify-between border-b pb-3">
                      <div className="flex items-center gap-2">
                        <span
                          className="flex h-8 w-8 items-center justify-center rounded-md font-bold text-white text-xs"
                          style={{ background: editColor }}
                        >
                          {selectedConfig?.tenantName.slice(0, 2).toUpperCase() ?? "PF"}
                        </span>
                        <span className="font-semibold text-sm text-foreground">{editTitle || "Trader Portal"}</span>
                      </div>
                      <Badge variant="outline" className="text-[10px] font-mono">{editDomain || "app.propfirm.com"}</Badge>
                    </div>
                    <div className="py-2 space-y-2">
                      <p className="text-xs text-muted-foreground">Trader Login &amp; Evaluation Challenge Dashboard</p>
                      <div className="flex gap-2" aria-hidden="true">
                        <span
                          className="inline-flex h-8 items-center rounded-md px-3 text-xs font-medium text-white shadow-sm"
                          style={{ backgroundColor: editColor }}
                        >
                          Trader Login
                        </span>
                        <span className="inline-flex h-8 items-center rounded-md border bg-background px-3 text-xs font-medium text-foreground">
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

        {/* 4-Step Custom Domain, DNS & DKIM Verification Wizard */}
        <Dialog open={wizardConfig !== null} onOpenChange={(o) => !o && closeWizard()}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Wand2 className="h-4 w-4 text-primary" />
                Custom Domain, DNS &amp; DKIM Verification Wizard — {wizardConfig?.tenantName}
              </DialogTitle>
              <DialogDescription>
                Guided 4-step provisioning for custom vanity FQDN, authenticated SMTP email (DKIM/SPF/DMARC), and automated ACME TLS 1.3 issuance.
              </DialogDescription>
            </DialogHeader>

            {/* Step Indicator */}
            <ol className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {(
                [
                  { id: 1, label: "1. Identity" },
                  { id: 2, label: "2. DNS & DKIM" },
                  { id: 3, label: "3. Verify" },
                  { id: 4, label: "4. TLS / SSL" },
                ] as const
              ).map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => setWizardStep(s.id)}
                    className={`w-full rounded-md border px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                      wizardStep === s.id
                        ? "border-primary bg-primary/10 text-primary"
                        : wizardStep > s.id
                          ? "border-emerald-500/40 bg-emerald-50/40 text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-300"
                          : "bg-muted/30 text-muted-foreground"
                    }`}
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
                    <Label htmlFor="wiz-domain" className="text-xs">Custom Portal Domain (FQDN)</Label>
                    <Input
                      id="wiz-domain"
                      value={wizDomain}
                      onChange={(e) => setWizDomain(e.target.value)}
                      placeholder="app.propfirm.com"
                      className="font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="wiz-cname" className="text-xs">Edge CNAME Target</Label>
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
                    <Label htmlFor="wiz-mail" className="text-xs">Sender Email Domain</Label>
                    <Input
                      id="wiz-mail"
                      value={wizEmailDomain}
                      onChange={(e) => setWizEmailDomain(e.target.value)}
                      placeholder="mail.propfirm.com"
                      className="font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="wiz-dmarc" className="text-xs">DMARC Enforcement Policy</Label>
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

            {/* Step 2: Copyable DNS, DKIM & SPF Records Table */}
            {wizardStep === 2 && (
              <div className="space-y-3 pt-1">
                <p className="text-xs text-muted-foreground">
                  Publish these 5 DNS records at your registrar (Cloudflare, Route53, or Namecheap) before running verification.
                </p>
                <div className="rounded-lg border overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b bg-muted/40 text-[10px] uppercase tracking-wide text-muted-foreground">
                        <th className="px-2.5 py-2">Type</th>
                        <th className="px-2.5 py-2">Host / Name</th>
                        <th className="px-2.5 py-2">Value</th>
                        <th className="px-2.5 py-2">Status</th>
                        <th className="px-2.5 py-2 text-right">Copy</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y font-mono text-[11px]">
                      {wizardDnsRecords.map((rec) => {
                        const verified =
                          rec.category === "dns"
                            ? dnsVerifyPhase === "dns_verified" || dnsVerifyPhase === "all_verified"
                            : dnsVerifyPhase === "all_verified";
                        return (
                          <tr key={rec.id}>
                            <td className="px-2.5 py-2">
                              <Badge variant="outline" className="text-[10px]">{rec.type}</Badge>
                            </td>
                            <td className="px-2.5 py-2 max-w-[140px] truncate" title={rec.host}>
                              {rec.host}
                            </td>
                            <td className="px-2.5 py-2 max-w-[200px] truncate text-muted-foreground" title={rec.value}>
                              {rec.value}
                            </td>
                            <td className="px-2.5 py-2">
                              <StatusBadge tone={verified ? "success" : "warning"}>
                                {verified ? "Verified" : "Pending"}
                              </StatusBadge>
                            </td>
                            <td className="px-2.5 py-2 text-right">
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
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Step 3: Verify DNS & DKIM */}
            {wizardStep === 3 && (
              <div className="space-y-4 pt-1">
                <div className="rounded-lg border bg-muted/20 p-4 space-y-3">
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

                  <div className="grid gap-2 sm:grid-cols-2 text-xs">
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
                        <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                        {dnsVerifyPhase === "querying"
                          ? "Querying Resolvers…"
                          : "Validating DKIM & SPF Keys…"}
                      </>
                    ) : (
                      <>
                        <RefreshCw className="mr-1.5 h-4 w-4" />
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
                <div className="rounded-lg border bg-muted/20 p-4 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold flex items-center gap-1.5">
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

                  <ol className="grid gap-2 sm:grid-cols-4 text-[11px]">
                    {(
                      [
                        { id: "pending_cname", label: "Pending CNAME" },
                        { id: "requesting_acme", label: "ACME Challenge" },
                        { id: "issuing_tls", label: "Issuing TLS 1.3" },
                        { id: "issued_active", label: "Issued & Active" },
                      ] as const
                    ).map((stage, idx) => {
                      const order = ["pending_cname", "requesting_acme", "issuing_tls", "issued_active"];
                      const currentIdx = order.indexOf(sslProvisionPhase);
                      const reached = idx <= currentIdx;
                      return (
                        <li
                          key={stage.id}
                          className={`rounded border px-2 py-1.5 font-medium ${
                            reached
                              ? "border-emerald-500/40 bg-emerald-50/50 text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-300"
                              : "bg-card text-muted-foreground"
                          }`}
                        >
                          {idx + 1}. {stage.label}
                        </li>
                      );
                    })}
                  </ol>

                  {sslProvisionPhase === "issued_active" ? (
                    <div className="rounded-md border border-emerald-500/40 bg-emerald-50/40 p-3 text-xs space-y-1.5 dark:bg-emerald-950/20">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                          <CheckCircle2 className="h-4 w-4" />
                          {wizDomain} is live with TLS 1.3 + HSTS
                        </span>
                        <Badge variant="outline" className="text-[10px]">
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
                        sslProvisionPhase === "requesting_acme" ||
                        sslProvisionPhase === "issuing_tls"
                      }
                      onClick={runSslProvisioning}
                    >
                      {sslProvisionPhase === "requesting_acme" ||
                      sslProvisionPhase === "issuing_tls" ? (
                        <>
                          <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                          {sslProvisionPhase === "requesting_acme"
                            ? "Requesting ACME Challenge…"
                            : "Issuing TLS 1.3 Certificate…"}
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="mr-1.5 h-4 w-4" />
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
                    <ArrowLeft className="mr-1 h-3.5 w-3.5" /> Back
                  </>
                )}
              </Button>
              {wizardStep < 4 ? (
                <Button
                  type="button"
                  onClick={() => setWizardStep((s) => (s + 1) as 1 | 2 | 3 | 4)}
                >
                  Next Step <ArrowRight className="ml-1 h-3.5 w-3.5" />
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
