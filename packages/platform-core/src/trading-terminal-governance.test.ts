import test from "node:test";
import assert from "node:assert/strict";
import {
  TERMINAL_FEATURE_IDS,
  applyPlatformTerminalPreset,
  decideTerminalFeatureRequest,
  getAllTenantTerminalConfigs,
  readTenantTerminalConfig,
  readTerminalFeatureRequests,
  resetTerminalGovernanceStore,
  resolveEffectiveTerminalPolicy,
  setAllFirmUnlockedTerminalFeatures,
  submitTerminalFeatureRequest,
  toggleFirmTerminalFeature,
  updateFirmTerminalSettings,
  updatePlatformTerminalTenantConfig,
} from "./trading-terminal-governance";

test("two-tier governance enforces Platform provisioning and lock invariants", () => {
  resetTerminalGovernanceStore();

  // Alpha Capital starts with Pro tier: 13 provisioned, own_account_copier NOT provisioned,
  // execution_journal_export locked ON, trailing_stops provisioned but disabled by firm.
  const alphaInitial = readTenantTerminalConfig("tenant-alpha");
  const initialPolicy = resolveEffectiveTerminalPolicy(alphaInitial);

  assert.equal(initialPolicy.terminalEnabled, true);
  assert.equal(initialPolicy.provisionedCount, 13);
  assert.equal(initialPolicy.effectiveEnabledCount, 12);
  assert.equal(initialPolicy.features.own_account_copier, false);
  assert.equal(initialPolicy.features.trailing_stops, false);
  assert.equal(initialPolicy.features.execution_journal_export, true);
  assert.equal(initialPolicy.features.dom_ladder, true);

  // Prop Firm Admin CANNOT enable an unprovisioned feature
  const unprovAttempt = toggleFirmTerminalFeature("tenant-alpha", "own_account_copier", true);
  assert.equal(unprovAttempt.ok, false);
  assert.match(unprovAttempt.reason ?? "", /not been provisioned/i);

  // Prop Firm Admin CANNOT disable a platform-locked feature
  const lockedAttempt = toggleFirmTerminalFeature("tenant-alpha", "execution_journal_export", false);
  assert.equal(lockedAttempt.ok, false);
  assert.match(lockedAttempt.reason ?? "", /locked|required/i);

  // Prop Firm Admin CAN enable a provisioned unlocked feature (trailing_stops)
  const enableTrailing = toggleFirmTerminalFeature("tenant-alpha", "trailing_stops", true);
  assert.equal(enableTrailing.ok, true);
  assert.equal(resolveEffectiveTerminalPolicy(enableTrailing.config).features.trailing_stops, true);

  // Prop Firm Admin CAN disable a provisioned unlocked feature (dom_ladder)
  const disableDom = toggleFirmTerminalFeature("tenant-alpha", "dom_ladder", false);
  assert.equal(disableDom.ok, true);
  assert.equal(resolveEffectiveTerminalPolicy(disableDom.config).features.dom_ladder, false);

  // Platform Super Admin de-provisioning a feature clears firm toggle immediately
  const afterDeprov = updatePlatformTerminalTenantConfig("tenant-alpha", {
    featureUpdates: {
      one_click_trading: { platformProvisioned: false },
    },
  });
  assert.equal(afterDeprov.features.one_click_trading.platformProvisioned, false);
  assert.equal(afterDeprov.features.one_click_trading.firmEnabledForTraders, false);
  assert.equal(resolveEffectiveTerminalPolicy(afterDeprov).features.one_click_trading, false);
});

test("master terminal disable and close-only precedence across Platform and Firm", () => {
  resetTerminalGovernanceStore();

  // Gamma starts with Platform terminal disabled
  const gamma = readTenantTerminalConfig("tenant-gamma");
  const gammaPolicy = resolveEffectiveTerminalPolicy(gamma);
  assert.equal(gammaPolicy.terminalEnabled, false);
  assert.equal(gammaPolicy.disabledReason, "disabled_by_platform");
  assert.equal(gammaPolicy.effectiveEnabledCount, 0);

  // Firm cannot enable terminal while Platform has it disabled
  const firmEnableBlocked = updateFirmTerminalSettings("tenant-gamma", {
    firmTerminalEnabled: true,
  });
  assert.equal(firmEnableBlocked.ok, false);

  // Platform enables terminal -> firm can now toggle it off/on
  const enabledByPlatform = updatePlatformTerminalTenantConfig("tenant-gamma", {
    platformTerminalEnabled: true,
  });
  assert.equal(resolveEffectiveTerminalPolicy(enabledByPlatform).terminalEnabled, true);

  const disabledByFirm = updateFirmTerminalSettings("tenant-gamma", {
    firmTerminalEnabled: false,
  });
  assert.equal(disabledByFirm.ok, true);
  const firmOffPolicy = resolveEffectiveTerminalPolicy(disabledByFirm.config);
  assert.equal(firmOffPolicy.terminalEnabled, false);
  assert.equal(firmOffPolicy.disabledReason, "disabled_by_firm");

  // Platform close-only lock overrides firm close-only = false
  updateFirmTerminalSettings("tenant-alpha", { firmCloseOnlyMode: false });
  const lockedCloseOnly = updatePlatformTerminalTenantConfig("tenant-alpha", {
    platformCloseOnlyLock: true,
  });
  const coPolicy = resolveEffectiveTerminalPolicy(lockedCloseOnly);
  assert.equal(coPolicy.closeOnlyMode, true);
  assert.equal(coPolicy.closeOnlySource, "platform");

  // Firm lot ceiling is always clamped to Platform lot ceiling
  updatePlatformTerminalTenantConfig("tenant-alpha", { platformMaxOrderLots: 15 });
  const firmLots = updateFirmTerminalSettings("tenant-alpha", { firmMaxOrderLots: 80 });
  assert.equal(firmLots.ok, true);
  assert.equal(firmLots.config.firmMaxOrderLots, 15);
  assert.equal(resolveEffectiveTerminalPolicy(firmLots.config).maxOrderLots, 15);
});

test("preset application, bulk unlocked toggle, and access request approval lifecycle", () => {
  resetTerminalGovernanceStore();

  // Apply Institutional preset -> all 14 features enabled
  const inst = applyPlatformTerminalPreset("tenant-beta", "institutional", "Super Admin");
  const instPolicy = resolveEffectiveTerminalPolicy(inst);
  assert.equal(instPolicy.platformTier, "institutional");
  assert.equal(instPolicy.provisionedCount, TERMINAL_FEATURE_IDS.length);
  assert.equal(instPolicy.effectiveEnabledCount, TERMINAL_FEATURE_IDS.length);

  // Bulk disable all unlocked features on tenant-beta leaves only locked execution_journal_export active
  const bulkOff = setAllFirmUnlockedTerminalFeatures("tenant-beta", false);
  assert.equal(bulkOff.ok, true);
  const bulkOffPolicy = resolveEffectiveTerminalPolicy(bulkOff.config);
  assert.equal(bulkOffPolicy.effectiveEnabledCount, 1);
  assert.equal(bulkOffPolicy.features.execution_journal_export, true);

  // Prop Firm submits feature request for own_account_copier on tenant-alpha
  const req = submitTerminalFeatureRequest({
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital",
    target: "own_account_copier",
    requestedBy: "Sarah Chen (Firm Admin)",
    justification: "Funded traders scaling across 3 accounts requested built-in copier.",
  });
  assert.equal(req.status, "pending");

  const alphaRequests = readTerminalFeatureRequests("tenant-alpha");
  assert.ok(alphaRequests.some((r) => r.id === req.id));

  // Platform Super Admin approves -> automatically provisions & enables feature for traders
  const approved = decideTerminalFeatureRequest(
    req.id,
    "approved",
    "Super Admin",
    "Approved under Pro+ addendum.",
  );
  assert.equal(approved?.status, "approved");

  const updatedAlpha = readTenantTerminalConfig("tenant-alpha");
  assert.equal(updatedAlpha.features.own_account_copier.platformProvisioned, true);
  assert.equal(updatedAlpha.features.own_account_copier.firmEnabledForTraders, true);
  assert.equal(
    resolveEffectiveTerminalPolicy(updatedAlpha).features.own_account_copier,
    true,
  );

  // Fleet enumeration returns seeded + custom tenants
  const fleet = getAllTenantTerminalConfigs(["tenant-custom-demo"]);
  assert.ok(fleet.length >= 4);
});
