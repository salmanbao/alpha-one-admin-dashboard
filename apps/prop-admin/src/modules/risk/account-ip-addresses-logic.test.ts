import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { IpRecord } from "@/lib/ip-records";
import type { Trader, TradingAccount } from "@/lib/platform/mock-data";
import {
  DEFAULT_IP_SURVEILLANCE_POLICY,
  buildAccountIpReport,
  buildAccountIpsCsvRows,
  filterAndSortAccountIps,
  isValidIpAddress,
  validateIpActionNote,
  validateIpPolicy,
  validateManualIpInput,
} from "./account-ip-addresses-logic";

const TRADERS: Trader[] = [
  {
    id: "tr-1",
    tenantId: "t1",
    name: "Alice Mercer",
    email: "alice@example.com",
    country: "GB",
    status: "active",
    joinedAt: "2026-01-01T00:00:00.000Z",
    challengePhase: "funded",
    accountBalance: 100000,
    equity: 102000,
    totalPnl: 2000,
    winRate: 60,
    trades: 25,
  },
  {
    id: "tr-2",
    tenantId: "t1",
    name: "Bob Carter",
    email: "bob@example.com",
    country: "US",
    status: "active",
    joinedAt: "2026-01-02T00:00:00.000Z",
    challengePhase: "phase-1",
    accountBalance: 50000,
    equity: 50500,
    totalPnl: 500,
    winRate: 52,
    trades: 14,
  },
  {
    id: "tr-3",
    tenantId: "t1",
    name: "Clara Diaz",
    email: "clara@example.com",
    country: "DE",
    status: "active",
    joinedAt: "2026-01-03T00:00:00.000Z",
    challengePhase: "funded",
    accountBalance: 100000,
    equity: 103000,
    totalPnl: 3000,
    winRate: 63,
    trades: 30,
  },
];

const ACCOUNTS: TradingAccount[] = [
  {
    id: "acc-1",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Alice Mercer",
    login: "MT5-101",
    platform: "MT5",
    type: "funded",
    phase: "funded",
    balance: 100000,
    equity: 102000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "acc-1b",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Alice Mercer",
    login: "MT5-102",
    platform: "MT5",
    type: "challenge",
    phase: "phase-2",
    balance: 50000,
    equity: 51000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-01-05T00:00:00.000Z",
  },
  {
    id: "acc-2",
    tenantId: "t1",
    traderId: "tr-2",
    traderName: "Bob Carter",
    login: "MT5-201",
    platform: "MT5",
    type: "challenge",
    phase: "phase-1",
    balance: 50000,
    equity: 50500,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-01-02T00:00:00.000Z",
  },
  {
    id: "acc-3",
    tenantId: "t1",
    traderId: "tr-3",
    traderName: "Clara Diaz",
    login: "DX-301",
    platform: "DXTrade",
    type: "funded",
    phase: "funded",
    balance: 100000,
    equity: 103000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-01-03T00:00:00.000Z",
  },
];

const BASE_RECORDS: IpRecord[] = [
  {
    id: "ip-1",
    tenantId: "t1",
    accountId: "acc-1",
    accountLogin: "MT5-101",
    traderId: "tr-1",
    traderName: "Alice Mercer",
    status: "active",
    phase: "funded",
    challenge: "2 step",
    ipAddress: "203.0.113.42",
    city: "London",
    country: "United Kingdom",
    isProxy: "no",
    isHosting: "yes",
    isMobile: "no",
    createdAt: "2026-05-01T10:00:00.000Z",
    latitude: 51.5,
    longitude: -0.12,
  },
  {
    id: "ip-2",
    tenantId: "t1",
    accountId: "acc-2",
    accountLogin: "MT5-201",
    traderId: "tr-2",
    traderName: "Bob Carter",
    status: "active",
    phase: "phase-1",
    challenge: "2 step",
    ipAddress: "203.0.113.42",
    city: "London",
    country: "United Kingdom",
    isProxy: "yes",
    isHosting: "yes",
    isMobile: "no",
    createdAt: "2026-05-02T10:00:00.000Z",
    latitude: 51.5,
    longitude: -0.12,
  },
  {
    id: "ip-3",
    tenantId: "t1",
    accountId: "acc-3",
    accountLogin: "DX-301",
    traderId: "tr-3",
    traderName: "Clara Diaz",
    status: "active",
    phase: "funded",
    challenge: "1 step",
    ipAddress: "198.51.100.77",
    city: "Frankfurt",
    country: "Germany",
    isProxy: "no",
    isHosting: "yes",
    isMobile: "no",
    createdAt: "2026-05-03T10:00:00.000Z",
    latitude: 50.11,
    longitude: 8.68,
  },
];

describe("account-ip-addresses-logic", () => {
  it("validates strict IPv4 and IPv6 addresses", () => {
    assert.equal(isValidIpAddress("203.0.113.42"), true);
    assert.equal(isValidIpAddress("10.0.0.1"), true);
    assert.equal(isValidIpAddress("2001:db8::1"), true);
    assert.equal(isValidIpAddress("999.0.0.1"), false);
    assert.equal(isValidIpAddress("203.0.113"), false);
    assert.equal(isValidIpAddress("not-an-ip"), false);
  });

  it("clusters cross-trader shared IPs, detects KYC geo-mismatch, allowlists VPS, and syncs blacklist", () => {
    const report = buildAccountIpReport({
      baseRecords: BASE_RECORDS,
      manualRecords: [
        {
          id: "ip-manual-1",
          tenantId: "t1",
          accountId: "acc-1b",
          ipAddress: "192.0.2.99",
          city: "London",
          country: "GB",
          latitude: 51.5,
          longitude: -0.12,
          isProxy: "no",
          isHosting: "no",
          isMobile: "no",
          note: "Verified home fiber",
          createdAt: "2026-05-04T10:00:00.000Z",
          addedBy: "Risk Lead",
        },
      ],
      accounts: ACCOUNTS,
      traders: TRADERS,
      blacklistedIps: new Set(["203.0.113.42"]),
      overridesByIp: {
        "198.51.100.77": {
          posture: "allowlisted_vps",
          note: "Verified dedicated AWS Frankfurt VPS receipt",
          actor: "Risk Ops",
        },
      },
      policy: DEFAULT_IP_SURVEILLANCE_POLICY,
    });

    assert.equal(report.totalRecords, 4);
    assert.equal(report.crossTraderSharedIpsCount, 1);
    assert.equal(report.blacklistedCount, 1);
    assert.equal(report.allowlistedCount, 1);
    assert.equal(report.geoMismatchCount, 1); // Bob Carter (KYC US) logged in from United Kingdom

    const bob = report.records.find((r) => r.id === "ip-2");
    assert.ok(bob);
    assert.equal(bob.sharedDistinctTradersCount, 2);
    assert.equal(bob.isGeoMismatch, true);
    assert.equal(bob.isBlacklistedInKyc, true);
    assert.equal(bob.posture, "blacklisted");
    assert.equal(bob.riskTier, "critical");

    const clara = report.records.find((r) => r.id === "ip-3");
    assert.ok(clara);
    assert.equal(clara.posture, "allowlisted_vps");
    assert.ok(clara.riskScore <= 15);
    assert.equal(clara.riskTier, "low");

    const manual = report.records.find((r) => r.id === "ip-manual-1");
    assert.ok(manual);
    assert.equal(manual.isManual, true);
    assert.equal(manual.country, "United Kingdom");
    assert.equal(manual.isGeoMismatch, false);
  });

  it("filters and sorts records cleanly", () => {
    const report = buildAccountIpReport({
      baseRecords: BASE_RECORDS,
      manualRecords: [],
      accounts: ACCOUNTS,
      traders: TRADERS,
      blacklistedIps: new Set(),
      overridesByIp: {},
      policy: DEFAULT_IP_SURVEILLANCE_POLICY,
    });

    const crossTraderOnly = filterAndSortAccountIps(report.records, {
      search: "",
      country: "all",
      networkClass: "all",
      overlap: "cross_trader",
      geoMismatchOnly: true,
      posture: "all",
      riskTier: "all",
      sortKey: "risk_desc",
    });
    assert.equal(crossTraderOnly.length, 1);
    assert.equal(crossTraderOnly[0].accountLogin, "MT5-201");

    const csv = buildAccountIpsCsvRows(crossTraderOnly);
    assert.equal(csv.length, 1);
    assert.equal(csv[0].GeoMismatch, "YES");
    assert.equal(csv[0].SharedDistinctTraders, 2);
  });

  it("validates manual IP entries, posture notes, and policy bounds", () => {
    assert.ok(
      validateManualIpInput({
        accountId: "acc-1",
        ipAddress: "999.1.1.1",
        city: "London",
        country: "GB",
      }) !== null,
    );
    assert.equal(
      validateManualIpInput({
        accountId: "acc-1",
        ipAddress: "203.0.113.55",
        city: "London",
        country: "GB",
        latitude: "51.5",
        longitude: "-0.12",
      }),
      null,
    );
    assert.ok(validateIpActionNote("short") !== null);
    assert.equal(validateIpActionNote("Verified dedicated VPS invoice"), null);
    assert.equal(validateIpPolicy(DEFAULT_IP_SURVEILLANCE_POLICY), null);
    assert.ok(
      validateIpPolicy({
        ...DEFAULT_IP_SURVEILLANCE_POLICY,
        highScoreThreshold: 75,
        criticalScoreThreshold: 70,
      }) !== null,
    );
  });
});
