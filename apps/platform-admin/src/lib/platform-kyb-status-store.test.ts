import { describe, it } from "vitest";
import assert from "node:assert/strict";
import {
  advanceEngineRollout,
  applyResubmitTenantKybDocument,
  applyTenantKybApplication,
  buildPublicStatusFeedJson,
  createSeedPlatformKybStatusState,
  decideTenantKyb,
  findTenantKybApplicationByCodeInState,
  pinTenantToEngineVersion,
  publishStatusIncident,
  resolveStatusIncident,
  updateComponentHealth,
} from "./platform-kyb-status-store";

describe("platform-kyb-status-store", () => {
  it("requires reviewer attestations before approving tenant KYB", () => {
    const seed = createSeedPlatformKybStatusState();
    assert.throws(
      () =>
        decideTenantKyb(seed, {
          caseId: "KYB-9041",
          decision: "approved",
          reason: "ok",
          actor: "ops@pfaas.io",
        }),
      /at least 5 characters/,
    );

    assert.throws(
      () =>
        decideTenantKyb(seed, {
          caseId: "KYB-9041",
          decision: "approved",
          reason: "Reviewed the application.",
          actor: "ops@pfaas.io",
        }),
      /beneficial owner has been verified/,
    );

    assert.throws(
      () =>
        decideTenantKyb(seed, {
          caseId: "KYB-9041",
          decision: "approved",
          reason: "Reviewed the application.",
          actor: "ops@pfaas.io",
          verification: {
            uboVerified: true,
            sanctionsCleared: true,
            paymentUnderwritingApproved: true,
            verifiedDocumentIds: ["doc-gulf-inc"],
          },
        }),
      /every KYB document/,
    );
    assert.equal(seed.kybCases[0]?.status, "pending");

    const next = decideTenantKyb(seed, {
      caseId: "KYB-9041",
      decision: "approved",
      reason: "DMCC corporate registry and UBO IDs verified.",
      actor: "compliance@pfaas.io",
      now: "2026-04-14T09:00:00Z",
      verification: {
        uboVerified: true,
        sanctionsCleared: true,
        paymentUnderwritingApproved: true,
        verifiedDocumentIds:
          seed.kybCases[0]?.documents?.map((document) => document.id) ?? [],
      },
    });
    const updated = next.kybCases.find((c) => c.id === "KYB-9041");
    assert.equal(updated?.status, "approved");
    assert.equal(updated?.uboVerified, true);
    assert.equal(updated?.sanctionsScreening, "clear");
    assert.equal(updated?.paymentUnderwritingStatus, "approved");
    assert.ok(updated?.documents?.every((document) => document.status === "verified"));
    assert.equal(next.auditLog[0]?.action, "KYB_APPROVED");
    assert.match(next.auditLog[0]?.reason ?? "", /all KYB documents verified/);
  });

  it("advances rule engine rollout and pins a tenant to a single version exclusively", () => {
    const seed = createSeedPlatformKybStatusState();
    const promoted = advanceEngineRollout(seed, {
      version: "v2.5.0-canary",
      nextStage: "ga",
      rolloutPct: 100,
      reason: "Passed 72h canary SLO with zero discrepancies.",
      actor: "release@pfaas.io",
    });
    const rel = promoted.engineReleases.find((r) => r.version === "v2.5.0-canary");
    assert.equal(rel?.stage, "ga");
    assert.equal(rel?.rolloutPct, 100);

    const pinned = pinTenantToEngineVersion(promoted, {
      tenantId: "tnt-apex",
      version: "v2.5.0-canary",
      reason: "Migrating Apex to Cobalt GA engine.",
      actor: "release@pfaas.io",
    });
    const oldRel = pinned.engineReleases.find((r) => r.version === "v2.4.1-lts");
    const newRel = pinned.engineReleases.find((r) => r.version === "v2.5.0-canary");
    assert.equal(oldRel?.pinnedTenantIds.includes("tnt-apex"), false);
    assert.equal(newRel?.pinnedTenantIds.includes("tnt-apex"), true);
  });

  it("publishes and resolves a public status page incident and emits JSON feed", () => {
    const seed = createSeedPlatformKybStatusState();
    const withInc = publishStatusIncident(seed, {
      title: "MT5 London bridge packet loss",
      severity: "major",
      affectedComponentIds: ["cmp-mt5-bridge"],
      message: "Observing 3.4% reconnect spikes on London LD4 gateway.",
      actor: "sre@pfaas.io",
    });
    const incId = withInc.incidents[0].id;
    assert.equal(
      withInc.components.find((c) => c.id === "cmp-mt5-bridge")?.status,
      "partial_outage",
    );

    const resolved = resolveStatusIncident(withInc, {
      incidentId: incId,
      resolutionNote: "Traffic failed over to secondary LD4 fiber route.",
      actor: "sre@pfaas.io",
    });
    assert.equal(
      resolved.components.find((c) => c.id === "cmp-mt5-bridge")?.status,
      "operational",
    );

    const updatedHealth = updateComponentHealth(resolved, {
      componentId: "cmp-payout-rails",
      status: "operational",
      reason: "USDT confirmation time returned to <90s.",
      actor: "sre@pfaas.io",
    });
    const feed = JSON.parse(buildPublicStatusFeedJson(updatedHealth));
    assert.equal(feed.schema, "pfaas.public-status.v1");
    assert.equal(feed.overallStatus, "operational");
  });

  it("queues a self-serve prop firm KYB application with SaaS plan, branding, UBO, and documents", () => {
    const seed = createSeedPlatformKybStatusState();
    const { state, created } = applyTenantKybApplication(seed, {
      brandName: "Vanguard Prop Capital",
      saasPlan: "growth",
      customDomain: "app.vanguardprop.io",
      brandColor: "#0f766e",
      legalEntity: "Vanguard Prop Technologies Ltd.",
      jurisdiction: "United Kingdom",
      registrationNumber: "UK-15492038",
      uboName: "Claire Sterling",
      uboOwnershipPct: 65,
      contactEmail: "founders@vanguardprop.io",
      documents: [
        {
          id: "doc-1",
          kind: "incorporation_certificate",
          label: "Certificate of Incorporation",
          filename: "inc.pdf",
          sizeLabel: "1.4 MB",
          checksum: "abc123",
          uploadedAt: "2026-04-14T10:00:00Z",
        },
      ],
      now: "2026-04-14T10:00:00Z",
    });

    assert.equal(created.status, "pending");
    assert.equal(created.saasPlan, "growth");
    assert.equal(created.customDomain, "app.vanguardprop.io");
    assert.equal(created.documents?.length, 1);
    assert.match(created.applicationCode, /^APP-[A-Z0-9]+-[A-Z0-9]{4}$/);
    assert.equal(created.documents?.[0]?.status, "pending");
    assert.equal(state.kybCases[0]?.id, created.id);
    assert.equal(state.auditLog[0]?.action, "KYB_APPLICATION_SUBMITTED");
  });

  it("finds applications by deterministic applicationCode and supports rejected document resubmission", () => {
    const seed = createSeedPlatformKybStatusState();
    const docsRequested = findTenantKybApplicationByCodeInState(seed, "app-beta-2026");
    assert.ok(docsRequested, "Expected seeded APP-BETA-2026 case to exist");
    assert.equal(docsRequested.status, "docs_requested");
    const rejectedDoc = docsRequested.documents?.find((d) => d.status === "rejected");
    assert.ok(rejectedDoc, "Expected at least one rejected document on docs_requested case");
    assert.ok(rejectedDoc.rejectionReason && rejectedDoc.rejectionReason.length > 10);

    const { state: next, updated } = applyResubmitTenantKybDocument(seed, {
      caseId: docsRequested.id,
      docId: rejectedDoc.id,
      newFileName: "ubo-passport-notarized-2026.pdf",
      checksum: "ff00aa11bb22cc33a4f9c210",
      sizeLabel: "2.4 MB",
      now: "2026-04-15T11:30:00Z",
    });

    assert.equal(updated.status, "pending");
    assert.equal(updated.paymentUnderwritingStatus, "in_review");
    const resubmittedDoc = updated.documents?.find((d) => d.id === rejectedDoc.id);
    assert.equal(resubmittedDoc?.status, "pending");
    assert.equal(resubmittedDoc?.rejectionReason, undefined);
    assert.equal(resubmittedDoc?.filename, "ubo-passport-notarized-2026.pdf");
    assert.equal(resubmittedDoc?.checksum, "ff00aa11bb22cc33a4f9c210");
    assert.equal(next.auditLog[0]?.action, "KYB_DOCUMENT_RESUBMITTED");

    const lookedUpById = findTenantKybApplicationByCodeInState(next, docsRequested.id);
    assert.equal(lookedUpById?.status, "pending");
  });
});
