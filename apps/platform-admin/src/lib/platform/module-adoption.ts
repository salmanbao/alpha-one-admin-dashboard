/**
 * Pure computation of cross-tenant module adoption rates.
 * Shared between SuperAdminOverviewPage and unit tests.
 */

export interface ModuleAdoptionEntry {
  moduleId: string;
  moduleName: string;
  enabledCount: number;
  totalTenants: number;
  adoptionPercent: number;
  killSwitched: boolean;
}

export interface AdoptionTenantLike {
  id: string;
  enabledModules?: string[];
}

export interface AdoptionCatalogLike {
  manifest: {
    id: string;
    name: string;
  };
}

export interface AdoptionKillSwitchLike {
  moduleId: string;
  disabled: boolean;
}

export function computeModuleAdoption(
  tenants: AdoptionTenantLike[],
  catalog: AdoptionCatalogLike[],
  killSwitches: AdoptionKillSwitchLike[] = [],
  limit = 8,
): ModuleAdoptionEntry[] {
  const totalTenants = tenants.length;
  if (totalTenants === 0 || catalog.length === 0) return [];

  const disabledSet = new Set(
    killSwitches.filter((k) => k.disabled).map((k) => k.moduleId),
  );

  return catalog
    .map((entry) => {
      const moduleId = entry.manifest.id;
      const enabledCount = tenants.filter((t) =>
        Array.isArray(t.enabledModules) ? t.enabledModules.includes(moduleId) : false,
      ).length;
      return {
        moduleId,
        moduleName: entry.manifest.name,
        enabledCount,
        totalTenants,
        adoptionPercent: Math.round((enabledCount / totalTenants) * 100),
        killSwitched: disabledSet.has(moduleId),
      };
    })
    .sort((a, b) => b.adoptionPercent - a.adoptionPercent || a.moduleName.localeCompare(b.moduleName))
    .slice(0, limit);
}
