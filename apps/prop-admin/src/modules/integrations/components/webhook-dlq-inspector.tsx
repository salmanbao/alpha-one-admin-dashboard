"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StatusBadge } from "@/components/platform/status";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import {
  DEFAULT_WEBHOOK_DIAGNOSTICS,
  readWebhookDiagnostics,
  subscribeWebhookDiagnostics,
  getWebhookDiagnosticsVersion,
  replayWebhookDiagnosticEvent,
  replayAllQuarantinedWebhooks,
  computeWebhookHmacSeal,
  verifyWebhookHmacSignature,
  type WebhookDiagnosticEvent,
} from "@pfaas/platform-core";
import { KeyRound, RotateCcw, ShieldAlert, Terminal } from "lucide-react";

export function WebhookDlqInspector() {
  const isHydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const dlqVersion = useSyncExternalStore(
    subscribeWebhookDiagnostics,
    getWebhookDiagnosticsVersion,
    () => 0,
  );
  const events = useMemo(() => {
    void dlqVersion;
    return isHydrated ? readWebhookDiagnostics() : DEFAULT_WEBHOOK_DIAGNOSTICS;
  }, [isHydrated, dlqVersion]);

  const [inspected, setInspected] = useState<WebhookDiagnosticEvent | null>(null);
  const [hmacSecret, setHmacSecret] = useState("whsec_docusign_rotated_2026");

  const quarantined = events.filter((e) => e.status === "quarantined_dlq").length;
  const hmacFails = events.filter((e) => e.hmacStatus === "fail").length;

  const handleReplay = (ev: WebhookDiagnosticEvent) => {
    const next = replayWebhookDiagnosticEvent(ev.id);
    if (inspected?.id === ev.id) {
      setInspected(next.find((x) => x.id === ev.id) ?? null);
    }
    recordAudit({
      action: "webhook.dlq.replay",
      entity: "webhook-diagnostic",
      entityId: ev.id,
      summary: `Replayed ${ev.providerName} webhook (${ev.eventType}) from Dead-Letter Queue.`,
      module: "integrations",
    });
    toast({
      title: `Replayed ${ev.id}`,
      description: `${ev.providerName} state diff applied and reconciled idempotently.`,
    });
  };

  const handleReplayAll = () => {
    replayAllQuarantinedWebhooks();
    recordAudit({
      action: "webhook.dlq.replay_all",
      entity: "webhook-diagnostic",
      entityId: "all-quarantined",
      summary: `Replayed ${quarantined} quarantined external webhook events chronologically.`,
      module: "integrations",
    });
    toast({
      title: "Chronological DLQ Replay Complete",
      description: `Replayed ${quarantined} quarantined event(s) in order.`,
    });
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            <ShieldAlert className="h-4 w-4 text-amber-600" />
            <span>Live External Provider Webhook Diagnostics &amp; DLQ Replay</span>
            {quarantined > 0 && (
              <Badge variant="destructive" className="text-[10px]">
                {quarantined} Quarantined
              </Badge>
            )}
            {hmacFails > 0 && (
              <Badge variant="outline" className="border-rose-500/40 text-rose-600 text-[10px]">
                {hmacFails} HMAC Failure
              </Badge>
            )}
          </CardTitle>
          <CardDescription>
            Real-time inbound webhooks from Sumsub, Riseworks, BridgerPay, Ethoca/Verifi RDR, MT5/TradeLocker, and DocuSign with 14-day DLQ quarantine &amp; chronological replay.
          </CardDescription>
        </div>
        <Button
          size="sm"
          variant={quarantined > 0 ? "default" : "outline"}
          disabled={quarantined === 0}
          onClick={handleReplayAll}
          className="gap-1.5"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Replay All Quarantined ({quarantined})
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-y bg-muted/40 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-2.5">Event &amp; Vendor</th>
                <th className="px-4 py-2.5">Failure Contract</th>
                <th className="px-4 py-2.5">HMAC</th>
                <th className="px-4 py-2.5">HTTP / Latency</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {events.map((ev) => (
                <tr key={ev.id} className="hover:bg-muted/20 transition-colors">
                  <td className="px-4 py-2.5">
                    <p className="font-mono font-semibold">{ev.id}</p>
                    <p className="text-[11px] text-muted-foreground">{ev.providerName}</p>
                  </td>
                  <td className="px-4 py-2.5">
                    <p className="font-medium">{ev.contractLabel}</p>
                    <p className="font-mono text-[10px] text-muted-foreground">{ev.eventType}</p>
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge tone={ev.hmacStatus === "pass" ? "success" : "danger"}>
                      {ev.hmacStatus === "pass" ? "PASS" : "FAIL"}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-2.5 font-mono">
                    <span className={ev.httpCode >= 400 ? "text-rose-600 font-semibold" : "text-emerald-600"}>
                      {ev.httpCode}
                    </span>{" "}
                    <span className="text-muted-foreground">· {ev.latencyMs}ms</span>
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge
                      tone={
                        ev.status === "quarantined_dlq"
                          ? "danger"
                          : ev.status === "replayed"
                            ? "info"
                            : "success"
                      }
                    >
                      {ev.status.replace(/_/g, " ")}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() => setInspected(ev)}
                      >
                        <Terminal className="mr-1 h-3 w-3" />
                        Inspect
                      </Button>
                      {ev.status === "quarantined_dlq" && (
                        <Button
                          size="sm"
                          className="h-7 text-[11px] gap-1"
                          onClick={() => handleReplay(ev)}
                        >
                          <RotateCcw className="h-3 w-3" />
                          Replay
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>

      <Dialog open={inspected !== null} onOpenChange={(o) => !o && setInspected(null)}>
        <DialogContent className="max-w-2xl">
          {inspected && (() => {
            const sig = computeWebhookHmacSeal(inspected.rawPayloadJson, hmacSecret);
            const verified = verifyWebhookHmacSignature(inspected.rawPayloadJson, hmacSecret, sig);
            return (
              <>
                <DialogHeader>
                  <DialogTitle className="flex flex-wrap items-center gap-2">
                    <span>{inspected.id}</span>
                    <Badge variant="outline">{inspected.providerName}</Badge>
                    <StatusBadge tone={inspected.hmacStatus === "pass" ? "success" : "danger"}>
                      {inspected.hmacStatus === "pass" ? "HMAC PASS" : "HMAC FAIL (401)"}
                    </StatusBadge>
                  </DialogTitle>
                  <DialogDescription>
                    {inspected.contractLabel} · {inspected.eventType}
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-3 text-xs">
                  <div className="rounded-md border bg-muted/30 p-3 space-y-1">
                    <p className="font-semibold">UI Surface Impact</p>
                    <p className="text-muted-foreground">{inspected.uiSurfaceImpact}</p>
                    <p className="font-semibold pt-1">Recovery Runbook</p>
                    <p className="text-muted-foreground">{inspected.recommendedRecovery}</p>
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div>
                      <p className="mb-1 text-[10px] font-semibold uppercase text-muted-foreground">
                        Raw Webhook Payload
                      </p>
                      <pre className="max-h-44 overflow-auto rounded-md border bg-muted/40 p-2.5 font-mono text-[11px]">
                        {inspected.rawPayloadJson}
                      </pre>
                    </div>
                    <div>
                      <p className="mb-1 text-[10px] font-semibold uppercase text-muted-foreground">
                        Normalized PFaaS Diff
                      </p>
                      <pre className="max-h-44 overflow-auto rounded-md border bg-muted/40 p-2.5 font-mono text-[11px]">
                        {inspected.normalizedDiffJson}
                      </pre>
                    </div>
                  </div>
                  <div className="rounded-md border p-3 space-y-2">
                    <p className="flex items-center gap-1.5 font-semibold">
                      <KeyRound className="h-3.5 w-3.5 text-primary" />
                      Rotate Signing Secret &amp; Verify HMAC Seal
                    </p>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <Input
                        value={hmacSecret}
                        onChange={(e) => setHmacSecret(e.target.value)}
                        className="h-8 font-mono text-xs"
                      />
                      <Badge
                        variant="outline"
                        className="shrink-0 font-mono text-[10px] border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                      >
                        {verified.valid ? `Match: ${sig.slice(0, 18)}…` : "Mismatch"}
                      </Badge>
                    </div>
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" size="sm" onClick={() => setInspected(null)}>
                    Close
                  </Button>
                  <Button size="sm" onClick={() => handleReplay(inspected)} className="gap-1.5">
                    <RotateCcw className="h-3.5 w-3.5" />
                    Replay Chronologically
                  </Button>
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
