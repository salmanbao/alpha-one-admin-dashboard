"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  buildVerificationUrl,
  CERT_THEMES,
  CERT_TRIGGER_LABELS,
  CERT_TYPE_LABELS,
  formatCertDate,
  type CertTemplateRecord,
} from "@pfaas/platform-core";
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
  CertificateCanvas,
  Separator,
  StatusBadge,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@pfaas/ui";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/audit";
import {
  adoptGlobalCertTemplate,
  clonePropCertTemplate,
  deletePropCertTemplate,
  getPropCertsServerSnapshot,
  getPropCertsSnapshot,
  refreshGlobalCertSync,
  savePropCertTemplate,
  subscribePropCerts,
  togglePropCertFont,
} from "@/lib/certificates-store";
import { Page, PageContent, PageHeader } from "@/components/platform/page";
import { toast } from "@/hooks/use-toast";
import {
  Award,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  Globe,
  Paintbrush,
  Plus,
  RefreshCw,
  ScrollText,
  Trash2,
  Type,
} from "lucide-react";

export function CertificateManagementPage() {
  const { tenant, user, navigate } = usePlatform();
  const firmName = tenant?.name ?? "Alpha Capital Funding";
  const actorName = user?.name ?? "Firm Administrator";

  const state = useSyncExternalStore(
    subscribePropCerts,
    getPropCertsSnapshot,
    getPropCertsServerSnapshot,
  );

  const [activeTab, setActiveTab] = useState("templates");
  const [selectedId, setSelectedId] = useState<string>(() => state.templates[0]?.id ?? "");
  const [deleteTarget, setDeleteTarget] = useState<CertTemplateRecord | null>(null);

  const selectedTemplate = useMemo(
    () =>
      state.templates.find((t) => t.id === selectedId) ?? state.templates[0] ?? null,
    [state.templates, selectedId],
  );

  const sampleData = useMemo(
    () => ({
      traderName: "Elena Rostova",
      accountSize: "$100,000",
      challengeName: "2-Step Pro Evaluation",
      payoutAmount: "$14,820.00",
      profitSplit: "90%",
      issuedDateIso: "2026-04-14T10:30:00.000Z",
      verificationCode: "CERT-7A9C-4F12",
      firmName,
    }),
    [firmName],
  );

  const metrics = useMemo(() => {
    const activeTemplates = state.templates.filter((t) => t.active).length;
    const activeIssued = state.issued.filter((c) => c.status === "active").length;
    const totalScans = state.issued.reduce((sum, c) => sum + c.verificationCount, 0);
    const activeFonts = state.fonts.filter((f) => f.active).length;
    return { activeTemplates, activeIssued, totalScans, activeFonts };
  }, [state.templates, state.issued, state.fonts]);

  const handleToggleActive = (tpl: CertTemplateRecord, checked: boolean) => {
    const res = savePropCertTemplate({
      id: tpl.id,
      name: tpl.name,
      description: tpl.description,
      certType: tpl.certType,
      triggerEvent: tpl.triggerEvent,
      theme: tpl.theme,
      active: checked,
      autoIssueOnTrigger: tpl.autoIssueOnTrigger,
      customBackgroundDataUrl: tpl.customBackgroundDataUrl,
      fields: tpl.fields,
      qr: tpl.qr,
      signatory: tpl.signatory,
      actor: actorName,
    });
    if (res.ok) {
      recordAudit({
        action: checked ? "Activated certificate template" : "Paused certificate template",
        entity: "certificate",
        entityId: tpl.id,
        summary: `${checked ? "Enabled" : "Disabled"} template "${tpl.name}".`,
      });
      toast({
        title: checked ? "Template activated" : "Template paused",
        description: `${tpl.name} updated.`,
      });
    }
  };

  const handleToggleAutoIssue = (tpl: CertTemplateRecord, checked: boolean) => {
    const res = savePropCertTemplate({
      id: tpl.id,
      name: tpl.name,
      description: tpl.description,
      certType: tpl.certType,
      triggerEvent: tpl.triggerEvent,
      theme: tpl.theme,
      active: tpl.active,
      autoIssueOnTrigger: checked,
      customBackgroundDataUrl: tpl.customBackgroundDataUrl,
      fields: tpl.fields,
      qr: tpl.qr,
      signatory: tpl.signatory,
      actor: actorName,
    });
    if (res.ok) {
      recordAudit({
        action: "Updated certificate auto-issuance",
        entity: "certificate",
        entityId: tpl.id,
        summary: `Set auto-issue to ${checked ? "enabled" : "manual"} on "${tpl.name}".`,
      });
      toast({
        title: checked ? "Auto-issue enabled" : "Switched to manual issuance",
        description: `${tpl.name} issuance mode saved.`,
      });
    }
  };

  return (
    <Page>
      <PageHeader
        title="Certificate Management"
        description="Design white-label trader credentials, manage automated milestone triggers, inspect issued certificates, and govern brand typography."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("certificates-issued")}
            >
              <ScrollText className="mr-1.5 h-4 w-4" />
              Issued Registry ({state.issued.length})
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("certificate-font-upload")}
            >
              <Type className="mr-1.5 h-4 w-4" />
              Fonts
            </Button>
            <Button
              size="sm"
              onClick={() => navigate("certificate-template-designer?mode=new")}
            >
              <Plus className="mr-1.5 h-4 w-4" />
              New Template
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-6">
        {/* Compact KPI row */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">Active Templates</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {metrics.activeTemplates}
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                / {state.templates.length} total
              </span>
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">Active Issued Credentials</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {metrics.activeIssued}
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">QR Verification Scans</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{metrics.totalScans}</p>
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">Available Fonts</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{metrics.activeFonts}</p>
          </div>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList>
            <TabsTrigger value="templates">
              Firm Templates ({state.templates.length})
            </TabsTrigger>
            <TabsTrigger value="global">
              Platform Catalog ({state.globalCatalog.length})
            </TabsTrigger>
            <TabsTrigger value="issued">
              Recent Issued ({state.issued.length})
            </TabsTrigger>
            <TabsTrigger value="fonts">Fonts ({state.fonts.length})</TabsTrigger>
          </TabsList>

          {/* ───────── TAB 1: FIRM TEMPLATES ───────── */}
          <TabsContent value="templates" className="space-y-4">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-2.5 lg:col-span-5">
                {state.templates.map((tpl) => {
                  const isSelected = selectedTemplate?.id === tpl.id;
                  const themeMeta = CERT_THEMES[tpl.theme];
                  return (
                    <div
                      key={tpl.id}
                      className={`rounded-lg border p-3.5 transition-colors ${
                        isSelected
                          ? "border-foreground/40 bg-accent/40"
                          : "border-border bg-card hover:bg-accent/20"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedId(tpl.id)}
                          className="text-left flex-1 min-w-0"
                        >
                          <p className="text-sm font-semibold truncate">{tpl.name}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">
                            {tpl.description}
                          </p>
                        </button>
                        <StatusBadge tone={tpl.active ? "success" : "muted"}>
                          {tpl.active ? "Active" : "Paused"}
                        </StatusBadge>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span>
                          {CERT_TYPE_LABELS[tpl.certType]} · {themeMeta?.label} · v{tpl.version}
                        </span>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            aria-label={`Design ${tpl.name}`}
                            onClick={() =>
                              navigate(`certificate-template-designer?templateId=${tpl.id}`)
                            }
                          >
                            <Paintbrush className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            aria-label={`Clone ${tpl.name}`}
                            onClick={() => {
                              const copy = clonePropCertTemplate(tpl.id, actorName);
                              if (copy) {
                                setSelectedId(copy.id);
                                recordAudit({
                                  action: "Cloned certificate template",
                                  entity: "certificate",
                                  entityId: copy.id,
                                  summary: `Cloned "${tpl.name}" into "${copy.name}".`,
                                });
                                toast({
                                  title: "Template cloned",
                                  description: `Created "${copy.name}".`,
                                });
                              }
                            }}
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700"
                            aria-label={`Delete ${tpl.name}`}
                            onClick={() => setDeleteTarget(tpl)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="lg:col-span-7">
                {selectedTemplate ? (
                  <div className="rounded-lg border border-border bg-card p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="text-base font-semibold">{selectedTemplate.name}</h2>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {CERT_TRIGGER_LABELS[selectedTemplate.triggerEvent]} · Updated{" "}
                          {formatCertDate(selectedTemplate.updatedAt)}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        onClick={() =>
                          navigate(
                            `certificate-template-designer?templateId=${selectedTemplate.id}`,
                          )
                        }
                      >
                        <Paintbrush className="mr-1.5 h-3.5 w-3.5" />
                        Open Visual Designer
                      </Button>
                    </div>

                    <CertificateCanvas
                      template={selectedTemplate}
                      data={sampleData}
                      customFonts={state.fonts}
                      verificationUrl={buildVerificationUrl(
                        sampleData.verificationCode,
                        state.policy.verificationDomainPattern,
                        firmName,
                      )}
                      fingerprint="PF-8A3F-92C1-4E7B-D015"
                      showHashFooter={state.policy.showCryptographicHash}
                      showExportBar
                      onExportComplete={(fmt) =>
                        toast({
                          title: `Sample ${fmt.toUpperCase()} downloaded`,
                          description: `Exported "${selectedTemplate.name}" sample.`,
                        })
                      }
                    />

                    <Separator />

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="flex items-center justify-between rounded-md border border-border/80 px-3 py-2.5">
                        <div>
                          <p className="text-xs font-medium">Template Active</p>
                          <p className="text-[11px] text-muted-foreground">
                            Available for manual and automated issuance
                          </p>
                        </div>
                        <Switch
                          checked={selectedTemplate.active}
                          onCheckedChange={(v) => handleToggleActive(selectedTemplate, v)}
                        />
                      </div>
                      <div className="flex items-center justify-between rounded-md border border-border/80 px-3 py-2.5">
                        <div>
                          <p className="text-xs font-medium">Auto-Issue on Milestone</p>
                          <p className="text-[11px] text-muted-foreground">
                            {CERT_TRIGGER_LABELS[selectedTemplate.triggerEvent]}
                          </p>
                        </div>
                        <Switch
                          checked={selectedTemplate.autoIssueOnTrigger}
                          onCheckedChange={(v) => handleToggleAutoIssue(selectedTemplate, v)}
                        />
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </TabsContent>

          {/* ───────── TAB 2: PLATFORM GLOBAL CATALOG ───────── */}
          <TabsContent value="global" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
              <div className="flex items-center gap-2.5">
                <Globe className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium">Platform-Published Master Templates</p>
                  <p className="text-xs text-muted-foreground">
                    Synced from Platform Admin Governance. Adopt any master template into your
                    firm studio to customize branding and signatory lines.
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  refreshGlobalCertSync();
                  toast({
                    title: "Catalog refreshed",
                    description: "Synced latest published templates and trust policy from Platform Admin.",
                  });
                }}
              >
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                Refresh Sync
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {state.globalCatalog.map((gtpl) => {
                const alreadyAdopted = state.templates.some(
                  (t) => t.sourceGlobalId === gtpl.id,
                );
                return (
                  <div
                    key={gtpl.id}
                    className="rounded-lg border border-border bg-card p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold">{gtpl.name}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {CERT_TYPE_LABELS[gtpl.certType]} · {CERT_THEMES[gtpl.theme]?.label} · v
                          {gtpl.version}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant={alreadyAdopted ? "outline" : "default"}
                        onClick={() => {
                          const adopted = adoptGlobalCertTemplate(gtpl.id, actorName);
                          if (adopted) {
                            setSelectedId(adopted.id);
                            setActiveTab("templates");
                            recordAudit({
                              action: "Adopted global certificate template",
                              entity: "certificate",
                              entityId: adopted.id,
                              summary: `Adopted Platform Admin template "${gtpl.name}".`,
                            });
                            toast({
                              title: "Template adopted",
                              description: `"${gtpl.name}" is now in your Firm Templates.`,
                            });
                          }
                        }}
                      >
                        <Download className="mr-1.5 h-3.5 w-3.5" />
                        {alreadyAdopted ? "Adopt Copy" : "Adopt Template"}
                      </Button>
                    </div>
                    <CertificateCanvas
                      template={gtpl}
                      data={sampleData}
                      customFonts={state.fonts}
                      showHashFooter={state.policy.showCryptographicHash}
                    />
                  </div>
                );
              })}
            </div>
          </TabsContent>

          {/* ───────── TAB 3: RECENT ISSUED ───────── */}
          <TabsContent value="issued" className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted-foreground">
                Showing the latest credentials issued to your traders. Open the full registry to
                mint, revoke, reissue, verify, or export CSVs.
              </p>
              <Button size="sm" onClick={() => navigate("certificates-issued")}>
                <FileCheck2 className="mr-1.5 h-4 w-4" />
                Open Full Issued Registry
              </Button>
            </div>

            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
                    <th className="px-4 py-3 font-medium">Verification Code</th>
                    <th className="px-4 py-3 font-medium">Trader</th>
                    <th className="px-4 py-3 font-medium">Credential &amp; Metric</th>
                    <th className="px-4 py-3 font-medium">Issued</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {state.issued.slice(0, 6).map((cert) => (
                    <tr key={cert.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-mono text-xs font-semibold">
                        {cert.verificationCode}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-xs font-medium">{cert.traderName}</p>
                        <p className="text-[11px] text-muted-foreground">{cert.traderEmail}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-xs font-medium">{CERT_TYPE_LABELS[cert.certType]}</p>
                        <p className="text-[11px] text-muted-foreground">{cert.metricDisplay}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground tabular-nums">
                        {formatCertDate(cert.issuedAt)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          tone={
                            cert.status === "active"
                              ? "success"
                              : cert.status === "revoked"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {cert.status.toUpperCase()}
                        </StatusBadge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => navigate(`certificate-detail?id=${cert.id}`)}
                        >
                          <ExternalLink className="mr-1 h-3.5 w-3.5" />
                          Details
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </TabsContent>

          {/* ───────── TAB 4: FONTS ───────── */}
          <TabsContent value="fonts" className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted-foreground">
                Active fonts appear automatically inside the Visual Template Designer font selector.
              </p>
              <Button size="sm" onClick={() => navigate("certificate-font-upload")}>
                <Type className="mr-1.5 h-4 w-4" />
                Manage &amp; Upload Fonts
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {state.fonts.map((font) => (
                <div
                  key={font.id}
                  className="rounded-lg border border-border bg-card p-4 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p
                      className="text-base truncate"
                      style={{
                        fontFamily: font.family,
                        fontWeight: font.weight,
                        fontStyle: font.style,
                      }}
                    >
                      {font.name}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {font.format} · {font.source === "builtin" ? "Built-in" : "Custom Upload"} ·
                      Weight {font.weight}
                    </p>
                  </div>
                  <Switch
                    checked={font.active}
                    aria-label={`Toggle ${font.name}`}
                    onCheckedChange={(checked) => {
                      togglePropCertFont(font.id, checked);
                      toast({
                        title: checked ? "Font enabled" : "Font disabled",
                        description: `${font.name} ${checked ? "is now available" : "hidden"} in the Visual Designer.`,
                      });
                    }}
                  />
                </div>
              ))}
            </div>
          </TabsContent>
        </Tabs>
      </PageContent>

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete firm template?</AlertDialogTitle>
            <AlertDialogDescription>
              This deletes &ldquo;{deleteTarget?.name}&rdquo; from your firm studio. Previously
              issued certificates remain verifiable.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!deleteTarget) return;
                deletePropCertTemplate(deleteTarget.id);
                recordAudit({
                  action: "Deleted certificate template",
                  entity: "certificate",
                  entityId: deleteTarget.id,
                  summary: `Deleted firm certificate template "${deleteTarget.name}".`,
                  severity: "warning",
                });
                toast({
                  title: "Template deleted",
                  description: `"${deleteTarget.name}" removed.`,
                });
                setDeleteTarget(null);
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
