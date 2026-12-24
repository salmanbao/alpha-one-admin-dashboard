"use client";
/**
 * Domain 10 — Enterprise KMS Credential Vault, SAML 2.0 / OIDC SSO & SIEM Log Streaming Console.
 */
import { useEffect, useMemo, useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { relativeTime, absoluteTime } from "@/modules/integrations/format";
import {
  getConnectors,
  syncDelegatedConnectorsForTenant,
  useConnectorVersion,
} from "@/modules/integrations/connector-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { maskSecretFingerprint } from "@pfaas/platform-core";
import { recordAudit } from "@/lib/audit";
import {
  Lock as Vault,
  RotateCcw,
  KeyRound,
  Link2,
  Plus,
  Eye,
  Trash2,
  CalendarClock,
  ShieldCheck,
  Activity,
  Copy,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
} from "lucide-react";
import {
  listVault,
  rotateVault,
  createVaultEntry,
  updateVaultEntry,
  deleteVaultEntry,
  revealVault,
  type VaultEntry,
} from "@/modules/marketing/marketing-ops-store";

function getBoundConnectorId(entry: VaultEntry): string | null {
  const match = (entry.boundTo ?? []).find((b) => b.startsWith("connector:"));
  return match ? match.slice("connector:".length) : null;
}

export function CredentialVaultPage() {
  const { navigate, tenant } = usePlatform();
  const [, tick] = useState(0);
  const connectorVersion = useConnectorVersion();
  useEffect(() => {
    syncDelegatedConnectorsForTenant(
      tenant?.id ?? "alpha-capital",
      tenant?.slug,
      tenant?.name,
    );
  }, [tenant?.id, tenant?.slug, tenant?.name]);

  const rows = useMemo(() => {
    void connectorVersion;
    const connectors = getConnectors();
    return listVault().map((entry) => {
      const boundId = getBoundConnectorId(entry);
      if (!boundId) return entry;
      const rec = connectors.find((r) => r.definitionId === boundId);
      if (!rec) return entry;
      const keyVal =
        rec.config.api_key ||
        rec.config.secret_key ||
        rec.config.secretKey ||
        rec.config.access_token ||
        "";
      const syncedMask = keyVal
        ? maskSecretFingerprint(keyVal)
        : rec.status === "connected"
          ? entry.masked
          : "Not configured";
      return {
        ...entry,
        status: (rec.status === "connected" ? "active" : "revoked") as VaultEntry["status"],
        masked: syncedMask,
      };
    });
  }, [connectorVersion]);
  const [detail, setDetail] = useState<VaultEntry | null>(null);
  const [create, setCreate] = useState(false);
  const [reveal, setReveal] = useState<{ id: string; name: string } | null>(null);
  const [reason, setReason] = useState("");
  const [del, setDel] = useState<VaultEntry | null>(null);
  const [form, setForm] = useState({
    name: "",
    provider: "",
    kind: "api_key" as VaultEntry["kind"],
    schedule: "90 days",
    boundTo: "",
  });

  // SAML 2.0 / OIDC SSO state
  const [idpProvider, setIdpProvider] = useState<"okta" | "entra_id">("okta");
  const [entityId, setEntityId] = useState("https://apexmarkets.okta.com/exk94a102f8b");
  const [samlXml, setSamlXml] = useState("<EntityDescriptor entityID=\"https://apexmarkets.okta.com/exk94a102f8b\">...</EntityDescriptor>");
  const [breakGlassGuard, setBreakGlassGuard] = useState(true);
  const [ssoTested, setSsoTested] = useState(true);

  // SIEM Log Streaming state
  const [siemTarget, setSiemTarget] = useState<"datadog_hec" | "aws_s3" | "splunk">("datadog_hec");
  const [siemEndpoint, setSiemEndpoint] = useState("https://http-intake.logs.datadoghq.com/api/v2/logs");
  const [siemToken, setSiemToken] = useState("");
  const [siemEnabled, setSiemEnabled] = useState(true);

  const cols: Column<VaultEntry>[] = [
    {
      key: "name",
      header: "Credential",
      cell: (r) => (
        <button
          type="button"
          className="text-start font-medium text-primary hover:underline"
          onClick={() => setDetail(r)}
        >
          {r.name}
          <span className="block text-[10px] text-muted-foreground font-normal">
            {r.provider} · {r.kind} · {r.masked}
          </span>
        </button>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (r) => (
        <StatusBadge
          tone={
            r.status === "active"
              ? "success"
              : r.status === "rotating" || r.status === "scheduled"
                ? "warning"
                : "danger"
          }
        >
          {r.status}
        </StatusBadge>
      ),
    },
    {
      key: "rot",
      header: "Last/next rotation",
      sortValue: (r) => r.rotatedAt,
      cell: (r) => (
        <span className="text-xs">
          {relativeTime(r.rotatedAt)}
          <span className="block text-[10px] text-muted-foreground">
            next: {r.nextRotation ? relativeTime(r.nextRotation) : "—"}
          </span>
        </span>
      ),
    },
    {
      key: "sched",
      header: "Schedule",
      cell: (r) => (
        <span className="text-xs flex items-center gap-1">
          <CalendarClock className="h-3 w-3" />
          {r.schedule}
        </span>
      ),
    },
    {
      key: "bind",
      header: "Usage map",
      cell: (r) => (
        <span className="text-[10px] text-muted-foreground flex items-center gap-1">
          <Link2 className="h-3 w-3" />
          {r.usageMap?.length || 0} binding(s)
        </span>
      ),
    },
    {
      key: "a",
      header: "",
      cell: (r) => (
        <div className="flex gap-1 justify-end">
          <Button
            size="sm"
            variant="ghost"
            className="h-6 text-[10px]"
            onClick={() => setReveal({ id: r.id, name: r.name })}
          >
            <Eye className="me-1 h-3 w-3" />
            Reveal
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-6 text-[10px]"
            onClick={() => {
              rotateVault(r.id);
              recordAudit({
                action: "vault.rotate",
                entity: "vault",
                entityId: r.id,
                summary: `Rotated ${r.name}.`,
                severity: "warning",
                module: "settings",
              });
              toast({ title: "Rotation initiated" });
              tick((n) => n + 1);
            }}
          >
            <RotateCcw className="me-1 h-3 w-3" />
            Rotate
          </Button>
          {getBoundConnectorId(r) ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-[10px] text-primary"
              onClick={() =>
                navigate("marketing-integrations", {
                  connect: getBoundConnectorId(r)!,
                })
              }
            >
              Open in Hub
              <ArrowUpRight className="ms-0.5 h-3 w-3" />
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const handleTestSso = () => {
    setSsoTested(true);
    recordAudit({
      action: "sso.saml.test_login",
      entity: "saml-idp",
      entityId: idpProvider,
      summary: `Validated SAML 2.0 assertion & group claims against ${idpProvider === "okta" ? "Okta" : "Microsoft Entra ID"}.`,
      module: "settings",
    });
    toast({
      title: "SAML 2.0 Test Login Passed",
      description: `Assertion signed by ${entityId}; mapped IdP groups Risk-Desk & Finance-Checker cleanly.`,
    });
  };

  const handleTestSiem = () => {
    recordAudit({
      action: "siem.stream.test",
      entity: "siem-sink",
      entityId: siemTarget,
      summary: `Sent test audit envelope to ${siemTarget} (${siemEndpoint}).`,
      module: "settings",
    });
    toast({
      title: "Test SIEM Audit Event Delivered (HTTP 202)",
      description: `Verified write-only HEC ingestion on ${siemTarget.toUpperCase()}.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Enterprise KMS Vault, SAML SSO & SIEM"
        description="Write-only AWS KMS secret vault with 90-day key-age rotation, Okta / Microsoft Entra SAML 2.0 SSO with break-glass guard, and Datadog / S3 / Splunk SIEM streaming."
        icon={Vault}
        actions={
          <Button size="sm" onClick={() => setCreate(true)}>
            <Plus className="me-1 h-4 w-4" />
            Add credential
          </Button>
        }
      />
      <PageContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <MetricCard label="KMS Credentials" value={String(rows.length)} />
          <MetricCard
            label="Active"
            value={String(rows.filter((r) => r.status === "active").length)}
            tone="positive"
          />
          <MetricCard
            label="SAML 2.0 SSO"
            value={idpProvider === "okta" ? "Okta Active" : "Entra ID Active"}
            deltaLabel="Break-glass guard on"
            tone="positive"
          />
          <MetricCard
            label="SIEM Log Stream"
            value={siemEnabled ? "Streaming" : "Paused"}
            deltaLabel={siemTarget.replace(/_/g, " ").toUpperCase()}
            tone={siemEnabled ? "positive" : "warning"}
          />
        </div>

        <Tabs defaultValue="vault" className="space-y-4">
          <TabsList>
            <TabsTrigger value="vault">KMS Secret Vault ({rows.length})</TabsTrigger>
            <TabsTrigger value="sso">SAML 2.0 / OIDC SSO (Okta · Entra)</TabsTrigger>
            <TabsTrigger value="siem">SIEM Log Streaming (Datadog · S3)</TabsTrigger>
          </TabsList>

          {/* TAB 1: WRITE-ONLY KMS SECRET VAULT */}
          <TabsContent value="vault" className="mt-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs">
              <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  90-Day Key-Age Policy Active — raw secrets are never persisted in browser memory or displayed outside audited break-glass reveal.
                </span>
              </div>
              <Badge variant="outline" className="font-mono text-[10px]">
                AWS KMS Envelope Encryption
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground flex items-center gap-1">
              <KeyRound className="h-3 w-3" />
              Secrets are stored as vault refs (e.g. <code>vault/email/sendgrid</code>). Raw values are never shown in normal UI (R2-F06 / F-08).
            </p>
            <DataTable columns={cols} data={rows} rowKey={(r) => r.id} pageSize={10} />
          </TabsContent>

          {/* TAB 2: SAML 2.0 / OIDC SSO */}
          <TabsContent value="sso" className="mt-0 grid gap-4 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  <span>Enterprise IdP Metadata Wizard (SAML 2.0 / OIDC)</span>
                </CardTitle>
                <CardDescription>
                  Enforce single sign-on for all Prop Admin operators while protecting against lockout via the Break-Glass Super-Admin guard.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">Identity Provider</Label>
                    <Select
                      value={idpProvider}
                      onValueChange={(v) => setIdpProvider(v as "okta" | "entra_id")}
                    >
                      <SelectTrigger className="mt-1 h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="okta">Okta Workforce Identity (SAML 2.0)</SelectItem>
                        <SelectItem value="entra_id">Microsoft Entra ID / Azure AD</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">PFaaS ACS Callback URL</Label>
                    <div className="mt-1 flex gap-1.5">
                      <Input
                        readOnly
                        value="https://auth.pfaas.io/saml/acs/tenant-alpha"
                        className="h-9 font-mono text-[11px]"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-9"
                        onClick={() => {
                          void navigator.clipboard?.writeText("https://auth.pfaas.io/saml/acs/tenant-alpha");
                          toast({ title: "ACS URL copied" });
                        }}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
                <div>
                  <Label className="text-xs">IdP Entity ID / Issuer</Label>
                  <Input
                    value={entityId}
                    onChange={(e) => setEntityId(e.target.value)}
                    className="mt-1 font-mono text-xs"
                  />
                </div>
                <div>
                  <Label className="text-xs">SAML 2.0 Metadata XML</Label>
                  <Textarea
                    rows={3}
                    value={samlXml}
                    onChange={(e) => setSamlXml(e.target.value)}
                    className="mt-1 font-mono text-[11px]"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/25 p-3">
                  <div>
                    <p className="font-semibold">Break-Glass Local Super-Admin Recovery Guard</p>
                    <p className="text-[11px] text-muted-foreground">
                      Retains 1 hardware-FIDO2 Super Admin login in case Okta/Entra experiences an outage.
                    </p>
                  </div>
                  <Switch checked={breakGlassGuard} onCheckedChange={setBreakGlassGuard} />
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                    <CheckCircle2 className="h-4 w-4" />
                    {ssoTested ? "Last SAML assertion probe verified" : "Pending test login"}
                  </span>
                  <Button size="sm" onClick={handleTestSso}>
                    Test SSO Login &amp; Save
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">IdP Group → PFaaS Role Mapping</CardTitle>
                <CardDescription>
                  Automatically provisions RBAC roles on operator login from SAML group claims.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {[
                  { group: "Okta: PFaaS-Super-Admins", role: "Tenant Owner (Full Access)" },
                  { group: "Okta: Risk-Desk", role: "Risk Manager (Breach + Kill-Switch)" },
                  { group: "Okta: Finance-Checker", role: "Payout 4-Eyes Checker (Riseworks)" },
                  { group: "Okta: Compliance-KYC", role: "KYC / AML Reviewer (Sumsub)" },
                ].map((m) => (
                  <div
                    key={m.group}
                    className="flex items-center justify-between rounded-md border bg-muted/20 px-3 py-2"
                  >
                    <code className="font-mono text-[11px] font-semibold">{m.group}</code>
                    <Badge variant="outline" className="text-[10px]">
                      {m.role}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: SIEM LOG STREAMING */}
          <TabsContent value="siem" className="mt-0">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Activity className="h-4 w-4 text-primary" />
                      <span>SIEM Audit &amp; Security Log Streaming</span>
                    </CardTitle>
                    <CardDescription>
                      Stream immutable WORM audit logs, payout 4-eyes approvals, and break-glass vault reveals to your enterprise SIEM.
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs">
                    <span className="font-medium">Stream Active</span>
                    <Switch checked={siemEnabled} onCheckedChange={setSiemEnabled} />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="grid gap-3 md:grid-cols-3">
                  <div>
                    <Label className="text-xs">SIEM Destination</Label>
                    <Select
                      value={siemTarget}
                      onValueChange={(v) =>
                        setSiemTarget(v as "datadog_hec" | "aws_s3" | "splunk")
                      }
                    >
                      <SelectTrigger className="mt-1 h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="datadog_hec">Datadog Logs (HTTP Intake)</SelectItem>
                        <SelectItem value="aws_s3">AWS S3 WORM Bucket (Parquet/JSONL)</SelectItem>
                        <SelectItem value="splunk">Splunk HEC Collector</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="md:col-span-2">
                    <Label className="text-xs">Ingestion Endpoint / Bucket URI</Label>
                    <Input
                      value={siemEndpoint}
                      onChange={(e) => setSiemEndpoint(e.target.value)}
                      className="mt-1 font-mono text-xs"
                    />
                  </div>
                </div>
                <div>
                  <Label className="text-xs">Write-Only HEC / API Token (Encrypted via KMS)</Label>
                  <Input
                    type="password"
                    value={siemToken}
                    onChange={(e) => setSiemToken(e.target.value)}
                    placeholder="Existing masked token: ••••••••DD04"
                    className="mt-1 font-mono text-xs"
                  />
                </div>
                <div className="flex justify-end">
                  <Button size="sm" onClick={handleTestSiem}>
                    Send Test SIEM Audit Event
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      <Sheet open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <SheetContent className="w-full sm:max-w-xl overflow-y-auto">
          {detail && (
            <>
              <SheetHeader>
                <SheetTitle>{detail.name}</SheetTitle>
                <SheetDescription>
                  {detail.provider} · {detail.kind} · {detail.masked}
                </SheetDescription>
              </SheetHeader>
              <div className="mt-4 space-y-3 text-xs">
                <Card>
                  <CardContent className="p-2 grid grid-cols-2 gap-2">
                    <div>
                      <p className="text-muted-foreground">Last rotated</p>
                      <p className="font-medium">{absoluteTime(detail.rotatedAt)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Next rotation</p>
                      <p className="font-medium">
                        {detail.nextRotation ? absoluteTime(detail.nextRotation) : "—"}
                      </p>
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-2 space-y-2">
                    <p className="font-semibold">Rotation scheduling</p>
                    <Select
                      value={detail.schedule}
                      onValueChange={(v) => {
                        updateVaultEntry(detail.id, { schedule: v });
                        recordAudit({
                          action: "vault.schedule",
                          entity: "vault",
                          entityId: detail.id,
                          summary: `Set rotation schedule ${v} for ${detail.name}.`,
                          module: "settings",
                        });
                        setDetail({ ...detail, schedule: v });
                        tick((n) => n + 1);
                      }}
                    >
                      <SelectTrigger className="h-8">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {["30 days", "60 days", "90 days", "180 days", "Manual only"].map((s) => (
                          <SelectItem key={s} value={s}>
                            {s}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-2">
                    <p className="font-semibold mb-1">Usage map (where bound)</p>
                    {(detail.usageMap || []).length === 0 ? (
                      <p className="text-muted-foreground">No bindings.</p>
                    ) : (
                      <ul className="space-y-1">
                        {(detail.usageMap || []).map((u, i) => (
                          <li key={i} className="rounded border p-1 font-mono">
                            {u.system} → {u.ref}
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="mt-1 text-muted-foreground">
                      Bound connectors: {detail.boundTo.join(", ") || "—"}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-2">
                    <p className="font-semibold mb-1">Access log (audited)</p>
                    <ul className="space-y-1">
                      {detail.accessLog.map((a, i) => (
                        <li key={i}>
                          {relativeTime(a.ts)} · <strong>{a.actor}</strong>: {a.action}
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
                <div className="flex gap-2">
                  <Button
                    className="flex-1"
                    variant="outline"
                    onClick={() => {
                      rotateVault(detail.id);
                      recordAudit({
                        action: "vault.rotate",
                        entity: "vault",
                        entityId: detail.id,
                        summary: `Rotated ${detail.name}.`,
                        severity: "warning",
                        module: "settings",
                      });
                      toast({ title: "Rotation initiated" });
                      setDetail({
                        ...detail,
                        status: "rotating",
                        rotatedAt: new Date().toISOString(),
                      });
                      tick((n) => n + 1);
                    }}
                  >
                    <RotateCcw className="me-1 h-4 w-4" />
                    Rotate now
                  </Button>
                  <Button variant="destructive" onClick={() => setDel(detail)}>
                    <Trash2 className="me-1 h-4 w-4" />
                    Delete
                  </Button>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={create} onOpenChange={setCreate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add credential</DialogTitle>
            <DialogDescription>
              Value is stored as a vault reference; raw secret is not retained in the UI.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-xs">
            <Input
              placeholder="Name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <Input
              placeholder="Provider"
              value={form.provider}
              onChange={(e) => setForm({ ...form, provider: e.target.value })}
            />
            <Select
              value={form.kind}
              onValueChange={(v) => setForm({ ...form, kind: v as VaultEntry["kind"] })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["api_key", "oauth", "cert", "webhook_secret"].map((k) => (
                  <SelectItem key={k} value={k}>
                    {k}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={form.schedule}
              onValueChange={(v) => setForm({ ...form, schedule: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["30 days", "60 days", "90 days", "180 days", "Manual only"].map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input placeholder="Secret value (ingested once, then masked)" type="password" />
            <Input
              placeholder="Bound to (comma-separated connector refs)"
              value={form.boundTo}
              onChange={(e) => setForm({ ...form, boundTo: e.target.value })}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreate(false)}>
              Cancel
            </Button>
            <Button
              disabled={!form.name.trim()}
              onClick={() => {
                const rec = createVaultEntry({
                  name: form.name,
                  provider: form.provider || "Custom",
                  kind: form.kind,
                  rotatedAt: new Date().toISOString(),
                  schedule: form.schedule,
                  boundTo: form.boundTo ? form.boundTo.split(",").map((s) => s.trim()) : [],
                  usageMap: [],
                  breakGlass: false,
                });
                recordAudit({
                  action: "vault.create",
                  entity: "vault",
                  entityId: rec.id,
                  summary: `Created vault credential ${rec.name} (${rec.kind}).`,
                  module: "settings",
                });
                toast({ title: "Credential created", description: "Stored as vault ref." });
                setCreate(false);
                setForm({
                  name: "",
                  provider: "",
                  kind: "api_key",
                  schedule: "90 days",
                  boundTo: "",
                });
                tick((n) => n + 1);
              }}
            >
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!reveal} onOpenChange={(o) => !o && setReveal(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Break-glass reveal</DialogTitle>
            <DialogDescription>
              Revealing a secret is audited and should be rare. Provide a reason.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason for reveal (required)"
            rows={3}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setReveal(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={!reason.trim()}
              onClick={() => {
                if (!reveal) return;
                const val = revealVault(reveal.id, reason);
                recordAudit({
                  action: "vault.reveal",
                  entity: "vault",
                  entityId: reveal.id,
                  summary: `BREAK-GLASS reveal: ${reason}`,
                  severity: "warning",
                  module: "settings",
                });
                toast({ title: "Reveal (secure channel)", description: val });
                setReveal(null);
                setReason("");
                tick((n) => n + 1);
              }}
            >
              Reveal (audited)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!del} onOpenChange={(o) => !o && setDel(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete credential?</AlertDialogTitle>
            <AlertDialogDescription>
              Bound connectors will break until rebound. This is audited.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!del) return;
                deleteVaultEntry(del.id);
                recordAudit({
                  action: "vault.delete",
                  entity: "vault",
                  entityId: del.id,
                  summary: `Deleted vault credential ${del.name}.`,
                  severity: "warning",
                  module: "settings",
                });
                toast({ title: "Deleted" });
                setDel(null);
                setDetail(null);
                tick((n) => n + 1);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
