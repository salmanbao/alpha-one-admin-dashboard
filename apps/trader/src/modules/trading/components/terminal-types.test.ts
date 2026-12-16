import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDepthOfMarket,
  computeBollinger,
  computeEma,
  computeHeikinAshi,
  computeRsi,
  generateHistoricalBars,
  splitDealerQuote,
} from "./terminal-types";

test("splitDealerQuote formats 5-dec FX, 3-dec JPY, and 2-dec Gold quotes into dealer segments", () => {
  assert.deepEqual(splitDealerQuote(1.08412, "EURUSD"), {
    prefix: "1.08",
    big: "41",
    tail: "2",
  });
  assert.deepEqual(splitDealerQuote(153.482, "USDJPY"), {
    prefix: "153.",
    big: "48",
    tail: "2",
  });
  assert.deepEqual(splitDealerQuote(2648.4, "XAUUSD"), {
    prefix: "2648.",
    big: "40",
    tail: "",
  });
});

test("generateHistoricalBars produces valid OHLCV bars anchored near live price", () => {
  const bars = generateHistoricalBars("XAUUSD", "15m", 2650.0, 60);
  assert.equal(bars.length, 60);
  for (const b of bars) {
    assert.ok(b.h >= Math.max(b.o, b.c), "high must be >= open & close");
    assert.ok(b.l <= Math.min(b.o, b.c), "low must be <= open & close");
    assert.ok(b.v > 0, "volume must be positive");
  }
  assert.equal(bars[bars.length - 1].c, 2650.0);
});

test("technical indicators (EMA, Bollinger, RSI, Heikin-Ashi) compute bounded series", () => {
  const bars = generateHistoricalBars("EURUSD", "1H", 1.085, 50);
  const closes = bars.map((b) => b.c);
  const ema = computeEma(closes, 20);
  const bb = computeBollinger(closes, 20, 2);
  const rsi = computeRsi(closes, 14);
  const ha = computeHeikinAshi(bars);

  assert.equal(ema.length, 50);
  assert.equal(bb.upper.length, 50);
  assert.equal(rsi.length, 50);
  assert.equal(ha.length, 50);
  for (let i = 0; i < 50; i += 1) {
    assert.ok(bb.upper[i] >= bb.mid[i] && bb.mid[i] >= bb.lower[i]);
    assert.ok(rsi[i] >= 0 && rsi[i] <= 100);
  }
});

test("buildDepthOfMarket builds sorted Ask and Bid ladders around spread", () => {
  const dom = buildDepthOfMarket("EURUSD", 1.08412, 1.08419, 6);
  assert.equal(dom.asks.length, 6);
  assert.equal(dom.bids.length, 6);
  // Asks sorted descending so lowest ask is right above spread
  assert.ok(dom.asks[0].price > dom.asks[5].price);
  assert.equal(dom.asks[5].price, 1.08419);
  // Bids sorted descending so highest bid is right below spread
  assert.equal(dom.bids[0].price, 1.08412);
  assert.ok(dom.bids[0].price > dom.bids[5].price);
});
