"use client";

import Link from "next/link";
import {
  AlertTriangle,
  Copy,
  Download,
  KeyRound,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { regenerateRecoveryCodes, useTraderStore } from "@/lib/trader-store";
import { PageHeader } from "@/components/trader/shared";

export function RecoveryCodesPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const enabled = store.profile.twoFactorEnabled;
  const codes = store.recoveryCodes;

  const handleCopyAll = () => {
    const text = codes.join("\n");
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    toast({ title: "Recovery codes copied", description: `${codes.length} one-time backup codes copied.` });
  };

  const handleDownload = () => {
    const content = [
      "Apex Markets 2FA Recovery Codes",
      `Account: ${store.profile.fullName} (${store.profile.email})`,
      `Generated: ${new Date().toISOString().slice(0, 10)}`,
      "",
      ...codes,
      "",
      "Each recovery code can be used once to bypass TOTP if you lose your authenticator device.",
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "apex-markets-recovery-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Downloaded apex-markets-recovery-codes.txt" });
  };

  const handleRegenerate = () => {
    regenerateRecoveryCodes();
    toast({
      title: "Recovery codes rotated",
      description: "Previous codes invalidated. Save your new 8 backup codes offline.",
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="2FA Recovery Backup Codes"
        description="Store single-use recovery codes offline to regain access if your authenticator device is lost."
        badge={
          <Badge variant={enabled ? "default" : "secondary"}>
            {enabled ? "2FA Active" : "2FA Inactive"}
          </Badge>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/2fa-setup">Manage 2FA</Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/profile-security">Security Hub</Link>
            </Button>
          </div>
        }
      />

      {!enabled ? (
        <Card className="max-w-2xl border-amber-500/40 bg-amber-500/10">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4" />
              Enable Two-Factor Authentication First
            </CardTitle>
            <CardDescription>
              Recovery backup codes are only active once TOTP two-factor authentication is enabled on your Apex Markets profile.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button size="sm" asChild>
              <Link href="/2fa-setup">Set Up 2FA Authenticator</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="h-4 w-4 text-primary" />
              Active Backup Codes ({codes.length})
            </CardTitle>
            <CardDescription>
              Each code works once for sign-in or payout verification on {store.profile.email}.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {codes.map((code) => (
                <div
                  key={code}
                  className="rounded-lg border border-border bg-muted/35 px-3 py-2 text-center font-mono text-xs font-semibold tracking-wider text-foreground"
                >
                  {code}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
              <Button size="sm" onClick={handleDownload}>
                <Download className="mr-1.5 h-3.5 w-3.5" />
                Download .txt
              </Button>
              <Button size="sm" variant="outline" onClick={handleCopyAll}>
                <Copy className="mr-1.5 h-3.5 w-3.5" />
                Copy All
              </Button>
              <Button size="sm" variant="outline" onClick={handleRegenerate}>
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                Regenerate Set
              </Button>
            </div>

            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>Regenerating invalidates all previously downloaded recovery codes immediately.</span>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
