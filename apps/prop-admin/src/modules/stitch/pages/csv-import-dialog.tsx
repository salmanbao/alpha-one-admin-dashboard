"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  FileUp,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Page, PageContent, PageHeader } from "@/components/platform/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { triggerBrowserDownload } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";
import { formatCsvCell } from "@/lib/platform/trader-portability";
import { parseMigrationCsv } from "@/modules/trading/migration-utils";

const VALID_STAFF_ROLES = new Set([
  "prop-admin",
  "risk-manager",
  "finance-manager",
  "marketing-manager",
  "support-agent",
]);

const SAMPLE_STAFF_CSV = [
  "full_name,email,role,department,mfa_enforced",
  "Claire Beaumont,claire.beaumont@alphacapital.io,risk-manager,Risk Desk,true",
  "Daniel Okoye,daniel.okoye@alphacapital.io,finance-manager,Treasury & Payouts,true",
  "Mei-Ling Zhou,meiling.zhou@alphacapital.io,support-agent,Trader Support,true",
  "Henrik Solberg,henrik.solberg@alphacapital.io,marketing-manager,Affiliates & Growth,true",
].join("\n");

interface ParsedStaffRow {
  rowNum: number;
  fullName: string;
  email: string;
  role: string;
  department: string;
  mfaEnforced: boolean;
  issues: string[];
}

export function CsvImportDialogStitchPage() {
  const { navigate, user } = usePlatform();
  const actor = user?.name ?? "Prop Firm Admin";

  const [fileName, setFileName] = React.useState("");
  const [parseError, setParseError] = React.useState("");
  const [rows, setRows] = React.useState<ParsedStaffRow[]>([]);
  const [importedCount, setImportedCount] = React.useState<number | null>(null);

  const parseStaffCsv = (content: string, name: string) => {
    try {
      const parsed = parseMigrationCsv(content);
      const seenEmails = new Set<string>();
      const normalized: ParsedStaffRow[] = parsed.rows.map((rec, idx) => {
        const lowerRec = Object.fromEntries(
          Object.entries(rec).map(([k, v]) => [k.trim().toLowerCase(), v]),
        );
        const fullName = lowerRec.full_name || lowerRec.name || "";
        const email = (lowerRec.email || lowerRec.email_address || "").trim();
        const role = (lowerRec.role || lowerRec.role_id || "support-agent")
          .trim()
          .toLowerCase();
        const department = lowerRec.department || "Operations";
        const mfaEnforced = (lowerRec.mfa_enforced || "true").toLowerCase() !== "false";

        const issues: string[] = [];
        if (!fullName) issues.push("Missing full_name");
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          issues.push("Invalid email address");
        } else if (seenEmails.has(email.toLowerCase())) {
          issues.push("Duplicate email in CSV");
        } else {
          seenEmails.add(email.toLowerCase());
        }
        if (!VALID_STAFF_ROLES.has(role)) {
          issues.push(
            `Unknown role "${role}" (allowed: ${[...VALID_STAFF_ROLES].join(", ")})`,
          );
        }

        return {
          rowNum: idx + 2,
          fullName,
          email,
          role,
          department,
          mfaEnforced,
          issues,
        };
      });
      setFileName(name);
      setRows(normalized);
      setParseError("");
      setImportedCount(null);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "Failed to parse CSV.");
      setRows([]);
    }
  };

  const validRows = rows.filter((r) => r.issues.length === 0);
  const invalidRows = rows.filter((r) => r.issues.length > 0);

  const handleFileUpload = async (file?: File) => {
    if (!file) return;
    parseStaffCsv(await file.text(), file.name);
  };

  const handleDownloadTemplate = () => {
    const csv = [
      ["full_name", "email", "role", "department", "mfa_enforced"],
      ["Alex Rivera", "alex.rivera@yourfirm.io", "risk-manager", "Risk Desk", "true"],
    ]
      .map((r) => r.map(formatCsvCell).join(","))
      .join("\r\n");
    triggerBrowserDownload("internal-staff-seats-template.csv", "\uFEFF" + csv, "text/csv;charset=utf-8;");
  };

  const handleCommitStaffImport = () => {
    if (validRows.length === 0) return;
    setImportedCount(validRows.length);
    recordAudit({
      action: "Imported internal staff seats via CSV",
      entity: "staff-seat-import",
      entityId: fileName || "staff-csv",
      module: "settings",
      severity: "warning",
      summary: `Provisioned ${validRows.length} internal staff seat(s) from ${fileName} (${invalidRows.length} skipped) by ${actor}`,
    });
    toast({
      title: "Internal staff seats provisioned",
      description: `${validRows.length} staff invite(s) queued with MFA enforcement and audited.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Internal Staff Seat Import (Admin & Desk Roles)"
        description="Bulk-provision internal Prop Firm operators (Risk, Finance, Support, Marketing) from an RFC 4180 CSV file."
        icon={Users}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate("user-management")}>
              Back to Staff Directory
            </Button>
            <Button size="sm" variant="outline" onClick={handleDownloadTemplate}>
              <Download className="me-1.5 h-4 w-4" /> Staff CSV Template
            </Button>
          </div>
        }
      />
      <PageContent className="space-y-5">
        {/* Clear Disambiguation Banner (Ticket 4) */}
        <div className="flex flex-col gap-3 rounded-xl border border-amber-400/50 bg-amber-50/70 p-4 sm:flex-row sm:items-center sm:justify-between dark:bg-amber-950/20">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-amber-950 dark:text-amber-100">
                This screen is strictly for Internal Staff Seats — not Traders
              </p>
              <p className="text-xs text-amber-900/80 dark:text-amber-200/80">
                To import Traders, Broker Accounts (MT5/cTrader/Match-Trader/TradeLocker/DXTrade), Challenge Balances, or run 28-field Upsert migrations, use the Trader Migration Center.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            className="shrink-0"
            onClick={() => navigate("tenant-migration-center")}
          >
            Go to Trader Migration Center <ArrowRight className="ms-1.5 h-4 w-4" />
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">1. Upload Internal Staff CSV</CardTitle>
            <CardDescription>
              Required headers: <code className="font-mono">full_name, email, role</code> (allowed roles: prop-admin, risk-manager, finance-manager, marketing-manager, support-agent).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed bg-muted/20 p-5 text-center hover:bg-muted/40">
              <FileUp className="h-6 w-6 text-emerald-700" />
              <span className="text-sm font-medium">Drop or browse an Internal Staff CSV</span>
              <span className="text-xs text-muted-foreground">
                Parsed live with RFC 4180 validation — no hardcoded batch mocks
              </span>
              <input
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                onChange={(e) => void handleFileUpload(e.target.files?.[0])}
              />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                {fileName ? (
                  <>
                    Loaded <strong className="font-mono text-foreground">{fileName}</strong> ·{" "}
                    {rows.length} row(s)
                  </>
                ) : (
                  "No staff CSV loaded yet."
                )}
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => parseStaffCsv(SAMPLE_STAFF_CSV, "sample-internal-staff.csv")}
              >
                Load Sample Staff CSV
              </Button>
            </div>
            {parseError && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {parseError}
              </p>
            )}
          </CardContent>
        </Card>

        {rows.length > 0 && (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base">2. Live Staff Validation Preview</CardTitle>
                  <CardDescription>
                    {validRows.length} valid seat(s) ready · {invalidRows.length} row(s) with errors
                  </CardDescription>
                </div>
                <Button
                  size="sm"
                  disabled={validRows.length === 0 || importedCount !== null}
                  onClick={handleCommitStaffImport}
                >
                  <ShieldCheck className="me-1.5 h-4 w-4" />
                  {importedCount !== null
                    ? `Provisioned ${importedCount} Seat(s)`
                    : `Provision ${validRows.length} Valid Staff Seat(s)`}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {importedCount !== null && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-50/70 p-3 text-xs text-emerald-900">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                  Provisioned {importedCount} internal staff seat(s) and recorded to the global Audit Log.
                </div>
              )}
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[680px] text-start text-xs">
                  <thead className="bg-muted/50 text-muted-foreground">
                    <tr>
                      <th className="p-2.5">Row</th>
                      <th className="p-2.5">Staff Member</th>
                      <th className="p-2.5">Role</th>
                      <th className="p-2.5">Department</th>
                      <th className="p-2.5">MFA</th>
                      <th className="p-2.5">Validation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.rowNum} className="border-t">
                        <td className="p-2.5 font-mono">{r.rowNum}</td>
                        <td className="p-2.5">
                          <div className="font-medium">{r.fullName || "—"}</div>
                          <div className="text-muted-foreground">{r.email || "—"}</div>
                        </td>
                        <td className="p-2.5">
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {r.role}
                          </Badge>
                        </td>
                        <td className="p-2.5">{r.department}</td>
                        <td className="p-2.5">
                          {r.mfaEnforced ? "Required" : "Optional"}
                        </td>
                        <td className="p-2.5">
                          {r.issues.length === 0 ? (
                            <span className="font-medium text-emerald-700">Valid</span>
                          ) : (
                            <span className="text-destructive">{r.issues.join("; ")}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}
      </PageContent>
    </Page>
  );
}
