"use client";

/**
 * R10-F1 — Operator Security Policy Pack Workbench (operator-facing).
 *
 * Interactive policy editors over `operator-security-store`:
 *   • Password Policy, Session TTL, Role 2FA Enforcement,
 *     IP Allowlist/Blocklist, SSO Configuration, Offboarding Auto-Revoke.
 *   • Full Security Event Log (`getSecurityEvents()`).
 */

import { useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable } from "@/components/platform/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import {
  getSecurityEvents,
  getSecurityState,
  getSecurityStats,
  updatePolicy,
  useSecurityVersion,
  type SSOPolicy,
} from "@/lib/operator-security-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { KeyRound, Lock, Plus, Shield, ShieldCheck, Trash2 } from "lucide-react";

const ROLE_OPTIONS = ["owner", "admin", "risk", "finance", "support", "compliance"] as const;

export function OperatorSecurityPage() {
  const { user, navigate } = usePlatform();
  const actor = user?.name ?? "Security Admin";
  useSecurityVersion();

  const state = getSecurityState();
  const stats = getSecurityStats();
  const events = getSecurityEvents();

  const [newAllowIp, setNewAllowIp] = useState("");
  const [newBlockIp, setNewBlockIp] = useState("");

  const toggle2faRole = (role: string) => {
    const current = state.twoFactorPolicy.enforceForRoles;
    const next = current.includes(role)
      ? current.filter((r) => r !== role)
      : [...current, role];
    updatePolicy("twoFactorPolicy", { enforceForRoles: next }, actor);
    toast({ title: "2FA Role Policy Updated", description: `Enforced for ${next.length} role(s).` });
  };

  return (
    <Page>
      <PageHeader
        title="Operator Security Policy Pack"
        description="Configure password complexity, session TTLs, mandatory 2FA per role, IP allow/block lists, SAML/OIDC SSO, and offboarding auto-revoke."
        icon={Shield}
        actions={
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => navigate("team-roles", { tab: "roles" })}
          >
            Team &amp; Role Access Console
          </Button>
        }
      />
      <PageContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard label="Min Password Length" value={`${state.passwordPolicy.minLength} chars`} icon={KeyRound} />
          <MetricCard label="Max Session TTL" value={`${state.sessionPolicy.maxSessionDurationHours}h`} icon={Lock} />
          <MetricCard
            label="2FA Enforced Roles"
            value={state.twoFactorPolicy.enabled ? state.twoFactorPolicy.enforceForRoles.length : 0}
            icon={ShieldCheck}
            tone={state.twoFactorPolicy.enabled ? "positive" : "warning"}
          />
          <MetricCard
            label="Critical Events"
            value={stats.criticalEvents}
            tone={stats.criticalEvents > 0 ? "negative" : "positive"}
          />
          <MetricCard label="Total Security Events" value={stats.totalEvents} />
        </div>

        {/* Interactive Policy Editors (all 6 policies visible — no pageSize={4} hiding Offboarding!) */}
        <div className="grid gap-4 lg:grid-cols-2">
          {/* 1. Password Policy */}
          <section className="rounded-lg border bg-card p-4 space-y-3">
            <h2 className="text-sm font-semibold">Password Policy</h2>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label className="text-[11px]">Min Length</Label>
                <Input
                  type="number"
                  min={8}
                  max={64}
                  value={state.passwordPolicy.minLength}
                  onChange={(e) =>
                    updatePolicy("passwordPolicy", { minLength: Math.max(8, Number(e.target.value) || 8) }, actor)
                  }
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Max Age (days)</Label>
                <Input
                  type="number"
                  min={0}
                  value={state.passwordPolicy.maxAgeDays}
                  onChange={(e) =>
                    updatePolicy("passwordPolicy", { maxAgeDays: Math.max(0, Number(e.target.value) || 0) }, actor)
                  }
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Lockout Attempts</Label>
                <Input
                  type="number"
                  min={3}
                  max={20}
                  value={state.passwordPolicy.lockoutAttempts}
                  onChange={(e) =>
                    updatePolicy("passwordPolicy", { lockoutAttempts: Math.max(3, Number(e.target.value) || 5) }, actor)
                  }
                  className="h-8 text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>Require Uppercase</span>
                <Switch
                  checked={state.passwordPolicy.requireUppercase}
                  onCheckedChange={(v) => updatePolicy("passwordPolicy", { requireUppercase: v }, actor)}
                />
              </label>
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>Require Special Chars</span>
                <Switch
                  checked={state.passwordPolicy.requireSpecialChars}
                  onCheckedChange={(v) => updatePolicy("passwordPolicy", { requireSpecialChars: v }, actor)}
                />
              </label>
            </div>
          </section>

          {/* 2. Session TTL Policy */}
          <section className="rounded-lg border bg-card p-4 space-y-3">
            <h2 className="text-sm font-semibold">Session TTL &amp; Re-Auth</h2>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label className="text-[11px]">Max Duration (hrs)</Label>
                <Input
                  type="number"
                  min={1}
                  max={168}
                  value={state.sessionPolicy.maxSessionDurationHours}
                  onChange={(e) =>
                    updatePolicy("sessionPolicy", { maxSessionDurationHours: Math.max(1, Number(e.target.value) || 8) }, actor)
                  }
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Idle Timeout (min)</Label>
                <Input
                  type="number"
                  min={5}
                  max={240}
                  value={state.sessionPolicy.idleTimeoutMinutes}
                  onChange={(e) =>
                    updatePolicy("sessionPolicy", { idleTimeoutMinutes: Math.max(5, Number(e.target.value) || 30) }, actor)
                  }
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Re-auth Window (min)</Label>
                <Input
                  type="number"
                  min={5}
                  max={120}
                  value={state.sessionPolicy.reauthTimeoutMinutes}
                  onChange={(e) =>
                    updatePolicy("sessionPolicy", { reauthTimeoutMinutes: Math.max(5, Number(e.target.value) || 15) }, actor)
                  }
                  className="h-8 text-xs"
                />
              </div>
            </div>
            <label className="flex items-center justify-between rounded border px-2.5 py-2 text-xs">
              <span>Require Re-Authentication for Payout / Role Mutations</span>
              <Switch
                checked={state.sessionPolicy.requireReauthForSensitiveActions}
                onCheckedChange={(v) =>
                  updatePolicy("sessionPolicy", { requireReauthForSensitiveActions: v }, actor)
                }
              />
            </label>
          </section>

          {/* 3. Role 2FA Enforcement */}
          <section className="rounded-lg border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Role 2FA Enforcement</h2>
              <Switch
                checked={state.twoFactorPolicy.enabled}
                onCheckedChange={(v) => {
                  updatePolicy("twoFactorPolicy", { enabled: v }, actor);
                  toast({ title: v ? "2FA Enforcement Enabled" : "2FA Enforcement Disabled" });
                }}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Select which staff roles require mandatory TOTP/hardware 2FA at login:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {ROLE_OPTIONS.map((role) => {
                const active = state.twoFactorPolicy.enforceForRoles.includes(role);
                return (
                  <Button
                    key={role}
                    type="button"
                    size="sm"
                    variant={active ? "default" : "outline"}
                    className="h-7 text-xs capitalize"
                    onClick={() => toggle2faRole(role)}
                  >
                    {role}
                  </Button>
                );
              })}
            </div>
          </section>

          {/* 4. IP Allowlist / Blocklist */}
          <section className="rounded-lg border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">IP Allowlist &amp; Blocklist</h2>
              <Switch
                checked={state.ipPolicy.enabled}
                onCheckedChange={(v) => updatePolicy("ipPolicy", { enabled: v }, actor)}
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-[11px]">Allowlist ({state.ipPolicy.allowlist.length})</Label>
                <div className="flex gap-1">
                  <Input
                    value={newAllowIp}
                    onChange={(e) => setNewAllowIp(e.target.value)}
                    placeholder="e.g. 203.0.113.0/24"
                    className="h-7 text-xs font-mono"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 px-2"
                    onClick={() => {
                      if (!newAllowIp.trim()) return;
                      updatePolicy("ipPolicy", { allowlist: [...state.ipPolicy.allowlist, newAllowIp.trim()] }, actor);
                      setNewAllowIp("");
                      toast({ title: "IP added to allowlist" });
                    }}
                  >
                    <Plus className="h-3 w-3" />
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1">
                  {state.ipPolicy.allowlist.map((ip) => (
                    <Badge key={ip} variant="secondary" className="gap-1 font-mono text-[10px]">
                      {ip}
                      <button
                        type="button"
                        onClick={() =>
                          updatePolicy("ipPolicy", { allowlist: state.ipPolicy.allowlist.filter((x) => x !== ip) }, actor)
                        }
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                    </Badge>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-[11px]">Blocklist ({state.ipPolicy.blocklist.length})</Label>
                <div className="flex gap-1">
                  <Input
                    value={newBlockIp}
                    onChange={(e) => setNewBlockIp(e.target.value)}
                    placeholder="e.g. 185.220.101.44"
                    className="h-7 text-xs font-mono"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 px-2"
                    onClick={() => {
                      if (!newBlockIp.trim()) return;
                      updatePolicy("ipPolicy", { blocklist: [...state.ipPolicy.blocklist, newBlockIp.trim()] }, actor);
                      setNewBlockIp("");
                      toast({ title: "IP added to blocklist" });
                    }}
                  >
                    <Plus className="h-3 w-3" />
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1">
                  {state.ipPolicy.blocklist.map((ip) => (
                    <Badge key={ip} variant="destructive" className="gap-1 font-mono text-[10px]">
                      {ip}
                      <button
                        type="button"
                        onClick={() =>
                          updatePolicy("ipPolicy", { blocklist: state.ipPolicy.blocklist.filter((x) => x !== ip) }, actor)
                        }
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                    </Badge>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* 5. SSO Configuration */}
          <section className="rounded-lg border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Single Sign-On (SAML / OIDC)</h2>
              <Switch
                checked={state.ssoPolicy.enabled}
                onCheckedChange={(v) => {
                  updatePolicy("ssoPolicy", { enabled: v }, actor);
                  toast({ title: v ? "SSO Enabled" : "SSO Disabled" });
                }}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-[11px]">Identity Provider</Label>
                <Select
                  value={state.ssoPolicy.provider}
                  onValueChange={(v) => updatePolicy("ssoPolicy", { provider: v as SSOPolicy["provider"] }, actor)}
                >
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="okta">Okta</SelectItem>
                    <SelectItem value="azure-ad">Microsoft Entra ID (Azure AD)</SelectItem>
                    <SelectItem value="google">Google Workspace</SelectItem>
                    <SelectItem value="auth0">Auth0</SelectItem>
                    <SelectItem value="custom">Custom SAML 2.0</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Entity ID</Label>
                <Input
                  value={state.ssoPolicy.entityId ?? ""}
                  onChange={(e) => updatePolicy("ssoPolicy", { entityId: e.target.value }, actor)}
                  placeholder="urn:pfaas:prop-admin"
                  className="h-8 text-xs font-mono"
                />
              </div>
            </div>
            <label className="flex items-center justify-between rounded border px-2.5 py-1.5 text-xs">
              <span>Enforce SSO (disable password login)</span>
              <Switch
                checked={state.ssoPolicy.enforceSso}
                onCheckedChange={(v) => updatePolicy("ssoPolicy", { enforceSso: v }, actor)}
              />
            </label>
          </section>

          {/* 6. Offboarding Auto-Revoke */}
          <section className="rounded-lg border bg-card p-4 space-y-3">
            <h2 className="text-sm font-semibold">Staff Offboarding &amp; Token Revocation</h2>
            <div className="space-y-2 text-xs">
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>Auto-Revoke API Tokens Immediately on Offboard</span>
                <Switch
                  checked={state.offboardingPolicy.autoRevokeTokens}
                  onCheckedChange={(v) => {
                    updatePolicy("offboardingPolicy", { autoRevokeTokens: v }, actor);
                    toast({ title: "Offboarding policy updated" });
                  }}
                />
              </label>
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>Terminate Active Sessions Immediately</span>
                <Switch
                  checked={state.offboardingPolicy.revokeSessions}
                  onCheckedChange={(v) => updatePolicy("offboardingPolicy", { revokeSessions: v }, actor)}
                />
              </label>
              <label className="flex items-center justify-between rounded border px-2.5 py-1.5">
                <span>Require 4-Eyes Approval Before Deleting Staff Audit Data</span>
                <Switch
                  checked={state.offboardingPolicy.requireApproval}
                  onCheckedChange={(v) => updatePolicy("offboardingPolicy", { requireApproval: v }, actor)}
                />
              </label>
            </div>
          </section>
        </div>

        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 text-sm font-semibold">Security Event Log ({events.length})</h2>
          <DataTable
            columns={[
              { key: "type", header: "Event", cell: (e) => <span className="font-mono text-xs">{e.type}</span> },
              { key: "user", header: "Operator", cell: (e) => <span className="text-xs font-medium">{e.userName}</span> },
              { key: "ip", header: "IP Address", cell: (e) => <span className="font-mono text-xs">{e.ipAddress ?? "—"}</span> },
              {
                key: "severity",
                header: "Severity",
                cell: (e) => (
                  <Badge variant={e.severity === "critical" ? "destructive" : "outline"} className="text-[10px] capitalize">
                    {e.severity}
                  </Badge>
                ),
              },
              { key: "timestamp", header: "Timestamp", cell: (e) => <span className="text-xs text-muted-foreground">{new Date(e.timestamp).toLocaleString()}</span> },
            ]}
            data={events}
            rowKey={(e) => e.id}
            pageSize={10}
          />
        </section>
      </PageContent>
    </Page>
  );
}
