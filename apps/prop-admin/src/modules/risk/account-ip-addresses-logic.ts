/**
 * Pure SSR-safe domain logic for the Account IP Addresses forensics desk
 * (`?view=account-ip-addresses`).
 *
 * Enriches base IP records (`src/lib/ip-records.ts`) and persisted manual IP
 * entries with cross-trader vs. same-trader shared-IP linkage clustering,
 * KYC-country vs. login-IP geo-mismatch detection, ASN/ISP classification,
 * dedicated VPS allowlisting, live KYC blacklist posture sync, and risk
 * scoring without mutating the shared `ip-records.ts` fixture generator.
 */

import type { IpRecord, TriState } from "@/lib/ip-records";
import type { Trader, TradingAccount } from "@/lib/platform/mock-data";

export type IpNetworkClass =
  | "residential"
  | "mobile"
  | "vps_hosting"
  | "vpn_proxy";

export type IpPosture =
  | "normal"
  | "allowlisted_vps"
  | "flagged_review"
  | "blacklisted";

export type IpRiskTier = "critical" | "high" | "medium" | "low";

export type IpOverlapFilter = "all" | "cross_trader" | "same_trader" | "unique";

export type IpSortKey = "risk_desc" | "shared_desc" | "recent" | "ip_asc";

export interface IpSurveillancePolicy {
  flagGeoMismatch: boolean;
  flagDatacenterHosting: boolean;
  allowSameTraderMultiAccount: boolean;
  criticalScoreThreshold: number;
  highScoreThreshold: number;
}

export const DEFAULT_IP_SURVEILLANCE_POLICY: IpSurveillancePolicy = {
  flagGeoMismatch: true,
  flagDatacenterHosting: true,
  allowSameTraderMultiAccount: true,
  criticalScoreThreshold: 70,
  highScoreThreshold: 45,
};

export interface ManualIpRecordInput {
  id: string;
  tenantId: string;
  accountId: string;
  ipAddress: string;
  city: string;
  country: string;
  latitude: number;
  longitude: number;
  isProxy: TriState;
  isHosting: TriState;
  isMobile: TriState;
  note: string;
  createdAt: string;
  addedBy: string;
}

export interface IpAddressOverride {
  posture?: IpPosture;
  note?: string;
  actor?: string;
  updatedAt?: string;
  escalatedCaseId?: string;
}

export interface LinkedIpAccount {
  accountId: string;
  accountLogin: string;
  traderId: string;
  traderName: string;
  phase: string;
}

export interface AccountIpEnrichedRecord extends IpRecord {
  asn: string;
  ispOrg: string;
  networkClass: IpNetworkClass;
  sharedAccountsCount: number;
  sharedDistinctTradersCount: number;
  linkedAccounts: LinkedIpAccount[];
  kycCountryCode: string;
  kycCountryName: string;
  isGeoMismatch: boolean;
  isBlacklistedInKyc: boolean;
  posture: IpPosture;
  riskScore: number;
  riskTier: IpRiskTier;
  signals: string[];
  isManual: boolean;
  postureNote: string | null;
  postureActor: string | null;
  postureUpdatedAt: string | null;
  escalatedCaseId: string | null;
}

export interface AccountIpReport {
  records: AccountIpEnrichedRecord[];
  totalRecords: number;
  uniqueAccountsCount: number;
  uniqueIpsCount: number;
  crossTraderSharedIpsCount: number;
  geoMismatchCount: number;
  proxyOrHostingCount: number;
  blacklistedCount: number;
  allowlistedCount: number;
  highOrCriticalCount: number;
}

export interface BuildAccountIpReportInput {
  baseRecords: IpRecord[];
  manualRecords: ManualIpRecordInput[];
  accounts: TradingAccount[];
  traders: Trader[];
  blacklistedIps: Set<string>;
  overridesByIp: Record<string, IpAddressOverride>;
  policy: IpSurveillancePolicy;
}

export interface AccountIpFilterInput {
  search: string;
  country: string;
  networkClass: "all" | IpNetworkClass;
  overlap: IpOverlapFilter;
  geoMismatchOnly: boolean;
  posture: "all" | IpPosture;
  riskTier: "all" | IpRiskTier;
  sortKey: IpSortKey;
}

const COUNTRY_CODE_TO_NAME: Record<string, string> = {
  US: "United States",
  GB: "United Kingdom",
  UK: "United Kingdom",
  AE: "United Arab Emirates",
  SG: "Singapore",
  DE: "Germany",
  FR: "France",
  BR: "Brazil",
  IN: "India",
  ZA: "South Africa",
  CA: "Canada",
  AU: "Australia",
  JP: "Japan",
  PK: "Pakistan",
  NG: "Nigeria",
  ES: "Spain",
  IT: "Italy",
  NL: "Netherlands",
  PL: "Poland",
  SE: "Sweden",
  CH: "Switzerland",
  MX: "Mexico",
  ID: "Indonesia",
  VN: "Vietnam",
  PH: "Philippines",
  TH: "Thailand",
  MY: "Malaysia",
  SA: "Saudi Arabia",
  TR: "Turkey",
  EG: "Egypt",
  KE: "Kenya",
  NZ: "New Zealand",
  HK: "Hong Kong",
  KR: "South Korea",
  TW: "Taiwan",
  UA: "Ukraine",
  RO: "Romania",
  CZ: "Czechia",
  PT: "Portugal",
  IE: "Ireland",
  AT: "Austria",
  BE: "Belgium",
  DK: "Denmark",
  NO: "Norway",
  FI: "Finland",
  GR: "Greece",
  IL: "Israel",
  AR: "Argentina",
  CO: "Colombia",
  CL: "Chile",
  BD: "Bangladesh",
};

const VPN_ASNS = [
  { asn: "AS39351", org: "31173 Services / Mullvad VPN" },
  { asn: "AS9009", org: "M247 Europe SRL" },
  { asn: "AS212238", org: "Datacamp Limited / Proton" },
  { asn: "AS60068", org: "Datacamp / CDN77 VPN" },
];

const HOSTING_ASNS = [
  { asn: "AS14061", org: "DigitalOcean, LLC" },
  { asn: "AS16509", org: "Amazon AWS EC2" },
  { asn: "AS24940", org: "Hetzner Online GmbH" },
  { asn: "AS20473", org: "Vultr / Choopa LLC" },
];

const MOBILE_ASNS = [
  { asn: "AS21928", org: "T-Mobile USA Inc." },
  { asn: "AS5089", org: "Virgin Media Mobile" },
  { asn: "AS13335", org: "Vodafone Cellular LTE" },
];

const RESIDENTIAL_ASNS = [
  { asn: "AS7922", org: "Comcast Cable Communications" },
  { asn: "AS2856", org: "British Telecommunications PLC" },
  { asn: "AS3320", org: "Deutsche Telekom AG" },
  { asn: "AS3215", org: "Orange S.A. Broadband" },
];

function hashStr(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function networkClassLabel(c: IpNetworkClass): string {
  switch (c) {
    case "vpn_proxy":
      return "VPN / Proxy";
    case "vps_hosting":
      return "VPS / Hosting";
    case "mobile":
      return "Mobile";
    case "residential":
    default:
      return "Residential";
  }
}

export function postureLabel(p: IpPosture): string {
  switch (p) {
    case "blacklisted":
      return "Blacklisted";
    case "flagged_review":
      return "Flagged Review";
    case "allowlisted_vps":
      return "Allowlisted VPS";
    case "normal":
    default:
      return "Normal";
  }
}

export function isValidIpAddress(raw: string): boolean {
  const ip = raw.trim();
  if (!ip) return false;

  // Strict IPv4 validation: 4 numeric octets 0..255 with no leading spaces.
  if (ip.includes(".")) {
    const parts = ip.split(".");
    if (parts.length !== 4) return false;
    return parts.every((part) => {
      if (!/^\d{1,3}$/.test(part)) return false;
      const n = Number(part);
      return n >= 0 && n <= 255;
    });
  }

  // Simplified IPv6 validation: hex groups separated by ':'
  if (ip.includes(":")) {
    if (!/^[0-9a-fA-F:]+$/.test(ip)) return false;
    const doubleColonCount = (ip.match(/::/g) ?? []).length;
    if (doubleColonCount > 1) return false;
    const groups = ip.split(":").filter((g) => g.length > 0);
    if (groups.some((g) => g.length > 4)) return false;
    if (doubleColonCount === 0) return groups.length === 8;
    return groups.length < 8;
  }

  return false;
}

export function validateManualIpInput(input: {
  accountId: string;
  ipAddress: string;
  city: string;
  country: string;
  latitude?: string;
  longitude?: string;
}): string | null {
  if (!input.accountId.trim()) return "Please select an account.";
  if (!isValidIpAddress(input.ipAddress)) {
    return "Enter a valid IPv4 or IPv6 address (e.g. 203.0.113.42).";
  }
  if (!input.city.trim()) return "Enter a city for geo-location context.";
  if (!input.country.trim()) return "Enter a country name or ISO code.";
  if (input.latitude && input.latitude.trim() !== "") {
    const lat = Number(input.latitude);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      return "Latitude must be between -90 and 90.";
    }
  }
  if (input.longitude && input.longitude.trim() !== "") {
    const lng = Number(input.longitude);
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      return "Longitude must be between -180 and 180.";
    }
  }
  return null;
}

export function validateIpActionNote(note: string): string | null {
  if (note.trim().length < 8) {
    return "Please provide an audit rationale of at least 8 characters.";
  }
  return null;
}

export function validateIpPolicy(policy: IpSurveillancePolicy): string | null {
  if (
    !Number.isInteger(policy.highScoreThreshold) ||
    policy.highScoreThreshold < 20 ||
    policy.highScoreThreshold > 80
  ) {
    return "High risk threshold must be an integer between 20 and 80.";
  }
  if (
    !Number.isInteger(policy.criticalScoreThreshold) ||
    policy.criticalScoreThreshold <= policy.highScoreThreshold ||
    policy.criticalScoreThreshold > 99
  ) {
    return "Critical risk threshold must exceed High threshold (max 99).";
  }
  return null;
}

function resolveCountryName(codeOrName: string): string {
  const clean = codeOrName.trim();
  if (!clean) return "Unknown";
  const upper = clean.toUpperCase();
  return COUNTRY_CODE_TO_NAME[upper] ?? clean;
}

function normalizeCountryForCompare(codeOrName: string): string {
  return resolveCountryName(codeOrName).trim().toLowerCase();
}

function classifyNetwork(r: IpRecord): IpNetworkClass {
  if (r.isProxy === "yes") return "vpn_proxy";
  if (r.isHosting === "yes") return "vps_hosting";
  if (r.isMobile === "yes") return "mobile";
  return "residential";
}

function deriveAsnMeta(
  ip: string,
  networkClass: IpNetworkClass,
): { asn: string; ispOrg: string } {
  const h = hashStr(ip);
  if (networkClass === "vpn_proxy") {
    const pick = VPN_ASNS[h % VPN_ASNS.length];
    return { asn: pick.asn, ispOrg: pick.org };
  }
  if (networkClass === "vps_hosting") {
    const pick = HOSTING_ASNS[h % HOSTING_ASNS.length];
    return { asn: pick.asn, ispOrg: pick.org };
  }
  if (networkClass === "mobile") {
    const pick = MOBILE_ASNS[h % MOBILE_ASNS.length];
    return { asn: pick.asn, ispOrg: pick.org };
  }
  const pick = RESIDENTIAL_ASNS[h % RESIDENTIAL_ASNS.length];
  return { asn: pick.asn, ispOrg: pick.org };
}

export function buildAccountIpReport(
  input: BuildAccountIpReportInput,
): AccountIpReport {
  const {
    baseRecords,
    manualRecords,
    accounts,
    traders,
    blacklistedIps,
    overridesByIp,
    policy,
  } = input;

  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const traderById = new Map(traders.map((t) => [t.id, t]));

  const normalizedBlacklisted = new Set(
    Array.from(blacklistedIps).map((ip) => ip.trim().toLowerCase()),
  );

  // Hydrate manual records into IpRecord shape.
  const hydratedManual: { record: IpRecord; isManual: boolean }[] =
    manualRecords.map((m) => {
      const acct = accountById.get(m.accountId);
      const trader = acct ? traderById.get(acct.traderId) : undefined;
      return {
        isManual: true,
        record: {
          id: m.id,
          tenantId: m.tenantId,
          accountId: m.accountId,
          accountLogin: acct?.login ?? m.accountId,
          traderId: acct?.traderId ?? trader?.id ?? m.accountId,
          traderName: acct?.traderName ?? trader?.name ?? "Unknown Trader",
          status: acct?.status ?? "active",
          phase: acct?.phase ?? "phase-1",
          challenge: acct ? `${acct.platform} · ${acct.phase}` : "Manual Entry",
          ipAddress: m.ipAddress.trim(),
          city: m.city.trim(),
          country: resolveCountryName(m.country),
          isProxy: m.isProxy,
          isHosting: m.isHosting,
          isMobile: m.isMobile,
          createdAt: m.createdAt,
          latitude: m.latitude,
          longitude: m.longitude,
        },
      };
    });

  const combined: { record: IpRecord; isManual: boolean }[] = [
    ...hydratedManual,
    ...baseRecords.map((r) => ({ record: r, isManual: false })),
  ];

  // Index accounts by IP address for linkage clustering.
  const accountsByIp = new Map<string, Map<string, LinkedIpAccount>>();
  for (const { record } of combined) {
    const key = record.ipAddress.trim().toLowerCase();
    let bucket = accountsByIp.get(key);
    if (!bucket) {
      bucket = new Map();
      accountsByIp.set(key, bucket);
    }
    if (!bucket.has(record.accountId)) {
      bucket.set(record.accountId, {
        accountId: record.accountId,
        accountLogin: record.accountLogin,
        traderId: record.traderId,
        traderName: record.traderName,
        phase: record.phase,
      });
    }
  }

  const enriched: AccountIpEnrichedRecord[] = combined.map(
    ({ record, isManual }) => {
      const ipKey = record.ipAddress.trim().toLowerCase();
      const linkedList = Array.from(accountsByIp.get(ipKey)?.values() ?? []);
      const distinctTraders = new Set(linkedList.map((l) => l.traderId));
      const sharedAccountsCount = linkedList.length;
      const sharedDistinctTradersCount = distinctTraders.size;

      const trader = traderById.get(record.traderId);
      const kycCountryCode = (trader?.country ?? "US").toUpperCase();
      const kycCountryName = resolveCountryName(kycCountryCode);
      const isGeoMismatch =
        normalizeCountryForCompare(record.country) !==
        normalizeCountryForCompare(kycCountryName);

      const networkClass = classifyNetwork(record);
      const { asn, ispOrg } = deriveAsnMeta(record.ipAddress, networkClass);

      const isBlacklistedInKyc = normalizedBlacklisted.has(ipKey);
      const override =
        overridesByIp[record.ipAddress.trim()] ?? overridesByIp[ipKey];
      const posture: IpPosture = isBlacklistedInKyc
        ? "blacklisted"
        : override?.posture ?? "normal";

      const signals: string[] = [];
      let rawScore = 0;

      if (sharedDistinctTradersCount >= 2) {
        rawScore += 45;
        signals.push(
          `Shared across ${sharedDistinctTradersCount} distinct traders (${sharedAccountsCount} accounts)`,
        );
      } else if (
        sharedAccountsCount >= 2 &&
        !policy.allowSameTraderMultiAccount
      ) {
        rawScore += 12;
        signals.push(`Same trader multi-account IP (${sharedAccountsCount} accts)`);
      }

      if (record.isProxy === "yes") {
        rawScore += 30;
        signals.push("Known VPN / anonymizing proxy");
      }
      if (record.isHosting === "yes" && policy.flagDatacenterHosting) {
        rawScore += 22;
        signals.push("Datacenter / VPS hosting ASN");
      }
      if (isGeoMismatch && policy.flagGeoMismatch) {
        rawScore += 25;
        signals.push(`Geo-mismatch: ${record.country} vs KYC ${kycCountryCode}`);
      }
      if (posture === "blacklisted") {
        rawScore += 35;
        signals.push("Blacklisted in KYC compliance store");
      } else if (posture === "allowlisted_vps") {
        signals.push("Verified VPS / travel IP allowlisted");
      } else if (posture === "flagged_review") {
        signals.push("Flagged for pre-payout review");
      }

      const riskScore =
        posture === "allowlisted_vps" && !isBlacklistedInKyc
          ? Math.min(rawScore, 15)
          : Math.min(rawScore, 99);

      let riskTier: IpRiskTier = "low";
      if (riskScore >= policy.criticalScoreThreshold) {
        riskTier = "critical";
      } else if (riskScore >= policy.highScoreThreshold) {
        riskTier = "high";
      } else if (riskScore >= 20) {
        riskTier = "medium";
      }

      return {
        ...record,
        asn,
        ispOrg,
        networkClass,
        sharedAccountsCount,
        sharedDistinctTradersCount,
        linkedAccounts: linkedList,
        kycCountryCode,
        kycCountryName,
        isGeoMismatch,
        isBlacklistedInKyc,
        posture,
        riskScore,
        riskTier,
        signals,
        isManual,
        postureNote: override?.note ?? null,
        postureActor: override?.actor ?? null,
        postureUpdatedAt: override?.updatedAt ?? null,
        escalatedCaseId: override?.escalatedCaseId ?? null,
      };
    },
  );

  // Aggregate unique-IP and record-level KPIs.
  const uniqueAccounts = new Set(enriched.map((r) => r.accountId));
  const uniqueIps = new Set(enriched.map((r) => r.ipAddress.toLowerCase()));
  const crossTraderIps = new Set<string>();
  const blacklistedUniqueIps = new Set<string>();
  const allowlistedUniqueIps = new Set<string>();

  let geoMismatchCount = 0;
  let proxyOrHostingCount = 0;
  let highOrCriticalCount = 0;

  for (const r of enriched) {
    const key = r.ipAddress.toLowerCase();
    if (r.sharedDistinctTradersCount >= 2) crossTraderIps.add(key);
    if (r.isGeoMismatch) geoMismatchCount += 1;
    if (r.isProxy === "yes" || r.isHosting === "yes") proxyOrHostingCount += 1;
    if (r.posture === "blacklisted") blacklistedUniqueIps.add(key);
    if (r.posture === "allowlisted_vps") allowlistedUniqueIps.add(key);
    if (r.riskTier === "high" || r.riskTier === "critical") {
      highOrCriticalCount += 1;
    }
  }

  return {
    records: enriched,
    totalRecords: enriched.length,
    uniqueAccountsCount: uniqueAccounts.size,
    uniqueIpsCount: uniqueIps.size,
    crossTraderSharedIpsCount: crossTraderIps.size,
    geoMismatchCount,
    proxyOrHostingCount,
    blacklistedCount: blacklistedUniqueIps.size,
    allowlistedCount: allowlistedUniqueIps.size,
    highOrCriticalCount,
  };
}

export function filterAndSortAccountIps(
  records: AccountIpEnrichedRecord[],
  filters: AccountIpFilterInput,
): AccountIpEnrichedRecord[] {
  const q = filters.search.trim().toLowerCase();

  const filtered = records.filter((r) => {
    if (filters.country !== "all" && r.country !== filters.country) return false;
    if (
      filters.networkClass !== "all" &&
      r.networkClass !== filters.networkClass
    ) {
      return false;
    }
    if (filters.overlap === "cross_trader" && r.sharedDistinctTradersCount < 2) {
      return false;
    }
    if (
      filters.overlap === "same_trader" &&
      !(r.sharedAccountsCount >= 2 && r.sharedDistinctTradersCount === 1)
    ) {
      return false;
    }
    if (filters.overlap === "unique" && r.sharedAccountsCount > 1) {
      return false;
    }
    if (filters.geoMismatchOnly && !r.isGeoMismatch) return false;
    if (filters.posture !== "all" && r.posture !== filters.posture) return false;
    if (filters.riskTier !== "all" && r.riskTier !== filters.riskTier) {
      return false;
    }
    if (q) {
      const hay = [
        r.accountLogin,
        r.traderName,
        r.traderId,
        r.ipAddress,
        r.asn,
        r.ispOrg,
        r.city,
        r.country,
        r.kycCountryCode,
        r.kycCountryName,
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (filters.sortKey) {
      case "shared_desc":
        if (b.sharedDistinctTradersCount !== a.sharedDistinctTradersCount) {
          return b.sharedDistinctTradersCount - a.sharedDistinctTradersCount;
        }
        return b.sharedAccountsCount - a.sharedAccountsCount;
      case "recent":
        return (
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
      case "ip_asc":
        return a.ipAddress.localeCompare(b.ipAddress);
      case "risk_desc":
      default:
        if (b.riskScore !== a.riskScore) return b.riskScore - a.riskScore;
        return b.sharedDistinctTradersCount - a.sharedDistinctTradersCount;
    }
  });
  return sorted;
}

export function buildAccountIpsCsvRows(
  records: AccountIpEnrichedRecord[],
): Record<string, string | number>[] {
  return records.map((r) => ({
    AccountLogin: r.accountLogin,
    Trader: r.traderName,
    TraderID: r.traderId,
    Phase: r.phase,
    AccountStatus: r.status,
    IpAddress: r.ipAddress,
    ASN: r.asn,
    ISP: r.ispOrg,
    NetworkClass: r.networkClass,
    City: r.city,
    LoginCountry: r.country,
    KycCountry: r.kycCountryName,
    GeoMismatch: r.isGeoMismatch ? "YES" : "NO",
    SharedAccounts: r.sharedAccountsCount,
    SharedDistinctTraders: r.sharedDistinctTradersCount,
    IsProxy: r.isProxy,
    IsHosting: r.isHosting,
    IsMobile: r.isMobile,
    RiskScore: r.riskScore,
    RiskTier: r.riskTier,
    Posture: r.posture,
    KycBlacklisted: r.isBlacklistedInKyc ? "YES" : "NO",
    EscalatedCaseID: r.escalatedCaseId ?? "",
    Signals: r.signals.join("; "),
    Source: r.isManual ? "Manual" : "Auto",
    CreatedAt: r.createdAt,
  }));
}
