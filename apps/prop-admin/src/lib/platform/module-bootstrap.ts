/**
 * PFaaS Platform — Module Bootstrap
 *
 * Registers all platform modules into the module registry at app boot.
 * Spec section 45. The order doesn't matter; dependency resolution is
 * handled by the registry.
 */

import { moduleRegistry } from "./module-registry";
import { SHOW_STITCH } from "./feature-flags";
import { tradingModule } from "@/modules/trading/manifest";
import { challengesModule } from "@/modules/challenges/manifest";
import { riskModule } from "@/modules/risk/manifest";
import { payoutsModule } from "@/modules/payouts/manifest";
import { pendingsModule } from "@/modules/pendings/manifest";
import { analyticsModule } from "@/modules/analytics/manifest";
import { affiliatesModule } from "@/modules/affiliates/manifest";
import { accountingModule } from "@/modules/accounting/manifest";
import { marketingModule } from "@/modules/marketing/manifest";
import { crmModule } from "@/modules/crm/manifest";
import { kycModule } from "@/modules/kyc/manifest";
import { supportModule } from "@/modules/support/manifest";
import { aiModule } from "@/modules/ai/manifest";
import { selfServiceModule } from "@/modules/self-service/manifest";
import { auditModule } from "@/modules/audit/audit-module";
import { settingsModule } from "@/modules/settings/settings-module";
import { economicsModule } from "@/modules/economics/manifest";
import { battleArenaModule } from "@/modules/battle-arena/manifest";
import { aiCopilotModule } from "@/modules/ai-copilot/manifest";
import { teamRolesModule } from "@/modules/team-roles/manifest";
import { stitchModule } from "@/modules/stitch/manifest";

let bootstrapped = false;
export function bootstrapModules() {
  if (bootstrapped) return;
  bootstrapped = true;
  moduleRegistry.register(settingsModule);
  // core business modules
  moduleRegistry.register(tradingModule);
  moduleRegistry.register(challengesModule);
  moduleRegistry.register(riskModule);
  moduleRegistry.register(payoutsModule);
  moduleRegistry.register(pendingsModule);  // Add pendings module
  // optional / growth modules
  moduleRegistry.register(analyticsModule);
  moduleRegistry.register(affiliatesModule);
  moduleRegistry.register(accountingModule);
  moduleRegistry.register(marketingModule);
  moduleRegistry.register(crmModule);
  moduleRegistry.register(kycModule);
  moduleRegistry.register(supportModule);
  moduleRegistry.register(aiModule);
  // R9 W3 UC-O6 — economics cockpit module (cohort economics + firm exposure).
  moduleRegistry.register(economicsModule);
  moduleRegistry.register(battleArenaModule);
  moduleRegistry.register(aiCopilotModule);
  moduleRegistry.register(teamRolesModule);
  // trader-facing self-service views grouped into one nav section
  // (navigation only — routes stay with their origin modules).
  moduleRegistry.register(selfServiceModule);
  // compliance modules — audit depends on settings, register after it.
  moduleRegistry.register(auditModule);
  // optional stitch screens module — reference renders, gated off by
  // default; enable with NEXT_PUBLIC_SHOW_STITCH=1 (demo builds).
  if (SHOW_STITCH) moduleRegistry.register(stitchModule);
}
