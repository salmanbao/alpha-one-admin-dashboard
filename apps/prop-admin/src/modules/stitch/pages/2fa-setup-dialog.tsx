"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

type FactorKey = "totp" | "hardware" | "push";

const BACKUP_CODES = [
  "A94F-28B1",
  "7C14-99E2",
  "E041-88D2",
  "3F8B-11A9",
  "9418-2C7A",
  "82BC-64F0",
  "D349-1BC0",
  "B432-E021",
  "1AE4-F887",
  "5C99-7E12",
];

function triggerTxtDownload(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function Screen2faSetupDialogStitchPage() {
  const { navigate } = usePlatform();
  const [dialogOpen, setDialogOpen] = React.useState(true);
  const [mode, setMode] = React.useState<"enroll" | "disable">("enroll");
  const [totpEnabled, setTotpEnabled] = React.useState(false);
  const [selectedFactor, setSelectedFactor] = React.useState<FactorKey>("totp");
  const [copiedSecret, setCopiedSecret] = React.useState(false);
  const [copiedCodes, setCopiedCodes] = React.useState(false);
  const [otpDigits, setOtpDigits] = React.useState<string[]>(["4", "8", "2", "9", "1", "0"]);
  const [disablePwd, setDisablePwd] = React.useState("OperatorMaster#9941");
  const [disableReason, setDisableReason] = React.useState("Transitioning to Hardware Token (FIPS YubiKey Tier 3)");

  const [so0, setSo0] = React.useState(false);
  const [so1, setSo1] = React.useState(false);

  // so0 Disable confirmation form state
  const [showPwd, setShowPwd] = React.useState(false);
  const [modalPwd, setModalPwd] = React.useState("OperatorMaster#9941");
  const [modalTotp, setModalTotp] = React.useState("");
  const [modalReason, setModalReason] = React.useState("lost_device");
  const [auditJustification, setAuditJustification] = React.useState(
    "Decommissioning old authenticator device prior to configuring secondary institutional hardware token.",
  );
  const [disableAck, setDisableAck] = React.useState(false);

  // so1 Emergency backup confirmation state
  const [backupAck, setBackupAck] = React.useState(false);

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));
  useEscapeKey(dialogOpen && !so0 && !so1, () => setDialogOpen(false));

  const isOtpComplete = otpDigits.every((d) => /^\d$/.test(d));
  const secretKey = "JBSWY-3DPEP-HPK3P-XP882-TERRA";

  const handleCopySecret = () => {
    navigator.clipboard?.writeText(secretKey).catch(() => {});
    setCopiedSecret(true);
    toast({ title: "Secret key copied", description: "Manual TOTP seed copied to clipboard." });
    window.setTimeout(() => setCopiedSecret(false), 2000);
  };

  const handleCopyBackupCodes = () => {
    const payload = BACKUP_CODES.map((c, idx) => `${String(idx + 1).padStart(2, "0")}. ${c}`).join("\n");
    navigator.clipboard?.writeText(payload).catch(() => {});
    setCopiedCodes(true);
    toast({ title: "Recovery codes copied", description: "10 single-use emergency codes copied to clipboard." });
    window.setTimeout(() => setCopiedCodes(false), 2000);
  };

  const handleDownloadBackupCodes = () => {
    const body = [
      "TERRADESK EMERGENCY 2FA RECOVERY CODES (NIST SP 800-63B AAL2)",
      "Operator: Marcus Vance (#PF-00892)",
      "Generated: WORM Sealed Vault",
      "",
      ...BACKUP_CODES.map((c, idx) => `${String(idx + 1).padStart(2, "0")}. ${c}`),
    ].join("\n");
    triggerTxtDownload("terradesk-2fa-backup-codes.txt", body);
    recordAudit({
      action: "Downloaded 2FA recovery codes",
      entity: "security",
      entityId: "PF-00892",
      summary: "Exported 10 single-use emergency 2FA backup keys as plaintext vault archive.",
    });
    toast({ title: "Backup codes downloaded", description: "Saved terradesk-2fa-backup-codes.txt." });
  };

  const handleConfirmEnable2fa = () => {
    if (!isOtpComplete) {
      toast({
        title: "Invalid verification code",
        description: "Enter all 6 numeric digits from your authenticator app before confirming.",
        variant: "destructive",
      });
      return;
    }
    setTotpEnabled(true);
    recordAudit({
      action: "Enabled 2FA verification factor",
      entity: "security",
      entityId: "PF-00892",
      summary: `Confirmed ${selectedFactor.toUpperCase()} enrollment with validated 6-digit OTP token.`,
    });
    toast({
      title: "2FA factor verified",
      description: "Proceeding to final emergency backup key custody verification.",
    });
    setSo1(true);
  };

  const handleOpenDisableDialog = () => {
    if (!disablePwd.trim()) {
      toast({
        title: "Password required",
        description: "Enter your current master password before initiating 2FA de-enrollment.",
        variant: "destructive",
      });
      return;
    }
    setSo0(true);
  };

  const handleConfirmDisable2fa = () => {
    if (!disableAck || !modalPwd.trim() || !auditJustification.trim()) {
      toast({
        title: "Attestation & credentials required",
        description: "Provide password, SIEM audit justification, and acknowledge policy impact.",
        variant: "destructive",
      });
      return;
    }
    setTotpEnabled(false);
    setSo0(false);
    setDialogOpen(false);
    setDisableAck(false);
    recordAudit({
      action: "Disabled 2FA credential factor",
      entity: "security",
      entityId: "PF-00892",
      summary: `De-enrolled TOTP 2FA (${modalReason}): ${auditJustification}`,
    });
    toast({
      title: "2FA disabled — SIEM notice dispatched",
      description: "Root enclave write access restricted until secondary factor is re-enrolled.",
      variant: "destructive",
    });
  };

  const handleCompleteEnrollment = () => {
    if (!backupAck) {
      toast({
        title: "Confirm key custody",
        description: "Check the custody acknowledgement box before completing 2FA registration.",
        variant: "destructive",
      });
      return;
    }
    setTotpEnabled(true);
    setSo1(false);
    setDialogOpen(false);
    setBackupAck(false);
    recordAudit({
      action: "Completed 2FA AAL2 enrollment",
      entity: "security",
      entityId: "PF-00892",
      summary: "Confirmed emergency recovery code custody and sealed FIPS 140-3 AAL2 status.",
    });
    toast({
      title: "Two-Factor Authentication active",
      description: "Marcus Vance (#PF-00892) is now AAL2 verified with 10 vaulted recovery keys.",
    });
  };

  return (
    <>
      <div className="flex flex-col w-full relative">
        <div
          className={
            dialogOpen
              ? "w-full space-y-8 select-none pointer-events-none opacity-40 blur-[2px] transition-all"
              : "w-full space-y-8 transition-all pb-12"
          }
        >
          <div className="flex items-start justify-between pb-6 border-b border-border/30">
            <div className="flex items-center gap-5">
              <div className="relative">
                <div className="w-20 h-20 rounded-2xl bg-surface-container-high overflow-hidden shadow-md">
                  <img
                    className="w-full h-full object-cover"
                    alt="Marcus Vance staff portrait"
                    src="https://lh3.googleusercontent.com/aida-public/AB6AXuC-FP6DF2RQZK7mbRXkoQUtEjdYX5hyANwCVZFp5PxIJ6J8wVA7hpiowXzKRTdBwGwTeb5Frg0ox1oRrveXOevdx5nBhOFWULPBBF_k9uK1oAnphz4oS3MzM6WxMte0_7R8haV1XknEMR8z4SDRnINmYsyKxLtfNW3p9Y0zjNYJe8Qx0LB8JMfL1u9QWc_zsDnJbCMXcKVYSak1pi1TB8GuB76-VXjbxhtCDgW6y6Ed7jvabdNKiW9h"
                  />
                </div>
                <div className="absolute -bottom-1.5 -end-1.5 bg-primary text-primary-foreground w-6 h-6 rounded-full flex items-center justify-center text-xs shadow-sm">
                  <PortalIcon name="verified" className="text-sm" />
                </div>
              </div>
              <div>
                <div className="flex items-center gap-3">
                  <h1 className="text-2xl font-headline font-semibold text-on-surface">Marcus Vance</h1>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary-fixed text-primary-foreground-fixed">
                    Platform Principal · L5
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-surface-container text-on-surface-variant">
                    Core Mesh Engineering
                  </span>
                </div>
                <p className="text-sm text-on-surface-variant mt-1">
                  m.vance@terradesk.internal · Staff ID: #PF-00892 · Enclave US-EAST-VIRGINIA-01
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => navigate("audit-log")}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors"
              >
                Security Audit Log
              </button>
              <button
                type="button"
                onClick={() => navigate("profile")}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-primary text-primary-foreground hover:opacity-90 transition-opacity"
              >
                Edit Profile
              </button>
            </div>
          </div>

          <div className="grid grid-cols-12 gap-6">
            <div className="col-span-8 space-y-6">
              <div className="p-6 rounded-2xl bg-surface-container-low shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-headline font-semibold text-on-surface">
                    Authentication &amp; Cryptographic Hardware
                  </h2>
                  <span className="text-xs text-primary font-semibold">Tier 4 Clearance Active</span>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-surface-container space-y-2">
                    <span className="text-xs uppercase tracking-wider text-muted-foreground font-bold">Primary Auth Method</span>
                    <p className="text-sm font-semibold text-on-surface">Hardware Key (FIPS YubiKey 5C NFC)</p>
                    <p className="text-xs text-on-surface-variant">
                      Enrolled 142 days ago · Last verified today 08:14 UTC
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-surface-container space-y-2">
                    <span className="text-xs uppercase tracking-wider text-muted-foreground font-bold">Secondary Verification</span>
                    <p className="text-sm font-semibold text-primary">
                      {totpEnabled ? "TOTP Authenticator Enrolled (AAL2)" : "Pending Multi-Factor Setup"}
                    </p>
                    <p className="text-xs text-on-surface-variant">
                      Policy requires 2 active second factors for Root Enclave
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setMode("enroll");
                          setDialogOpen(true);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold"
                      >
                        {totpEnabled ? "Manage 2FA Setup" : "Configure 2FA (TOTP)"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSo1(true)}
                        className="px-3 py-1.5 rounded-lg bg-surface-container-high text-on-surface text-xs font-semibold"
                      >
                        Backup Codes
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-6 rounded-2xl bg-surface-container-low shadow-sm space-y-4">
                <h2 className="text-base font-headline font-semibold text-on-surface">
                  Active Infrastructure Sessions
                </h2>
                <div className="space-y-3">
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-surface-container">
                    <div className="flex items-center gap-3">
                      <PortalIcon name="laptop_mac" className="text-primary text-xl" />
                      <div>
                        <p className="text-xs font-semibold text-on-surface">
                          macOS Sequoia · Chrome 124.0 (Terra Corp Managed)
                        </p>
                        <p className="text-[11px] text-on-surface-variant">
                          IP: 198.51.100.24 · Reston, VA, United States
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed">
                      Current Session
                    </span>
                  </div>
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-surface-container">
                    <div className="flex items-center gap-3">
                      <PortalIcon name="terminal" className="text-muted-foreground text-xl" />
                      <div>
                        <p className="text-xs font-semibold text-on-surface">
                          Kube-Control CLI · Bastion Proxy v2.8
                        </p>
                        <p className="text-[11px] text-on-surface-variant">
                          IP: 192.0.2.77 · Authenticated via SSH Ed25519
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] text-on-surface-variant">Active 22m ago</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="col-span-4 space-y-6">
              <div className="p-6 rounded-2xl bg-surface-container-low shadow-sm space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Compliance Matrix</h3>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between py-1.5 border-b border-surface-container">
                    <span className="text-on-surface-variant">NIST SP 800-63B</span>
                    <span className="font-semibold text-on-surface">
                      {totpEnabled ? "AAL2 Verified" : "AAL2 Enforced"}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-surface-container">
                    <span className="text-on-surface-variant">FIPS 140-3 Module</span>
                    <span className="font-semibold text-on-surface">Level 3 Active</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-surface-container">
                    <span className="text-on-surface-variant">Secret Rotation</span>
                    <span className="font-semibold text-on-surface">Next: in 38 days</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {dialogOpen && (
          <div
            className="fixed inset-0 top-16 start-72 z-50 flex items-center justify-center p-6 bg-inverse-surface/60 backdrop-blur-md overflow-y-auto"
            id="dialog-overlay"
          >
            <div className="relative w-full max-w-2xl bg-surface-container-lowest rounded-2xl shadow-2xl overflow-hidden my-auto flex flex-col transition-all duration-300">
              <div className="px-7 py-3 bg-surface-container-low flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="inline-block w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                  <span className="font-semibold text-on-surface" id="mode-status-text">
                    {mode === "enroll"
                      ? "Enrollment Protocol: Two-Factor Authentication"
                      : "De-enrollment Protocol: Security Downgrade"}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 bg-surface-container p-1 rounded-xl">
                  <button
                    id="tab-enroll"
                    type="button"
                    onClick={() => setMode("enroll")}
                    className={`px-3 py-1 rounded-lg text-xs transition-all ${
                      mode === "enroll"
                        ? "font-semibold bg-surface-container-lowest text-primary shadow-sm"
                        : "font-medium text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    Setup 2FA (TOTP)
                  </button>
                  <button
                    id="tab-disable"
                    type="button"
                    onClick={() => setMode("disable")}
                    className={`px-3 py-1 rounded-lg text-xs transition-all ${
                      mode === "disable"
                        ? "font-semibold bg-surface-container-lowest text-error shadow-sm"
                        : "font-medium text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    Disable 2FA Mode
                  </button>
                </div>
              </div>

              {mode === "enroll" ? (
                <div className="flex flex-col" id="enrollment-container">
                  <div className="p-7 pb-5 flex items-start justify-between gap-4">
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-primary-fixed/60 text-primary-foreground-fixed flex items-center justify-center shrink-0 shadow-sm">
                        <PortalIcon name="enhanced_encryption" className="text-2xl" fill />
                      </div>
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-xl font-headline font-semibold text-on-surface">
                            Set Up Two-Factor Authentication
                          </h2>
                          <span className="text-[10px] font-mono tracking-tight font-semibold px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container">
                            NIST SP 800-63B · AAL2 / FIPS 140-3
                          </span>
                        </div>
                        <p className="text-xs text-on-surface-variant leading-relaxed">
                          Enforce multi-factor verification for platform logins, root cryptographic signatures, and
                          cross-tenant policy execution.
                        </p>
                      </div>
                    </div>
                    <button
                      aria-label="Close dialog"
                      onClick={() => setDialogOpen(false)}
                      className="w-8 h-8 rounded-xl bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant hover:text-on-surface transition-colors shrink-0"
                      type="button"
                    >
                      <PortalIcon name="close" className="text-lg" />
                    </button>
                  </div>

                  <div className="px-7 py-3 bg-surface-container-low">
                    <div className="grid grid-cols-4 items-center gap-2">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-[11px] font-bold flex items-center justify-center shrink-0">
                          <PortalIcon name="check" className="text-sm" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold text-primary truncate leading-none">Method</p>
                          <p className="text-[10px] text-on-surface-variant truncate">
                            {selectedFactor === "totp"
                              ? "TOTP App"
                              : selectedFactor === "hardware"
                                ? "FIPS YubiKey"
                                : "Terra Push"}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-[11px] font-bold flex items-center justify-center shrink-0 ring-4 ring-primary/20">
                          2
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold text-on-surface truncate leading-none">Scan QR</p>
                          <p className="text-[10px] text-on-surface-variant truncate">Authenticator</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-surface-container-highest text-on-surface text-[11px] font-bold flex items-center justify-center shrink-0">
                          3
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] font-medium text-on-surface-variant truncate leading-none">
                            Verify
                          </p>
                          <p className="text-[10px] text-on-surface-variant truncate">6-Digit Code</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-surface-container-highest text-on-surface text-[11px] font-bold flex items-center justify-center shrink-0">
                          4
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] font-medium text-on-surface-variant truncate leading-none">
                            Emergency
                          </p>
                          <p className="text-[10px] text-on-surface-variant truncate">Backup Keys</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="px-7 py-6 space-y-6 max-h-[540px] overflow-y-auto">
                    <div className="space-y-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        1. Selected Factor Architecture
                      </span>
                      <div className="grid grid-cols-3 gap-2.5">
                        <button
                          type="button"
                          onClick={() => setSelectedFactor("totp")}
                          className={`flex flex-col text-left p-3 rounded-xl transition-all ${
                            selectedFactor === "totp"
                              ? "bg-surface-container-low shadow-sm ring-1 ring-primary"
                              : "bg-surface-container opacity-75 hover:opacity-100"
                          }`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <PortalIcon name="mobile_friendly" className="text-primary text-xl" />
                            {selectedFactor === "totp" && (
                              <span className="w-4 h-4 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-[10px]">
                                ✓
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-bold text-on-surface mt-2">Authenticator (TOTP)</span>
                          <span className="text-[10px] text-primary font-medium">Recommended · RFC 6238</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedFactor("hardware")}
                          className={`flex flex-col text-left p-3 rounded-xl transition-all ${
                            selectedFactor === "hardware"
                              ? "bg-surface-container-low shadow-sm ring-1 ring-primary"
                              : "bg-surface-container opacity-75 hover:opacity-100"
                          }`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <PortalIcon name="key" className="text-muted-foreground text-xl" />
                            <span className="text-[9px] font-mono uppercase bg-surface-container-highest px-1.5 py-0.5 rounded text-on-surface-variant">
                              Enrolled
                            </span>
                          </div>
                          <span className="text-xs font-bold text-on-surface mt-2">Hardware Key (FIPS)</span>
                          <span className="text-[10px] text-on-surface-variant">YubiKey 5C Active</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedFactor("push")}
                          className={`flex flex-col text-left p-3 rounded-xl transition-all ${
                            selectedFactor === "push"
                              ? "bg-surface-container-low shadow-sm ring-1 ring-primary"
                              : "bg-surface-container opacity-75 hover:opacity-100"
                          }`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <PortalIcon name="phonelink_lock" className="text-muted-foreground text-xl" />
                            <span className="text-[9px] font-mono uppercase bg-surface-container-highest px-1.5 py-0.5 rounded text-on-surface-variant">
                              Optional
                            </span>
                          </div>
                          <span className="text-xs font-bold text-on-surface mt-2">Secure Push Notification</span>
                          <span className="text-[10px] text-on-surface-variant">Terra Authenticator</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                          2. Scan Pairing Key
                        </span>
                        <span className="text-[11px] text-primary font-semibold flex items-center gap-1">
                          <PortalIcon name="schedule" className="text-sm" />
                          TOTP Epoch: 30s cycle
                        </span>
                      </div>
                      <div className="p-4 rounded-xl bg-surface-container-low flex flex-col md:flex-row gap-5 items-center">
                        <div className="relative p-2.5 bg-surface-container-lowest rounded-xl shadow-sm shrink-0">
                          <div className="absolute top-1.5 start-1.5 w-3 h-3 border-t-2 border-s-2 border-primary rounded-tl"></div>
                          <div className="absolute top-1.5 end-1.5 w-3 h-3 border-t-2 border-e-2 border-primary rounded-tr"></div>
                          <div className="absolute bottom-1.5 start-1.5 w-3 h-3 border-b-2 border-s-2 border-primary rounded-bl"></div>
                          <div className="absolute bottom-1.5 end-1.5 w-3 h-3 border-b-2 border-e-2 border-primary rounded-br"></div>
                          <svg className="w-32 h-32 text-on-surface" fill="currentColor" viewBox="0 0 100 100">
                            <rect fill="#2e3230" height={26} rx={3} width={26} x={5} y={5}></rect>
                            <rect fill="#ffffff" height={18} rx={1} width={18} x={9} y={9}></rect>
                            <rect fill="#4a7c59" height={10} rx={1} width={10} x={13} y={13}></rect>
                            <rect fill="#2e3230" height={26} rx={3} width={26} x={69} y={5}></rect>
                            <rect fill="#ffffff" height={18} rx={1} width={18} x={73} y={9}></rect>
                            <rect fill="#4a7c59" height={10} rx={1} width={10} x={77} y={13}></rect>
                            <rect fill="#2e3230" height={26} rx={3} width={26} x={5} y={69}></rect>
                            <rect fill="#ffffff" height={18} rx={1} width={18} x={9} y={73}></rect>
                            <rect fill="#4a7c59" height={10} rx={1} width={10} x={13} y={77}></rect>
                            <rect height={4} width={4} x={36} y={8}></rect>
                            <rect height={4} width={4} x={44} y={8}></rect>
                            <rect height={4} width={4} x={52} y={8}></rect>
                            <rect height={4} width={4} x={60} y={8}></rect>
                            <rect fill="#4a7c59" height={6} width={6} x={36} y={36}></rect>
                            <rect height={4} width={8} x={46} y={36}></rect>
                            <rect fill="#4a7c59" height={8} width={8} x={46} y={48}></rect>
                            <rect height={6} width={6} x={58} y={58}></rect>
                            <rect height={8} width={8} x={72} y={64}></rect>
                          </svg>
                        </div>
                        <div className="space-y-3 flex-1">
                          <p className="text-xs text-on-surface leading-relaxed">
                            Scan this QR code with <strong>Google Authenticator</strong>, <strong>1Password</strong>,{" "}
                            <strong>Bitwarden</strong>, or <strong>Authy</strong>.
                          </p>
                          <div className="space-y-1.5">
                            <span className="text-[10px] font-semibold text-on-surface-variant uppercase tracking-wider">
                              Manual Secret Key:
                            </span>
                            <div className="flex items-center gap-2">
                              <div className="px-3 py-2 rounded-xl bg-surface-container font-mono text-xs font-semibold text-on-surface tracking-wider flex-1 select-all">
                                <span id="secret-text">{secretKey}</span>
                              </div>
                              <button
                                className="px-3 py-2 rounded-xl bg-surface-container text-xs font-semibold text-on-surface hover:bg-surface-container-high transition-colors flex items-center gap-1.5 shrink-0"
                                id="btn-copy-secret"
                                type="button"
                                onClick={handleCopySecret}
                              >
                                <PortalIcon name="content_copy" className="text-sm" />
                                <span id="copy-label">{copiedSecret ? "Copied" : "Copy"}</span>
                              </button>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setSo1(true)}
                              className="inline-flex items-center gap-1.5 text-xs text-primary font-semibold hover:underline"
                            >
                              <PortalIcon name="open_in_new" className="text-sm" />
                              <span>Open Step 4 Recovery Keys Preview</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                          3. Verify Token Validation
                        </span>
                        <div
                          className={`flex items-center gap-1.5 text-xs font-semibold ${
                            isOtpComplete ? "text-primary" : "text-error"
                          }`}
                        >
                          <PortalIcon name={isOtpComplete ? "check_circle" : "error"} className="text-sm" />
                          <span>{isOtpComplete ? "6-Digit Code Validated" : "Enter 6 numeric digits"}</span>
                        </div>
                      </div>
                      <p className="text-xs text-on-surface-variant">
                        Enter the 6-digit confirmation code generated by your app:
                      </p>
                      <div className="flex items-center justify-center gap-2 sm:gap-3 py-2">
                        {otpDigits.map((val, idx) => (
                          <React.Fragment key={idx}>
                            {idx === 3 && <span className="text-on-surface-variant font-bold px-1">—</span>}
                            <input
                              aria-label={`TOTP digit ${idx + 1}`}
                              className={`w-11 h-12 text-center text-lg font-headline font-bold rounded-xl focus:outline-none transition-all ${
                                idx === 5
                                  ? "bg-primary-fixed text-primary-foreground-fixed shadow-sm"
                                  : "bg-surface-container text-on-surface focus:bg-surface-container-high"
                              }`}
                              maxLength={1}
                              type="text"
                              value={val}
                              onChange={(e) => {
                                const digit = e.target.value.replace(/\D/g, "").slice(-1);
                                setOtpDigits((prev) => prev.map((d, i) => (i === idx ? digit : d)));
                              }}
                            />
                          </React.Fragment>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                          4. Emergency Recovery Codes
                        </span>
                        <span className="text-[11px] font-semibold text-muted-foreground">10 Single-Use Keys</span>
                      </div>
                      <div className="p-4 rounded-xl bg-surface-container-low space-y-3">
                        <div className="flex items-start gap-2.5 text-xs text-on-tertiary-container bg-tertiary-container/20 p-2.5 rounded-lg">
                          <PortalIcon name="warning" className="text-tertiary text-base shrink-0 mt-0.5" />
                          <span className="leading-relaxed">
                            Store these recovery codes in an encrypted password manager or secure vault. Each code
                            can be redeemed exactly once if you lose device access.
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs font-mono font-medium text-on-surface p-3 bg-surface-container-lowest rounded-xl shadow-inner">
                          {BACKUP_CODES.map((code, i) => (
                            <div
                              key={code}
                              className="flex items-center justify-between px-2 py-1 rounded bg-surface-container-low/50"
                            >
                              <span className="text-on-surface-variant text-[10px]">
                                #{String(i + 1).padStart(2, "0")}
                              </span>
                              <span>{code}</span>
                            </div>
                          ))}
                        </div>
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[11px] text-on-surface-variant flex items-center gap-1">
                            <PortalIcon name="verified_user" className="text-xs text-primary" />
                            SHA-256 Checksum: c7b4...91e0
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-surface-container hover:bg-surface-container-high text-on-surface transition-colors flex items-center gap-1"
                              id="btn-copy-codes"
                              type="button"
                              onClick={handleCopyBackupCodes}
                            >
                              <PortalIcon name="file_copy" className="text-xs" />
                              <span>{copiedCodes ? "Copied All" : "Copy All"}</span>
                            </button>
                            <button
                              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-surface-container hover:bg-surface-container-high text-on-surface transition-colors flex items-center gap-1"
                              type="button"
                              onClick={handleDownloadBackupCodes}
                            >
                              <PortalIcon name="download" className="text-xs" />
                              <span>Download (.txt)</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="p-6 bg-surface-container-low flex items-center justify-between gap-4">
                    <button
                      onClick={() => setDialogOpen(false)}
                      className="px-4 py-2.5 rounded-xl text-xs font-bold text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
                      type="button"
                    >
                      Cancel
                    </button>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={handleDownloadBackupCodes}
                        className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors flex items-center gap-1.5"
                        type="button"
                      >
                        <PortalIcon name="save_alt" className="text-sm" />
                        <span>Download Codes</span>
                      </button>
                      <button
                        onClick={handleConfirmEnable2fa}
                        className="px-6 py-2.5 rounded-xl text-xs font-bold bg-primary hover:bg-on-primary-fixed-variant text-primary-foreground shadow-sm flex items-center gap-2 transition-all"
                        type="button"
                      >
                        <PortalIcon name="lock" className="text-sm" />
                        <span>Confirm &amp; Enable 2FA ✓</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col" id="disable-container">
                  <div className="p-7 pb-4 flex items-start justify-between gap-4">
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-error-container text-destructive-foreground-container flex items-center justify-center shrink-0">
                        <PortalIcon name="gpp_maybe" className="text-2xl" />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <h2 className="text-xl font-headline font-semibold text-on-surface">
                            De-Enroll Two-Factor Authentication
                          </h2>
                          <span className="text-[10px] font-mono tracking-tight font-semibold px-2 py-0.5 rounded-full bg-error-container text-destructive-foreground-container">
                            Degraded Security Level
                          </span>
                        </div>
                        <p className="text-xs text-on-surface-variant leading-relaxed">
                          Disabling 2FA reduces your institutional clearance from AAL2 to single-factor
                          authentication. Enclave write operations will be locked.
                        </p>
                      </div>
                    </div>
                    <button
                      aria-label="Close dialog"
                      onClick={() => setDialogOpen(false)}
                      className="w-8 h-8 rounded-xl bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant hover:text-on-surface transition-colors shrink-0"
                      type="button"
                    >
                      <PortalIcon name="close" className="text-lg" />
                    </button>
                  </div>
                  <div className="px-7 py-6 space-y-5">
                    <div className="p-4 rounded-xl bg-error-container/40 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-destructive-foreground-container">
                        <PortalIcon name="emergency_home" className="text-sm" />
                        <span>Impact on Platform Administrator Access</span>
                      </div>
                      <p className="text-xs text-destructive-foreground-container leading-relaxed">
                        TerraDesk compliance rule #SEC-819 forbids access to production cluster manifests,
                        multi-tenant database exports, and root key rotators without an active secondary
                        verification factor.
                      </p>
                    </div>
                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-on-surface" htmlFor="current-pwd">
                          Confirm Current Platform Password
                        </label>
                        <input
                          className="w-full px-4 py-2.5 rounded-xl bg-surface-container text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-error/20"
                          id="current-pwd"
                          placeholder="Enter Marcus Vance master password..."
                          type="password"
                          value={disablePwd}
                          onChange={(e) => setDisablePwd(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-on-surface" htmlFor="de-enroll-reason">
                          Reason for De-enrollment (SIEM Incident Record)
                        </label>
                        <select
                          className="w-full px-4 py-2.5 rounded-xl bg-surface-container text-xs text-on-surface focus:outline-none"
                          id="de-enroll-reason"
                          value={disableReason}
                          onChange={(e) => setDisableReason(e.target.value)}
                        >
                          <option>Transitioning to Hardware Token (FIPS YubiKey Tier 3)</option>
                          <option>Lost mobile authenticator device (Vault re-key required)</option>
                          <option>Temporary IT staging override (Approved RFC required)</option>
                        </select>
                      </div>
                    </div>
                  </div>
                  <div className="p-6 bg-surface-container-low flex items-center justify-between gap-4">
                    <button
                      onClick={() => setMode("enroll")}
                      className="px-4 py-2.5 rounded-xl text-xs font-bold text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
                      type="button"
                    >
                      Return to Setup
                    </button>
                    <button
                      onClick={handleOpenDisableDialog}
                      className="px-6 py-2.5 rounded-xl text-xs font-bold bg-error hover:bg-error/90 text-destructive-foreground shadow-sm flex items-center gap-2 transition-all"
                      type="button"
                    >
                      <PortalIcon name="delete_forever" className="text-sm" />
                      <span>Revoke 2FA Credentials</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {so0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-on-surface/65 backdrop-blur-md"
          id="modal-backdrop"
        >
          <div
            aria-labelledby="dialog-title-disable"
            aria-modal="true"
            className="relative w-full max-w-xl max-h-[90vh] overflow-y-auto bg-surface-container-lowest text-on-surface rounded-2xl shadow-2xl p-6 sm:p-8 flex flex-col gap-6"
            role="dialog"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-error-container/70 text-error flex items-center justify-center shrink-0 shadow-sm">
                    <PortalIcon name="shield_with_heart" className="text-2xl font-bold" fill />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-error-container text-destructive-foreground-container text-[11px] font-bold tracking-wide uppercase">
                        <span className="w-1.5 h-1.5 rounded-full bg-error animate-ping"></span>
                        High Severity Action
                      </span>
                      <span className="text-[11px] font-mono text-muted-foreground">REF: #2FA-DIS-882049</span>
                    </div>
                    <h2
                      className="font-headline text-2xl font-bold text-on-surface leading-snug mt-0.5"
                      id="dialog-title-disable"
                    >
                      Disable Two-Factor Authentication?
                    </h2>
                  </div>
                </div>
                <div className="inline-flex p-1 rounded-xl bg-surface-container-high w-fit mt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSo0(false);
                      setMode("enroll");
                    }}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-on-surface-variant hover:text-on-surface transition-colors flex items-center gap-1.5"
                  >
                    <PortalIcon name="add_moderator" className="text-[15px]" />
                    Setup 2FA (TOTP)
                  </button>
                  <div className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-surface-container-lowest text-error shadow-sm flex items-center gap-1.5">
                    <PortalIcon name="warning" className="text-[15px]" fill />
                    Disable 2FA Mode
                  </div>
                </div>
              </div>
              <button
                aria-label="Close dialog"
                className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface flex items-center justify-center transition-colors shrink-0"
                id="close-modal-btn"
                type="button"
                onClick={() => setSo0(false)}
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>

            <div className="p-4 sm:p-5 rounded-xl bg-error-container/40 text-destructive-foreground-container space-y-2.5 text-xs">
              <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-error">
                <PortalIcon name="error" className="text-[18px]" />
                <span>Policy Violation &amp; Operational Risks</span>
              </div>
              <p className="text-on-surface-variant">
                Disabling 2FA destroys active TOTP secrets and 10 recovery codes, suspends high-privilege actions, and
                dispatches an incident notice to the SOC SIEM stream.
              </p>
            </div>

            <div className="space-y-4" id="disable-2fa-form">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-on-surface" htmlFor="master-password">
                  Current Master Password <span className="text-error">*</span>
                </label>
                <div className="relative flex items-center">
                  <input
                    className="w-full bg-surface-container-low px-3.5 py-2.5 pe-10 rounded-xl text-sm font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-error/40"
                    id="master-password"
                    required
                    type={showPwd ? "text" : "password"}
                    value={modalPwd}
                    onChange={(e) => setModalPwd(e.target.value)}
                  />
                  <button
                    className="absolute end-3 text-on-surface-variant hover:text-on-surface p-1 rounded"
                    id="toggle-pw-visibility"
                    title="Toggle password visibility"
                    type="button"
                    onClick={() => setShowPwd((p) => !p)}
                  >
                    <PortalIcon name={showPwd ? "visibility_off" : "visibility"} className="text-[18px]" />
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-on-surface" htmlFor="totp-token">
                  Current 6-Digit TOTP Code (Optional)
                </label>
                <input
                  className="w-full bg-surface-container-low px-3.5 py-2.5 rounded-xl text-sm font-mono tracking-widest text-on-surface"
                  id="totp-token"
                  maxLength={7}
                  placeholder="000 000"
                  type="text"
                  value={modalTotp}
                  onChange={(e) => setModalTotp(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-on-surface" htmlFor="disable-reason">
                  Reason for Disabling 2FA <span className="text-error">*</span>
                </label>
                <select
                  className="w-full bg-surface-container-low px-3.5 py-2.5 rounded-xl text-xs font-medium text-on-surface"
                  id="disable-reason"
                  value={modalReason}
                  onChange={(e) => setModalReason(e.target.value)}
                >
                  <option value="lost_device">Replacing lost or damaged authenticator device</option>
                  <option value="migrating_yubikey">Migrating to hardware security key (FIPS YubiKey)</option>
                  <option value="temporary_emergency">Temporary emergency access (Desk Supervisor approved)</option>
                  <option value="other_reset">Other operator account credential reset</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-on-surface" htmlFor="audit-justification">
                  Audit Log Justification <span className="text-error">*</span>
                </label>
                <textarea
                  className="w-full bg-surface-container-low p-3 rounded-xl text-xs text-on-surface resize-none"
                  id="audit-justification"
                  rows={2}
                  value={auditJustification}
                  onChange={(e) => setAuditJustification(e.target.value)}
                />
              </div>

              <label className="p-3.5 rounded-xl bg-surface-container-low flex items-start gap-3 cursor-pointer">
                <input
                  checked={disableAck}
                  onChange={(e) => setDisableAck(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded text-error accent-error cursor-pointer"
                  id="ack-checkbox"
                  type="checkbox"
                />
                <span className="text-xs text-on-surface leading-relaxed">
                  I understand that disabling 2FA removes essential multi-factor safeguards and leaves this
                  administrative account protected only by password authentication until re-enrolled.
                </span>
              </label>

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
                <button
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold flex items-center justify-center gap-1.5"
                  id="cancel-btn"
                  type="button"
                  onClick={() => setSo0(false)}
                >
                  <PortalIcon name="arrow_back" className="text-[16px]" />
                  Cancel &amp; Keep 2FA Enabled
                </button>
                <button
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-error hover:bg-error/90 disabled:opacity-50 disabled:cursor-not-allowed text-destructive-foreground text-xs font-bold shadow-sm flex items-center justify-center gap-2"
                  disabled={!disableAck}
                  id="confirm-disable-btn"
                  type="button"
                  onClick={handleConfirmDisable2fa}
                >
                  <PortalIcon name="lock_reset" className="text-[16px]" />
                  Confirm &amp; Disable 2FA Permanently
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {so1 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 md:p-8 bg-inverse-surface/65 backdrop-blur-md overflow-y-auto"
          id="modal-container"
        >
          <div
            aria-labelledby="dialog-title-backup"
            aria-modal="true"
            className="relative w-full max-w-xl my-auto bg-surface-container-lowest rounded-xl shadow-2xl overflow-hidden flex flex-col"
            role="dialog"
          >
            <div className="px-6 py-2 bg-surface-container-high flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PortalIcon name="security" className="text-[15px] text-primary" fill />
                <span className="text-[11px] font-bold tracking-wider uppercase text-on-surface-variant">
                  NIST SP 800-63B · AAL2 / FIPS 140-3
                </span>
              </div>
              <span className="text-[10px] font-mono tracking-tight text-muted-foreground">HSM-SIG: SHA384_ENC</span>
            </div>

            <div className="px-6 sm:px-8 pt-6 pb-5 flex items-start justify-between gap-4">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl bg-primary-fixed flex items-center justify-center text-primary shrink-0 shadow-sm">
                  <PortalIcon name="key" className="text-2xl" fill />
                </div>
                <div className="flex flex-col">
                  <h2
                    className="font-headline text-xl sm:text-2xl font-bold text-on-surface tracking-tight leading-tight"
                    id="dialog-title-backup"
                  >
                    Emergency Recovery Backup Codes
                  </h2>
                  <p className="text-xs sm:text-[13px] text-on-surface-variant mt-1 leading-relaxed">
                    Store your emergency backup codes in a secure location. These can be used to recover access if
                    your authenticator app is unavailable.
                  </p>
                </div>
              </div>
              <button
                aria-label="Close dialog"
                className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors shrink-0"
                id="close-modal-btn-backup"
                type="button"
                onClick={() => setSo1(false)}
              >
                <PortalIcon name="close" className="text-xl" />
              </button>
            </div>

            <div className="px-6 sm:px-8 py-5 space-y-5 overflow-y-auto max-h-[65vh]">
              <div className="p-4 rounded-xl bg-tertiary-fixed/60 flex items-start gap-3.5 shadow-sm">
                <div className="w-7 h-7 rounded-lg bg-tertiary-container flex items-center justify-center shrink-0 mt-0.5 text-on-tertiary-container">
                  <PortalIcon name="warning" className="text-lg" fill />
                </div>
                <p className="text-xs text-on-tertiary-container leading-relaxed">
                  <strong>Critical: One-Time Reveal Only.</strong> These backup codes will never be displayed again
                  after you leave this screen. Store them in an encrypted vault or physical hardware.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-on-surface">Active Key Ring</span>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-medium">
                    10 Unused Codes
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold flex items-center gap-1.5"
                    id="copy-btn"
                    type="button"
                    onClick={handleCopyBackupCodes}
                  >
                    <PortalIcon name="content_copy" className="text-[15px] text-primary" />
                    <span>{copiedCodes ? "Copied" : "Copy All"}</span>
                  </button>
                  <button
                    className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold flex items-center gap-1.5"
                    id="download-btn"
                    type="button"
                    onClick={handleDownloadBackupCodes}
                  >
                    <PortalIcon name="download" className="text-[15px] text-muted-foreground" />
                    <span>.txt File</span>
                  </button>
                  <button
                    className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold flex items-center gap-1.5"
                    id="print-btn"
                    type="button"
                    onClick={() => {
                      window.print?.();
                      toast({ title: "Print dialog opened", description: "Ready to print recovery sheet." });
                    }}
                  >
                    <PortalIcon name="print" className="text-[15px] text-muted-foreground" />
                    <span>Print</span>
                  </button>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-surface-container-low shadow-inner">
                <div className="grid grid-cols-2 gap-2" id="codes-grid">
                  {BACKUP_CODES.map((code, idx) => (
                    <div
                      key={code}
                      className="flex items-center justify-between px-3 py-2 rounded-lg bg-surface-container-lowest"
                    >
                      <span className="text-[11px] font-bold text-muted-foreground tracking-wider font-mono">
                        {String(idx + 1).padStart(2, "0")}.
                      </span>
                      <span className="font-mono text-xs sm:text-[13px] font-bold tracking-widest text-on-surface select-all">
                        {code}
                      </span>
                      <span className="w-1.5 h-1.5 rounded-full bg-primary/40"></span>
                    </div>
                  ))}
                </div>
              </div>

              <label
                className="p-3.5 rounded-xl bg-surface-container hover:bg-surface-container-high transition-colors cursor-pointer select-none flex items-start gap-3"
                id="ack-container"
              >
                <input
                  checked={backupAck}
                  onChange={(e) => setBackupAck(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-primary cursor-pointer"
                  id="backup-ack-checkbox"
                  type="checkbox"
                />
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-on-surface leading-snug">
                    I have safely exported and stored these 10 emergency backup codes in an encrypted institutional
                    vault or offline physical storage.
                  </span>
                  <span className="text-[11px] text-on-surface-variant mt-0.5">
                    Required before completing cryptographic registration.
                  </span>
                </div>
              </label>
            </div>

            <div className="px-6 sm:px-8 py-4 bg-surface-container-low flex flex-col-reverse sm:flex-row items-center justify-between gap-3">
              <button
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors flex items-center justify-center gap-1.5"
                id="back-btn"
                type="button"
                onClick={() => setSo1(false)}
              >
                <PortalIcon name="arrow_back" className="text-[16px]" />
                <span>Back to Verify</span>
              </button>
              <button
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-bold text-primary-foreground bg-primary disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 shadow-sm"
                disabled={!backupAck}
                id="complete-btn"
                type="button"
                onClick={handleCompleteEnrollment}
              >
                <span>I&apos;ve Saved Them · Complete Enrollment</span>
                <PortalIcon name="check_circle" className="text-[16px]" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
