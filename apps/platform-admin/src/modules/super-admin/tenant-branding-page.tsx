"use client";

import { useState } from "react";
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
import { Globe, ShieldCheck, Mail, CheckCircle2, Edit3, Server } from "lucide-react";
import { useTenantBrandingConfigs, updateTenantBranding, type TenantBrandingConfig } from "@/lib/platform/tenant-branding-store";
import { toast } from "@/hooks/use-toast";

export function TenantBrandingPage() {
  const configs = useTenantBrandingConfigs();
  const [search, setSearch] = useState("");
  const [sslFilter, setSslFilter] = useState("all");

  const [selectedConfig, setSelectedConfig] = useState<TenantBrandingConfig | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);

  // Edit form state
  const [editDomain, setEditDomain] = useState("");
  const [editCname, setEditCname] = useState(false);
  const [editSsl, setEditSsl] = useState<TenantBrandingConfig["sslStatus"]>("Issued");
  const [editEmailDomain, setEditEmailDomain] = useState("");
  const [editDkim, setEditDkim] = useState(false);
  const [editColor, setEditColor] = useState("#2563eb");
  const [editTitle, setEditTitle] = useState("");

  const filtered = configs.filter((c) => {
    const matchesSearch = c.tenantName.toLowerCase().includes(search.toLowerCase()) || c.customDomain.toLowerCase().includes(search.toLowerCase());
    const matchesSsl = sslFilter === "all" || c.sslStatus === sslFilter;
    return matchesSearch && matchesSsl;
  });

  const totalIssued = configs.filter((c) => c.sslStatus === "Issued").length;
  const totalDkim = configs.filter((c) => c.emailDkimVerified).length;

  const openEdit = (c: TenantBrandingConfig) => {
    setSelectedConfig(c);
    setEditDomain(c.customDomain);
    setEditCname(c.cnameVerified);
    setEditSsl(c.sslStatus);
    setEditEmailDomain(c.emailSenderDomain);
    setEditDkim(c.emailDkimVerified);
    setEditColor(c.brandAccentColor);
    setEditTitle(c.portalTitle);
    setIsEditDialogOpen(true);
  };

  const handleSave = () => {
    if (!selectedConfig) return;
    const res = updateTenantBranding(selectedConfig.tenantId, {
      customDomain: editDomain,
      cnameVerified: editCname,
      sslStatus: editSsl,
      emailSenderDomain: editEmailDomain,
      emailDkimVerified: editDkim,
      brandAccentColor: editColor,
      portalTitle: editTitle,
    });
    toast({ title: res.title, description: res.description });
    setIsEditDialogOpen(false);
  };

  const columns: Column<TenantBrandingConfig>[] = [
    {
      id: "tenantName",
      header: "Prop Firm Tenant",
      accessor: (c) => (
        <div>
          <div className="font-medium text-foreground">{c.tenantName}</div>
          <div className="text-xs text-muted-foreground font-mono">{c.tenantId}</div>
        </div>
      ),
    },
    {
      id: "customDomain",
      header: "Custom Domain (CNAME)",
      accessor: (c) => (
        <div className="flex items-center gap-2">
          <span className="font-mono text-sm">{c.customDomain}</span>
          {c.cnameVerified ? (
            <Badge variant="outline" className="text-emerald-600 border-emerald-200 bg-emerald-50">Verified</Badge>
          ) : (
            <Badge variant="outline" className="text-amber-600 border-amber-200 bg-amber-50">Pending CNAME</Badge>
          )}
        </div>
      ),
    },
    {
      id: "sslStatus",
      header: "SSL Certificate",
      accessor: (c) => {
        const tone = c.sslStatus === "Issued" ? "success" : c.sslStatus === "Expiring" ? "warning" : "error";
        return <StatusBadge tone={tone} label={c.sslStatus} />;
      },
    },
    {
      id: "emailSenderDomain",
      header: "Email Sender Domain",
      accessor: (c) => (
        <div className="space-y-0.5">
          <span className="font-mono text-xs text-foreground">{c.emailSenderDomain}</span>
          <div className="text-[10px] text-muted-foreground">
            {c.emailDkimVerified ? "DKIM Verified" : "DKIM Pending"}
          </div>
        </div>
      ),
    },
    {
      id: "brandAccentColor",
      header: "Brand Accent",
      accessor: (c) => (
        <div className="flex items-center gap-2">
          <div className="h-4 w-4 rounded-full border shadow-sm" style={{ backgroundColor: c.brandAccentColor }} />
          <span className="font-mono text-xs">{c.brandAccentColor}</span>
        </div>
      ),
    },
    {
      id: "actions",
      header: "",
      accessor: (c) => (
        <Button variant="outline" size="sm" onClick={() => openEdit(c)}>
          <Edit3 className="h-3.5 w-3.5 mr-1" /> Configure Branding
        </Button>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Tenant Custom Domains & White-Label Branding"
        description="Manage prop firm custom vanity URLs, SSL certificates, custom SMTP/email sender domains, and brand styling."
        icon={Globe}
      />
      <PageContent>
        <div className="grid gap-4 md:grid-cols-4 mb-6">
          <MetricCard
            label="Total Tenants"
            value={configs.length}
            icon={Server}
            change="Active white-label fleets"
            trend="neutral"
          />
          <MetricCard
            label="SSL Issued"
            value={totalIssued}
            icon={ShieldCheck}
            change="Automated Let's Encrypt / DigiCert"
            trend="up"
          />
          <MetricCard
            label="DKIM Verified Mail"
            value={totalDkim}
            icon={Mail}
            change="Deliverability 99.9%"
            trend="up"
          />
          <MetricCard
            label="DNS propagation"
            value="< 60s"
            icon={CheckCircle2}
            change="Global Anycast DNS"
            trend="up"
          />
        </div>

        <div className="flex flex-col md:flex-row gap-3 items-center justify-between mb-4">
          <div className="flex items-center gap-3 w-full md:w-auto">
            <Input
              placeholder="Search domain or tenant..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full md:w-64"
            />
            <Select value={sslFilter} onValueChange={setSslFilter}>
              <SelectTrigger className="w-40">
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
          </div>
        </div>

        <div className="rounded-xl border bg-card text-card-foreground shadow-sm">
          <DataTable data={filtered} columns={columns} pagination={true} pageSize={10} />
        </div>

        {/* Edit Branding Dialog */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Configure Tenant Branding & Domain</DialogTitle>
              <DialogDescription>
                Set custom vanity domain, SSL certificate, and email sender verification for {selectedConfig?.tenantName}.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label>Custom Vanity Domain (CNAME)</Label>
                <Input value={editDomain} onChange={(e) => setEditDomain(e.target.value)} placeholder="app.propfirm.com" />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <Label className="text-sm font-medium">CNAME DNS Verified</Label>
                  <p className="text-xs text-muted-foreground">Points to pfaas.platform-gateway.net</p>
                </div>
                <Switch checked={editCname} onCheckedChange={setEditCname} />
              </div>

              <div className="space-y-2">
                <Label>SSL Certificate Status</Label>
                <Select value={editSsl} onValueChange={(v) => setEditSsl(v as TenantBrandingConfig["sslStatus"])}>
                  <SelectTrigger>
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

              <div className="space-y-2">
                <Label>Email Sender Domain (SPF/DKIM)</Label>
                <Input value={editEmailDomain} onChange={(e) => setEditEmailDomain(e.target.value)} placeholder="mail.propfirm.com" />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <Label className="text-sm font-medium">DKIM & SPF Verified</Label>
                  <p className="text-xs text-muted-foreground">Enables authenticated transactional emails.</p>
                </div>
                <Switch checked={editDkim} onCheckedChange={setEditDkim} />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Brand Accent Color</Label>
                  <div className="flex items-center gap-2">
                    <Input value={editColor} onChange={(e) => setEditColor(e.target.value)} className="font-mono" />
                    <div className="h-8 w-8 rounded border shrink-0" style={{ backgroundColor: editColor }} />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Portal Title</Label>
                  <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>Cancel</Button>
              <Button onClick={handleSave}>Save Branding</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}
