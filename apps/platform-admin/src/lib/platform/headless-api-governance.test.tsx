import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  API_ENDPOINT_CATALOG,
  API_TERMS_CLAUSES,
  addCatalogEndpoint,
  applyHeadlessFrontendBundle,
  computeSecurityPostureScore,
  decideEndpointAccessRequest,
  evaluateApiGatewayRequest,
  getTenantHeadlessApiProfile,
  ipMatchesCidr,
  isValidCorsOrigin,
  isValidIpv4Cidr,
  isValidMtlsFingerprint,
  lockAllTenantCrmEndpoints,
  readHeadlessApiGovernance,
  resetHeadlessApiGovernanceStore,
  resolveEffectiveEndpointAccess,
  setTenantEndpointGrant,
  submitEndpointAccessRequest,
  updateCatalogEndpointSpec,
} from "@pfaas/platform-core";
import { applyHeadlessApiApproval } from "@/lib/platform/headless-api-store";
import type { ApprovalRequest } from "@/lib/platform/console-store";

const mockUsePlatform = vi.fn();
const mockNavigate = vi.fn();

vi.mock("@/lib/platform/platform-context", () => ({
  usePlatform: () => mockUsePlatform(),
}));

const { HeadlessApiGovernancePage } = await import(
  "@/modules/super-admin/headless-api-governance-page"
);
const { TenantHeadlessApiWorkspace } = await import(
  "@/modules/super-admin/tenant-headless-api-workspace"
);

describe("Headless & CRM API Governance pure engine", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetHeadlessApiGovernanceStore();
  });

  it("validates IPv4 CIDRs, IP matching, CORS origins, and mTLS fingerprints", () => {
    expect(isValidIpv4Cidr("185.214.12.0/24")).toBe(true);
    expect(isValidIpv4Cidr("203.0.113.42/32")).toBe(true);
    expect(isValidIpv4Cidr("999.1.1.1/24")).toBe(false);
    expect(isValidIpv4Cidr("185.214.12.0/33")).toBe(false);

    expect(ipMatchesCidr("185.214.12.44", "185.214.12.0/24")).toBe(true);
    expect(ipMatchesCidr("185.214.13.1", "185.214.12.0/24")).toBe(false);

    expect(isValidCorsOrigin("https://portal.alphacapital.io")).toBe(true);
    expect(isValidCorsOrigin("*")).toBe(false);
    expect(isValidCorsOrigin("https://*.alphacapital.io")).toBe(false);
    expect(isValidCorsOrigin("http://portal.alphacapital.io")).toBe(false);
    expect(isValidCorsOrigin("https://portal.alphacapital.io/path")).toBe(false);

    expect(isValidMtlsFingerprint("SHA256:9F:3A:8B:44:C1:0E:7D:21")).toBe(true);
    expect(isValidMtlsFingerprint("SHA256:PENDING:ENROLL:TENANT-ALPHA")).toBe(true);
    expect(isValidMtlsFingerprint("not-a-pin")).toBe(false);
    expect(isValidMtlsFingerprint("SHA256:AA:BB")).toBe(false);
  });

  it("enforces default-deny on provider-hosted CRM endpoints unless Full Headless + CRM Addendum + explicit grant", () => {
    const alpha = getTenantHeadlessApiProfile("tenant-alpha");
    const beta = getTenantHeadlessApiProfile("tenant-beta");
    const gamma = getTenantHeadlessApiProfile("tenant-gamma");

    const traderAccounts = API_ENDPOINT_CATALOG.find((e) => e.id === "ep-trader-accounts")!;
    const crmProvision = API_ENDPOINT_CATALOG.find((e) => e.id === "ep-crm-provision")!;
    const crmBreachOverride = API_ENDPOINT_CATALOG.find((e) => e.id === "ep-crm-breach-override")!;

    expect(resolveEffectiveEndpointAccess(beta, traderAccounts).access).toBe("blocked");
    expect(resolveEffectiveEndpointAccess(beta, crmProvision).access).toBe("blocked");

    expect(resolveEffectiveEndpointAccess(alpha, traderAccounts).access).toBe("production_allowed");
    expect(resolveEffectiveEndpointAccess(alpha, crmProvision).access).toBe("blocked");

    expect(resolveEffectiveEndpointAccess(gamma, crmProvision).access).toBe("production_allowed");
    expect(resolveEffectiveEndpointAccess(gamma, crmBreachOverride).access).toBe("blocked");
  });

  it("enforces global endpoint kill-switch and expired time-boxed grants", () => {
    // Global kill-switch overrides production_allowed grant
    updateCatalogEndpointSpec("ep-crm-provision", {
      globallyDisabled: true,
      disabledReason: "CVE maintenance window",
    });
    const gamma = getTenantHeadlessApiProfile("tenant-gamma");
    const lockedEp = readHeadlessApiGovernance().catalog.find((e) => e.id === "ep-crm-provision")!;
    expect(resolveEffectiveEndpointAccess(gamma, lockedEp).access).toBe("blocked");
    const globalBlockEval = evaluateApiGatewayRequest(gamma, lockedEp, {
      environment: "production",
      sourceIp: "203.0.113.42",
      origin: "",
      hasValidBearerToken: true,
      hasMtlsCert: true,
      hasValidHmacSignature: true,
      hmacTimestampSkewSec: 2,
      hasIdempotencyKey: true,
      hasDualApprovalHeader: false,
      currentRpmLoad: 5,
    });
    expect(globalBlockEval.decision).toBe("DENY");
    expect(globalBlockEval.failedRules.some((r) => r.code === "ENDPOINT_GLOBALLY_DISABLED")).toBe(
      true,
    );

    // Expired time-boxed grant blocks endpoint
    setTenantEndpointGrant(
      "tenant-alpha",
      "ep-trader-accounts",
      {
        access: "production_allowed",
        expiresAt: "2020-01-01T00:00:00Z",
      },
      "Test Admin",
    );
    const alpha = getTenantHeadlessApiProfile("tenant-alpha");
    const traderAccounts = readHeadlessApiGovernance().catalog.find(
      (e) => e.id === "ep-trader-accounts",
    )!;
    const expiredEval = evaluateApiGatewayRequest(alpha, traderAccounts, {
      environment: "production",
      sourceIp: "185.214.12.44",
      origin: "https://portal.alphacapital.io",
      hasValidBearerToken: true,
      hasMtlsCert: false,
      hasValidHmacSignature: false,
      hmacTimestampSkewSec: 0,
      hasIdempotencyKey: false,
      hasDualApprovalHeader: false,
      currentRpmLoad: 10,
    });
    expect(expiredEval.decision).toBe("DENY");
    expect(expiredEval.failedRules.some((r) => r.code === "ENDPOINT_GRANT_EXPIRED")).toBe(true);
  });

  it("registers new endpoints with uniqueness check and applies bundle / lock-CRM presets", () => {
    const created = addCatalogEndpoint({
      method: "GET",
      path: "/v2/trader/positions",
      title: "Open Positions Snapshot",
      surface: "trader_frontend",
      riskTier: "low",
      isWriteOperation: false,
      providerHostedByDefault: false,
      defaultAccess: "production_allowed",
      requiresCrmAddendum: false,
      requiresMtls: false,
      requiresHmac: false,
      requiresIdempotency: false,
      requiresIpAllowlist: false,
      exposesPii: false,
      defaultRpmCap: 600,
      description: "Live open positions for custom UIs.",
      version: "v2.4",
    });
    expect(created.path).toBe("/v2/trader/positions");
    expect(() =>
      addCatalogEndpoint({
        ...created,
        id: undefined,
      }),
    ).toThrow(/already exists/i);

    // Apply standard headless bundle on white-label Beta -> upgrades to hybrid, keeps CRM blocked
    applyHeadlessFrontendBundle("tenant-beta", "Platform Admin");
    const betaAfterBundle = getTenantHeadlessApiProfile("tenant-beta");
    expect(betaAfterBundle.deliveryMode).toBe("hybrid_headless_trader");
    expect(betaAfterBundle.endpointGrants["ep-trader-accounts"]?.access).toBe("production_allowed");
    expect(betaAfterBundle.endpointGrants["ep-crm-provision"]?.access).toBe("blocked");

    // Lock all CRM endpoints on Gamma -> downgrades to hybrid_headless_trader and blocks CRM
    lockAllTenantCrmEndpoints("tenant-gamma", "Security Officer", "Audit lock");
    const gammaLocked = getTenantHeadlessApiProfile("tenant-gamma");
    expect(gammaLocked.deliveryMode).toBe("hybrid_headless_trader");
    expect(gammaLocked.endpointGrants["ep-crm-provision"]?.access).toBe("blocked");
  });

  it("supports selective endpoint approval on access requests", () => {
    const req = submitEndpointAccessRequest({
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital",
      requestedDeliveryMode: "full_headless_with_crm",
      requestedEndpointIds: ["ep-crm-traders", "ep-crm-provision"],
      requestedOrigin: "https://portal.alphacapital.io",
      requestedCidrs: ["185.214.12.0/24"],
      businessJustification: "Read-only CRM sync plus direct account provisioning.",
      acceptedClauseIds: API_TERMS_CLAUSES.map((c) => c.id),
      signatoryName: "Elena Rostova",
      signatoryTitle: "COO",
      submittedBy: "Elena Rostova",
    });

    // Only approve ep-crm-traders, exclude ep-crm-provision
    decideEndpointAccessRequest(req.id, "approved_production", "Operator B", "Read-only first", [
      "ep-crm-traders",
    ]);
    const alpha = getTenantHeadlessApiProfile("tenant-alpha");
    const crmTraders = API_ENDPOINT_CATALOG.find((e) => e.id === "ep-crm-traders")!;
    const crmProvision = API_ENDPOINT_CATALOG.find((e) => e.id === "ep-crm-provision")!;
    expect(resolveEffectiveEndpointAccess(alpha, crmTraders).access).toBe("production_allowed");
    expect(resolveEffectiveEndpointAccess(alpha, crmProvision).access).toBe("blocked");
  });

  it("evaluates zero-trust gateway rules (mTLS, HMAC replay, CIDR, CORS, payout cap, T&C suspension)", () => {
    const gamma = getTenantHeadlessApiProfile("tenant-gamma");
    const crmProvision = API_ENDPOINT_CATALOG.find((e) => e.id === "ep-crm-provision")!;
    const crmPayout = API_ENDPOINT_CATALOG.find((e) => e.id === "ep-crm-payout-approve")!;
    const traderAccounts = API_ENDPOINT_CATALOG.find((e) => e.id === "ep-trader-accounts")!;

    const okCrm = evaluateApiGatewayRequest(gamma, crmProvision, {
      environment: "production",
      sourceIp: "203.0.113.42",
      origin: "",
      hasValidBearerToken: true,
      hasMtlsCert: true,
      hasValidHmacSignature: true,
      hmacTimestampSkewSec: 5,
      hasIdempotencyKey: true,
      hasDualApprovalHeader: false,
      currentRpmLoad: 25,
    });
    expect(okCrm.decision).toBe("ALLOW");
    expect(okCrm.httpStatus).toBe(200);

    const badCrm = evaluateApiGatewayRequest(gamma, crmProvision, {
      environment: "production",
      sourceIp: "1.2.3.4",
      origin: "",
      hasValidBearerToken: true,
      hasMtlsCert: false,
      hasValidHmacSignature: true,
      hmacTimestampSkewSec: 95,
      hasIdempotencyKey: true,
      hasDualApprovalHeader: false,
      currentRpmLoad: 10,
    });
    expect(badCrm.decision).toBe("DENY");
    expect(badCrm.httpStatus).toBe(403);
    expect(badCrm.failedRules.map((r) => r.code)).toEqual(
      expect.arrayContaining([
        "MTLS_CLIENT_CERT_REQUIRED",
        "HMAC_REPLAY_WINDOW_EXCEEDED",
        "IP_NOT_ALLOWLISTED",
      ]),
    );

    const overCap = evaluateApiGatewayRequest(gamma, crmPayout, {
      environment: "sandbox",
      sourceIp: "203.0.113.42",
      origin: "",
      hasValidBearerToken: true,
      hasMtlsCert: true,
      hasValidHmacSignature: true,
      hmacTimestampSkewSec: 2,
      hasIdempotencyKey: true,
      hasDualApprovalHeader: false,
      currentRpmLoad: 5,
      payoutAmountUsd: 50_000,
    });
    expect(overCap.decision).toBe("DENY");
    expect(overCap.failedRules.map((r) => r.code)).toEqual(
      expect.arrayContaining(["DUAL_APPROVAL_TOKEN_REQUIRED", "PAYOUT_API_CEILING_EXCEEDED"]),
    );

    const badOrigin = evaluateApiGatewayRequest(gamma, traderAccounts, {
      environment: "production",
      sourceIp: "203.0.113.42",
      origin: "https://evil-reseller.example.com",
      hasValidBearerToken: true,
      hasMtlsCert: false,
      hasValidHmacSignature: false,
      hmacTimestampSkewSec: 0,
      hasIdempotencyKey: false,
      hasDualApprovalHeader: false,
      currentRpmLoad: 100,
    });
    expect(badOrigin.decision).toBe("DENY");
    expect(badOrigin.failedRules.some((r) => r.code === "CORS_ORIGIN_NOT_PINNED")).toBe(true);
  });

  it("extracts operator reason in Maker-Checker suspension and logs a 451 enforcement event", () => {
    const gamma = getTenantHeadlessApiProfile("tenant-gamma");
    expect(computeSecurityPostureScore(gamma).grade).toBe("A");

    const suspendReq: ApprovalRequest = {
      id: "APR-SUSP-451",
      actionKey: "headless_api.suspend_tos_breach",
      actionLabel: "Suspend for T&C Breach",
      blastRadius: ["Alpha Capital API blocked"],
      initiator: { id: "op-1", name: "Operator A" },
      approver: { id: "op-2", name: "Operator B" },
      createdAt: Date.now() - 10_000,
      expiresAt: Date.now() + 500_000,
      status: "approved",
      decidedAt: Date.now(),
      origin: "production",
      detail: "Headless & CRM API Governance · Alpha Capital · reason: Unauthorized rival sub-reselling",
      payload: { tenantId: "tenant-alpha", reason: "fallback reason" },
    };
    applyHeadlessApiApproval(suspendReq);

    const suspendedAlpha = getTenantHeadlessApiProfile("tenant-alpha");
    expect(suspendedAlpha.terms.status).toBe("suspended_violation");
    expect(suspendedAlpha.terms.violationReason).toBe("Unauthorized rival sub-reselling");

    const events = readHeadlessApiGovernance().enforcementEvents;
    expect(events[0]?.httpStatus).toBe(451);
    expect(events[0]?.ruleCodes).toContain("TOS_SUSPENDED_VIOLATION");
  });
});

describe("HeadlessApiGovernancePage & TenantHeadlessApiWorkspace render checks", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetHeadlessApiGovernanceStore();
    vi.clearAllMocks();
    mockUsePlatform.mockReturnValue({
      user: {
        id: "u-super",
        name: "Platform Root",
        email: "root@platform.local",
        role: "super-admin",
        roles: ["super-admin"],
        permissions: ["*"],
      },
      navigate: mockNavigate,
      isImpersonating: false,
      operator: { id: "u-super", name: "Platform Root" },
    });
  });

  afterEach(cleanup);

  it("renders the governance console and switches across Catalog, Terms, Security & Telemetry, and Simulator tabs", async () => {
    const user = userEvent.setup();
    render(<HeadlessApiGovernancePage />);
    expect(screen.getByText(/Headless Frontend & CRM API Governance/i)).toBeTruthy();
    expect(screen.getAllByText(/Alpha Capital/i).length).toBeGreaterThan(0);

    // Master Endpoint Catalog tab
    await user.click(screen.getByRole("tab", { name: /Master Endpoint Catalog/i }));
    expect(screen.getByRole("button", { name: /Register Endpoint/i })).toBeTruthy();

    // Terms & Access Requests tab
    await user.click(screen.getByRole("tab", { name: /Terms & Access Requests/i }));
    expect(screen.getByText(/Per-Tenant Legal & T&C Compliance Registry/i)).toBeTruthy();

    // Security Rules & Enforcement Telemetry tab
    await user.click(screen.getByRole("tab", { name: /Security Rules & Perimeter/i }));
    expect(screen.getByText(/Gateway Enforcement & Violation Telemetry/i)).toBeTruthy();
    expect(screen.getByText(/Anti-Resell Tenant Watermark Header/i)).toBeTruthy();

    // Simulator tab with quick presets & curl preview
    await user.click(screen.getByRole("tab", { name: /Live Policy Simulator/i }));
    expect(screen.getByText(/Quick Scenarios:/i)).toBeTruthy();
    expect(screen.getByText(/Wire-Contract Request Preview/i)).toBeTruthy();
  });

  it("renders TenantHeadlessApiWorkspace cleanly inside Tenant Detail", () => {
    render(
      <TenantHeadlessApiWorkspace
        tenantId="tenant-alpha"
        tenantName="Alpha Capital"
        compact
      />,
    );
    expect(screen.getByText(/Headless Delivery Mode & CRM Unlock Readiness/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Enable Headless/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Lock CRM/i })).toBeTruthy();
  });
});
