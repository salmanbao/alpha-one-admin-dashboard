"use client";

import { useState } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Rocket,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";

interface MobileReleaseRow {
  id: string;
  tenantId: string;
  tenantName: string;
  bundleId: string;
  appleTeamId: string;
  googlePlayTrack: "Production" | "Internal Testing" | "In Review";
  iosVersion: string;
  androidVersion: string;
  apnsDaysRemaining: number;
  fcmStatus: "healthy" | "expiring";
  reviewStage: "live" | "testflight" | "apple_review";
}

const INITIAL_RELEASES: MobileReleaseRow[] = [
  {
    id: "MOB-ALPHA",
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital Markets",
    bundleId: "io.apexmarkets.trader",
    appleTeamId: "9K4L2M8P7Q",
    googlePlayTrack: "Production",
    iosVersion: "3.14.2 (412)",
    androidVersion: "3.14.2 (410)",
    apnsDaysRemaining: 142,
    fcmStatus: "healthy",
    reviewStage: "live",
  },
  {
    id: "MOB-BETA",
    tenantId: "tenant-beta",
    tenantName: "Beta Funded LLC",
    bundleId: "com.betafunded.mobile",
    appleTeamId: "7H2P9N4X1C",
    googlePlayTrack: "In Review",
    iosVersion: "3.14.3-rc1 (419)",
    androidVersion: "3.14.3 (418)",
    apnsDaysRemaining: 19,
    fcmStatus: "expiring",
    reviewStage: "apple_review",
  },
  {
    id: "MOB-DELTA",
    tenantId: "tenant-delta",
    tenantName: "Delta Institutional Futures",
    bundleId: "io.deltafutures.app",
    appleTeamId: "3R8V5W2J6T",
    googlePlayTrack: "Internal Testing",
    iosVersion: "3.14.0-beta (398)",
    androidVersion: "3.14.0 (396)",
    apnsDaysRemaining: 280,
    fcmStatus: "healthy",
    reviewStage: "testflight",
  },
];

export function MobileReleasesPage() {
  const { user } = usePlatform();
  const [releases, setReleases] = useState<MobileReleaseRow[]>(INITIAL_RELEASES);

  const handleRenewPushCert = (row: MobileReleaseRow) => {
    setReleases((prev) =>
      prev.map((r) =>
        r.id === row.id ? { ...r, apnsDaysRemaining: 365, fcmStatus: "healthy" } : r,
      ),
    );
    recordAudit({
      actor: user.name,
      action: "mobile_releases.renew_push_cert",
      target: row.bundleId,
      severity: "info",
      detail: `Rotated APNs .p8 key & FCM service account for ${row.tenantName} (${row.bundleId}).`,
    });
    toast({
      title: `Push Certificates Renewed (${row.tenantName})`,
      description: `APNs & FCM credentials rotated for ${row.bundleId} (365 days valid).`,
    });
  };

  const handleTriggerBuild = (row: MobileReleaseRow) => {
    const nextStage: MobileReleaseRow["reviewStage"] =
      row.reviewStage === "testflight"
        ? "apple_review"
        : row.reviewStage === "apple_review"
          ? "live"
          : "testflight";
    setReleases((prev) =>
      prev.map((r) =>
        r.id === row.id
          ? {
              ...r,
              reviewStage: nextStage,
              googlePlayTrack: nextStage === "live" ? "Production" : "In Review",
              iosVersion: "3.15.0 (425)",
              androidVersion: "3.15.0 (425)",
            }
          : r,
      ),
    );
    emitLifecycle({
      entity: { kind: "flag", id: row.id },
      name: "feature-flag.rollout-stage",
      actor: "platform-admin",
      payload: {
        tenantId: row.tenantId,
        bundleId: row.bundleId,
        nextStage,
        version: "3.15.0",
        actorName: user.name,
      },
      key: `mobile:${row.id}:${nextStage}`,
    });
    toast({
      title: `White-Label Build Dispatched (${row.bundleId})`,
      description: `Fastlane CI pipeline pushed v3.15.0 to ${nextStage.replace("_", " ")}.`,
    });
  };

  const expiringCerts = releases.filter((r) => r.apnsDaysRemaining <= 30).length;

  return (
    <Page>
      <PageHeader
        title="White-Label Mobile App Release Pipeline"
        description="Orchestrate branded iOS App Store & Google Play builds per tenant — Apple Team IDs, bundle signing, APNs/FCM push certificate health, and TestFlight/Play Console promotion."
      />
      <PageContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Managed White-Label Apps"
            value={String(releases.length)}
            deltaLabel="iOS + Android shared core v3.14+"
            icon={Smartphone}
          />
          <MetricCard
            label="Live in App Store / Play"
            value={String(releases.filter((r) => r.reviewStage === "live").length)}
            deltaLabel="Zero crash-free rate alerts (99.94%)"
            tone="positive"
            icon={CheckCircle2}
          />
          <MetricCard
            label="Expiring APNs / FCM Certs"
            value={String(expiringCerts)}
            deltaLabel="Alert threshold: ≤30 days remaining"
            tone={expiringCerts > 0 ? "warning" : "positive"}
            icon={AlertTriangle}
          />
          <MetricCard
            label="Signing Vault Integrity"
            value="Verified"
            deltaLabel="Automated Fastlane Match encryption"
            icon={ShieldCheck}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tenant Mobile Builds &amp; Push Credential Matrix</CardTitle>
            <CardDescription>
              Rotate expiring APNs/FCM certificates and dispatch automated white-label builds without touching code.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Tenant &amp; Bundle ID</th>
                    <th className="px-4 py-2.5">Apple Team / Versions</th>
                    <th className="px-4 py-2.5">APNs / FCM Health</th>
                    <th className="px-4 py-2.5">Store Pipeline</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {releases.map((row) => (
                    <tr
                      key={row.id}
                      className={row.apnsDaysRemaining <= 30 ? "bg-amber-500/[0.06]" : "hover:bg-muted/20"}
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-foreground">{row.tenantName}</div>
                        <div className="font-mono text-[10.5px] text-muted-foreground">
                          {row.bundleId}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[10.5px]">
                        <div>Team: {row.appleTeamId}</div>
                        <div className="text-muted-foreground">
                          iOS {row.iosVersion} · Android {row.androidVersion}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={row.apnsDaysRemaining <= 30 ? "destructive" : "outline"}
                          className="font-mono text-[10px]"
                        >
                          APNs: {row.apnsDaysRemaining}d · FCM {row.fcmStatus}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={row.reviewStage === "live" ? "default" : "secondary"}
                          className="font-mono text-[10px]"
                        >
                          {row.reviewStage.replace("_", " ").toUpperCase()} · {row.googlePlayTrack}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            onClick={() => handleRenewPushCert(row)}
                          >
                            <KeyRound className="mr-1 h-3 w-3" />
                            Renew Certs
                          </Button>
                          <Button
                            size="sm"
                            className="h-7 text-[11px]"
                            onClick={() => handleTriggerBuild(row)}
                          >
                            <Rocket className="mr-1 h-3 w-3" />
                            Advance Build
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
