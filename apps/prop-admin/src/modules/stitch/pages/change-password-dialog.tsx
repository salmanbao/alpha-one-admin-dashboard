"use client";

/**
 * Change Password Dialog — Stitch conversion (view-id: `change-password-dialog`)
 */

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { toast } from "@/hooks/use-toast";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";
import { recordAudit } from "@/lib/audit";
import { useEscapeKey } from "@/hooks/use-escape-key";

const SECURITY_LOG = [
  { eventId: "SEC-9041", timestamp: "2025-05-18 14:12:04 UTC", action: "AUTH_SESSION_RENEWED", node: "US-EAST-VA-9842", block: "WORM #49281-C", status: "Verified" },
  { eventId: "SEC-8994", timestamp: "2025-05-11 09:04:19 UTC", action: "FIDO2_YUBIKEY_ATTESTED", node: "US-EAST-VA-9842", block: "WORM #48910-A", status: "Verified" },
  { eventId: "SEC-8820", timestamp: "2025-03-23 16:40:55 UTC", action: "PASSWORD_ROTATED_L4", node: "US-EAST-VA-9842", block: "WORM #46102-F", status: "Sealed" },
];

export function ChangePasswordDialogStitchPage() {
  const { navigate } = usePlatform();
  const [modalOpen, setModalOpen] = React.useState(true);
  const [currentPwd, setCurrentPwd] = React.useState("SecureVaultCurrent123!");
  const [newPwd, setNewPwd] = React.useState("K9#vL@82mPx$Q7");
  const [confirmPwd, setConfirmPwd] = React.useState("K9#vL@82mPx$Q7");
  const [showCurrent, setShowCurrent] = React.useState(false);
  const [showNew, setShowNew] = React.useState(true);
  const [showConfirm, setShowConfirm] = React.useState(false);
  const [revokeSessions, setRevokeSessions] = React.useState(true);
  const [resetRequested, setResetRequested] = React.useState(false);
  const [rotatedAt, setRotatedAt] = React.useState<string | null>(null);

  useEscapeKey(modalOpen, () => setModalOpen(false));

  const hasMinLen = newPwd.length >= 12;
  const hasUpper = /[A-Z]/.test(newPwd);
  const hasLower = /[a-z]/.test(newPwd);
  const hasDigit = /[0-9]/.test(newPwd);
  const hasSymbol = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(newPwd);
  const passwordsMatch = newPwd.length > 0 && newPwd === confirmPwd;
  const checksPassed = [hasMinLen, hasUpper, hasLower, hasDigit, hasSymbol, currentPwd.trim().length > 0].filter(Boolean).length;
  const entropyBits = Math.min(128, Math.round(newPwd.length * 6));

  const handleExportLog = () => {
    exportToCsv(
      SECURITY_LOG,
      [
        { key: "eventId", header: "Event ID", value: (r) => r.eventId },
        { key: "timestamp", header: "Timestamp", value: (r) => r.timestamp },
        { key: "action", header: "Action", value: (r) => r.action },
        { key: "node", header: "Node", value: (r) => r.node },
        { key: "block", header: "WORM Block", value: (r) => r.block },
        { key: "status", header: "Status", value: (r) => r.status },
      ],
      "custodian-security-log.csv",
    );
  };

  const handleChangePassword = () => {
    if (!currentPwd.trim()) {
      toast({ title: "Current password required", description: "Enter your existing custodian credential before rotating.", variant: "destructive" });
      return;
    }
    if (!hasMinLen || !hasUpper || !hasLower || !hasDigit || !hasSymbol) {
      toast({ title: "Complexity requirements unmet", description: "Password must be 12+ characters with upper, lower, digit, and symbol.", variant: "destructive" });
      return;
    }
    if (!passwordsMatch) {
      toast({ title: "Passwords do not match", description: "Confirm password must match the new password exactly.", variant: "destructive" });
      return;
    }
    const ts = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
    setRotatedAt(ts);
    setModalOpen(false);
    recordAudit({
      action: "Rotated institutional password",
      entity: "operator_security",
      entityId: "US-EAST-VA-9842",
      summary: `L4 password rotated (${entropyBits} bits entropy)${revokeSessions ? "; other active sessions revoked" : ""}`,
    });
    toast({
      title: "Password rotated & WORM-sealed",
      description: revokeSessions
        ? "New credential replicated across hardware enclaves and secondary device sessions revoked."
        : "New credential replicated across hardware enclaves.",
    });
  };

  return (
    <>
      <div className="flex flex-col w-full relative">
        <div
          aria-hidden={modalOpen ? "true" : undefined}
          className={
            modalOpen
              ? "w-full pb-20 select-none pointer-events-none opacity-40 blur-[1.5px]"
              : "w-full pb-20"
          }
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8 pt-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground uppercase tracking-widest mb-1.5">
                <span>Institutional Identity</span>
                <span className="text-muted-foreground/60">•</span>
                <span>Security Level 4</span>
              </div>
              <h1 className="text-3xl font-headline font-semibold text-on-surface tracking-tight">Staff Account Settings</h1>
              <p className="text-sm text-on-surface-variant mt-1">Manage global enclave keys, credentials, and institutional delegation.</p>
            </div>
            <div className="flex items-center gap-3">
              <span className="px-3.5 py-1.5 rounded-full text-xs font-medium bg-primary-fixed text-primary-foreground-fixed flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                FIPS 140-3 Hardware Bound
              </span>
              <button
                type="button"
                onClick={handleExportLog}
                className="px-4 py-2 bg-surface-container hover:bg-surface-container-high rounded-xl text-xs font-medium text-on-surface transition-colors"
              >
                Export Security Log
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-surface-container-low rounded-2xl p-6 shadow-sm flex flex-col gap-6">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-primary flex items-center justify-center text-primary-foreground text-2xl font-headline font-medium shadow-sm">MV</div>
                <div>
                  <h2 className="text-lg font-headline font-semibold text-on-surface">Marcus Vance</h2>
                  <p className="text-xs text-on-surface-variant font-mono">marcus.vance@terradesk.internal</p>
                  <span className="inline-block mt-2 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-secondary-container text-on-secondary-container">Principal Platform Admin</span>
                </div>
              </div>
              <div className="space-y-3 pt-2">
                <div className="flex justify-between items-center text-xs py-2">
                  <span className="text-on-surface-variant">Staff Node ID</span>
                  <span className="font-mono text-on-surface">US-EAST-VA-9842</span>
                </div>
                <div className="flex justify-between items-center text-xs py-2">
                  <span className="text-on-surface-variant">Tenant Partition Scope</span>
                  <span className="font-semibold text-on-surface">8 Clusters (Unrestricted)</span>
                </div>
                <div className="flex justify-between items-center text-xs py-2">
                  <span className="text-on-surface-variant">Dual-Control Status</span>
                  <span className="text-primary font-medium flex items-center gap-1">
                    <PortalIcon name="verified" className="text-[15px]" />
                    Active Quorum
                  </span>
                </div>
              </div>
            </div>
            <div className="bg-surface-container-low rounded-2xl p-6 shadow-sm lg:col-span-2 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-headline text-base font-semibold text-on-surface flex items-center gap-2">
                    <PortalIcon name="shield" className="text-primary text-[20px]" />
                    Authentication Credentials &amp; Rotations
                  </h3>
                  {rotatedAt ? (
                    <span className="text-xs text-primary font-medium flex items-center gap-1 bg-primary-fixed px-2.5 py-1 rounded-lg">
                      <PortalIcon name="verified" className="text-[14px]" />
                      Rotated just now ({rotatedAt})
                    </span>
                  ) : (
                    <span className="text-xs text-error font-medium flex items-center gap-1 bg-error-container/60 px-2.5 py-1 rounded-lg">
                      <PortalIcon name="history" className="text-[14px]" />
                      Expires in 4 days
                    </span>
                  )}
                </div>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Institutional policy enforces 60-day rotation intervals for all L4 cryptographic custodians. Passwords must pass automated entropy thresholds before replication.
                </p>
                <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-surface-container flex flex-col justify-between">
                    <div>
                      <span className="text-xs font-semibold text-on-surface">Primary Password</span>
                      <p className="text-[11px] text-on-surface-variant mt-1">
                        {rotatedAt ? `Last rotated at ${rotatedAt} via Hardware Key Enclave` : "Last rotated 56 days ago via Hardware Key Enclave"}
                      </p>
                    </div>
                    <div className="mt-4 pt-3 flex items-center justify-between">
                      <span className="text-xs font-mono text-on-surface-variant">••••••••••••••••</span>
                      <button
                        type="button"
                        onClick={() => setModalOpen(true)}
                        className="text-xs text-primary font-semibold hover:underline"
                      >
                        Change
                      </button>
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-surface-container flex flex-col justify-between">
                    <div>
                      <span className="text-xs font-semibold text-on-surface">YubiKey 5C NFC (FIDO2)</span>
                      <p className="text-[11px] text-on-surface-variant mt-1">Serial: #9823-8109 • Active &amp; Synced</p>
                    </div>
                    <div className="mt-4 pt-3 flex items-center justify-between">
                      <span className="text-xs text-primary font-medium flex items-center gap-1">
                        <PortalIcon name="check_circle" className="text-[14px]" />
                        Verified
                      </span>
                      <button
                        type="button"
                        onClick={() => navigate("operator-security")}
                        className="text-xs text-muted-foreground font-medium hover:text-on-surface hover:underline"
                      >
                        Manage Keys
                      </button>
                    </div>
                  </div>
                </div>
              </div>
              <div className="mt-6 pt-4 flex items-center justify-between text-xs text-on-surface-variant">
                <span>Audit Log Event: <span className="font-mono text-on-surface">{rotatedAt ? "PASSWORD_ROTATED_L4" : "AUTH_SESSION_RENEWED"}</span></span>
                <span className="font-mono">WORM Block #49281-C</span>
              </div>
            </div>
          </div>
        </div>

        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-inverse-surface/60 backdrop-blur-sm transition-opacity duration-300">
            <div role="dialog" aria-modal="true" className="relative w-full max-w-lg bg-surface-container-lowest rounded-2xl shadow-2xl flex flex-col overflow-hidden max-h-[942px] transition-all">
              <div className="h-1.5 w-full bg-gradient-to-r from-primary via-primary-container to-tertiary"></div>
              <div className="overflow-y-auto px-6 pt-6 pb-4 sm:px-8 space-y-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-11 h-11 rounded-xl bg-primary-fixed flex items-center justify-center text-primary shrink-0 shadow-sm"><PortalIcon name="lock_reset" className="text-2xl" /></div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <h2 className="text-xl font-headline font-semibold text-on-surface tracking-tight">Change Password</h2>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide uppercase bg-secondary-container text-on-secondary-container">Custodian L4</span>
                      </div>
                      <p className="text-xs text-on-surface-variant leading-relaxed">Your new password must be at least 12 characters and include upper/lower/number/symbol.</p>
                    </div>
                  </div>
                  <button
                    className="p-1.5 rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
                    title="Close dialog"
                    type="button"
                    onClick={() => setModalOpen(false)}
                  >
                    <PortalIcon name="close" className="text-xl leading-none" />
                  </button>
                </div>
                <div className="px-3.5 py-2 rounded-xl bg-surface-container flex items-center gap-2.5 text-xs text-on-surface">
                  <PortalIcon name="verified_user" className="text-primary text-[17px] shrink-0" />
                  <span className="font-medium text-[11px] sm:text-xs">Enclave Policy: FINRA / SEC 17a-4 Compliant</span>
                  <span className="ms-auto text-[10px] font-mono text-on-surface-variant uppercase">SHA-384</span>
                </div>
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label className="font-semibold text-on-surface flex items-center gap-1" htmlFor="current-pwd-input">
                        <span>Current Password</span>
                        <span className="text-error font-bold">*</span>
                      </label>
                      <span className="text-[11px] text-muted-foreground font-medium">Required</span>
                    </div>
                    <div className="relative flex items-center">
                      <input
                        className="w-full bg-surface-container-low text-on-surface rounded-xl px-4 py-2.5 pe-11 text-xs font-mono placeholder:text-on-surface-variant focus:outline-none focus:bg-surface-container transition-all"
                        id="current-pwd-input"
                        placeholder="Enter current password"
                        type={showCurrent ? "text" : "password"}
                        value={currentPwd}
                        onChange={(e) => setCurrentPwd(e.target.value)}
                      />
                      <button
                        className="absolute end-3 p-1 text-on-surface-variant hover:text-on-surface transition-colors"
                        title="Toggle password visibility"
                        type="button"
                        onClick={() => setShowCurrent((v) => !v)}
                      >
                        <PortalIcon name={showCurrent ? "visibility_off" : "visibility"} className="text-[18px]" />
                      </button>
                    </div>
                    <div className="flex justify-end pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setResetRequested(true);
                          recordAudit({
                            action: "Requested custodian password reset",
                            entity: "operator_security",
                            entityId: "US-EAST-VA-9842",
                            summary: "Dispatched L4 Key Custodian reset approval ticket",
                          });
                          toast({
                            title: "Key Custodian reset ticket opened",
                            description: "Dual-custody reset authorization sent to Principal Security Quorum.",
                          });
                        }}
                        className="text-[11px] font-medium text-primary hover:text-primary-container transition-colors flex items-center gap-1"
                      >
                        <PortalIcon name="help_outline" className="text-[13px]" />
                        <span>{resetRequested ? "Custodian reset request queued (#REQ-9842)" : "Forgot current password? Request reset via Key Custodian"}</span>
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-xs">
                      <label className="font-semibold text-on-surface" htmlFor="new-pwd-input">New Password</label>
                      <span className="text-[11px] text-on-surface-variant">Min. 12 characters</span>
                    </div>
                    <div className="relative flex items-center">
                      <input
                        className="w-full bg-surface-container-low text-on-surface rounded-xl px-4 py-2.5 pe-11 text-xs font-mono focus:outline-none focus:bg-surface-container transition-all"
                        id="new-pwd-input"
                        placeholder="Enter new password"
                        type={showNew ? "text" : "password"}
                        value={newPwd}
                        onChange={(e) => setNewPwd(e.target.value)}
                      />
                      <button
                        className="absolute end-3 p-1 text-on-surface-variant hover:text-on-surface transition-colors"
                        title="Toggle password visibility"
                        type="button"
                        onClick={() => setShowNew((v) => !v)}
                      >
                        <PortalIcon name={showNew ? "visibility_off" : "visibility"} className="text-[18px]" />
                      </button>
                    </div>
                    <div className="pt-1.5 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={`font-semibold flex items-center gap-1 ${checksPassed >= 5 ? "text-primary" : "text-tertiary"}`}>
                          <PortalIcon name="shield" className="text-[14px]" />
                          Strength: {checksPassed >= 6 ? "Strong" : checksPassed >= 4 ? "Moderate" : "Weak"} (Entropy: {entropyBits} bits)
                        </span>
                        <span className="font-mono text-on-surface-variant text-[10px]">Tier {Math.min(5, checksPassed)} Cryptographic</span>
                      </div>
                      <div className="grid grid-cols-5 gap-1.5 h-1.5 w-full">
                        {[1, 2, 3, 4, 5].map((bar) => (
                          <div
                            key={bar}
                            className={`h-full rounded-full transition-all ${checksPassed >= bar ? "bg-primary" : "bg-primary/20"}`}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-surface-container-low space-y-2 mt-2">
                      <span className="text-[11px] font-semibold text-on-surface tracking-wide uppercase block">Enclave Complexity Criteria</span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                        <div className="flex items-center gap-2 text-on-surface">
                          <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] shrink-0 font-bold ${hasMinLen ? "bg-primary-fixed text-primary" : "bg-surface-container-high text-outline"}`}>{hasMinLen ? "✓" : "•"}</span>
                          <span className="text-[11px]">At least 12 characters <span className="text-on-surface-variant font-mono text-[10px]">({newPwd.length} entered)</span></span>
                        </div>
                        <div className="flex items-center gap-2 text-on-surface">
                          <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] shrink-0 font-bold ${hasUpper ? "bg-primary-fixed text-primary" : "bg-surface-container-high text-outline"}`}>{hasUpper ? "✓" : "•"}</span>
                          <span className="text-[11px]">At least one uppercase <span className="font-mono text-[10px] text-on-surface-variant">(A-Z)</span></span>
                        </div>
                        <div className="flex items-center gap-2 text-on-surface">
                          <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] shrink-0 font-bold ${hasLower ? "bg-primary-fixed text-primary" : "bg-surface-container-high text-outline"}`}>{hasLower ? "✓" : "•"}</span>
                          <span className="text-[11px]">At least one lowercase <span className="font-mono text-[10px] text-on-surface-variant">(a-z)</span></span>
                        </div>
                        <div className="flex items-center gap-2 text-on-surface">
                          <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] shrink-0 font-bold ${hasDigit ? "bg-primary-fixed text-primary" : "bg-surface-container-high text-outline"}`}>{hasDigit ? "✓" : "•"}</span>
                          <span className="text-[11px]">At least one digit <span className="font-mono text-[10px] text-on-surface-variant">(0-9)</span></span>
                        </div>
                        <div className="flex items-center gap-2 text-on-surface">
                          <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] shrink-0 font-bold ${hasSymbol ? "bg-primary-fixed text-primary" : "bg-surface-container-high text-outline"}`}>{hasSymbol ? "✓" : "•"}</span>
                          <span className="text-[11px]">Special symbol <span className="font-mono text-[10px] text-on-surface-variant">(!@#$%^&amp;*)</span></span>
                        </div>
                        <div className="flex items-center gap-2 text-on-surface">
                          <span className="w-4 h-4 rounded-full bg-primary-fixed flex items-center justify-center text-primary text-[10px] shrink-0 font-bold">✓</span>
                          <span className="text-[11px]">Not used in last 12 rotations</span>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-xs">
                      <label className="font-semibold text-on-surface" htmlFor="confirm-pwd-input">Confirm New Password</label>
                      <span className={`text-[11px] font-medium flex items-center gap-1 ${passwordsMatch ? "text-primary" : "text-error"}`}>
                        <PortalIcon name={passwordsMatch ? "check_circle" : "error"} className="text-[13px]" />
                        {passwordsMatch ? "Passwords match" : "Passwords do not match"}
                      </span>
                    </div>
                    <div className="relative flex items-center">
                      <input
                        className="w-full bg-surface-container-low text-on-surface rounded-xl px-4 py-2.5 pe-11 text-xs font-mono focus:outline-none focus:bg-surface-container transition-all"
                        id="confirm-pwd-input"
                        placeholder="Re-enter new password"
                        type={showConfirm ? "text" : "password"}
                        value={confirmPwd}
                        onChange={(e) => setConfirmPwd(e.target.value)}
                      />
                      <button
                        className="absolute end-3 p-1 text-on-surface-variant hover:text-on-surface transition-colors"
                        title="Toggle password visibility"
                        type="button"
                        onClick={() => setShowConfirm((v) => !v)}
                      >
                        <PortalIcon name={showConfirm ? "visibility_off" : "visibility"} className="text-[18px]" />
                      </button>
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-surface-container flex items-start justify-between gap-4">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-xs font-semibold text-on-surface">Revoke all other active sessions after change</span>
                      <p className="text-[11px] text-on-surface-variant leading-relaxed">Immediately logs out your mobile device (iPhone 15 Pro) and compliance workstation (ThinkPad P16). You will remain logged in on this current terminal.</p>
                    </div>
                    <button
                      aria-checked={revokeSessions}
                      className={`w-11 h-6 rounded-full relative transition-colors duration-200 shrink-0 cursor-pointer focus:outline-none ${revokeSessions ? "bg-primary" : "bg-surface-container-highest"}`}
                      role="switch"
                      type="button"
                      onClick={() => setRevokeSessions((v) => !v)}
                    >
                      <div className={`w-5 h-5 bg-white rounded-full shadow-sm transform transition-transform duration-200 ${revokeSessions ? "translate-x-5" : "translate-x-0.5"}`} />
                    </button>
                  </div>
                  <div className="px-3.5 py-2.5 rounded-xl bg-surface-container-high/60 flex items-start gap-2.5">
                    <PortalIcon name="lock_clock" className="text-muted-foreground text-[16px] shrink-0 mt-0.5" />
                    <p className="text-[11px] text-on-surface-variant leading-relaxed">Password rotation is logged to the immutable WORM audit trail. Hardware passkeys and 2FA tokens will remain bound.</p>
                  </div>
                </div>
              </div>
              <div className="px-6 py-4 sm:px-8 bg-surface-container flex items-center justify-between gap-3">
                <button
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold text-on-surface hover:bg-surface-container-high transition-colors"
                  type="button"
                  onClick={() => setModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  className="px-5 py-2.5 rounded-xl bg-primary hover:bg-[#3d6849] text-primary-foreground text-xs font-semibold shadow-sm transition-all flex items-center gap-2"
                  type="button"
                  onClick={handleChangePassword}
                >
                  <PortalIcon name="sync_lock" className="text-[16px]" />
                  <span>Change Password</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
