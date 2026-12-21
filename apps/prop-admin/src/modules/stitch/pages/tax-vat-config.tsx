"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";

type TaxRegime = "VAT" | "GST" | "Sales Tax" | "Withholding";

interface TaxRateRule {
  id: string;
  country: string;
  flag: string;
  code: string;
  authority: string;
  authoritySub: string;
  taxType: TaxRegime;
  rate: number;
  effectiveDate: string;
  expiryDate: string | null;
  perpetual: boolean;
  compound: boolean;
  reverseCharge: boolean;
  status: "Active" | "Archived";
  products: {
    evaluations: boolean;
    retainers: boolean;
    addons: boolean;
    escrow: boolean;
  };
  payableGl: string;
  contraGl: string;
  memo: string;
}

interface FirmTaxId {
  id: string;
  flag: string;
  authorityLabel: string;
  taxId: string;
  badgeText: string;
  badgeVariant: "primary" | "secondary";
  legalEntity: string;
  note: string;
}

interface StatutoryFiling {
  id: string;
  period: string;
  fiscalYear: "FY 2025" | "FY 2024";
  subLabel: string;
  flag: string;
  jurisdiction: string;
  authorityShort: string;
  formSub: string;
  taxableGross: number;
  taxCollected: number;
  netRemittanceUsd: number;
  netRemittanceLocal: string;
  status: "Filed & Settled" | "Due Soon" | "Flagged";
  dateText: string;
  deadlineLabel: string;
  daysRemainingText: string;
  entityVatLabel: string;
  invoiceCount: string;
  merkleRoot: string;
}

const AUTHORITY_OPTIONS = [
  { flag: "🇬🇧", country: "United Kingdom", code: "GB", authority: "HMRC Standard", sub: "Her Majesty’s Revenue & Customs (UK Direct Tax Registry)" },
  { flag: "🇩🇪", country: "Germany", code: "DE", authority: "Bundeszentralamt", sub: "Federal Central Tax Office (BZSt VAT)" },
  { flag: "🇨🇭", country: "Switzerland", code: "CH", authority: "ESTV Eidgenössische", sub: "Swiss Federal Tax Administration (MWST)" },
  { flag: "🇺🇸", country: "United States (Delaware)", code: "US-DE", authority: "State Exempt Hub", sub: "Delaware Division of Revenue Hub" },
  { flag: "🇦🇺", country: "Australia", code: "AU", authority: "Australian Tax Office (ATO)", sub: "ATO Business Activity Statement Registry" },
  { flag: "🇸🇬", country: "Singapore", code: "SG", authority: "IRAS Standard", sub: "Inland Revenue Authority of Singapore" },
  { flag: "🇫🇷", country: "France", code: "FR", authority: "DGFiP TVA Standard", sub: "Direction Générale des Finances Publiques" },
  { flag: "🇨🇾", country: "Cyprus", code: "CY", authority: "Cyprus Tax Dept (ΦΠΑ)", sub: "Department of Taxation Republic of Cyprus" },
  { flag: "🇦🇪", country: "United Arab Emirates", code: "AE", authority: "FTA Standard VAT", sub: "Federal Tax Authority (GCC VAT)" },
  { flag: "🇨🇦", country: "Canada", code: "CA", authority: "CRA Federal GST/HST", sub: "Canada Revenue Agency Excise Registry" },
];

const INITIAL_TAX_RATES: TaxRateRule[] = [
  {
    id: "TAX-GB-VAT-20",
    country: "United Kingdom",
    flag: "🇬🇧",
    code: "GB",
    authority: "HMRC Standard",
    authoritySub: "Her Majesty’s Revenue & Customs (UK Direct Tax Registry)",
    taxType: "VAT",
    rate: 20.0,
    effectiveDate: "Jan 01, 2024",
    expiryDate: null,
    perpetual: true,
    compound: false,
    reverseCharge: true,
    status: "Active",
    products: { evaluations: true, retainers: true, addons: false, escrow: true },
    payableGl: "GL #2030-01 — Statutory VAT Payable (HMRC UK)",
    contraGl: "GL #1200-04 — Input VAT Reclaim Clearing",
    memo: "HMRC VAT Notice 700/1 statutory rate configuration. Auto-synced with Stripe Tax and Avalara engine bridges.",
  },
  {
    id: "TAX-DE-VAT-19",
    country: "Germany",
    flag: "🇩🇪",
    code: "DE",
    authority: "Bundeszentralamt",
    authoritySub: "Federal Central Tax Office (BZSt VAT)",
    taxType: "VAT",
    rate: 19.0,
    effectiveDate: "Jan 01, 2024",
    expiryDate: null,
    perpetual: true,
    compound: false,
    reverseCharge: true,
    status: "Active",
    products: { evaluations: true, retainers: true, addons: true, escrow: false },
    payableGl: "GL #2030-02 — EU OSS VAT Payable (BZSt DE)",
    contraGl: "GL #1200-04 — Input VAT Reclaim Clearing",
    memo: "German standard Umsatzsteuer rate synced to EU OSS scheme.",
  },
  {
    id: "TAX-CH-VAT-8.1",
    country: "Switzerland",
    flag: "🇨🇭",
    code: "CH",
    authority: "ESTV Eidgenössische",
    authoritySub: "Swiss Federal Tax Administration (MWST)",
    taxType: "VAT",
    rate: 8.1,
    effectiveDate: "Jan 01, 2024",
    expiryDate: null,
    perpetual: true,
    compound: false,
    reverseCharge: true,
    status: "Active",
    products: { evaluations: true, retainers: true, addons: true, escrow: true },
    payableGl: "GL #2030-03 — Swiss MWST Payable (ESTV)",
    contraGl: "GL #1200-04 — Input VAT Reclaim Clearing",
    memo: "Revised Swiss Federal MWST statutory rate effective Jan 2024.",
  },
  {
    id: "TAX-US-DE-ST-0",
    country: "United States (Delaware)",
    flag: "🇺🇸",
    code: "US-DE",
    authority: "State Exempt Hub",
    authoritySub: "Delaware Division of Revenue Hub",
    taxType: "Sales Tax",
    rate: 0.0,
    effectiveDate: "Jan 01, 2023",
    expiryDate: null,
    perpetual: true,
    compound: false,
    reverseCharge: false,
    status: "Active",
    products: { evaluations: true, retainers: true, addons: true, escrow: true },
    payableGl: "GL #2035-01 — US State Sales Tax Clearing",
    contraGl: "GL #1200-05 — US Nexus Offset Clearing",
    memo: "Delaware zero-rate retail digital service baseline nexus.",
  },
  {
    id: "TAX-AU-GST-10",
    country: "Australia",
    flag: "🇦🇺",
    code: "AU",
    authority: "Australian Tax Office (ATO)",
    authoritySub: "ATO Business Activity Statement Registry",
    taxType: "GST",
    rate: 10.0,
    effectiveDate: "Mar 01, 2024",
    expiryDate: null,
    perpetual: true,
    compound: false,
    reverseCharge: true,
    status: "Active",
    products: { evaluations: true, retainers: true, addons: false, escrow: true },
    payableGl: "GL #2032-01 — ATO GST Output Payable",
    contraGl: "GL #1200-06 — ATO Input Tax Credit",
    memo: "Non-resident digital goods and evaluation services GST under ATO BAS.",
  },
  {
    id: "TAX-SG-GST-9",
    country: "Singapore",
    flag: "🇸🇬",
    code: "SG",
    authority: "IRAS Standard",
    authoritySub: "Inland Revenue Authority of Singapore",
    taxType: "GST",
    rate: 9.0,
    effectiveDate: "Jan 01, 2024",
    expiryDate: null,
    perpetual: true,
    compound: false,
    reverseCharge: true,
    status: "Active",
    products: { evaluations: true, retainers: true, addons: true, escrow: true },
    payableGl: "GL #2032-02 — IRAS GST Payable (SG)",
    contraGl: "GL #1200-06 — IRAS Input Credit Clearing",
    memo: "IRAS Overseas Vendor Registration (OVR) 9% standard rate.",
  },
  {
    id: "TAX-FR-VAT-20",
    country: "France",
    flag: "🇫🇷",
    code: "FR",
    authority: "DGFiP TVA Standard",
    authoritySub: "Direction Générale des Finances Publiques",
    taxType: "VAT",
    rate: 20.0,
    effectiveDate: "Jan 01, 2024",
    expiryDate: null,
    perpetual: true,
    compound: false,
    reverseCharge: true,
    status: "Active",
    products: { evaluations: true, retainers: true, addons: false, escrow: false },
    payableGl: "GL #2030-02 — EU OSS VAT Payable (BZSt DE)",
    contraGl: "GL #1200-04 — Input VAT Reclaim Clearing",
    memo: "French standard TVA 20% collected via EU One-Stop-Shop.",
  },
  {
    id: "TAX-CY-VAT-19",
    country: "Cyprus",
    flag: "🇨🇾",
    code: "CY",
    authority: "Cyprus Tax Dept (ΦΠΑ)",
    authoritySub: "Department of Taxation Republic of Cyprus",
    taxType: "VAT",
    rate: 19.0,
    effectiveDate: "May 01, 2024",
    expiryDate: null,
    perpetual: true,
    compound: false,
    reverseCharge: true,
    status: "Active",
    products: { evaluations: true, retainers: true, addons: true, escrow: true },
    payableGl: "GL #2030-02 — EU OSS VAT Payable (BZSt DE)",
    contraGl: "GL #1200-04 — Input VAT Reclaim Clearing",
    memo: "Cyprus standard ΦΠΑ 19% covering EU trading seat evaluations.",
  },
  {
    id: "TAX-NL-VAT-21",
    country: "Netherlands",
    flag: "🇳🇱",
    code: "NL",
    authority: "Belastingdienst BTW",
    authoritySub: "Tax and Customs Administration NL",
    taxType: "VAT",
    rate: 21.0,
    effectiveDate: "Jan 01, 2024",
    expiryDate: null,
    perpetual: true,
    compound: false,
    reverseCharge: true,
    status: "Active",
    products: { evaluations: true, retainers: true, addons: true, escrow: true },
    payableGl: "GL #2030-02 — EU OSS VAT Payable (BZSt DE)",
    contraGl: "GL #1200-04 — Input VAT Reclaim Clearing",
    memo: "Netherlands standard 21% BTW digital supply schedule.",
  },
  {
    id: "TAX-ES-VAT-21",
    country: "Spain",
    flag: "🇪🇸",
    code: "ES",
    authority: "AEAT IVA General",
    authoritySub: "Agencia Tributaria Spain",
    taxType: "VAT",
    rate: 21.0,
    effectiveDate: "Jan 01, 2024",
    expiryDate: null,
    perpetual: true,
    compound: false,
    reverseCharge: true,
    status: "Active",
    products: { evaluations: true, retainers: true, addons: false, escrow: false },
    payableGl: "GL #2030-02 — EU OSS VAT Payable (BZSt DE)",
    contraGl: "GL #1200-04 — Input VAT Reclaim Clearing",
    memo: "Spanish general IVA schedule routed via OSS clearing.",
  },
  {
    id: "TAX-IT-VAT-22",
    country: "Italy",
    flag: "🇮🇹",
    code: "IT",
    authority: "Agenzia delle Entrate",
    authoritySub: "Italian Revenue Agency IVA Ordinaria",
    taxType: "VAT",
    rate: 22.0,
    effectiveDate: "Jan 01, 2024",
    expiryDate: null,
    perpetual: true,
    compound: false,
    reverseCharge: true,
    status: "Active",
    products: { evaluations: true, retainers: true, addons: true, escrow: false },
    payableGl: "GL #2030-02 — EU OSS VAT Payable (BZSt DE)",
    contraGl: "GL #1200-04 — Input VAT Reclaim Clearing",
    memo: "Italian standard 22% IVA for retail trading challenge sales.",
  },
  {
    id: "TAX-US-NY-ST-8.875",
    country: "United States (New York)",
    flag: "🇺🇸",
    code: "US-NY",
    authority: "NY Dept of Taxation",
    authoritySub: "New York State & MCTD Sales Tax",
    taxType: "Sales Tax",
    rate: 8.88,
    effectiveDate: "Feb 01, 2024",
    expiryDate: null,
    perpetual: true,
    compound: true,
    reverseCharge: false,
    status: "Active",
    products: { evaluations: true, retainers: true, addons: true, escrow: false },
    payableGl: "GL #2035-01 — US State Sales Tax Clearing",
    contraGl: "GL #1200-05 — US Nexus Offset Clearing",
    memo: "New York City combined state & MCTD SaaS sales tax nexus.",
  },
  {
    id: "TAX-SE-VAT-25",
    country: "Sweden",
    flag: "🇸🇪",
    code: "SE",
    authority: "Skatteverket Moms",
    authoritySub: "Swedish Tax Agency Standard Rate",
    taxType: "VAT",
    rate: 25.0,
    effectiveDate: "Jan 01, 2024",
    expiryDate: null,
    perpetual: true,
    compound: false,
    reverseCharge: true,
    status: "Active",
    products: { evaluations: true, retainers: true, addons: false, escrow: false },
    payableGl: "GL #2030-02 — EU OSS VAT Payable (BZSt DE)",
    contraGl: "GL #1200-04 — Input VAT Reclaim Clearing",
    memo: "Swedish standard 25% Moms schedule.",
  },
  {
    id: "TAX-AE-VAT-5",
    country: "United Arab Emirates",
    flag: "🇦🇪",
    code: "AE",
    authority: "FTA Standard VAT",
    authoritySub: "UAE Federal Tax Authority",
    taxType: "VAT",
    rate: 5.0,
    effectiveDate: "Jan 01, 2024",
    expiryDate: null,
    perpetual: true,
    compound: false,
    reverseCharge: true,
    status: "Active",
    products: { evaluations: true, retainers: true, addons: true, escrow: true },
    payableGl: "GL #2030-05 — GCC FTA VAT Payable",
    contraGl: "GL #1200-04 — Input VAT Reclaim Clearing",
    memo: "UAE 5% standard VAT schedule for MENA evaluation accounts.",
  },
  {
    id: "TAX-PL-VAT-23",
    country: "Poland",
    flag: "🇵🇱",
    code: "PL",
    authority: "KAS Krajowa Administracja",
    authoritySub: "National Revenue Administration (PTU/VAT)",
    taxType: "VAT",
    rate: 23.0,
    effectiveDate: "Jan 01, 2024",
    expiryDate: null,
    perpetual: true,
    compound: false,
    reverseCharge: true,
    status: "Active",
    products: { evaluations: true, retainers: true, addons: false, escrow: false },
    payableGl: "GL #2030-02 — EU OSS VAT Payable (BZSt DE)",
    contraGl: "GL #1200-04 — Input VAT Reclaim Clearing",
    memo: "Polish standard 23% VAT under EU cross-border rules.",
  },
  {
    id: "TAX-AT-VAT-20",
    country: "Austria",
    flag: "🇦🇹",
    code: "AT",
    authority: "BMF Umsatzsteuer",
    authoritySub: "Austrian Federal Ministry of Finance",
    taxType: "VAT",
    rate: 20.0,
    effectiveDate: "Jan 01, 2024",
    expiryDate: null,
    perpetual: true,
    compound: false,
    reverseCharge: true,
    status: "Active",
    products: { evaluations: true, retainers: true, addons: false, escrow: false },
    payableGl: "GL #2030-02 — EU OSS VAT Payable (BZSt DE)",
    contraGl: "GL #1200-04 — Input VAT Reclaim Clearing",
    memo: "Austrian standard 20% Umsatzsteuer.",
  },
  {
    id: "TAX-IE-VAT-23",
    country: "Ireland",
    flag: "🇮🇪",
    code: "IE",
    authority: "Revenue Commissioners",
    authoritySub: "Irish Tax and Customs",
    taxType: "VAT",
    rate: 23.0,
    effectiveDate: "Jan 01, 2024",
    expiryDate: null,
    perpetual: true,
    compound: false,
    reverseCharge: true,
    status: "Active",
    products: { evaluations: true, retainers: true, addons: false, escrow: false },
    payableGl: "GL #2030-02 — EU OSS VAT Payable (BZSt DE)",
    contraGl: "GL #1200-04 — Input VAT Reclaim Clearing",
    memo: "Irish standard 23% VAT on electronic trading services.",
  },
  {
    id: "TAX-BE-VAT-21",
    country: "Belgium",
    flag: "🇧🇪",
    code: "BE",
    authority: "FPS Finance TVA/BTW",
    authoritySub: "Belgian Federal Public Service Finance",
    taxType: "VAT",
    rate: 21.0,
    effectiveDate: "Jan 01, 2024",
    expiryDate: null,
    perpetual: true,
    compound: false,
    reverseCharge: true,
    status: "Active",
    products: { evaluations: true, retainers: true, addons: false, escrow: false },
    payableGl: "GL #2030-02 — EU OSS VAT Payable (BZSt DE)",
    contraGl: "GL #1200-04 — Input VAT Reclaim Clearing",
    memo: "Belgian 21% standard VAT schedule.",
  },
];

const INITIAL_TAX_IDS: FirmTaxId[] = [
  {
    id: "tid-uk",
    flag: "🇬🇧",
    authorityLabel: "UK HMRC VAT",
    taxId: "GB 394 8102 91",
    badgeText: "Active",
    badgeVariant: "primary",
    legalEntity: "TerraDesk UK Ltd",
    note: "Valid: Perpetual",
  },
  {
    id: "tid-de",
    flag: "🇩🇪",
    authorityLabel: "EU OSS VAT (Germany)",
    taxId: "DE 815 920 441",
    badgeText: "Active",
    badgeVariant: "primary",
    legalEntity: "TerraDesk EU Operations B.V.",
    note: "OSS Cross-border",
  },
  {
    id: "tid-us",
    flag: "🇺🇸",
    authorityLabel: "US IRS EIN",
    taxId: "47-3829104",
    badgeText: "Form W-9",
    badgeVariant: "secondary",
    legalEntity: "TerraDesk Global Holdings Inc",
    note: "Delaware C-Corp",
  },
  {
    id: "tid-ch",
    flag: "🇨🇭",
    authorityLabel: "Swiss UID / MWST",
    taxId: "CHE-491.204.812 MWST",
    badgeText: "Verified",
    badgeVariant: "primary",
    legalEntity: "TerraDesk FinTech AG, Zug",
    note: "CHE Direct",
  },
  {
    id: "tid-sg",
    flag: "🇸🇬",
    authorityLabel: "Singapore GST",
    taxId: "M90381024K",
    badgeText: "Active",
    badgeVariant: "primary",
    legalEntity: "TerraDesk APAC Pte Ltd",
    note: "IRAS Taxpayer",
  },
];

const INITIAL_FILINGS: StatutoryFiling[] = [
  {
    id: "FIL-2025-Q1-UK",
    period: "Q1 2025 (Jan – Mar)",
    fiscalYear: "FY 2025",
    subLabel: "Quarterly Return",
    flag: "🇬🇧",
    jurisdiction: "United Kingdom (HMRC)",
    authorityShort: "HMRC",
    formSub: "VAT 20% · Form VAT100",
    taxableGross: 1842500,
    taxCollected: 368500,
    netRemittanceUsd: 368500,
    netRemittanceLocal: "£294,800.00 GBP",
    status: "Filed & Settled",
    dateText: "Filed Apr 28, 2025",
    deadlineLabel: "April 30, 2025",
    daysRemainingText: "Settled on Time",
    entityVatLabel: "TerraDesk UK Proprietary Ltd (VAT ID: GB 924 8102 44)",
    invoiceCount: "4,612 checkout invoices",
    merkleRoot: "0x3a71f82c1e04b923d418c710f4a0219c88b72a45c301e991",
  },
  {
    id: "FIL-2025-Q2-EU",
    period: "Q2 2025 (In Progress - MTD)",
    fiscalYear: "FY 2025",
    subLabel: "Active Accrual",
    flag: "🇪🇺",
    jurisdiction: "European Union (One-Stop-Shop)",
    authorityShort: "HMRC / EU OSS",
    formSub: "EU Member State Sales",
    taxableGross: 710000,
    taxCollected: 142850,
    netRemittanceUsd: 114280,
    netRemittanceLocal: "£114,280.00 GBP",
    status: "Due Soon",
    dateText: "Due Jun 30, 2025",
    deadlineLabel: "June 30, 2025",
    daysRemainingText: "42 Days Remaining",
    entityVatLabel: "TerraDesk UK Proprietary Ltd (VAT ID: GB 924 8102 44)",
    invoiceCount: "1,842 checkout invoices",
    merkleRoot: "0x8f2d4e7b1a9c402e88d5f302b467ef1108c9091c472b8",
  },
  {
    id: "FIL-2024-Q4-CH",
    period: "Q4 2024 (Oct – Dec)",
    fiscalYear: "FY 2024",
    subLabel: "Quarterly MWST",
    flag: "🇨🇭",
    jurisdiction: "Switzerland (ESTV)",
    authorityShort: "ESTV",
    formSub: "Federal MWST 8.1%",
    taxableGross: 420100,
    taxCollected: 34028.1,
    netRemittanceUsd: 34028.1,
    netRemittanceLocal: "CHF 30,285.00 CHF",
    status: "Filed & Settled",
    dateText: "Filed Jan 24, 2025",
    deadlineLabel: "January 31, 2025",
    daysRemainingText: "Settled on Time",
    entityVatLabel: "TerraDesk FinTech AG, Zug (CHE-491.204.812 MWST)",
    invoiceCount: "914 checkout invoices",
    merkleRoot: "0x6d12c904ab88e74f12a9881bc4430019283abfe9102c44d1",
  },
  {
    id: "FIL-2024-Q3-AU",
    period: "Q3 2024 (Jul – Sep)",
    fiscalYear: "FY 2024",
    subLabel: "Quarterly BAS",
    flag: "🇦🇺",
    jurisdiction: "Australia (ATO)",
    authorityShort: "ATO",
    formSub: "Business Activity Stmt (GST)",
    taxableGross: 940200,
    taxCollected: 178638,
    netRemittanceUsd: 178638,
    netRemittanceLocal: "A$267,957.00 AUD",
    status: "Filed & Settled",
    dateText: "Filed Oct 22, 2024",
    deadlineLabel: "October 28, 2024",
    daysRemainingText: "Settled on Time",
    entityVatLabel: "TerraDesk APAC Pte Ltd (ARN 3000 9481 2041)",
    invoiceCount: "2,108 checkout invoices",
    merkleRoot: "0x11c9e72409f4a83b18d7023c499a01b7223e4f99180a231c",
  },
];

function downloadTextBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function TaxVatConfigStitchPage() {
  const [taxRates, setTaxRates] = React.useState<TaxRateRule[]>(INITIAL_TAX_RATES);
  const [taxIds, setTaxIds] = React.useState<FirmTaxId[]>(INITIAL_TAX_IDS);
  const [filings, setFilings] = React.useState<StatutoryFiling[]>(INITIAL_FILINGS);

  const [searchQuery, setSearchQuery] = React.useState("");
  const [regimeFilter, setRegimeFilter] = React.useState<"ALL" | TaxRegime>("ALL");
  const [currentPage, setCurrentPage] = React.useState(1);

  // Add Tax ID inline drawer/card
  const [addTaxIdOpen, setAddTaxIdOpen] = React.useState(false);
  const [newTaxIdFlag, setNewTaxIdFlag] = React.useState("🇦🇪");
  const [newTaxIdAuthority, setNewTaxIdAuthority] = React.useState("UAE FTA TRN");
  const [newTaxIdCode, setNewTaxIdCode] = React.useState("");
  const [newTaxIdEntity, setNewTaxIdEntity] = React.useState("TerraDesk MENA FZCO");

  // Global Billing & Pricing Tax Rules
  const [taxInclusive, setTaxInclusive] = React.useState(false);
  const [reverseChargeGlobal, setReverseChargeGlobal] = React.useState(true);
  const [taxExemptInstitutional, setTaxExemptInstitutional] = React.useState(true);
  const [fallbackJurisdiction, setFallbackJurisdiction] = React.useState(
    "🇬🇧 United Kingdom (GB) — 20.00% VAT (HQ Standard)"
  );

  // Filing Schedule filter
  const [fiscalYearFilter, setFiscalYearFilter] = React.useState<"All" | "FY 2025" | "FY 2024">("All");

  // Drawer 1 (`so0`): Configure Statutory Tax Rate
  const [rateSheetOpen, setRateSheetOpen] = React.useState(false);
  const [editingRuleId, setEditingRuleId] = React.useState<string | null>(null);
  const [formAuthorityCode, setFormAuthorityCode] = React.useState("GB");
  const [formRegime, setFormRegime] = React.useState<TaxRegime>("VAT");
  const [formRateStr, setFormRateStr] = React.useState("20.00");
  const [formEffectiveDate, setFormEffectiveDate] = React.useState("Jan 01, 2024");
  const [formPerpetual, setFormPerpetual] = React.useState(true);
  const [formExpiryDate, setFormExpiryDate] = React.useState("Dec 31, 2026");
  const [formCompound, setFormCompound] = React.useState(false);
  const [formReverseCharge, setFormReverseCharge] = React.useState(true);
  const [formProducts, setFormProducts] = React.useState({
    evaluations: true,
    retainers: true,
    addons: false,
    escrow: true,
  });
  const [formPayableGl, setFormPayableGl] = React.useState("GL #2030-01 — Statutory VAT Payable (HMRC UK)");
  const [formContraGl, setFormContraGl] = React.useState("GL #1200-04 — Input VAT Reclaim Clearing");
  const [formMemo, setFormMemo] = React.useState(
    "HMRC VAT Notice 700/1 statutory rate configuration. Auto-synced with Stripe Tax and Avalara engine bridges."
  );

  // Drawer 2 (`so1`): Statutory Tax Filing Packet
  const [selectedFilingId, setSelectedFilingId] = React.useState<string | null>(null);

  useEscapeKey(rateSheetOpen || Boolean(selectedFilingId), () => {
    if (rateSheetOpen) setRateSheetOpen(false);
    else if (selectedFilingId) setSelectedFilingId(null);
  });

  const selectedAuthority = React.useMemo(
    () => AUTHORITY_OPTIONS.find((a) => a.code === formAuthorityCode) ?? AUTHORITY_OPTIONS[0],
    [formAuthorityCode]
  );

  const generatedRuleKey = React.useMemo(() => {
    const typeTag =
      formRegime === "VAT" ? "VAT" : formRegime === "GST" ? "GST" : formRegime === "Sales Tax" ? "ST" : "WHT";
    const parsedRate = Number.parseFloat(formRateStr);
    const rateNum = Number.isFinite(parsedRate) ? parsedRate : 0;
    return `TAX-${selectedAuthority.code}-${typeTag}-${rateNum % 1 === 0 ? rateNum.toFixed(0) : rateNum.toString()}`;
  }, [selectedAuthority.code, formRegime, formRateStr]);

  const selectedFiling = React.useMemo(
    () => filings.find((f) => f.id === selectedFilingId) ?? null,
    [filings, selectedFilingId]
  );

  // Counts & Filtering
  const vatCount = React.useMemo(() => taxRates.filter((r) => r.taxType === "VAT").length, [taxRates]);
  const gstCount = React.useMemo(() => taxRates.filter((r) => r.taxType === "GST").length, [taxRates]);
  const salesTaxCount = React.useMemo(() => taxRates.filter((r) => r.taxType === "Sales Tax").length, [taxRates]);

  const filteredRates = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return taxRates.filter((r) => {
      if (regimeFilter !== "ALL" && r.taxType !== regimeFilter) return false;
      if (q) {
        const hay = `${r.country} ${r.code} ${r.authority} ${r.taxType} ${r.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [taxRates, regimeFilter, searchQuery]);

  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(filteredRates.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedRates = filteredRates.slice((safePage - 1) * pageSize, safePage * pageSize);

  const filteredFilings = React.useMemo(() => {
    if (fiscalYearFilter === "All") return filings;
    return filings.filter((f) => f.fiscalYear === fiscalYearFilter);
  }, [filings, fiscalYearFilter]);

  const openAddTaxRateDrawer = () => {
    setEditingRuleId(null);
    setFormAuthorityCode("AE");
    setFormRegime("VAT");
    setFormRateStr("5.00");
    setFormEffectiveDate("Jun 01, 2025");
    setFormPerpetual(true);
    setFormExpiryDate("Dec 31, 2027");
    setFormCompound(false);
    setFormReverseCharge(true);
    setFormProducts({ evaluations: true, retainers: true, addons: true, escrow: true });
    setFormPayableGl("GL #2030-05 — GCC FTA VAT Payable");
    setFormContraGl("GL #1200-04 — Input VAT Reclaim Clearing");
    setFormMemo("Statutory regional rate schedule synchronized with Stripe Tax & Avalara nexus rules.");
    setRateSheetOpen(true);
  };

  const openEditTaxRateDrawer = (rule: TaxRateRule) => {
    setEditingRuleId(rule.id);
    setFormAuthorityCode(AUTHORITY_OPTIONS.some((a) => a.code === rule.code) ? rule.code : "GB");
    setFormRegime(rule.taxType);
    setFormRateStr(rule.rate.toFixed(2));
    setFormEffectiveDate(rule.effectiveDate);
    setFormPerpetual(rule.perpetual);
    setFormExpiryDate(rule.expiryDate ?? "Dec 31, 2026");
    setFormCompound(rule.compound);
    setFormReverseCharge(rule.reverseCharge);
    setFormProducts({ ...rule.products });
    setFormPayableGl(rule.payableGl);
    setFormContraGl(rule.contraGl);
    setFormMemo(rule.memo);
    setRateSheetOpen(true);
  };

  const handleDeleteTaxRate = (rule: TaxRateRule) => {
    setTaxRates((prev) => prev.filter((r) => r.id !== rule.id));
    recordAudit({
      action: "Deleted tax rate rule",
      entity: "tax-rate",
      entityId: rule.id,
      summary: `Removed ${rule.country} (${rule.taxType} ${rule.rate.toFixed(2)}%) from active tax schedule`,
      severity: "warning",
    });
    toast({
      title: "Tax rule removed",
      description: `${rule.country} (${rule.id}) archived from active statutory ledger.`,
    });
  };

  const handleSaveTaxRate = () => {
    const parsedRate = Number.parseFloat(formRateStr);
    if (!Number.isFinite(parsedRate) || parsedRate < 0 || parsedRate > 100) {
      toast({
        title: "Invalid statutory rate",
        description: "Enter a percentage between 0.00% and 100.00%.",
        variant: "destructive",
      });
      return;
    }
    if (!formMemo.trim()) {
      toast({
        title: "Regulatory memo required",
        description: "Provide an audit justification memo for WORM compliance logging.",
        variant: "destructive",
      });
      return;
    }

    const nextRule: TaxRateRule = {
      id: editingRuleId ?? generatedRuleKey,
      country: selectedAuthority.country,
      flag: selectedAuthority.flag,
      code: selectedAuthority.code,
      authority: selectedAuthority.authority,
      authoritySub: selectedAuthority.sub,
      taxType: formRegime,
      rate: parsedRate,
      effectiveDate: formEffectiveDate.trim() || "Jan 01, 2025",
      expiryDate: formPerpetual ? null : formExpiryDate.trim() || "Dec 31, 2026",
      perpetual: formPerpetual,
      compound: formCompound,
      reverseCharge: formReverseCharge,
      status: "Active",
      products: { ...formProducts },
      payableGl: formPayableGl,
      contraGl: formContraGl,
      memo: formMemo.trim(),
    };

    if (editingRuleId) {
      setTaxRates((prev) => prev.map((r) => (r.id === editingRuleId ? nextRule : r)));
      recordAudit({
        action: "Updated tax rate rule",
        entity: "tax-rate",
        entityId: editingRuleId,
        summary: `Updated ${nextRule.country} ${nextRule.taxType} to ${nextRule.rate.toFixed(2)}%`,
      });
      toast({
        title: "Tax rate deployed",
        description: `${nextRule.country} (${nextRule.id}) updated to ${nextRule.rate.toFixed(2)}%.`,
      });
    } else {
      setTaxRates((prev) => [nextRule, ...prev]);
      recordAudit({
        action: "Created tax rate rule",
        entity: "tax-rate",
        entityId: nextRule.id,
        summary: `Deployed new ${nextRule.country} ${nextRule.taxType} schedule at ${nextRule.rate.toFixed(2)}%`,
      });
      toast({
        title: "New tax rate added",
        description: `${nextRule.country} (${nextRule.id}) deployed to checkout engine.`,
      });
    }
    setRateSheetOpen(false);
  };

  const handleTestRateSimulation = () => {
    const parsedRate = Number.parseFloat(formRateStr);
    const rate = Number.isFinite(parsedRate) ? parsedRate : 0;
    const base = 1000;
    const compoundFactor = formCompound ? 1.03 : 1;
    const effectiveTax = +(base * compoundFactor * (rate / 100)).toFixed(2);
    const total = taxInclusive ? base : +(base + effectiveTax).toFixed(2);
    toast({
      title: `Simulation: ${selectedAuthority.country} (${formRegime})`,
      description: `$1,000.00 challenge → Tax: $${effectiveTax.toFixed(2)} (${rate.toFixed(2)}%${formCompound ? " + tiered" : ""}) · Checkout Total: $${total.toFixed(2)}`,
    });
  };

  const handleAddFirmTaxId = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaxIdAuthority.trim() || !newTaxIdCode.trim() || !newTaxIdEntity.trim()) {
      toast({
        title: "Missing registration fields",
        description: "Authority label, Tax ID number, and legal entity are required.",
        variant: "destructive",
      });
      return;
    }
    const created: FirmTaxId = {
      id: `tid-${Date.now()}`,
      flag: newTaxIdFlag,
      authorityLabel: newTaxIdAuthority.trim(),
      taxId: newTaxIdCode.trim(),
      badgeText: "Verified",
      badgeVariant: "primary",
      legalEntity: newTaxIdEntity.trim(),
      note: "Newly Registered",
    };
    setTaxIds((prev) => [...prev, created]);
    recordAudit({
      action: "Registered firm statutory tax ID",
      entity: "tax-id",
      entityId: created.taxId,
      summary: `Registered ${created.authorityLabel} (${created.taxId}) for ${created.legalEntity}`,
    });
    toast({
      title: "Statutory Tax ID added",
      description: `${created.authorityLabel}: ${created.taxId}`,
    });
    setNewTaxIdCode("");
    setAddTaxIdOpen(false);
  };

  const handleSavePolicies = () => {
    recordAudit({
      action: "Saved global tax policies",
      entity: "tax-policy",
      summary: `Tax-inclusive=${taxInclusive}, Reverse-charge=${reverseChargeGlobal}, Exempt-institutional=${taxExemptInstitutional}, Fallback=${fallbackJurisdiction}`,
    });
    toast({
      title: "Tax policies synchronized",
      description: `Fallback set to ${fallbackJurisdiction.split("—")[0].trim()}; checkout rule engine updated.`,
    });
  };

  const handleExportTaxCsv = () => {
    exportToCsv(
      filteredRates,
      [
        { key: "id", header: "Rule ID", value: (r) => r.id },
        { key: "country", header: "Country", value: (r) => r.country },
        { key: "code", header: "ISO", value: (r) => r.code },
        { key: "authority", header: "Authority", value: (r) => r.authority },
        { key: "taxType", header: "Regime", value: (r) => r.taxType },
        { key: "rate", header: "Rate (%)", value: (r) => r.rate.toFixed(2) },
        { key: "effectiveDate", header: "Effective Date", value: (r) => r.effectiveDate },
        { key: "expiryDate", header: "Expiry Date", value: (r) => r.expiryDate ?? "Perpetual" },
        { key: "status", header: "Status", value: (r) => r.status },
      ],
      `tax-vat-rules-${new Date().toISOString().slice(0, 10)}.csv`
    );
    recordAudit({
      action: "Exported tax ledger CSV",
      entity: "tax-rate",
      summary: `Exported ${filteredRates.length} statutory jurisdiction tax rates`,
    });
  };

  const handleCopyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard?.writeText(value);
      toast({ title: `${label} copied`, description: value });
    } catch {
      toast({ title: label, description: value });
    }
  };

  const handleAuthorizeFilingWire = (filing: StatutoryFiling) => {
    const todayLabel = new Date().toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
    setFilings((prev) =>
      prev.map((f) =>
        f.id === filing.id
          ? {
              ...f,
              status: "Filed & Settled",
              dateText: `Filed ${todayLabel}`,
              daysRemainingText: "Wire Authorized",
            }
          : f
      )
    );
    recordAudit({
      action: "Authorized statutory tax wire",
      entity: "tax-filing",
      entityId: filing.id,
      summary: `Dual-controller sign-off & wire authorized for ${filing.jurisdiction} (${filing.period}) — ${filing.netRemittanceLocal}`,
    });
    toast({
      title: "Statutory remittance authorized",
      description: `${filing.authorityShort} wire (${filing.netRemittanceLocal}) scheduled & signed to WORM ledger.`,
    });
    setSelectedFilingId(null);
  };

  const handleFlagFiling = (filing: StatutoryFiling) => {
    setFilings((prev) =>
      prev.map((f) =>
        f.id === filing.id ? { ...f, status: "Flagged", daysRemainingText: "Audit Hold" } : f
      )
    );
    recordAudit({
      action: "Flagged tax filing discrepancy",
      entity: "tax-filing",
      entityId: filing.id,
      summary: `Placed audit hold on ${filing.jurisdiction} (${filing.period}) for reconciliation review`,
      severity: "warning",
    });
    toast({
      title: "Discrepancy flagged",
      description: `${filing.id} placed under controller review hold.`,
    });
    setSelectedFilingId(null);
  };

  const pendingFilingsCount = filings.filter((f) => f.status !== "Filed & Settled").length;

  return (
    <>
      <div className="flex flex-col w-full space-y-8">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-outline">
              <span>Financial Ledger</span>
              <span className="text-muted-foreground/60">/</span>
              <span>Tax &amp; Statutory Compliance</span>
              <span className="text-muted-foreground/60">/</span>
              <span className="text-primary font-bold">Tax / VAT Configuration</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold tracking-tight bg-surface-container-high text-on-surface-variant">
                <PortalIcon name="verified" className="text-[13px] text-primary" />
                SEC RULE 17A-4 WORM LEDGER
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold tracking-tight bg-primary-fixed text-primary-foreground-fixed-variant">
                <PortalIcon name="swap_horizontal_circle" className="text-[13px]" />
                CROSS-BORDER REVERSE CHARGE READY
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold tracking-tight bg-secondary-container text-on-secondary-container">
                <PortalIcon name="policy" className="text-[13px]" />
                OECD BEPS MLI COMPLIANT
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold tracking-tight bg-primary-container/60 text-primary-foreground-fixed">
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                JURISDICTION GATEWAY: ACTIVE
              </span>
            </div>
          </div>

          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h1 className="font-headline text-3xl md:text-4xl font-bold tracking-tight text-on-surface leading-tight">
                Tax / VAT Configuration
              </h1>
              <p className="text-sm md:text-base text-on-surface-variant mt-1.5 font-normal max-w-3xl">
                Configure tax rates, manage statutory tax IDs, and review collected tax for regulatory filing.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container text-on-surface font-semibold text-sm hover:bg-surface-container-high active:scale-95 transition-all shadow-sm"
                type="button"
                onClick={handleExportTaxCsv}
              >
                <PortalIcon name="file_download" className="text-[18px] text-muted-foreground" />
                <span>Export Tax Ledger CSV</span>
              </button>
              <button
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold text-sm hover:bg-primary/90 active:scale-95 transition-all shadow-sm"
                id="btnAddTaxRate"
                type="button"
                onClick={openAddTaxRateDrawer}
              >
                <PortalIcon name="add" className="text-[19px]" />
                <span>Add Tax Rate</span>
              </button>
            </div>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-surface-container-low rounded-2xl p-5 shadow-sm hover:shadow transition-shadow flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-outline font-label">Tax Regions</span>
              <div className="w-8 h-8 rounded-xl bg-surface-container-high flex items-center justify-center text-primary">
                <PortalIcon name="public" className="text-[18px]" />
              </div>
            </div>
            <div className="mt-4">
              <div className="text-2xl font-bold font-headline text-on-surface">{taxRates.length} Active</div>
              <div className="mt-2 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-surface-container-high text-on-surface-variant">
                <span>
                  {vatCount} VAT · {gstCount} GST · {salesTaxCount} Sales Tax
                </span>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-2xl p-5 shadow-sm hover:shadow transition-shadow flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-outline font-label">Default Tax Rate</span>
              <div className="w-8 h-8 rounded-xl bg-surface-container-high flex items-center justify-center text-primary">
                <PortalIcon name="percent" className="text-[18px]" />
              </div>
            </div>
            <div className="mt-4">
              <div className="text-2xl font-bold font-headline text-on-surface font-mono">
                {(taxRates.find((r) => r.code === "GB")?.rate ?? 20).toFixed(2)}%
              </div>
              <div className="mt-2 text-xs font-medium text-on-surface-variant flex items-center gap-1.5">
                <span className="text-sm">🇬🇧</span>
                United Kingdom (Standard HMRC)
              </div>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-2xl p-5 shadow-sm hover:shadow transition-shadow flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-outline font-label">Tax Collected (MTD / Q2)</span>
              <div className="w-8 h-8 rounded-xl bg-primary-fixed flex items-center justify-center text-primary-foreground-fixed-variant">
                <PortalIcon name="account_balance_wallet" className="text-[18px]" />
              </div>
            </div>
            <div className="mt-4">
              <div className="text-2xl font-bold font-headline text-on-surface font-mono tracking-tight">$142,850.00</div>
              <div className="mt-2 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-semibold bg-primary-fixed text-primary-foreground-fixed-variant">
                <PortalIcon name="check_circle" className="text-[14px]" />
                <span>100% Reconciled to GL</span>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-2xl p-5 shadow-sm hover:shadow transition-shadow flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-outline font-label">Pending Filing</span>
              <div className="w-8 h-8 rounded-xl bg-tertiary-fixed flex items-center justify-center text-on-tertiary-fixed-variant">
                <PortalIcon name="schedule" className="text-[18px]" />
              </div>
            </div>
            <div className="mt-4">
              <div className="text-2xl font-bold font-headline text-on-surface flex items-baseline gap-2">
                <span>{pendingFilingsCount > 0 ? `${pendingFilingsCount} Pending` : "All Settled"}</span>
              </div>
              <div className="mt-2 text-xs font-medium text-tertiary flex items-center gap-1">
                <PortalIcon name="alarm" className="text-[14px]" />
                <span className="truncate">June 30, 2025 (EU OSS / VAT)</span>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-low rounded-2xl p-5 shadow-sm hover:shadow transition-shadow flex flex-col justify-between">
            <div className="flex items-start justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-outline font-label">Firm Tax IDs</span>
              <div className="w-8 h-8 rounded-xl bg-surface-container-high flex items-center justify-center text-primary">
                <PortalIcon name="domain_verification" className="text-[18px]" />
              </div>
            </div>
            <div className="mt-4">
              <div className="text-2xl font-bold font-headline text-on-surface">{taxIds.length} Registered</div>
              <div className="mt-2 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-semibold bg-primary-container/40 text-on-surface">
                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                <span>All Verified Valid</span>
              </div>
            </div>
          </div>
        </div>

        {/* Main Split Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left 8 Cols: Configured Tax Rates */}
          <div className="lg:col-span-8 flex flex-col space-y-4">
            <div className="bg-surface-container-low rounded-2xl p-6 shadow-sm">
              <div className="flex flex-col gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-headline text-xl font-bold text-on-surface">
                      Configured Tax Rates &amp; Withholding Rules
                    </h2>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      Statutory jurisdiction taxation schedules applied to challenge purchase invoices and add-on subscriptions.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-surface-container text-on-surface-variant shrink-0">
                    <PortalIcon name="rule" className="text-[14px] text-primary" />
                    {taxRates.length} Rules Configured
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
                  <div className="relative flex-1">
                    <PortalIcon name="search" className="absolute start-3.5 top-1/2 -translate-y-1/2 text-[18px] text-outline" />
                    <input
                      aria-label="Filter configured tax rates"
                      className="w-full ps-10 pe-4 py-2 bg-surface rounded-xl text-xs sm:text-sm text-on-surface placeholder:text-outline focus:outline-none focus:bg-surface-container-lowest transition-all"
                      id="searchTaxRates"
                      placeholder="Filter by country, ISO code, or tax type..."
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setCurrentPage(1);
                      }}
                    />
                  </div>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0" id="taxTypeChips">
                    {(
                      [
                        { key: "ALL", label: `All Types (${taxRates.length})` },
                        { key: "VAT", label: `VAT (${vatCount})` },
                        { key: "GST", label: `GST (${gstCount})` },
                        { key: "Sales Tax", label: `Sales Tax (${salesTaxCount})` },
                      ] as const
                    ).map((chip) => {
                      const active = regimeFilter === chip.key;
                      return (
                        <button
                          key={chip.key}
                          className={`filter-chip px-3 py-1.5 rounded-lg text-xs transition-all whitespace-nowrap ${
                            active
                              ? "font-semibold bg-primary text-primary-foreground"
                              : "font-medium bg-surface-container text-on-surface hover:bg-surface-container-high"
                          }`}
                          type="button"
                          onClick={() => {
                            setRegimeFilter(chip.key);
                            setCurrentPage(1);
                          }}
                        >
                          {chip.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="mt-6 overflow-x-auto -mx-6 px-6">
                <table className="w-full text-start border-collapse">
                  <thead>
                    <tr className="text-[11px] font-bold uppercase tracking-wider font-label text-outline bg-surface-container/60 rounded-xl">
                      <th className="py-3 px-3.5 rounded-s-xl">Region</th>
                      <th className="py-3 px-3">Tax Type</th>
                      <th className="py-3 px-3 text-end">Rate (%)</th>
                      <th className="py-3 px-3">Effective Date</th>
                      <th className="py-3 px-3">Expiry Date</th>
                      <th className="py-3 px-3 text-center">Status</th>
                      <th className="py-3 px-3 text-end rounded-e-xl">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y-0 text-xs text-on-surface divide-transparent" id="taxRateTableBody">
                    {pagedRates.length === 0 ? (
                      <tr>
                        <td className="py-8 text-center text-xs text-on-surface-variant" colSpan={7}>
                          No tax rate rules match your filter criteria.
                        </td>
                      </tr>
                    ) : (
                      pagedRates.map((rule) => {
                        const typeBadgeClass =
                          rule.taxType === "VAT"
                            ? "bg-primary-fixed text-primary-foreground-fixed-variant"
                            : rule.taxType === "GST"
                              ? "bg-tertiary-fixed text-on-tertiary-fixed-variant"
                              : "bg-secondary-container text-on-secondary-container";
                        return (
                          <tr key={rule.id} className="hover:bg-surface-container/40 transition-colors group">
                            <td className="py-3.5 px-3.5">
                              <div className="flex items-center gap-2.5">
                                <span className="text-xl">{rule.flag}</span>
                                <div>
                                  <div className="font-bold text-on-surface leading-tight">{rule.country}</div>
                                  <div className="text-[11px] font-mono text-on-surface-variant">
                                    {rule.code} · {rule.authority}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-3">
                              <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold ${typeBadgeClass}`}>
                                {rule.taxType}
                              </span>
                            </td>
                            <td className="py-3.5 px-3 text-end font-mono font-bold text-sm text-on-surface">
                              {rule.rate.toFixed(2)}%
                            </td>
                            <td className="py-3.5 px-3 text-on-surface-variant font-mono text-[11px]">
                              {rule.effectiveDate}
                            </td>
                            <td className="py-3.5 px-3 text-outline text-[11px]">
                              {rule.perpetual || !rule.expiryDate ? "— (Perpetual)" : rule.expiryDate}
                            </td>
                            <td className="py-3.5 px-3 text-center">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary-container/40 text-primary">
                                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                                {rule.status}
                              </span>
                            </td>
                            <td className="py-3.5 px-3 text-end">
                              <div className="flex items-center justify-end gap-1 opacity-90 group-hover:opacity-100">
                                <button
                                  aria-label={`Edit ${rule.country} tax rate`}
                                  className="p-1 rounded-lg hover:bg-surface-container-high text-on-surface-variant hover:text-primary transition-all"
                                  title="Edit Rate"
                                  type="button"
                                  onClick={() => openEditTaxRateDrawer(rule)}
                                >
                                  <PortalIcon name="edit" className="text-[18px]" />
                                </button>
                                <button
                                  aria-label={`Delete ${rule.country} tax rate`}
                                  className="p-1 rounded-lg hover:bg-error-container text-on-surface-variant hover:text-error transition-all"
                                  title="Archive / Delete"
                                  type="button"
                                  onClick={() => handleDeleteTaxRate(rule)}
                                >
                                  <PortalIcon name="delete" className="text-[18px]" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="mt-5 pt-4 flex flex-col sm:flex-row items-center justify-between gap-3 bg-surface-container/40 px-4 py-3 rounded-xl">
                <div className="text-xs text-on-surface-variant">
                  Showing{" "}
                  <span className="font-bold text-on-surface">
                    {filteredRates.length === 0 ? 0 : (safePage - 1) * pageSize + 1} to{" "}
                    {Math.min(safePage * pageSize, filteredRates.length)}
                  </span>{" "}
                  of <span className="font-bold text-on-surface">{filteredRates.length}</span> tax jurisdictions
                </div>
                <div className="flex items-center gap-2">
                  <button
                    className={`px-3 py-1.5 rounded-lg bg-surface-container text-xs font-semibold ${
                      safePage <= 1
                        ? "text-outline cursor-not-allowed opacity-60"
                        : "text-on-surface hover:bg-surface-container-high"
                    }`}
                    disabled={safePage <= 1}
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
                      <button
                        key={pageNum}
                        className={`w-7 h-7 rounded-lg text-xs flex items-center justify-center ${
                          pageNum === safePage
                            ? "bg-primary text-primary-foreground font-bold"
                            : "bg-surface-container text-on-surface-variant font-semibold hover:bg-surface-container-high"
                        }`}
                        type="button"
                        onClick={() => setCurrentPage(pageNum)}
                      >
                        {pageNum}
                      </button>
                    ))}
                  </div>
                  <button
                    className={`px-3 py-1.5 rounded-lg bg-surface-container text-xs font-semibold ${
                      safePage >= totalPages
                        ? "text-outline cursor-not-allowed opacity-60"
                        : "text-on-surface hover:bg-surface-container-high"
                    }`}
                    disabled={safePage >= totalPages}
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right 4 Cols */}
          <div className="lg:col-span-4 flex flex-col space-y-6">
            {/* Firm Statutory Tax IDs */}
            <div className="bg-surface-container-low rounded-2xl p-6 shadow-sm flex flex-col space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-headline text-lg font-bold text-on-surface">Firm Statutory Tax IDs</h3>
                    <PortalIcon name="verified" className="text-primary text-[18px]" />
                  </div>
                  <p className="text-xs text-on-surface-variant mt-0.5">Corporate legal tax registrations</p>
                </div>
                <button
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-surface-container text-primary hover:bg-surface-container-high text-xs font-semibold transition-all"
                  type="button"
                  onClick={() => setAddTaxIdOpen((v) => !v)}
                >
                  <PortalIcon name={addTaxIdOpen ? "close" : "add"} className="text-[16px]" />
                  <span>{addTaxIdOpen ? "Cancel" : "Add Tax ID"}</span>
                </button>
              </div>

              {addTaxIdOpen && (
                <form className="p-3.5 rounded-xl bg-surface space-y-2.5 shadow-inner" onSubmit={handleAddFirmTaxId}>
                  <div className="grid grid-cols-4 gap-2">
                    <select
                      aria-label="Jurisdiction Flag"
                      className="col-span-1 bg-surface-container-low rounded-lg px-2 py-1.5 text-sm"
                      value={newTaxIdFlag}
                      onChange={(e) => setNewTaxIdFlag(e.target.value)}
                    >
                      <option value="🇦🇪">🇦🇪</option>
                      <option value="🇨🇾">🇨🇾</option>
                      <option value="🇦🇺">🇦🇺</option>
                      <option value="🇨🇦">🇨🇦</option>
                      <option value="🇫🇷">🇫🇷</option>
                    </select>
                    <input
                      aria-label="Authority Label"
                      className="col-span-3 bg-surface-container-low rounded-lg px-2.5 py-1.5 text-xs text-on-surface"
                      placeholder="Authority (e.g. UAE FTA TRN)"
                      type="text"
                      value={newTaxIdAuthority}
                      onChange={(e) => setNewTaxIdAuthority(e.target.value)}
                    />
                  </div>
                  <input
                    aria-label="Tax Registration Number"
                    className="w-full bg-surface-container-low rounded-lg px-2.5 py-1.5 text-xs font-mono text-on-surface"
                    placeholder="Registration ID (e.g. 100492019400003)"
                    type="text"
                    value={newTaxIdCode}
                    onChange={(e) => setNewTaxIdCode(e.target.value)}
                  />
                  <input
                    aria-label="Legal Entity"
                    className="w-full bg-surface-container-low rounded-lg px-2.5 py-1.5 text-xs text-on-surface"
                    placeholder="Corporate Entity Name"
                    type="text"
                    value={newTaxIdEntity}
                    onChange={(e) => setNewTaxIdEntity(e.target.value)}
                  />
                  <div className="flex justify-end">
                    <button
                      className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90"
                      type="submit"
                    >
                      Register Tax ID
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-3 pt-2">
                {taxIds.map((item) => (
                  <div key={item.id} className="p-3.5 rounded-xl bg-surface hover:bg-surface-container/50 transition-colors">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-base">{item.flag}</span>
                        <div>
                          <span className="text-xs font-bold text-on-surface">{item.authorityLabel}</span>
                          <div className="font-mono text-xs font-semibold text-primary mt-0.5">{item.taxId}</div>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          item.badgeVariant === "primary"
                            ? "bg-primary-fixed text-primary-foreground-fixed-variant"
                            : "bg-secondary-container text-on-secondary-container"
                        }`}
                      >
                        {item.badgeText}
                      </span>
                    </div>
                    <div className="mt-2 text-[11px] text-on-surface-variant flex items-center justify-between">
                      <span>{item.legalEntity}</span>
                      <span className="text-outline">{item.note}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Billing & Pricing Tax Rules */}
            <div className="bg-surface-container-low rounded-2xl p-6 shadow-sm flex flex-col space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-headline text-lg font-bold text-on-surface">Billing &amp; Pricing Tax Rules</h3>
                  <p className="text-xs text-on-surface-variant mt-0.5">Real-time checkout tax evaluation parameters</p>
                </div>
                <PortalIcon name="tune" className="text-outline text-[20px]" />
              </div>

              <div className="space-y-4 pt-1">
                <div className="p-3.5 rounded-xl bg-surface flex items-start justify-between gap-3">
                  <div className="flex-1">
                    <div className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                      <span>Tax-inclusive Pricing</span>
                      <span
                        className={`px-1.5 py-0.2 rounded text-[10px] ${
                          taxInclusive
                            ? "bg-primary-fixed text-primary-foreground-fixed-variant"
                            : "bg-surface-container-high text-on-surface-variant"
                        }`}
                      >
                        {taxInclusive ? "Active" : "Off"}
                      </span>
                    </div>
                    <p className="text-[11px] text-on-surface-variant mt-1 leading-relaxed">
                      Catalog challenge prices exclude tax; calculated at checkout based on trader billing country IP &amp; tax proof.
                    </p>
                  </div>
                  <button
                    aria-checked={taxInclusive}
                    aria-label="Toggle Tax-inclusive Pricing"
                    className={`policy-toggle w-11 h-6 rounded-full transition-colors relative shrink-0 p-0.5 flex items-center ${
                      taxInclusive ? "bg-primary justify-end" : "bg-surface-container-highest justify-start"
                    }`}
                    role="switch"
                    type="button"
                    onClick={() => setTaxInclusive((v) => !v)}
                  >
                    <span
                      className={`w-5 h-5 rounded-full shadow-sm transform transition-transform ${
                        taxInclusive ? "bg-on-primary" : "bg-surface-container-lowest"
                      }`}
                    ></span>
                  </button>
                </div>

                <div className="p-3.5 rounded-xl bg-surface flex flex-col gap-2">
                  <label className="text-xs font-bold text-on-surface" htmlFor="fallback-jurisdiction-select">
                    Default Fallback Tax Jurisdiction
                  </label>
                  <div className="relative">
                    <select
                      className="w-full bg-surface-container-low text-xs font-medium text-on-surface px-3 py-2 rounded-lg appearance-none focus:outline-none focus:bg-surface-container cursor-pointer pe-8"
                      id="fallback-jurisdiction-select"
                      value={fallbackJurisdiction}
                      onChange={(e) => setFallbackJurisdiction(e.target.value)}
                    >
                      <option>🇬🇧 United Kingdom (GB) — 20.00% VAT (HQ Standard)</option>
                      <option>🇩🇪 Germany (DE) — 19.00% VAT (EU Fallback)</option>
                      <option>🇺🇸 United States (US-DE) — 0.00% Delaware (US Base)</option>
                      <option>🇨🇭 Switzerland (CH) — 8.10% MWST</option>
                    </select>
                    <PortalIcon name="expand_more" className="absolute end-2.5 top-1/2 -translate-y-1/2 text-outline pointer-events-none text-[16px]" />
                  </div>
                  <p className="text-[11px] text-on-surface-variant leading-relaxed">
                    Applied when trader geo-IP resolution fails and no billing address is supplied during initial checkout intent.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-surface flex items-start justify-between gap-3">
                  <div className="flex-1">
                    <div className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                      <span>Reverse-Charge Mechanism</span>
                      <span
                        className={`px-1.5 py-0.2 rounded text-[10px] ${
                          reverseChargeGlobal
                            ? "bg-primary-fixed text-primary-foreground-fixed-variant"
                            : "bg-surface-container-high text-on-surface-variant"
                        }`}
                      >
                        {reverseChargeGlobal ? "Active" : "Off"}
                      </span>
                    </div>
                    <p className="text-[11px] text-on-surface-variant mt-1 leading-relaxed">
                      Automatically apply 0% B2B reverse charge when valid EU VAT / GST ID is provided by corporate trader account.
                    </p>
                  </div>
                  <button
                    aria-checked={reverseChargeGlobal}
                    aria-label="Toggle Reverse-Charge Mechanism"
                    className={`policy-toggle w-11 h-6 rounded-full transition-colors relative shrink-0 p-0.5 flex items-center ${
                      reverseChargeGlobal ? "bg-primary justify-end" : "bg-surface-container-highest justify-start"
                    }`}
                    role="switch"
                    type="button"
                    onClick={() => setReverseChargeGlobal((v) => !v)}
                  >
                    <span
                      className={`w-5 h-5 rounded-full shadow-sm transform transition-transform ${
                        reverseChargeGlobal ? "bg-on-primary" : "bg-surface-container-lowest"
                      }`}
                    ></span>
                  </button>
                </div>

                <div className="p-3.5 rounded-xl bg-surface flex items-start justify-between gap-3">
                  <div className="flex-1">
                    <div className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                      <span>Tax-Exempt Traders Handling</span>
                      <span
                        className={`px-1.5 py-0.2 rounded text-[10px] ${
                          taxExemptInstitutional
                            ? "bg-primary-fixed text-primary-foreground-fixed-variant"
                            : "bg-surface-container-high text-on-surface-variant"
                        }`}
                      >
                        {taxExemptInstitutional ? "Active" : "Off"}
                      </span>
                    </div>
                    <p className="text-[11px] text-on-surface-variant mt-1 leading-relaxed">
                      Permit verified institutional accounts (Tier 3 Funded / Sovereign Desks) to bypass consumer sales taxes.
                    </p>
                  </div>
                  <button
                    aria-checked={taxExemptInstitutional}
                    aria-label="Toggle Tax-Exempt Traders Handling"
                    className={`policy-toggle w-11 h-6 rounded-full transition-colors relative shrink-0 p-0.5 flex items-center ${
                      taxExemptInstitutional ? "bg-primary justify-end" : "bg-surface-container-highest justify-start"
                    }`}
                    role="switch"
                    type="button"
                    onClick={() => setTaxExemptInstitutional((v) => !v)}
                  >
                    <span
                      className={`w-5 h-5 rounded-full shadow-sm transform transition-transform ${
                        taxExemptInstitutional ? "bg-on-primary" : "bg-surface-container-lowest"
                      }`}
                    ></span>
                  </button>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between border-t-0">
                <div className="flex items-center gap-1.5 text-[11px] text-on-surface-variant font-medium">
                  <span className="w-2 h-2 rounded-full bg-primary"></span>
                  <span>Auto-synced to Engine</span>
                </div>
                <button
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90 active:scale-95 transition-all shadow-sm"
                  id="btnSavePolicies"
                  type="button"
                  onClick={handleSavePolicies}
                >
                  Save Tax Policies
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Statutory Filing Schedule */}
        <div className="bg-surface-container-low rounded-2xl p-6 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="font-headline text-xl font-bold text-on-surface">
                Tax Collected &amp; Statutory Filing Schedule
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Summary of gross sales tax, VAT, and GST collected across accounting periods awaiting audit sign-off and official remittance.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="relative">
                <select
                  aria-label="Fiscal Year Filter"
                  className="bg-surface text-xs font-semibold text-on-surface px-3 py-2 rounded-xl appearance-none focus:outline-none focus:bg-surface-container pe-8 cursor-pointer"
                  value={fiscalYearFilter}
                  onChange={(e) => setFiscalYearFilter(e.target.value as "All" | "FY 2025" | "FY 2024")}
                >
                  <option value="All">All Fiscal Years (2024–2025)</option>
                  <option value="FY 2025">FY 2025 Current</option>
                  <option value="FY 2024">FY 2024 Prior</option>
                </select>
                <PortalIcon name="expand_more" className="absolute end-2.5 top-1/2 -translate-y-1/2 text-outline pointer-events-none text-[16px]" />
              </div>
              <button
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface text-on-surface hover:bg-surface-container text-xs font-semibold transition-all"
                type="button"
                onClick={() => setSelectedFilingId(filings[1]?.id ?? filings[0]?.id ?? null)}
              >
                <PortalIcon name="folder_zip" className="text-[16px] text-primary" />
                <span>Export Filing Packet</span>
              </button>
            </div>
          </div>

          <div className="mt-6 overflow-x-auto -mx-6 px-6">
            <table className="w-full text-start border-collapse">
              <thead>
                <tr className="text-[11px] font-bold uppercase tracking-wider font-label text-outline bg-surface-container/60 rounded-xl">
                  <th className="py-3 px-3.5 rounded-s-xl">Period</th>
                  <th className="py-3 px-3">Region / Jurisdiction</th>
                  <th className="py-3 px-3 text-end">Taxable Gross Amount</th>
                  <th className="py-3 px-3 text-end">Tax Collected</th>
                  <th className="py-3 px-3 text-center">Filing Status</th>
                  <th className="py-3 px-3">Filing Date / Deadline</th>
                  <th className="py-3 px-3 text-end rounded-e-xl">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y-0 text-xs text-on-surface divide-transparent">
                {filteredFilings.map((filing) => {
                  const isDue = filing.status === "Due Soon";
                  const isFlagged = filing.status === "Flagged";
                  return (
                    <tr
                      key={filing.id}
                      className={`hover:bg-surface-container/40 transition-colors ${isDue ? "bg-surface-container/20" : ""}`}
                    >
                      <td className="py-3.5 px-3.5">
                        <div className="font-bold text-on-surface">{filing.period}</div>
                        <div className={`text-[11px] font-mono ${isDue ? "text-tertiary font-semibold" : "text-on-surface-variant"}`}>
                          {filing.subLabel}
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-2">
                          <span className="text-lg">{filing.flag}</span>
                          <div>
                            <div className="font-semibold text-on-surface">{filing.jurisdiction}</div>
                            <div className="text-[11px] text-outline">{filing.formSub}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-end font-mono font-semibold text-on-surface">
                        ${filing.taxableGross.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                      </td>
                      <td
                        className={`py-3.5 px-3 text-right font-mono font-bold text-sm ${
                          isDue ? "text-on-surface" : "text-primary"
                        }`}
                      >
                        ${filing.taxCollected.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            isFlagged
                              ? "bg-error-container text-error"
                              : isDue
                                ? "bg-tertiary-fixed text-on-tertiary-fixed-variant"
                                : "bg-primary-fixed text-primary-foreground-fixed-variant"
                          }`}
                        >
                          <PortalIcon
                            name={isFlagged ? "flag" : isDue ? "notification_important" : "check_circle"}
                            className="text-[13px]"
                          />
                          {filing.status}
                        </span>
                      </td>
                      <td
                        className={`py-3.5 px-3 font-mono text-[11px] ${
                          isDue ? "text-tertiary font-semibold" : "text-on-surface-variant"
                        }`}
                      >
                        {filing.dateText}
                      </td>
                      <td className="py-3.5 px-3 text-end">
                        {isDue ? (
                          <button
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold transition-all shadow-sm"
                            type="button"
                            onClick={() => setSelectedFilingId(filing.id)}
                          >
                            <PortalIcon name="send" className="text-[15px]" />
                            <span>File Now</span>
                          </button>
                        ) : (
                          <button
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-all"
                            type="button"
                            onClick={() => setSelectedFilingId(filing.id)}
                          >
                            <PortalIcon name="visibility" className="text-[15px] text-muted-foreground" />
                            <span>View Filing</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer Attestation */}
        <div className="rounded-2xl bg-surface-container-low p-5 shadow-sm text-xs text-on-surface-variant flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-surface-container-high flex items-center justify-center text-primary shrink-0">
              <PortalIcon name="security" className="text-[20px]" />
            </div>
            <div>
              <div className="font-bold text-on-surface">
                SEC Rule 17a-4 Electronic Records Attestation &amp; OECD BEPS Pillar One &amp; Two Tax Rules
              </div>
              <div className="font-mono text-[11px] text-outline mt-0.5 flex flex-wrap items-center gap-x-2">
                <span>SHA-256 Merkle Root:</span>
                <span className="text-on-surface font-semibold">0x7a91c28f4e0918b8192a34fc897103eb90184</span>
                <span>·</span>
                <span>Double-Entry Reconciled</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 self-end md:self-auto font-mono text-[11px] text-outline">
            <PortalIcon name="schedule" className="text-[14px] text-primary" />
            <span>Ledger Timestamp: 2025-05-18T14:29:40 UTC</span>
          </div>
        </div>
      </div>

      {/* Drawer 1: Configure Statutory Tax Rate */}
      {rateSheetOpen && (
        <>
          <div
            className="fixed inset-0 bg-[#1a2e22]/45 backdrop-blur-[3px] z-50 transition-opacity duration-300"
            id="backdrop"
            onClick={() => setRateSheetOpen(false)}
          ></div>
          <aside
            aria-label="Configure Statutory Tax Rate"
            className="fixed top-0 end-0 h-screen w-full max-w-[700px] bg-surface-container-lowest shadow-2xl z-50 flex flex-col transition-transform duration-300 transform translate-x-0 overflow-hidden"
            id="tax-sheet"
            role="dialog"
          >
            <div className="bg-surface-container-low px-8 pt-7 pb-6 relative shrink-0">
              <div className="flex items-center justify-between gap-4 mb-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-[11px] font-mono tracking-wider font-bold text-muted-foreground uppercase bg-surface-container-high px-2.5 py-1 rounded-md">
                    JURISDICTION TAX RULES // SEC RULE 17A-4 &amp; OECD BEPS COMPLIANT
                  </span>
                  <span className="inline-flex items-center gap-1.5 bg-primary/15 text-primary text-[11px] font-bold px-2.5 py-1 rounded-full">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                    ACTIVE ENGINE SYNC
                  </span>
                </div>
                <button
                  aria-label="Close drawer"
                  className="w-9 h-9 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant transition-colors"
                  id="close-drawer"
                  title="Close drawer"
                  type="button"
                  onClick={() => setRateSheetOpen(false)}
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>
              <h2 className="font-headline text-2xl font-bold tracking-tight text-on-surface leading-tight">
                {editingRuleId ? `Edit Statutory Tax Rate (${editingRuleId})` : "Configure Statutory Tax Rate"}
              </h2>
              <p className="text-xs text-on-surface-variant font-body mt-1.5 leading-relaxed">
                Define statutory jurisdiction tax rules, compound thresholds, and pass-through exemptions for automated checkout &amp; challenge billing.
              </p>
            </div>

            <div className="flex-1 overflow-y-auto px-8 py-6 space-y-8 bg-surface-container-lowest">
              <section className="space-y-4">
                <div className="flex items-center gap-2 pb-2">
                  <span className="w-6 h-6 rounded-md bg-primary/10 text-primary flex items-center justify-center text-xs font-bold">
                    1
                  </span>
                  <h3 className="font-headline text-sm font-bold uppercase tracking-wider text-on-surface">
                    Jurisdiction &amp; Classification
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5 sm:col-span-2">
                    <label
                      className="block text-xs font-label font-bold text-on-surface uppercase tracking-wider"
                      htmlFor="authority-select"
                    >
                      Statutory Tax Authority &amp; Country
                    </label>
                    <div className="relative flex items-center bg-surface-container-low rounded-xl px-3.5 py-2.5">
                      <span className="text-xl me-2.5">{selectedAuthority.flag}</span>
                      <div className="flex-1 min-w-0">
                        <select
                          className="w-full bg-transparent text-xs font-semibold text-on-surface appearance-none focus:outline-none cursor-pointer pe-6"
                          id="authority-select"
                          value={formAuthorityCode}
                          onChange={(e) => setFormAuthorityCode(e.target.value)}
                        >
                          {AUTHORITY_OPTIONS.map((opt) => (
                            <option key={opt.code} value={opt.code}>
                              {opt.country} ({opt.authority}) — [{opt.code}]
                            </option>
                          ))}
                        </select>
                        <div className="text-[11px] text-on-surface-variant truncate">{selectedAuthority.sub}</div>
                      </div>
                      <PortalIcon name="expand_more" className="text-outline text-[18px] pointer-events-none" />
                    </div>
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="block text-xs font-label font-bold text-on-surface uppercase tracking-wider">
                      Tax Regime Model
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-surface-container-low rounded-xl text-center text-xs font-medium">
                      {(["VAT", "GST", "Sales Tax", "Withholding"] as TaxRegime[]).map((regime) => {
                        const active = formRegime === regime;
                        return (
                          <button
                            key={regime}
                            className={`py-2 px-2 rounded-lg transition-all flex items-center justify-center gap-1 ${
                              active
                                ? "bg-surface-container-lowest text-primary font-bold shadow-sm"
                                : "text-on-surface-variant hover:text-on-surface"
                            }`}
                            type="button"
                            onClick={() => setFormRegime(regime)}
                          >
                            <span>{regime}</span>
                            {regime === "VAT" && (
                              <span className="text-[10px] text-on-surface-variant font-normal hidden sm:inline">
                                (EU/UK)
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-label font-bold text-on-surface uppercase tracking-wider">
                        Statutory Rule Identifier
                      </label>
                      <span className="text-[11px] text-on-surface-variant">Auto-generated ledger key</span>
                    </div>
                    <div className="flex items-center justify-between bg-surface-container rounded-xl px-4 py-2.5 font-mono text-xs text-on-surface">
                      <div className="flex items-center gap-2">
                        <PortalIcon name="fingerprint" className="text-primary text-[16px]" />
                        <span className="font-bold tracking-wider" id="rule-key">
                          {editingRuleId ?? generatedRuleKey}
                        </span>
                      </div>
                      <button
                        className="text-on-surface-variant hover:text-primary transition-colors flex items-center gap-1 text-[11px] font-sans"
                        id="copy-btn"
                        type="button"
                        onClick={() => handleCopyText(editingRuleId ?? generatedRuleKey, "Rule identifier")}
                      >
                        <PortalIcon name="content_copy" className="text-[16px]" />
                        <span id="copy-text">Copy Key</span>
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              <section className="space-y-4 pt-2">
                <div className="flex items-center gap-2 pb-2">
                  <span className="w-6 h-6 rounded-md bg-primary/10 text-primary flex items-center justify-center text-xs font-bold">
                    2
                  </span>
                  <h3 className="font-headline text-sm font-bold uppercase tracking-wider text-on-surface">
                    Rate &amp; Temporal Boundaries
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      className="block text-xs font-label font-bold text-on-surface uppercase tracking-wider"
                      htmlFor="rate-percent-input"
                    >
                      Statutory Standard Rate
                    </label>
                    <div className="relative rounded-xl bg-surface-container-low flex items-center">
                      <input
                        className="w-full bg-transparent px-4 py-2.5 text-sm font-mono font-bold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary rounded-xl"
                        id="rate-percent-input"
                        type="text"
                        value={formRateStr}
                        onChange={(e) => setFormRateStr(e.target.value)}
                      />
                      <div className="pe-4 text-xs font-mono font-bold text-on-surface-variant">%</div>
                    </div>
                    <span className="text-[11px] text-on-surface-variant">
                      Standard rate enforced per {selectedAuthority.authority}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      className="block text-xs font-label font-bold text-on-surface uppercase tracking-wider"
                      htmlFor="effective-date-input"
                    >
                      Effective Inception Date
                    </label>
                    <div className="relative rounded-xl bg-surface-container-low flex items-center px-3.5 py-2.5">
                      <PortalIcon name="calendar_today" className="text-outline text-[18px] me-2" />
                      <input
                        className="w-full bg-transparent text-xs font-medium text-on-surface focus:outline-none"
                        id="effective-date-input"
                        type="text"
                        value={formEffectiveDate}
                        onChange={(e) => setFormEffectiveDate(e.target.value)}
                      />
                      <span className="text-[10px] font-mono uppercase bg-primary-container/40 text-primary-foreground-fixed-variant px-1.5 py-0.5 rounded font-bold">
                        00:00 UTC
                      </span>
                    </div>
                    <span className="text-[11px] text-on-surface-variant">Fiscal cutoff applied to ledger journals</span>
                  </div>

                  <div className="sm:col-span-2 bg-surface-container-low p-4 rounded-xl space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <div className="text-xs font-bold text-on-surface">Perpetual / Ongoing (No Expiry)</div>
                        <div className="text-[11px] text-on-surface-variant">
                          Tax rate continues until statutory policy overhaul is legislated.
                        </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          checked={formPerpetual}
                          className="sr-only peer"
                          id="toggle-expiry"
                          type="checkbox"
                          onChange={(e) => setFormPerpetual(e.target.checked)}
                        />
                        <div className="w-11 h-6 bg-surface-container-highest peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                      </label>
                    </div>
                    <div className="flex items-center gap-3 pt-2">
                      <label className="text-xs font-medium text-on-surface-variant" htmlFor="expiry-date-input">
                        Specified Expiry Date:
                      </label>
                      {formPerpetual ? (
                        <div className="flex-1 max-w-[200px] bg-surface-container px-3 py-1.5 rounded-lg text-xs font-mono text-outline cursor-not-allowed">
                          — (Perpetual Schedule)
                        </div>
                      ) : (
                        <input
                          className="flex-1 max-w-[200px] bg-surface px-3 py-1.5 rounded-lg text-xs font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                          id="expiry-date-input"
                          type="text"
                          value={formExpiryDate}
                          onChange={(e) => setFormExpiryDate(e.target.value)}
                        />
                      )}
                    </div>
                  </div>

                  <div className="sm:col-span-2 bg-surface-container-low p-4 rounded-xl flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                        <span>Compound on Preceding Statutory Taxes</span>
                        <span className="text-[10px] font-mono uppercase bg-surface-container-high text-on-surface-variant px-1.5 py-0.2 rounded font-semibold">
                          Tiered
                        </span>
                      </div>
                      <p className="text-[11px] text-on-surface-variant leading-relaxed">
                        When enabled, tax calculates on top of customs/excise levies. Standard VAT computes against net basis before cascading duties.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                      <input
                        checked={formCompound}
                        className="sr-only peer"
                        type="checkbox"
                        onChange={(e) => setFormCompound(e.target.checked)}
                      />
                      <div className="w-11 h-6 bg-surface-container-highest peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                    </label>
                  </div>
                </div>
              </section>

              <section className="space-y-4 pt-2">
                <div className="flex items-center gap-2 pb-2">
                  <span className="w-6 h-6 rounded-md bg-primary/10 text-primary flex items-center justify-center text-xs font-bold">
                    3
                  </span>
                  <h3 className="font-headline text-sm font-bold uppercase tracking-wider text-on-surface">
                    B2B &amp; Exemption Governance
                  </h3>
                </div>
                <div className="space-y-4">
                  <div className="bg-primary/5 p-4 rounded-xl flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-on-surface">Enable B2B Reverse Charge Treatment</span>
                        <span className="bg-primary/20 text-primary font-bold text-[10px] px-2 py-0.5 rounded-full">
                          VIES / HMRC Validated
                        </span>
                      </div>
                      <p className="text-[11px] text-on-surface-variant leading-relaxed">
                        Applies 0% rate when a valid VIES or HMRC VAT ID is verified at checkout. Generates reverse-charge compliance note on final tax invoice.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
                      <input
                        checked={formReverseCharge}
                        className="sr-only peer"
                        type="checkbox"
                        onChange={(e) => setFormReverseCharge(e.target.checked)}
                      />
                      <div className="w-11 h-6 bg-surface-container-highest peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                    </label>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-label font-bold text-on-surface uppercase tracking-wider">
                      Applicable Product Classifications &amp; Exemption Grid
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="flex items-start gap-3 p-3 rounded-xl bg-surface-container-low hover:bg-surface-container cursor-pointer transition-colors">
                        <input
                          checked={formProducts.evaluations}
                          className="mt-0.5 rounded text-primary focus:ring-0 w-4 h-4 bg-surface accent-primary"
                          type="checkbox"
                          onChange={(e) => setFormProducts((p) => ({ ...p, evaluations: e.target.checked }))}
                        />
                        <div className="space-y-0.5">
                          <div className="text-xs font-bold text-on-surface">Challenge Evaluation Accounts</div>
                          <div className="text-[11px] text-on-surface-variant">Tier 1 &amp; Tier 2 Trader Assessments</div>
                        </div>
                      </label>
                      <label className="flex items-start gap-3 p-3 rounded-xl bg-surface-container-low hover:bg-surface-container cursor-pointer transition-colors">
                        <input
                          checked={formProducts.retainers}
                          className="mt-0.5 rounded text-primary focus:ring-0 w-4 h-4 bg-surface accent-primary"
                          type="checkbox"
                          onChange={(e) => setFormProducts((p) => ({ ...p, retainers: e.target.checked }))}
                        />
                        <div className="space-y-0.5">
                          <div className="text-xs font-bold text-on-surface">Monthly Desk Seat Retainers</div>
                          <div className="text-[11px] text-on-surface-variant">Platform seat leases &amp; API keys</div>
                        </div>
                      </label>
                      <label className="flex items-start gap-3 p-3 rounded-xl bg-surface-container-low hover:bg-surface-container cursor-pointer transition-colors">
                        <input
                          checked={formProducts.addons}
                          className="mt-0.5 rounded text-primary focus:ring-0 w-4 h-4 bg-surface accent-primary"
                          type="checkbox"
                          onChange={(e) => setFormProducts((p) => ({ ...p, addons: e.target.checked }))}
                        />
                        <div className="space-y-0.5">
                          <div className="text-xs font-bold text-on-surface">Platform Add-ons &amp; Boosts</div>
                          <div className="text-[11px] text-on-surface-variant">Reset codes, leverage add-ons, news packs</div>
                        </div>
                      </label>
                      <label className="flex items-start gap-3 p-3 rounded-xl bg-surface-container-low hover:bg-surface-container cursor-pointer transition-colors">
                        <input
                          checked={formProducts.escrow}
                          className="mt-0.5 rounded text-primary focus:ring-0 w-4 h-4 bg-surface accent-primary"
                          type="checkbox"
                          onChange={(e) => setFormProducts((p) => ({ ...p, escrow: e.target.checked }))}
                        />
                        <div className="space-y-0.5">
                          <div className="text-xs font-bold text-on-surface">Institutional Escrow Fees</div>
                          <div className="text-[11px] text-on-surface-variant">Liquidity reserve custodian fee clearing</div>
                        </div>
                      </label>
                    </div>
                  </div>
                </div>
              </section>

              <section className="space-y-4 pt-2">
                <div className="flex items-center gap-2 pb-2">
                  <span className="w-6 h-6 rounded-md bg-primary/10 text-primary flex items-center justify-center text-xs font-bold">
                    4
                  </span>
                  <h3 className="font-headline text-sm font-bold uppercase tracking-wider text-on-surface">
                    General Ledger (GL) Destination Mapping
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5 sm:col-span-2">
                    <label
                      className="block text-xs font-label font-bold text-on-surface uppercase tracking-wider"
                      htmlFor="payable-gl-select"
                    >
                      Tax Payable GL Account (Balance Sheet Liability)
                    </label>
                    <div className="relative bg-surface-container-low rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <PortalIcon name="account_balance" className="text-primary text-[18px] shrink-0" />
                      <select
                        className="w-full bg-transparent text-xs font-semibold text-on-surface appearance-none focus:outline-none cursor-pointer"
                        id="payable-gl-select"
                        value={formPayableGl}
                        onChange={(e) => setFormPayableGl(e.target.value)}
                      >
                        <option>GL #2030-01 — Statutory VAT Payable (HMRC UK)</option>
                        <option>GL #2030-02 — EU OSS VAT Payable (BZSt DE)</option>
                        <option>GL #2030-03 — Swiss MWST Payable (ESTV)</option>
                        <option>GL #2030-05 — GCC FTA VAT Payable</option>
                        <option>GL #2032-01 — ATO GST Output Payable</option>
                        <option>GL #2035-01 — US State Sales Tax Clearing</option>
                      </select>
                      <PortalIcon name="unfold_more" className="text-outline text-[18px] pointer-events-none shrink-0" />
                    </div>
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <label
                      className="block text-xs font-label font-bold text-on-surface uppercase tracking-wider"
                      htmlFor="contra-gl-select"
                    >
                      Contra / Input VAT Reclaim Clearing Account
                    </label>
                    <div className="relative bg-surface-container-low rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <PortalIcon name="swap_horiz" className="text-tertiary text-[18px] shrink-0" />
                      <select
                        className="w-full bg-transparent text-xs font-semibold text-on-surface appearance-none focus:outline-none cursor-pointer"
                        id="contra-gl-select"
                        value={formContraGl}
                        onChange={(e) => setFormContraGl(e.target.value)}
                      >
                        <option>GL #1200-04 — Input VAT Reclaim Clearing</option>
                        <option>GL #1200-05 — US Nexus Offset Clearing</option>
                        <option>GL #1200-06 — APAC GST Input Credit</option>
                      </select>
                      <PortalIcon name="unfold_more" className="text-outline text-[18px] pointer-events-none shrink-0" />
                    </div>
                  </div>
                </div>
              </section>

              <section className="space-y-4 pt-2 pb-6">
                <div className="flex items-center gap-2 pb-2">
                  <span className="w-6 h-6 rounded-md bg-primary/10 text-primary flex items-center justify-center text-xs font-bold">
                    5
                  </span>
                  <h3 className="font-headline text-sm font-bold uppercase tracking-wider text-on-surface">
                    Audit Justification &amp; Cryptographic Attestation
                  </h3>
                </div>
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label
                      className="block text-xs font-label font-bold text-on-surface uppercase tracking-wider"
                      htmlFor="regulatory-memo"
                    >
                      Mandatory Regulatory Memo
                    </label>
                    <textarea
                      className="w-full bg-surface-container-low p-3.5 text-xs text-on-surface rounded-xl focus:outline-none focus:ring-2 focus:ring-primary font-body leading-relaxed"
                      id="regulatory-memo"
                      rows={2}
                      value={formMemo}
                      onChange={(e) => setFormMemo(e.target.value)}
                    />
                  </div>
                  <div className="bg-surface-container p-4 rounded-xl flex items-start gap-3">
                    <PortalIcon name="verified_user" className="text-primary text-[20px] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-on-surface">Cryptographic Policy Immutability</div>
                      <div className="text-[11px] text-on-surface-variant font-mono">
                        Will be signed by HSM Key <span className="text-on-surface font-semibold">0x7a91c28f9d02e41c</span>{" "}
                        and logged to WORM compliance store under ledger block{" "}
                        <span className="text-on-surface font-semibold">#940,211</span>.
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            </div>

            <div className="bg-surface-container-low px-8 py-4 shrink-0 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-[0_-4px_16px_rgba(46,50,48,0.04)]">
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  className="w-1/2 sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                  id="cancel-btn"
                  type="button"
                  onClick={() => setRateSheetOpen(false)}
                >
                  Cancel
                </button>
                <button
                  className="w-1/2 sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold text-tertiary bg-tertiary-container/30 hover:bg-tertiary-container/50 transition-colors flex items-center justify-center gap-1.5"
                  type="button"
                  onClick={handleTestRateSimulation}
                >
                  <PortalIcon name="science" className="text-[16px]" />
                  <span>Test Rate Simulation</span>
                </button>
              </div>
              <button
                className="w-full sm:w-auto bg-primary hover:bg-[#3f6d4d] text-primary-foreground px-6 py-2.5 rounded-xl font-semibold text-xs transition-all shadow-sm flex items-center justify-center gap-2"
                id="save-btn"
                type="button"
                onClick={handleSaveTaxRate}
              >
                <PortalIcon name="check_circle" className="text-[18px]" />
                <span>Save &amp; Deploy Tax Rate →</span>
              </button>
            </div>
          </aside>
        </>
      )}

      {/* Drawer 2: Statutory Tax Filing Packet */}
      {selectedFiling && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-on-surface/40 backdrop-blur-[4px] transition-opacity duration-300"
          id="statutory-modal-overlay"
          onClick={() => setSelectedFilingId(null)}
        >
          <div
            aria-label="Statutory Filing Packet"
            className="relative w-full max-w-[740px] h-full bg-surface shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-right duration-300"
            role="dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-8 pt-7 pb-5 bg-surface-container-low shrink-0 relative">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface-container-high text-[11px] font-label font-bold tracking-wider text-on-surface-variant uppercase">
                      <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                      Statutory Filing Packet // Audit Attestation
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-secondary-container text-on-secondary-container text-[11px] font-label font-bold tracking-wide">
                      <PortalIcon name="pending_actions" className="text-[14px]" />
                      {selectedFiling.status === "Due Soon"
                        ? "AWAITING DISBURSEMENT & REMITTANCE"
                        : selectedFiling.status.toUpperCase()}
                    </span>
                  </div>
                  <div>
                    <h2 className="text-2xl font-headline font-bold text-on-surface leading-tight">
                      {selectedFiling.jurisdiction} Return — {selectedFiling.period}
                    </h2>
                    <p className="text-xs text-on-surface-variant font-body mt-1 leading-relaxed">
                      {selectedFiling.formSub} reconciliation snapshot, gross collections, input deductible credits, and statutory settlement approval.
                    </p>
                  </div>
                </div>
                <button
                  aria-label="Close modal"
                  className="p-2 rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                  id="modal-close-trigger"
                  type="button"
                  onClick={() => setSelectedFilingId(null)}
                >
                  <PortalIcon name="close" className="text-[22px]" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-6">
                <div className="bg-surface-container rounded-xl p-4 flex flex-col justify-between">
                  <span className="text-[11px] font-label font-bold uppercase tracking-wider text-outline">
                    Net Tax Due / Remittance
                  </span>
                  <div className="mt-2">
                    <div className="text-xl font-headline font-bold text-on-surface tracking-tight leading-none">
                      {selectedFiling.netRemittanceLocal}
                    </div>
                    <div className="text-[11px] font-body text-outline mt-1 font-medium">
                      ≈ ${selectedFiling.netRemittanceUsd.toLocaleString("en-US", { minimumFractionDigits: 2 })} USD eq.
                    </div>
                  </div>
                  <div className="mt-2 pt-2 text-[10px] font-label font-semibold text-primary flex items-center gap-1">
                    <PortalIcon name="verified" className="text-[13px]" />
                    Reconciled to GL #2030
                  </div>
                </div>
                <div className="bg-surface-container rounded-xl p-4 flex flex-col justify-between">
                  <span className="text-[11px] font-label font-bold uppercase tracking-wider text-outline">
                    Taxable Output Gross
                  </span>
                  <div className="mt-2">
                    <div className="text-xl font-headline font-bold text-on-surface tracking-tight leading-none">
                      ${selectedFiling.taxableGross.toLocaleString("en-US", { minimumFractionDigits: 2 })}{" "}
                      <span className="text-xs font-normal text-on-surface-variant">USD</span>
                    </div>
                    <div className="text-[11px] font-body text-on-surface-variant mt-1">
                      {selectedFiling.period} Eligible Sales
                    </div>
                  </div>
                  <div className="mt-2 pt-2 text-[10px] font-label text-on-surface-variant font-medium">
                    {selectedFiling.invoiceCount}
                  </div>
                </div>
                <div className="bg-surface-container rounded-xl p-4 flex flex-col justify-between">
                  <span className="text-[11px] font-label font-bold uppercase tracking-wider text-outline">
                    Filing Deadline
                  </span>
                  <div className="mt-2">
                    <div className="text-lg font-headline font-bold text-on-surface tracking-tight leading-none">
                      {selectedFiling.deadlineLabel}
                    </div>
                    <div className="text-[11px] font-body text-outline mt-1">Statutory End of Period</div>
                  </div>
                  <div className="mt-2 pt-2">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-label font-bold">
                      <PortalIcon name="schedule" className="text-[12px]" />
                      {selectedFiling.daysRemainingText}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-8 py-6 space-y-6">
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-primary"></span>
                    <h3 className="text-xs font-label font-bold uppercase tracking-wider text-on-surface">
                      Summary of Filing Boxes ({selectedFiling.authorityShort})
                    </h3>
                  </div>
                  <span className="text-[11px] font-label text-outline">Entity: {selectedFiling.entityVatLabel}</span>
                </div>
                <div className="bg-surface-container-low rounded-xl overflow-hidden p-2 space-y-1.5">
                  <div className="grid grid-cols-12 gap-3 p-3 rounded-lg bg-surface hover:bg-surface-container-high transition-colors items-center">
                    <div className="col-span-2 sm:col-span-1">
                      <span className="inline-block px-2 py-1 rounded bg-surface-container-highest text-xs font-bold font-label text-on-surface text-center w-full">
                        Box 1
                      </span>
                    </div>
                    <div className="col-span-7 sm:col-span-8">
                      <div className="text-xs font-semibold text-on-surface leading-snug">
                        Tax due on sales and other outputs
                      </div>
                      <div className="text-[11px] text-on-surface-variant font-body">
                        Direct card checkouts, sim trader fee components, evaluations
                      </div>
                    </div>
                    <div className="col-span-3 text-end">
                      <span className="text-xs font-bold font-headline text-on-surface">
                        ${selectedFiling.taxCollected.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-12 gap-3 p-3 rounded-lg bg-surface hover:bg-surface-container-high transition-colors items-center">
                    <div className="col-span-2 sm:col-span-1">
                      <span className="inline-block px-2 py-1 rounded bg-primary-fixed text-xs font-bold font-label text-primary-foreground-fixed-variant text-center w-full">
                        Box 4
                      </span>
                    </div>
                    <div className="col-span-7 sm:col-span-8">
                      <div className="text-xs font-semibold text-on-surface leading-snug">
                        Input tax credits reclaimed on infrastructure
                      </div>
                      <div className="text-[11px] text-on-surface-variant font-body">
                        Equinix LD4 colocation, market data feeds, AWS EMEA
                      </div>
                    </div>
                    <div className="col-span-3 text-end">
                      <span className="text-xs font-bold font-headline text-primary">
                        -$
                        {Math.max(0, selectedFiling.taxCollected - selectedFiling.netRemittanceUsd).toLocaleString(
                          "en-US",
                          { minimumFractionDigits: 2 }
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-12 gap-3 p-3 rounded-lg bg-primary-container/20 items-center">
                    <div className="col-span-2 sm:col-span-1">
                      <span className="inline-block px-2 py-1 rounded bg-primary text-xs font-bold font-label text-primary-foreground text-center w-full">
                        Box 5
                      </span>
                    </div>
                    <div className="col-span-7 sm:col-span-8">
                      <div className="text-xs font-bold text-on-surface leading-snug">
                        Net remittance due to {selectedFiling.authorityShort}
                      </div>
                      <div className="text-[11px] text-on-surface-variant font-body">
                        Authoritative balance scheduled for Automated Bacs / CHAPS
                      </div>
                    </div>
                    <div className="col-span-3 text-end">
                      <span className="text-sm font-bold font-headline text-on-surface">
                        ${selectedFiling.netRemittanceUsd.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-label font-bold uppercase tracking-wider text-on-surface">
                    Dual-Controller Sign-Off &amp; Statutory Attestation
                  </h3>
                  <span className="text-[11px] font-label text-outline">Tier 1 Multi-Sig Required</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-surface-container p-4 rounded-xl space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-label font-bold uppercase tracking-wider text-primary">
                        1st Controller Sign-Off
                      </span>
                      <PortalIcon name="verified" className="text-primary text-[18px]" />
                    </div>
                    <div className="font-bold text-sm text-on-surface">Marcus Vance</div>
                    <div className="text-xs text-on-surface-variant font-body">Chief Risk Officer • Desk Principal</div>
                    <div className="text-[11px] font-label text-primary font-semibold pt-1">
                      Signed May 18, 2025 • 11:24 UTC ✓
                    </div>
                  </div>
                  <div className="bg-secondary-container/40 p-4 rounded-xl space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-label font-bold uppercase tracking-wider text-on-secondary-container">
                        2nd Controller Sign-Off
                      </span>
                      <PortalIcon
                        name={selectedFiling.status === "Filed & Settled" ? "verified" : "hourglass_top"}
                        className="text-tertiary text-[18px]"
                      />
                    </div>
                    <div className="font-bold text-sm text-on-surface">
                      {selectedFiling.status === "Filed & Settled"
                        ? "Elena Rostova (Treasury Head)"
                        : "Pending Second Desk Officer"}
                    </div>
                    <div className="text-xs text-on-surface-variant font-body">Authorized Statutory Signatory</div>
                    <div className="text-[11px] font-label text-tertiary font-semibold pt-1 flex items-center gap-1">
                      {selectedFiling.status === "Filed & Settled" ? (
                        <span>Counter-Signed &amp; Archived ✓</span>
                      ) : (
                        <>
                          <span className="w-1.5 h-1.5 rounded-full bg-tertiary animate-ping"></span>
                          <span>Awaiting Counter-Execution</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </section>

              <section className="bg-surface-container-high rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-label font-bold uppercase tracking-wider text-on-surface-variant">
                    Cryptographic Merkle Root Proof
                  </span>
                  <span className="text-[11px] font-label text-outline">SHA-256 Ledger State Seal</span>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-surface p-3 rounded-lg">
                  <div className="font-mono text-xs text-on-surface font-semibold truncate max-w-sm">
                    {selectedFiling.merkleRoot}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      className="px-2.5 py-1 text-xs font-label font-semibold text-on-surface-variant hover:text-on-surface bg-surface-container rounded flex items-center gap-1 transition-colors"
                      id="copy-hash-btn"
                      type="button"
                      onClick={() => handleCopyText(selectedFiling.merkleRoot, "Merkle root hash")}
                    >
                      <PortalIcon name="content_copy" className="text-[14px]" />
                      <span id="copy-btn-text">Copy Hash</span>
                    </button>
                    <button
                      className="px-2.5 py-1 text-xs font-label font-semibold text-primary bg-primary-fixed/50 hover:bg-primary-fixed rounded flex items-center gap-1 transition-colors"
                      type="button"
                      onClick={() => {
                        const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<StatutoryFiling id="${selectedFiling.id}">\n  <Jurisdiction>${selectedFiling.jurisdiction}</Jurisdiction>\n  <Period>${selectedFiling.period}</Period>\n  <TaxableGrossUSD>${selectedFiling.taxableGross.toFixed(2)}</TaxableGrossUSD>\n  <NetRemittanceUSD>${selectedFiling.netRemittanceUsd.toFixed(2)}</NetRemittanceUSD>\n  <MerkleRoot>${selectedFiling.merkleRoot}</MerkleRoot>\n</StatutoryFiling>`;
                        downloadTextBlob(`${selectedFiling.id.toLowerCase()}.xml`, xml, "application/xml;charset=utf-8");
                        toast({
                          title: "Filing XML exported",
                          description: `${selectedFiling.id.toLowerCase()}.xml downloaded.`,
                        });
                      }}
                    >
                      <PortalIcon name="code" className="text-[14px]" />
                      <span>Filing XML</span>
                    </button>
                  </div>
                </div>
              </section>
            </div>

            <div className="px-8 py-4 bg-surface-container-low shrink-0 flex flex-col sm:flex-row items-center justify-between gap-4">
              <button
                className="text-xs font-semibold text-on-surface-variant hover:text-on-surface flex items-center gap-1.5 transition-colors"
                type="button"
                onClick={() => {
                  exportToCsv(
                    [selectedFiling],
                    [
                      { key: "id", header: "Filing ID", value: (f) => f.id },
                      { key: "period", header: "Period", value: (f) => f.period },
                      { key: "jurisdiction", header: "Jurisdiction", value: (f) => f.jurisdiction },
                      { key: "taxableGross", header: "Taxable Gross USD", value: (f) => f.taxableGross.toFixed(2) },
                      { key: "taxCollected", header: "Tax Collected USD", value: (f) => f.taxCollected.toFixed(2) },
                      { key: "netRemittanceUsd", header: "Net Remittance USD", value: (f) => f.netRemittanceUsd.toFixed(2) },
                      { key: "status", header: "Status", value: (f) => f.status },
                      { key: "merkleRoot", header: "Merkle Root", value: (f) => f.merkleRoot },
                    ],
                    `${selectedFiling.id.toLowerCase()}-audit-ledger.csv`
                  );
                }}
              >
                <PortalIcon name="file_download" className="text-[16px]" />
                Export Full Audit Ledger (CSV)
              </button>
              <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                <button
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold text-error bg-error-container hover:bg-error/20 transition-colors"
                  type="button"
                  onClick={() => handleFlagFiling(selectedFiling)}
                >
                  Reject / Flag Discrepancy
                </button>
                <button
                  className="px-5 py-2.5 rounded-xl text-xs font-bold bg-primary text-primary-foreground hover:opacity-95 shadow-md flex items-center gap-2 transition-all active:scale-[0.99]"
                  id="sign-auth-btn"
                  type="button"
                  onClick={() => handleAuthorizeFilingWire(selectedFiling)}
                >
                  <PortalIcon name="bolt" className="text-[16px]" />
                  <span>
                    Sign &amp; Authorize {selectedFiling.authorityShort} Wire ({selectedFiling.netRemittanceLocal})
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
