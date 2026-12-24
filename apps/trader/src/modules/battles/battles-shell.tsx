"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Award,
  CandlestickChart,
  Layers,
  Lock,
  PlusCircle,
  Swords,
  Trophy,
  Wallet,
} from "lucide-react";
import {
  TRADER_ARENA_TENANT_ID,
  useTraderBattlesSuite,
} from "@/lib/battle-arena-hook";
import { PageHeader, formatUsd } from "@/components/trader/shared";
import { Card, CardContent } from "@/components/ui/card";
import { BattlesLobbyView } from "./battles-lobby-view";
import { TradingArenaView } from "./trading-arena-view";
import { BattleTerminalView } from "./battle-terminal-view";
import { MyBattlesAccountsView } from "./my-battles-accounts-view";
import { SeasonLeadersView } from "./season-leaders-view";
import { HostBattleView } from "./host-battle-view";
import { BattleWalletReferralsView } from "./battle-wallet-referrals-view";

export type BattlesViewId =
  | "lobby"
  | "arena"
  | "terminal"
  | "my_battles"
  | "leaders"
  | "host"
  | "wallet";

export function BattlesShell({
  initialView = "lobby",
  initialAccountCode,
}: {
  initialView?: BattlesViewId;
  initialAccountCode?: string;
}) {
  const router = useRouter();
  const { state, tenantConfig, policy } = useTraderBattlesSuite(TRADER_ARENA_TENANT_ID);

  const tenantTournaments = useMemo(
    () => state.tournaments.filter((t) => t.tenantId === TRADER_ARENA_TENANT_ID),
    [state.tournaments],
  );
  const tenantArenaRooms = useMemo(
    () => state.arenaRooms.filter((r) => r.tenantId === TRADER_ARENA_TENANT_ID),
    [state.arenaRooms],
  );
  const tenantAccounts = useMemo(
    () => state.demoAccounts.filter((a) => a.tenantId === TRADER_ARENA_TENANT_ID),
    [state.demoAccounts],
  );

  const navTabs = useMemo(() => {
    const tabs: Array<{
      id: BattlesViewId;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      enabled: boolean;
    }> = [
      {
        id: "lobby",
        label: "Battles Lobby",
        icon: Trophy,
        enabled: policy.subModules.scheduled_tournaments,
      },
      {
        id: "arena",
        label: "Trading Arena",
        icon: Swords,
        enabled: policy.subModules.pvp_arena_duels || policy.subModules.squad_battles,
      },
      {
        id: "terminal",
        label: "Battle Terminal",
        icon: CandlestickChart,
        enabled: policy.subModules.battle_web_terminal,
      },
      {
        id: "my_battles",
        label: `My Battles (${tenantAccounts.length})`,
        icon: Layers,
        enabled:
          policy.subModules.scheduled_tournaments ||
          policy.subModules.pvp_arena_duels ||
          policy.subModules.battle_web_terminal,
      },
      {
        id: "leaders",
        label: "Season Leaders",
        icon: Award,
        enabled: policy.subModules.elo_season_leagues,
      },
      {
        id: "host",
        label: "Host a Battle",
        icon: PlusCircle,
        enabled: policy.subModules.community_host_battles,
      },
      {
        id: "wallet",
        label: "Wallet & Referrals",
        icon: Wallet,
        enabled: policy.subModules.battle_wallet_referrals,
      },
    ];
    return tabs.filter((t) => t.enabled);
  }, [policy.subModules, tenantAccounts.length]);

  const [activeView, setActiveView] = useState<BattlesViewId>(() => {
    if (navTabs.some((t) => t.id === initialView)) return initialView;
    return navTabs[0]?.id ?? "lobby";
  });

  const [selectedAccountCode, setSelectedAccountCode] = useState<string>(
    () => initialAccountCode ?? tenantAccounts[0]?.accountCode ?? "",
  );

  const activeAccount = useMemo(
    () =>
      tenantAccounts.find((a) => a.accountCode === selectedAccountCode) ??
      tenantAccounts[0],
    [tenantAccounts, selectedAccountCode],
  );

  const resolvedView = navTabs.some((t) => t.id === activeView)
    ? activeView
    : (navTabs[0]?.id ?? "lobby");

  const handleOpenTerminal = (accountCode: string) => {
    setSelectedAccountCode(accountCode);
    if (policy.subModules.battle_web_terminal) {
      setActiveView("terminal");
      router.push(`/terminal/${accountCode}`);
    }
  };

  if (!policy.moduleEnabled) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Bynix Battles"
          description="Synchronized simulated trading tournaments, PvP Arena duels, and seasonal leagues."
        />
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <Lock className="h-9 w-9 text-muted-foreground" />
            <h2 className="text-base font-semibold text-foreground">
              Bynix Battles Is Currently Unavailable
            </h2>
            <p className="max-w-md text-sm text-muted-foreground">
              {policy.disabledReason}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bynix Battles"
        description={tenantConfig.headline}
        actions={
          <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-mono tabular-nums">
            {policy.subModules.elo_season_leagues && (
              <div>
                <span className="font-sans text-muted-foreground">ELO </span>
                <strong className="text-primary">{state.traderProfile.eloRating}</strong>
                <span className="mx-2 text-border">|</span>
                <span className="font-sans text-muted-foreground">Season </span>
                <strong className="text-foreground">
                  {state.traderProfile.seasonPoints.toLocaleString()} pts
                </strong>
              </div>
            )}
            {policy.subModules.battle_wallet_referrals && (
              <button
                type="button"
                onClick={() => setActiveView("wallet")}
                className="flex items-center gap-1.5 font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
              >
                <Wallet className="h-3.5 w-3.5" />
                {formatUsd(state.wallet.availableUsd)}
              </button>
            )}
          </div>
        }
      />

      {/* Dynamic Sub-Module Navigation Bar */}
      <nav
        aria-label="Bynix Battles views"
        className="flex flex-wrap items-center gap-1.5 border-b border-border pb-3"
      >
        {navTabs.map((tab) => {
          const Icon = tab.icon;
          const active = resolvedView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveView(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                active
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* Active View Content */}
      {resolvedView === "lobby" && (
        <BattlesLobbyView
          tournaments={tenantTournaments}
          demoAccounts={tenantAccounts}
          policy={policy}
          walletAvailableUsd={state.wallet.availableUsd}
          onOpenTerminal={handleOpenTerminal}
          onOpenHost={
            policy.subModules.community_host_battles
              ? () => setActiveView("host")
              : undefined
          }
        />
      )}

      {resolvedView === "arena" && (
        <TradingArenaView
          tenantId={TRADER_ARENA_TENANT_ID}
          arenaRooms={tenantArenaRooms}
          traderProfile={state.traderProfile}
          policy={policy}
          onOpenTerminal={handleOpenTerminal}
        />
      )}

      {resolvedView === "terminal" && (
        <BattleTerminalView
          account={activeAccount}
          allAccounts={tenantAccounts}
          tournaments={tenantTournaments}
          quotes={state.quotes}
          policy={policy}
          onSelectAccount={(code) => {
            setSelectedAccountCode(code);
          }}
        />
      )}

      {resolvedView === "my_battles" && (
        <MyBattlesAccountsView
          demoAccounts={tenantAccounts}
          policy={policy}
          onOpenTerminal={handleOpenTerminal}
        />
      )}

      {resolvedView === "leaders" && (
        <SeasonLeadersView
          seasonLeaderboard={state.seasonLeaderboard}
          tournaments={tenantTournaments}
          traderProfile={state.traderProfile}
          policy={policy}
        />
      )}

      {resolvedView === "host" && (
        <HostBattleView
          tenantId={TRADER_ARENA_TENANT_ID}
          tournaments={tenantTournaments}
          traderProfile={state.traderProfile}
          tenantConfig={tenantConfig}
          policy={policy}
        />
      )}

      {resolvedView === "wallet" && (
        <BattleWalletReferralsView
          tenantId={TRADER_ARENA_TENANT_ID}
          wallet={state.wallet}
          referrals={state.referrals}
          tenantConfig={tenantConfig}
          policy={policy}
        />
      )}
    </div>
  );
}
