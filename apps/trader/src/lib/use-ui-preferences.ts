"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  DEFAULT_UI_PREFERENCES,
  applyDocumentLocaleAttributes,
  getAccountPayoutLock,
  getAccountPayoutLocksVersion,
  getLocaleDirection,
  getUiPreferencesVersion,
  readUiPreferences,
  subscribeAccountPayoutLocks,
  subscribeUiPreferences,
  translateTraderCopy,
  translateUi,
  updateUiPreferences,
  type AccountPayoutLockRecord,
  type UiPreferencesState,
} from "@pfaas/platform-core";

export function useUiPreferences(): {
  prefs: UiPreferencesState;
  dir: "ltr" | "rtl";
  t: (key: string, fallback?: string) => string;
  translateCopy: (text: string) => string;
  update: (patch: Partial<UiPreferencesState>) => UiPreferencesState;
} {
  const version = useSyncExternalStore(
    subscribeUiPreferences,
    getUiPreferencesVersion,
    () => -1,
  );
  const prefs = version === -1 ? DEFAULT_UI_PREFERENCES : readUiPreferences();
  const dir = getLocaleDirection(prefs.locale);

  useEffect(() => {
    if (version !== -1) {
      applyDocumentLocaleAttributes(prefs.locale);
    }
  }, [prefs.locale, version]);

  return {
    prefs,
    dir,
    t: (key: string, fallback?: string) => translateUi(key, prefs.locale, fallback),
    translateCopy: (text: string) => translateTraderCopy(text, prefs.locale),
    update: updateUiPreferences,
  };
}

export function useAccountPayoutLock(accountId: string): AccountPayoutLockRecord | null {
  const version = useSyncExternalStore(
    subscribeAccountPayoutLocks,
    getAccountPayoutLocksVersion,
    () => -1,
  );
  if (version === -1) return null;
  return getAccountPayoutLock(accountId);
}
