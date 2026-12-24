import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ApprovalRequest } from "@/lib/platform/console-store";
import type { TenantContext } from "@/lib/platform/types";

const mockTenants: TenantContext[] = [];
const mockUpdateTenant = vi.fn((id: string, patch: Partial<TenantContext>) => {
  const idx = mockTenants.findIndex((t) => t.id === id);
  if (idx >= 0) {
    mockTenants[idx] = { ...mockTenants[idx], ...patch };
  }
});
const mockRecordAudit = vi.fn();

vi.mock("@/lib/platform/tenant-store", () => ({
  readTenants: () => mockTenants,
  updateTenant: (id: string, patch: Partial<TenantContext>) => mockUpdateTenant(id, patch),
}));

vi.mock("@/lib/platform/console-store", () => ({
  recordAudit: (entry: unknown) => mockRecordAudit(entry),
}));

import { applyTenantApproval } from "@/lib/platform/tenant-approvals";

function makeTenant(id: string, name: string, status: TenantContext["status"] = "active"): TenantContext {
  return {
    id,
    slug: id,
    name,
    application: "prop-admin",
    branding: {
      name,
      initials: name.slice(0, 2).toUpperCase(),
      primaryColor: "#4a7c59",
      accentColor: "#705c30",
      surfaceColor: "#f5efe6",
      radius: "0.5rem",
    },
    locale: "en-US",
    timezone: "UTC",
    currency: "USD",
    domain: `${id}.pfaas.io`,
    subdomain: id,
    enabledModules: ["trading"],
    enabledFeatures: [],
    moduleRollout: {},
    terminology: {},
    plan: "growth",
    status,
    createdAt: "2026-01-01T00:00:00.000Z",
    statusHistory: [],
  };
}

function makeRequest(overrides: Partial<ApprovalRequest> = {}): ApprovalRequest {
  return {
    id: "apr-bulk-1",
    actionKey: "tenant.bulk_suspend",
    actionLabel: "Bulk suspend tenants",
    status: "approved",
    initiator: { id: "u-1", name: "Alex Morgan" },
    approver: { id: "u-2", name: "Dana Whitfield" },
    createdAt: "2026-04-01T00:00:00.000Z",
    expiresAt: "2026-04-01T00:10:00.000Z",
    ...overrides,
  } as ApprovalRequest;
}

describe("applyTenantApproval — tenant.bulk_suspend", () => {
  beforeEach(() => {
    mockTenants.length = 0;
    mockTenants.push(
      makeTenant("t-1", "Alpha Capital", "active"),
      makeTenant("t-2", "Beta Funding", "suspended"),
      makeTenant("t-3", "Gamma Futures", "terminated"),
      makeTenant("t-4", "Delta Markets", "active"),
    );
    mockUpdateTenant.mockClear();
    mockRecordAudit.mockClear();
  });

  test("suspends only eligible active tenants and records audit entries", () => {
    const outcome = applyTenantApproval(
      makeRequest({
        payload: {
          tenantIds: ["t-1", "t-2", "t-3", "t-4", "t-missing"],
          reason: "Emergency fleet compliance sweep",
        },
      }),
    );

    expect(outcome).toEqual({
      title: "Suspended 2 tenants",
      description: "Bulk suspend tenants — executed after two-operator approval.",
    });
    expect(mockUpdateTenant).toHaveBeenCalledTimes(2);
    expect(mockRecordAudit).toHaveBeenCalledTimes(2);
    expect(mockTenants.find((t) => t.id === "t-1")?.status).toBe("suspended");
    expect(mockTenants.find((t) => t.id === "t-4")?.status).toBe("suspended");
    expect(mockTenants.find((t) => t.id === "t-1")?.suspensionReason).toBe(
      "Emergency fleet compliance sweep",
    );
    expect(mockTenants.find((t) => t.id === "t-3")?.status).toBe("terminated");
  });

  test("returns void when no valid tenantIds are provided or all targets are ineligible", () => {
    expect(applyTenantApproval(makeRequest({ payload: { tenantIds: [] } }))).toBeUndefined();
    expect(
      applyTenantApproval(makeRequest({ payload: { tenantIds: ["t-2", "t-3", "unknown"] } })),
    ).toBeUndefined();
    expect(mockUpdateTenant).not.toHaveBeenCalled();
    expect(mockRecordAudit).not.toHaveBeenCalled();
  });
});
