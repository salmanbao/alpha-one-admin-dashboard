import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import {
  API_ENDPOINT_CATALOG,
  API_TERMS_CLAUSES,
  computeSecurityPostureScore,
  evaluateApiGatewayRequest,
  getTenantHeadlessApiProfile,
  ipMatchesCidr,
  isValidCorsOrigin,
  isValidIpv4Cidr,
  resetHeadlessApiGovernanceStore,
  resolveEffectiveEndpointAccess,
  submitEndpointAccessRequest,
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

describe("Headless & CRM API Governance pure engine", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetHeadlessApiGovernanceStore();
  });

  it("validates IPv4 CIDRs, IP matching, and strict non-wildcard HTTPS CORS origins", () => {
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
  });

  it("enforces default-deny on provider-hosted CRM endpoints unless Full Headless + CRM Addendum + explicit grant", () => {
    const alpha = getTenantHeadlessApiProfile("tenant-alpha"); // hybrid_headless_trader
    const beta = getTenantHeadlessApiProfile("tenant-beta"); // white_label_hosted
    const gamma = getTenantHeadlessApiProfile("tenant-gamma"); // full_headless_with_crm

    const traderAccounts = API_ENDPOINT_CATALOG.find((e) => e.id === "ep-trader-accounts")!;
    const crmProvision = API_ENDPOINT_CATALOG.find((e) => e.id === "ep-crm-provision")!;
    const crmBreachOverride = API_ENDPOINT_CATALOG.find((e) => e.id === "ep-crm-breach-override")!;

    // White-label blocks both Trader Frontend & CRM APIs
    expect(resolveEffectiveEndpointAccess(beta, traderAccounts).access).toBe("blocked");
    expect(resolveEffectiveEndpointAccess(beta, crmProvision).access).toBe("blocked");

    // Hybrid Headless allows Trader Frontend, blocks CRM Back-Office
    expect(resolveEffectiveEndpointAccess(alpha, traderAccounts).access).toBe("production_allowed");
    expect(resolveEffectiveEndpointAccess(alpha, crmProvision).access).toBe("blocked");

    // Full Headless + CRM unlocks explicitly granted CRM endpoints while keeping ungranted CRM endpoints blocked
    expect(resolveEffectiveEndpointAccess(gamma, crmProvision).access).toBe("production_allowed");
    expect(resolveEffectiveEndpointAccess(gamma, crmBreachOverride).access).toBe("blocked");
  });

  it("evaluates zero-trust gateway rules (mTLS, HMAC replay, CIDR, CORS, payout cap, T&C suspension)", () => {
    const gamma = getTenantHeadlessApiProfile("tenant-gamma");
    const crmProvision = API_ENDPOINT_CATALOG.find((e) => e.id === "ep-crm-provision")!;
    const crmPayout = API_ENDPOINT_CATALOG.find((e) => e.id === "ep-crm-payout-approve")!;
    const traderAccounts = API_ENDPOINT_CATALOG.find((e) => e.id === "ep-trader-accounts")!;

    // Valid CRM Provision call on Gamma -> ALLOW (200)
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

    // Missing mTLS + bad IP + replay skew -> DENY (403) with specific rule codes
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

    // Payout cap exceeded + missing dual-approval header in sandbox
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

    // Unpinned CORS origin on Trader Frontend API -> DENY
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

  it("scores security posture accurately and executes Maker-Checker CRM unlock & T&C suspension", () => {
    const gamma = getTenantHeadlessApiProfile("tenant-gamma");
    expect(computeSecurityPostureScore(gamma).grade).toBe("A");

    // Prop firm submits a CRM request
    const submitted = submitEndpointAccessRequest({
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital",
      requestedDeliveryMode: "full_headless_with_crm",
      requestedEndpointIds: ["ep-crm-provision"],
      requestedOrigin: "https://portal.alphacapital.io",
      requestedCidrs: ["185.214.12.0/24"],
      businessJustification: "Direct automated challenge provisioning from proprietary backend.",
      acceptedClauseIds: API_TERMS_CLAUSES.map((c) => c.id),
      signatoryName: "Elena Rostova",
      signatoryTitle: "COO",
      submittedBy: "Elena Rostova",
    });
    expect(submitted.status).toBe("pending");

    // Two-operator Maker-Checker approves the CRM request
    const approveReq: ApprovalRequest = {
      id: "APR-CRM-1",
      actionKey: "headless_api.approve_crm_request",
      actionLabel: "Approve CRM API Request",
      blastRadius: ["Alpha Capital upgraded to Full Headless + CRM API"],
      initiator: { id: "op-1", name: "Operator A" },
      approver: { id: "op-2", name: "Operator B" },
      createdAt: Date.now() - 10_000,
      expiresAt: Date.now() + 500_000,
      status: "approved",
      decidedAt: Date.now(),
      origin: "production",
      payload: { requestId: submitted.id, decision: "approved_production" },
    };
    const outcome = applyHeadlessApiApproval(approveReq);
    expect(outcome?.title).toBe("CRM API Access Request Approved");

    const updatedAlpha = getTenantHeadlessApiProfile("tenant-alpha");
    expect(updatedAlpha.deliveryMode).toBe("full_headless_with_crm");
    expect(updatedAlpha.terms.crmAddendumSigned).toBe(true);
    const crmProvision = API_ENDPOINT_CATALOG.find((e) => e.id === "ep-crm-provision")!;
    expect(resolveEffectiveEndpointAccess(updatedAlpha, crmProvision).access).toBe(
      "production_allowed",
    );

    // Two-operator suspension for T&C breach immediately locks all APIs with HTTP 451
    const suspendReq: ApprovalRequest = {
      ...approveReq,
      id: "APR-SUSP-1",
      actionKey: "headless_api.suspend_tos_breach",
      actionLabel: "Suspend for T&C Breach",
      payload: { tenantId: "tenant-alpha", reason: "Unauthorized sub-reselling detected" },
    };
    applyHeadlessApiApproval(suspendReq);
    const suspendedAlpha = getTenantHeadlessApiProfile("tenant-alpha");
    const evalAfterSuspend = evaluateApiGatewayRequest(suspendedAlpha, crmProvision, {
      environment: "production",
      sourceIp: "185.214.12.10",
      origin: "",
      hasValidBearerToken: true,
      hasMtlsCert: true,
      hasValidHmacSignature: true,
      hmacTimestampSkewSec: 2,
      hasIdempotencyKey: true,
      hasDualApprovalHeader: false,
      currentRpmLoad: 5,
    });
    expect(evalAfterSuspend.decision).toBe("DENY");
    expect(evalAfterSuspend.httpStatus).toBe(451);
  });
});

describe("HeadlessApiGovernancePage render check", () => {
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
        permissions: ["*"],
      },
      navigate: mockNavigate,
      isImpersonating: false,
      operator: { id: "u-super", name: "Platform Root" },
    });
  });

  afterEach(cleanup);

  it("renders the Headless Frontend & CRM API Governance console cleanly", () => {
    render(<HeadlessApiGovernancePage />);
    expect(screen.getByText(/Headless Frontend & CRM API Governance/i)).toBeTruthy();
    expect(screen.getAllByText(/Alpha Capital/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Gamma Futures/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Live Policy Simulator/i)).toBeTruthy();
  });
});
