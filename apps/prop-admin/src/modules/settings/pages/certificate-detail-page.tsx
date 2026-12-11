"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  buildVerificationUrl,
  CERT_TYPE_LABELS,
  createDefaultCertFields,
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Separator,
  StatusBadge,
  Textarea,
} from "@pfaas/ui";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/audit";
import {
  deletePropCertificate,
  getPropCertsServerSnapshot,
  getPropCertsSnapshot,
  recordCertificateEmailResent,
  reinstatePropCertificate,
  reissuePropCertificate,
  revokePropCertificate,
  subscribePropCerts,
  updatePropCertificate,
} from "@/lib/certificates-store";
import { Page, PageContent, PageHeader } from "@/components/platform/page";
import { toast } from "@/hooks/use-toast";
import {
  ArrowLeft,
  Copy,
  Mail,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
} from "lucide-react";

export function CertificateDetailPage({ params }: { params?: Record<string, string> }) {
  const { user, navigate } = usePlatform();
  const actorName = user?.name ?? "Firm Administrator";

  const state = useSyncExternalStore(
    subscribePropCerts,
    getPropCertsSnapshot,
    getPropCertsServerSnapshot,
  );

  const requestedId = params?.id ?? "";
  const cert = useMemo(
    () => state.issued.find((c) => c.id === requestedId) ?? state.issued[0] ?? null,
    [state.issued, requestedId],
  );

  const [traderName, setTraderName] = useState(cert?.traderName ?? "");
  const [traderEmail, setTraderEmail] = useState(cert?.traderEmail ?? "");
  const [accountId, setAccountId] = useState(cert?.accountId ?? "");
  const [accountSize, setAccountSize] = useState(cert?.accountSize ?? "");
  const [challengeName, setChallengeName] = useState(cert?.challengeName ?? "");
  const [payoutAmount, setPayoutAmount] = useState(cert?.payoutAmount ?? "");
  const [profitSplit, setProfitSplit] = useState(cert?.profitSplit ?? "");
  const [metricDisplay, setMetricDisplay] = useState(cert?.metricDisplay ?? "");
  const [notes, setNotes] = useState(cert?.notes ?? "");

  const [revokeOpen, setRevokeOpen] = useState(false);
  const [revokeReason, setRevokeReason] = useState("");
  const [revokeError, setRevokeError] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);

  useEffect(() => {
    if (!cert) return;
    setTraderName(cert.traderName);
    setTraderEmail(cert.traderEmail);
    setAccountId(cert.accountId);
    setAccountSize(cert.accountSize);
    setChallengeName(cert.challengeName);
    setPayoutAmount(cert.payoutAmount);
    setProfitSplit(cert.profitSplit);
    setMetricDisplay(cert.metricDisplay);
    setNotes(cert.notes ?? "");
  }, [cert?.id]);

  const template: CertTemplateRecord | null = useMemo(() => {
    if (!cert) return null;
    const match = state.templates.find((t) => t.id === cert.templateId);
    if (match) return match;
    const theme = cert.certType === "payout" ? "obsidian-exec" : "classic-gold";
    return {
      id: cert.templateId,
      name: cert.templateName,
      description: "",
      certType: cert.certType,
      triggerEvent: "manual",
      theme,
      scope: "firm_local",
      publishedToFirms: false,
      version: 1,
      active: true,
      autoIssueOnTrigger: false,
      fields: createDefaultCertFields(cert.certType, theme),
      qr: { enabled: true, x: 83, y: 77, size: 112, showLabel: true },
      signatory: {
        enabled: true,
        name: "Claire Henderson",
        title: "Managing Director",
        signatureStyle: "script",
      },
      updatedAt: cert.issuedAt,
      updatedBy: cert.issuedBy,
    };
  }, [cert, state.templates]);

  if (!cert || !template) {
    return (
      <Page>
        <PageHeader
          title="Certificate Not Found"
          description="The requested certificate record could not be located."
          actions={
            <Button variant="outline" size="sm" onClick={() => navigate("certificates-issued")}>
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Back to Registry
            </Button>
          }
        />
      </Page>
    );
  }

  const verificationUrl = buildVerificationUrl(
    cert.verificationCode,
    state.policy.verificationDomainPattern,
    cert.tenantName,
  );

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = updatePropCertificate(cert.id, {
      traderName: traderName.trim(),
      traderEmail: traderEmail.trim(),
      accountId: accountId.trim(),
      accountSize: accountSize.trim(),
      challengeName: challengeName.trim(),
      payoutAmount: payoutAmount.trim(),
      profitSplit: profitSplit.trim(),
      metricDisplay: metricDisplay.trim(),
      notes: notes.trim() || undefined,
    });
    if (updated) {
      recordAudit({
        action: "Updated issued certificate",
        entity: "certificate",
        entityId: updated.id,
        summary: `Updated metadata and recomputed seal (${updated.fingerprint}) for ${updated.verificationCode}.`,
      });
      toast({
        title: "Certificate saved",
        description: `Persisted changes and updated seal ${updated.fingerprint}.`,
      });
    }
  };

  const handleConfirmRevoke = () => {
    const res = revokePropCertificate(cert.id, revokeReason, actorName);
    if (!res.ok) {
      setRevokeError(res.error);
      return;
    }
    recordAudit({
      action: "Revoked trader certificate",
      entity: "certificate",
      entityId: cert.id,
      summary: `Revoked ${cert.verificationCode}: ${res.certificate.revokedReason}`,
      severity: "warning",
    });
    setRevokeOpen(false);
    setRevokeReason("");
    setRevokeError("");
    toast({
      title: "Certificate revoked",
      description: `${cert.verificationCode} is now flagged revoked.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title={`Certificate ${cert.verificationCode}`}
        description={`${CERT_TYPE_LABELS[cert.certType]} · Issued ${formatCertDate(cert.issuedAt)} by ${cert.issuedBy}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("certificates-issued")}
            >
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Registry
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void navigator.clipboard?.writeText(verificationUrl);
                toast({
                  title: "Verification URL copied",
                  description: verificationUrl,
                });
              }}
            >
              <Copy className="mr-1.5 h-3.5 w-3.5" />
              Copy Verify Link
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const updated = recordCertificateEmailResent(cert.id);
                if (updated) {
                  recordAudit({
                    action: "Resent certificate email",
                    entity: "certificate",
                    entityId: cert.id,
                    summary: `Resent ${cert.verificationCode} to ${cert.traderEmail}.`,
                  });
                  toast({
                    title: "Email resent",
                    description: `Delivered to ${cert.traderEmail} (count: ${updated.emailSentCount}).`,
                  });
                }
              }}
            >
              <Mail className="mr-1.5 h-3.5 w-3.5" />
              Resend Email
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-6">
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* LEFT: LIVE RENDERED CERTIFICATE + LIFECYCLE CONTROLS */}
          <div className="space-y-4 xl:col-span-7">
            <div className="rounded-lg border border-border bg-card p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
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
                  <span className="font-mono text-xs text-muted-foreground">
                    Seal {cert.fingerprint}
                  </span>
                </div>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {cert.verificationCount} QR scans · {cert.emailSentCount} emails
                </span>
              </div>

              {cert.status === "revoked" ? (
                <div className="rounded-md border border-rose-500/40 bg-rose-500/5 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                  Revoked by {cert.revokedBy} on {formatCertDate(cert.revokedAt ?? cert.issuedAt)} —{" "}
                  {cert.revokedReason}
                </div>
              ) : null}

              {cert.status === "superseded" && cert.supersededById ? (
                <div className="rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between">
                  <span>Superseded by reissued certificate {cert.supersededById}.</span>
                  <Button
                    variant="link"
                    size="sm"
                    className="h-auto p-0 text-xs"
                    onClick={() => navigate(`certificate-detail?id=${cert.supersededById}`)}
                  >
                    View Replacement
                  </Button>
                </div>
              ) : null}

              <CertificateCanvas
                template={template}
                data={{
                  traderName: traderName || cert.traderName,
                  accountSize: accountSize || cert.accountSize,
                  challengeName: challengeName || cert.challengeName,
                  payoutAmount: payoutAmount || cert.payoutAmount,
                  profitSplit: profitSplit || cert.profitSplit,
                  issuedDateIso: cert.issuedAt,
                  verificationCode: cert.verificationCode,
                  firmName: cert.tenantName,
                }}
                customFonts={state.fonts}
                verificationUrl={verificationUrl}
                fingerprint={cert.fingerprint}
                showHashFooter={state.policy.showCryptographicHash}
                showExportBar
                onExportComplete={(fmt) =>
                  toast({
                    title: `${fmt.toUpperCase()} downloaded`,
                    description: `Exported ${cert.verificationCode}.${fmt}.`,
                  })
                }
              />

              <Separator />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {cert.status === "active" ? (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const res = reissuePropCertificate(cert.id, actorName);
                          if (res.ok) {
                            recordAudit({
                              action: "Reissued trader certificate",
                              entity: "certificate",
                              entityId: res.replacement.id,
                              summary: `Reissued ${cert.id} as ${res.replacement.id} (${res.replacement.verificationCode}).`,
                            });
                            toast({
                              title: "Replacement issued",
                              description: `Opened new certificate ${res.replacement.verificationCode}.`,
                            });
                            navigate(`certificate-detail?id=${res.replacement.id}`);
                          }
                        }}
                      >
                        <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                        Reissue Replacement
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => {
                          setRevokeReason("");
                          setRevokeError("");
                          setRevokeOpen(true);
                        }}
                      >
                        <ShieldAlert className="mr-1.5 h-3.5 w-3.5" />
                        Revoke
                      </Button>
                    </>
                  ) : cert.status === "revoked" ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        reinstatePropCertificate(cert.id);
                        recordAudit({
                          action: "Reinstated trader certificate",
                          entity: "certificate",
                          entityId: cert.id,
                          summary: `Reinstated ${cert.verificationCode}.`,
                        });
                        toast({
                          title: "Certificate reinstated",
                          description: `${cert.verificationCode} is verifiable again.`,
                        });
                      }}
                    >
                      <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                      Reinstate
                    </Button>
                  ) : null}
                </div>

                <Button
                  variant="ghost"
                  size="sm"
                  className="text-rose-600 hover:text-rose-700"
                  onClick={() => setDeleteOpen(true)}
                >
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                  Delete Record
                </Button>
              </div>
            </div>
          </div>

          {/* RIGHT: PERSISTED METADATA EDITOR */}
          <div className="xl:col-span-5">
            <form
              onSubmit={handleSave}
              className="rounded-lg border border-border bg-card p-5 space-y-4"
            >
              <div>
                <h2 className="text-sm font-semibold">Credential Metadata</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Editing live fields updates the preview immediately and recomputes the
                  cryptographic seal on save.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="det-trader-name">Trader Name</Label>
                  <Input
                    id="det-trader-name"
                    value={traderName}
                    onChange={(e) => setTraderName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="det-trader-email">Trader Email</Label>
                  <Input
                    id="det-trader-email"
                    type="email"
                    value={traderEmail}
                    onChange={(e) => setTraderEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="det-acct-id">Account ID</Label>
                  <Input
                    id="det-acct-id"
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="det-acct-size">Account Size</Label>
                  <Input
                    id="det-acct-size"
                    value={accountSize}
                    onChange={(e) => setAccountSize(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="det-split">Profit Split</Label>
                  <Input
                    id="det-split"
                    value={profitSplit}
                    onChange={(e) => setProfitSplit(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="det-challenge">Challenge Program</Label>
                  <Input
                    id="det-challenge"
                    value={challengeName}
                    onChange={(e) => setChallengeName(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="det-payout">Payout Amount</Label>
                  <Input
                    id="det-payout"
                    value={payoutAmount}
                    onChange={(e) => setPayoutAmount(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="det-metric">Achievement Metric</Label>
                <Input
                  id="det-metric"
                  value={metricDisplay}
                  onChange={(e) => setMetricDisplay(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="det-notes">Audit / Compliance Notes</Label>
                <Textarea
                  id="det-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional internal notes regarding issuance or verification..."
                />
              </div>

              <div className="flex justify-end pt-1">
                <Button type="submit" size="sm">
                  <Save className="mr-1.5 h-3.5 w-3.5" />
                  Save Changes
                </Button>
              </div>
            </form>
          </div>
        </div>
      </PageContent>

      {/* Revoke Dialog */}
      <Dialog open={revokeOpen} onOpenChange={setRevokeOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Revoke {cert.verificationCode}</DialogTitle>
            <DialogDescription>
              Provide an audit reason for revoking this trader credential.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="detail-revoke-reason">Reason</Label>
            <Textarea
              id="detail-revoke-reason"
              rows={3}
              value={revokeReason}
              onChange={(e) => {
                setRevokeReason(e.target.value);
                setRevokeError("");
              }}
              placeholder="e.g. Confirmed breach reversal or payment chargeback..."
            />
            {revokeError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">{revokeError}</p>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevokeOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmRevoke}>
              Revoke Certificate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete certificate record?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes {cert.verificationCode} from your firm registry. For
              compliance retention, prefer Revoke unless deleting an accidental test issuance.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                deletePropCertificate(cert.id);
                recordAudit({
                  action: "Deleted certificate record",
                  entity: "certificate",
                  entityId: cert.id,
                  summary: `Deleted ${cert.verificationCode} (${cert.traderName}).`,
                  severity: "warning",
                });
                toast({
                  title: "Record deleted",
                  description: `${cert.verificationCode} removed from registry.`,
                });
                navigate("certificates-issued");
              }}
            >
              Delete Permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
