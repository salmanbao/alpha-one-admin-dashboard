"use client";
import { useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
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
import { StatusBadge } from "@/components/platform/status";
import { toast } from "@/hooks/use-toast";
import { CheckCircle2, Clock, Key, LifeBuoy, Server, Copy, Eye, EyeOff, Mail } from "lucide-react";

const PROVISIONED_CREDENTIALS = {
  platform: "MetaTrader 5",
  server: "PFaaS-Live-LD4-01",
  login: "88421094",
  masterPassword: "Pf#92kL!mX4vQ",
  investorPassword: "Inv#44rT!pN2z",
  balance: "$100,000.00",
  leverage: "1:100",
};

export function AccountProvisioningPage() {
  const { navigate } = usePlatform();
  const [credentialsReady, setCredentialsReady] = useState(true);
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

  const copyField = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast({ title: `${label} copied`, description: `${label} copied to clipboard.` });
    } catch {
      toast({ title: `Copy ${label}`, description: value });
    }
  };

  return (
    <Page>
      <PageHeader title="Account Provisioning" description="Track trading account creation and inspect delivered broker credentials." icon={Server} />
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
                {credentialsReady ? "Trading account provisioned & ready" : "Preparing your account…"}
              </p>
              <p className="text-xs text-muted-foreground">
                {credentialsReady
                  ? `Login #${PROVISIONED_CREDENTIALS.login} active on ${PROVISIONED_CREDENTIALS.server} (${PROVISIONED_CREDENTIALS.platform}).`
                  : "Step 5 of 6: Generating credentials. Estimated time: 30 seconds."}
              </p>
            </div>
            {!credentialsReady && (
              <Button size="sm" variant="outline" onClick={() => setCredentialsReady(true)}>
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
                  {i < steps.length - 1 && <div className={`ml-3.5 h-4 w-px ${s.status === "completed" ? "bg-emerald-500/30" : "bg-border"}`} />}
                </div>
              );
            })}
          </CardContent>
        </Card>
        <div className="flex flex-wrap gap-2">
          <Button variant="default" onClick={() => setCredentialsOpen(true)}>
            <Key className="mr-1.5 h-4 w-4" /> View Credentials
          </Button>
          <Button variant="outline" onClick={() => navigate("trading-accounts")}>
            <Server className="mr-1.5 h-4 w-4" /> Open Trading Accounts
          </Button>
          <Button variant="ghost" onClick={() => navigate("support-tickets")}>
            <LifeBuoy className="mr-1.5 h-4 w-4" /> Contact Support
          </Button>
        </div>

        <Dialog open={credentialsOpen} onOpenChange={setCredentialsOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Trading Account Credentials</DialogTitle>
              <DialogDescription>
                Broker login details generated for {PROVISIONED_CREDENTIALS.platform} ({PROVISIONED_CREDENTIALS.balance} · {PROVISIONED_CREDENTIALS.leverage}).
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2.5 text-xs">
              {[
                { label: "Platform", value: PROVISIONED_CREDENTIALS.platform, secret: false },
                { label: "Broker Server", value: PROVISIONED_CREDENTIALS.server, secret: false },
                { label: "Account Login", value: PROVISIONED_CREDENTIALS.login, secret: false },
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
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Master Password</p>
                  <p className="font-mono font-semibold text-foreground">
                    {showMaster ? PROVISIONED_CREDENTIALS.masterPassword : "••••••••••••"}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setShowMaster((v) => !v)}>
                    {showMaster ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => copyField("Master Password", PROVISIONED_CREDENTIALS.masterPassword)}>
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-md border bg-muted/40 px-3 py-2">
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Investor (Read-Only) Password</p>
                  <p className="font-mono font-semibold text-foreground">
                    {showInvestor ? PROVISIONED_CREDENTIALS.investorPassword : "••••••••••••"}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setShowInvestor((v) => !v)}>
                    {showInvestor ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => copyField("Investor Password", PROVISIONED_CREDENTIALS.investorPassword)}>
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
            <DialogFooter className="flex-wrap gap-2 sm:justify-between">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  toast({
                    title: "Credentials email dispatched",
                    description: `Encrypted credentials email re-sent for login #${PROVISIONED_CREDENTIALS.login}.`,
                  })
                }
              >
                <Mail className="mr-1.5 h-3.5 w-3.5" /> Resend Credentials Email
              </Button>
              <Button size="sm" onClick={() => setCredentialsOpen(false)}>Done</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}

