import test from "node:test";
import assert from "node:assert/strict";
import {
  computeCompetitionPercentile,
  computePrizeCutoffGap,
  filterAndSortCompetitions,
  validateCompetitionAction,
  type CompetitionFilterable,
  type CompetitionStandingRow,
} from "./competition-helpers";

const SAMPLE_ITEMS: CompetitionFilterable[] = [
  {
    id: "nov",
    title: "November FX Precision Cup",
    monthLabel: "Nov 1 – Nov 30, 2026",
    prizePoolUsd: 20_000,
    entrants: 2_140,
    status: "completed",
    joined: true,
    myRank: 18,
    myReturnPct: 11.84,
    rulesSummary: "5% daily DD · FX Majors",
    allowedInstruments: "FX Majors",
  },
  {
    id: "jan",
    title: "New Year Macro Cup",
    monthLabel: "Jan 4 – Jan 31, 2027",
    prizePoolUsd: 35_000,
    entrants: 620,
    status: "upcoming",
    joined: false,
    rulesSummary: "4% daily DD · Zero EA restrictions",
    allowedInstruments: "FX, Indices, Metals",
  },
  {
    id: "gold",
    title: "London-NY Gold & Indices Sprint",
    monthLabel: "Dec 1 – Dec 20, 2026",
    prizePoolUsd: 15_000,
    entrants: 980,
    status: "live",
    joined: false,
    rulesSummary: "4% daily DD · Metals & US30",
    allowedInstruments: "XAUUSD, NAS100, US30",
  },
  {
    id: "dec",
    title: "December Institutional Open",
    monthLabel: "Dec 1 – Dec 31, 2026",
    prizePoolUsd: 25_000,
    entrants: 1_840,
    status: "live",
    joined: true,
    myRank: 34,
    myReturnPct: 7.42,
    rulesSummary: "5% daily DD · $100K demo",
    allowedInstruments: "All FX, Metals, Indices",
  },
];

const SAMPLE_STANDINGS: CompetitionStandingRow[] = [
  { rank: 1, handle: "MacroVanguard", country: "UK", returnPct: 24.8, equityUsd: 124800, maxDrawdownPct: 1.9, winRatePct: 68, profitFactor: 2.6, tradesCount: 28 },
  { rank: 10, handle: "VegaLondon", country: "NL", returnPct: 11.4, equityUsd: 111400, maxDrawdownPct: 3.1, winRatePct: 60, profitFactor: 1.9, tradesCount: 22 },
];

test("computeCompetitionPercentile calculates tier labels and clamps bounds", () => {
  const top34 = computeCompetitionPercentile(34, 1840);
  assert.equal(top34.topPct, 1.8);
  assert.equal(top34.tierLabel, "Top 5% Contender");

  const prizeZone = computeCompetitionPercentile(5, 1840);
  assert.equal(prizeZone.tierLabel, "Prize Cutoff Zone");

  const clamped = computeCompetitionPercentile(0, 0);
  assert.equal(clamped.rank, 1);
  assert.equal(clamped.entrants, 1);
});

test("filterAndSortCompetitions handles status, search, joinedOnly, and sorting", () => {
  const recommended = filterAndSortCompetitions(SAMPLE_ITEMS, {});
  assert.deepEqual(
    recommended.map((i) => i.id),
    ["dec", "gold", "jan", "nov"],
  );

  const searchGold = filterAndSortCompetitions(SAMPLE_ITEMS, { query: "nas100" });
  assert.deepEqual(searchGold.map((i) => i.id), ["gold"]);

  const joinedLive = filterAndSortCompetitions(SAMPLE_ITEMS, {
    status: "live",
    joinedOnly: true,
  });
  assert.deepEqual(joinedLive.map((i) => i.id), ["dec"]);

  const byPrize = filterAndSortCompetitions(SAMPLE_ITEMS, { sortBy: "prize_desc" });
  assert.deepEqual(byPrize.map((i) => i.id), ["jan", "dec", "nov", "gold"]);
});

test("computePrizeCutoffGap measures distance outside and cushion inside prize zone", () => {
  const outside = computePrizeCutoffGap(34, 7.42, SAMPLE_STANDINGS, 10);
  assert.equal(outside.inPrizeZone, false);
  assert.equal(outside.gapPct, 3.98);
  assert.equal(outside.rankGap, 24);

  const inside = computePrizeCutoffGap(4, 15.2, SAMPLE_STANDINGS, 10);
  assert.equal(inside.inPrizeZone, true);
  assert.equal(inside.gapPct, 3.8);
  assert.equal(inside.rankGap, 0);
});

test("validateCompetitionAction blocks invalid joins and completed withdrawals", () => {
  assert.equal(validateCompetitionAction({ status: "live", joined: false }, "join").ok, true);
  assert.equal(validateCompetitionAction({ status: "completed", joined: false }, "join").ok, false);
  assert.equal(validateCompetitionAction({ status: "live", joined: true }, "join").ok, false);

  assert.equal(validateCompetitionAction({ status: "live", joined: true }, "withdraw").ok, true);
  assert.equal(validateCompetitionAction({ status: "completed", joined: true }, "withdraw").ok, false);
  assert.equal(validateCompetitionAction({ status: "upcoming", joined: false }, "withdraw").ok, false);
});
