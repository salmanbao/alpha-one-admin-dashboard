"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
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
} from "lucide-react";
import {
  useTenantBrandingConfigs,
  updateTenantBranding,
  verifyTenantDnsAndSsl,
  verifyTenantEmailAuth,
  type TenantBrandingConfig,
  type SslStatus,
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

  // Edit form state
  const [editDomain, setEditDomain] = useState("");
  const [editCnameTarget, setEditCnameTarget] = useState("edge.pfaas-gateway.net");
  const [editCname, setEditCname] = useState(false);
  const [editSsl, setEditSsl] = useState<SslStatus>("Issued");
  const [editEmailDomain, setEditEmailDomain] = useState("");
  const [editDkim, setEditDkim] = useState(false);
  const [editSpf, setEditSpf] = useState(false);
  const [editColor, setEditColor] = useState("#4a7c59");
  const [editTitle, setEditTitle] = useState("");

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
    setEditEmailDomain(c.emailSenderDomain);
    setEditDkim(c.emailDkimVerified);
    setEditSpf(c.emailSpfVerified);
    setEditColor(c.brandAccentColor);
    setEditTitle(c.portalTitle);
    setIsEditDialogOpen(true);
  };

  const handleSave = () => {
    if (!selectedConfig) return;
    const res = updateTenantBranding(selectedConfig.tenantId, {
      customDomain: editDomain,
      cnameTarget: editCnameTarget,
      cnameVerified: editCname,
      sslStatus: editSsl,
      emailSenderDomain: editEmailDomain,
      emailDkimVerified: editDkim,
      emailSpfVerified: editSpf,
      brandAccentColor: editColor,
      portalTitle: editTitle,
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
      header: "SSL",
      sortValue: (c) => c.sslStatus,
      cell: (c) => (
        <div className="space-y-0.5 whitespace-nowrap">
          <StatusBadge tone={sslTone(c.sslStatus)}>{c.sslStatus}</StatusBadge>
          {c.sslExpiresAt ? (
            <div className="text-[11px] text-muted-foreground">
              Exp {c.sslExpiresAt}
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: "emailSenderDomain",
      header: "Email Auth",
      sortValue: (c) => c.emailSenderDomain,
      cell: (c) => (
        <div className="space-y-0.5 max-w-[155px]">
          <div className="font-mono text-xs text-foreground truncate">{c.emailSenderDomain}</div>
          <div className="text-[11px] text-muted-foreground whitespace-nowrap">
            {c.emailDkimVerified && c.emailSpfVerified
              ? "DKIM + SPF ok"
              : c.emailSpfVerified
                ? "SPF ok · DKIM pending"
                : "Auth pending"}
          </div>
        </div>
      ),
    },
    {
      key: "brandAccentColor",
      header: "Theme",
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
        description="Manage prop firm vanity URLs, automated TLS/SSL issuance, authenticated SMTP sender domains, and portal styling."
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
              "Email Sender Domain",
              "DKIM Verified",
              "SPF Verified",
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
              c.emailSenderDomain,
              c.emailDkimVerified ? "Yes" : "No",
              c.emailSpfVerified ? "Yes" : "No",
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
                <SelectItem value="Failed">Failed</SelectItem>
              </SelectContent>
            </Select>
          }
        />

        {/* Edit Branding Dialog */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Configure Tenant Branding & Domain</DialogTitle>
              <DialogDescription>
                Set custom vanity domain, SSL certificate, email authentication, and portal styling for{" "}
                {selectedConfig?.tenantName}.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="custom-domain">Custom Vanity Domain</Label>
                  <Input
                    id="custom-domain"
                    value={editDomain}
                    onChange={(e) => setEditDomain(e.target.value)}
                    placeholder="app.propfirm.com"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cname-target">CNAME Edge Target</Label>
                  <Input
                    id="cname-target"
                    value={editCnameTarget}
                    onChange={(e) => setEditCnameTarget(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <Label htmlFor="cname-verified" className="text-sm font-medium">
                      CNAME Verified
                    </Label>
                    <p className="text-[11px] text-muted-foreground">DNS edge lookup passed</p>
                  </div>
                  <Switch
                    id="cname-verified"
                    checked={editCname}
                    onCheckedChange={setEditCname}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ssl-status">SSL Certificate Status</Label>
                  <Select value={editSsl} onValueChange={(v) => setEditSsl(v as SslStatus)}>
                    <SelectTrigger id="ssl-status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Issued">Issued & Active</SelectItem>
                      <SelectItem value="Pending CNAME">Pending CNAME</SelectItem>
                      <SelectItem value="Expiring">Expiring Soon</SelectItem>
                      <SelectItem value="Failed">Validation Failed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="email-domain">Email Sender Domain (SPF / DKIM)</Label>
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
                    DKIM Verified
                  </Label>
                  <Switch
                    id="dkim-verified"
                    checked={editDkim}
                    onCheckedChange={setEditDkim}
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <Label htmlFor="spf-verified" className="text-sm font-medium">
                    SPF Verified
                  </Label>
                  <Switch
                    id="spf-verified"
                    checked={editSpf}
                    onCheckedChange={setEditSpf}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="accent-color">Brand Primary Hex</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="accent-color"
                      value={editColor}
                      onChange={(e) => setEditColor(e.target.value)}
                      className="font-mono"
                    />
                    <span
                      className="h-9 w-9 rounded border shrink-0"
                      style={{ backgroundColor: editColor }}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="portal-title">Portal Title</Label>
                  <Input
                    id="portal-title"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleSave}>Save Branding</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}
