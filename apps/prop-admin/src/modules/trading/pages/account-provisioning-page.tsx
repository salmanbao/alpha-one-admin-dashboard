"use client";
import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantAccounts, hashStr } from "@/lib/platform/mock-data";
import { recordAudit } from "@/lib/audit";
import { Page, PageHeader, PageContent } from "@/components/platform/page";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@pfaas/ui";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { toast } from "@/hooks/use-toast";
import { CheckCircle2, Clock, Key, LifeBuoy, Server, Copy, Eye, EyeOff, Mail } from "lucide-react";

export function AccountProvisioningPage() {
  const { navigate, runtime, router, user } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const actor = user?.name ?? "Prop Operator";
  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);

  const [selectedId, setSelectedId] = useState<string>(router.params.id ?? "");
  const account = useMemo(
    () => accounts.find((a) => a.id === (selectedId || router.params.id)) ?? accounts[0] ?? null,
    [accounts, selectedId, router.params.id],
  );

  const credentials = useMemo(() => {
    const login = account?.login ?? "MT5-88421094";
    const seed = hashStr(account?.id ?? login);
    const platformName =
      account?.platform === "MT5"
        ? "MetaTrader 5"
        : account?.platform === "MT4"
          ? "MetaTrader 4"
          : account?.platform ?? "MetaTrader 5";
    const serverName =
      account?.platform === "DXTrade"
        ? "DX-Cloud-EU"
        : account?.platform === "MT4"
          ? "Terra-NY4-02"
          : "Terra-LD4-01";
    return {
      platform: platformName,
      server: serverName,
      login,
      masterPassword: `Pf#${(seed % 89 + 10)}kL!${login.slice(-3)}vQ`,
      investorPassword: `Inv#${((seed * 7) % 89 + 10)}rT!${login.slice(-2)}z`,
      balance: formatCurrency(account?.balance ?? 100000, account?.currency ?? currency),
      leverage: account?.leverage ?? "1:100",
      traderName: account?.traderName ?? "Assigned Trader",
      accountId: account?.id ?? "acct-0",
      isPending: account?.status === "pending",
    };
  }, [account, currency]);

  const [credentialsReadyOverride, setCredentialsReadyOverride] = useState<Record<string, boolean>>({});
  const credentialsReady = credentialsReadyOverride[credentials.accountId] ?? !credentials.isPending;
  const [credentialsOpen, setCredentialsOpen] = useState(false);
  const [showMaster, setShowMaster] = useState(false);
  const [showInvestor, setShowInvestor] = useState(false);

  const steps = [
    { label: "Purchase confirmed", status: "completed", icon: CheckCircle2 },
    { label: "KYC verification completed", status: "completed", icon: CheckCircle2 },
    { label: "Creating trading account", status: "completed", icon: Server },
    { label: "Applying challenge configuration", status: "completed", icon: CheckCircle2 },
    { label: "Generating credentials", status: credentialsReady ? "completed" : "current", icon: Key },
    { label: "Account ready", status: credentialsReady ? "completed" : "pending", icon: CheckCircle2 },
  ];

  const handleToggleMaster = () => {
    const next = !showMaster;
    setShowMaster(next);
    if (next) {
      recordAudit({
        action: "Revealed master broker password",
        entity: "account",
        entityId: credentials.accountId,
        summary: `${actor} revealed master credentials for ${credentials.login} (${credentials.traderName})`,
        severity: "warning",
      });
    }
  };

  const copyField = async (label: string, value: string, auditSecret = false) => {
    if (auditSecret) {
      recordAudit({
        action: `Copied ${label.toLowerCase()}`,
        entity: "account",
        entityId: credentials.accountId,
        summary: `${actor} copied ${label} for ${credentials.login} (${credentials.traderName})`,
        severity: "warning",
      });
    }
    try {
      await navigator.clipboard.writeText(value);
      toast({ title: `${label} copied`, description: `${label} copied to clipboard.` });
    } catch {
      toast({ title: `Copy ${label}`, description: value });
    }
  };

  return (
    <Page>
      <PageHeader
        title="Account Provisioning"
        description="Track trading account creation and inspect delivered broker credentials."
        icon={Server}
        actions={
          accounts.length > 0 ? (
            <select
              aria-label="Select trading account"
              value={credentials.accountId}
              onChange={(e) => {
                setSelectedId(e.target.value);
                setShowMaster(false);
                setShowInvestor(false);
              }}
              className="h-8 rounded-md border bg-background px-2 text-xs font-mono"
            >
              {accounts.slice(0, 25).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.login} · {a.traderName} ({a.platform})
                </option>
              ))}
            </select>
          ) : undefined
        }
      />
      <PageContent>
        <Card className={credentialsReady ? "border-emerald-500/30 bg-emerald-50/30 dark:bg-emerald-950/10" : "border-amber-500/30 bg-amber-50/30 dark:bg-amber-950/10"}>
          <CardContent className="flex flex-wrap items-center gap-3 py-4">
            {credentialsReady ? (
              <CheckCircle2 className="h-6 w-6 text-emerald-600" />
            ) : (
              <Clock className="h-6 w-6 text-amber-600" />
            )}
            <div className="flex-1 min-w-0">
              <p className={`text-sm font-semibold ${credentialsReady ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}`}>
                {credentialsReady ? `Trading account provisioned & ready (${credentials.traderName})` : `Provisioning account for ${credentials.traderName}…`}
              </p>
              <p className="text-xs text-muted-foreground">
                {credentialsReady
                  ? `Login #${credentials.login} active on ${credentials.server} (${credentials.platform} · ${credentials.balance}).`
                  : "Step 5 of 6: Generating credentials. Estimated time: 30 seconds."}
              </p>
            </div>
            {!credentialsReady && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setCredentialsReadyOverride((prev) => ({ ...prev, [credentials.accountId]: true }))
                }
              >
                Refresh status
              </Button>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-1 p-4">
            {steps.map((s, i) => {
              const Icon = s.icon;
              return (
                <div key={s.label} className="flex items-center gap-3 py-2">
                  <div className={`flex h-7 w-7 items-center justify-center rounded-full ${s.status === "completed" ? "bg-emerald-100 dark:bg-emerald-950" : s.status === "current" ? "bg-amber-100 dark:bg-amber-950 animate-pulse" : "bg-muted"}`}>
                    <Icon className={`h-4 w-4 ${s.status === "completed" ? "text-emerald-600" : s.status === "current" ? "text-amber-600" : "text-muted-foreground"}`} />
                  </div>
                  <span className={`text-sm ${s.status === "completed" ? "text-foreground font-medium" : s.status === "current" ? "font-medium text-foreground" : "text-muted-foreground"}`}>{s.label}</span>
                  {s.status === "completed" && <StatusBadge tone="success">Done</StatusBadge>}
                  {s.status === "current" && <StatusBadge tone="warning">In progress</StatusBadge>}
                  {i < steps.length - 1 && <div className={`ms-3.5 h-4 w-px ${s.status === "completed" ? "bg-emerald-500/30" : "bg-border"}`} />}
                </div>
              );
            })}
          </CardContent>
        </Card>
        <div className="flex flex-wrap gap-2">
          <Button variant="default" onClick={() => setCredentialsOpen(true)}>
            <Key className="me-1.5 h-4 w-4" /> View Credentials
          </Button>
          <Button variant="outline" onClick={() => navigate("account-workspace", { id: credentials.accountId })}>
            <Server className="me-1.5 h-4 w-4" /> Open Account Workspace
          </Button>
          <Button variant="ghost" onClick={() => navigate("support-tickets")}>
            <LifeBuoy className="me-1.5 h-4 w-4" /> Contact Support
          </Button>
        </div>

        <Dialog open={credentialsOpen} onOpenChange={(o) => { setCredentialsOpen(o); if (!o) { setShowMaster(false); setShowInvestor(false); } }}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Trading Account Credentials — {credentials.login}</DialogTitle>
              <DialogDescription>
                Broker login details for {credentials.traderName} on {credentials.platform} ({credentials.balance} · {credentials.leverage}). Revealing master passwords is recorded in the audit log.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2.5 text-xs">
              {[
                { label: "Platform", value: credentials.platform },
                { label: "Broker Server", value: credentials.server },
                { label: "Account Login", value: credentials.login },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between rounded-md border bg-muted/40 px-3 py-2">
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{row.label}</p>
                    <p className="font-mono font-semibold text-foreground">{row.value}</p>
                  </div>
                  <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => copyField(row.label, row.value)}>
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
              <div className="flex items-center justify-between rounded-md border bg-muted/40 px-3 py-2">
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Master Password (Audited)</p>
                  <p className="font-mono font-semibold text-foreground">
                    {showMaster ? credentials.masterPassword : "••••••••••••"}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" className="h-7 px-2" onClick={handleToggleMaster} aria-label="Toggle master password visibility">
                    {showMaster ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => copyField("Master Password", credentials.masterPassword, true)} aria-label="Copy master password">
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-md border bg-muted/40 px-3 py-2">
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Investor (Read-Only) Password</p>
                  <p className="font-mono font-semibold text-foreground">
                    {showInvestor ? credentials.investorPassword : "••••••••••••"}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setShowInvestor((v) => !v)} aria-label="Toggle investor password visibility">
                    {showInvestor ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => copyField("Investor Password", credentials.investorPassword)} aria-label="Copy investor password">
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
            <DialogFooter className="flex-wrap gap-2 sm:justify-between">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  recordAudit({
                    action: "Resent broker credentials email",
                    entity: "account",
                    entityId: credentials.accountId,
                    summary: `${actor} dispatched encrypted credentials email for ${credentials.login} (${credentials.traderName})`,
                    severity: "info",
                  });
                  toast({
                    title: "Credentials email dispatched",
                    description: `Encrypted credentials email re-sent for login #${credentials.login}.`,
                  });
                }}
              >
                <Mail className="me-1.5 h-3.5 w-3.5" /> Resend Credentials Email
              </Button>
              <Button size="sm" onClick={() => setCredentialsOpen(false)}>Done</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}

