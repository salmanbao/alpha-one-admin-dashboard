"use client";

import { clearLifecycleLog } from "@pfaas/lifecycle";
import {
  clearCrossAppEvents,
  resetAllCrossAppSharedStores,
  resetGlobalIncidentBanners,
} from "@pfaas/platform-core";
import { resetConsoleStore } from "./console-store";

/**
 * 1-Click Reset Mock Data for the Platform Admin demo console.
 *
 * Clears every `pfaas:*` / `pfaas.*` / `pfaas_*` key from localStorage,
 * resets all cross-app shared stores, restores the in-memory console store,
 * clears the shared lifecycle log, and reloads the page so every store
 * rehydrates cleanly from seeded fixtures.
 */
export function resetPlatformMockData(): void {
  if (typeof window !== "undefined") {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (
          key &&
          (key.startsWith("pfaas:") || key.startsWith("pfaas.") || key.startsWith("pfaas_"))
        ) {
          toRemove.push(key);
        }
      }
      for (const key of toRemove) {
        window.localStorage.removeItem(key);
      }
    } catch {
      /* ignore storage errors in restricted environments */
    }
  }
  resetConsoleStore();
  clearLifecycleLog();
  resetGlobalIncidentBanners();
  clearCrossAppEvents();
  resetAllCrossAppSharedStores();
  if (typeof window !== "undefined") {
    window.location.reload();
  }
}
