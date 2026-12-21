"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const TOOLTIP_STYLE = {
  backgroundColor: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: "8px",
  fontSize: "12px",
  color: "var(--popover-foreground)",
};

export interface EquitySeriesPoint {
  day: string;
  equity: number;
  balance: number;
}

/**
 * Interactive Recharts Equity vs Balance trajectory chart with optional guardrail floors & profit target.
 */
export function TraderEquityCurveChart({
  data,
  maxFloor,
  profitTargetEquity,
  height = 240,
}: {
  data: EquitySeriesPoint[];
  maxFloor?: number;
  profitTargetEquity?: number;
  height?: number;
}) {
  if (!data || data.length === 0) return null;

  return (
    <div className="w-full" style={{ height }} data-testid="recharts-equity-curve">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 12, left: 6, bottom: 2 }}>
          <defs>
            <linearGradient id="traderEquityFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#16a34a" stopOpacity={0.28} />
              <stop offset="95%" stopColor="#16a34a" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.12} />
          <XAxis dataKey="day" tick={{ fontSize: 11 }} stroke="currentColor" strokeOpacity={0.55} />
          <YAxis
            domain={["auto", "auto"]}
            tick={{ fontSize: 11 }}
            stroke="currentColor"
            strokeOpacity={0.55}
            tickFormatter={(v: number) => `$${(v / 1000).toFixed(1)}k`}
            width={58}
          />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            formatter={(value, name) => [
              `$${Number(value ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
              String(name ?? ""),
            ]}
          />
          <Legend wrapperStyle={{ fontSize: "11px" }} />
          {typeof maxFloor === "number" ? (
            <ReferenceLine
              y={maxFloor}
              stroke="#dc2626"
              strokeDasharray="5 4"
              label={{ value: "Max Floor", position: "insideBottomRight", fill: "#dc2626", fontSize: 10 }}
            />
          ) : null}
          {typeof profitTargetEquity === "number" ? (
            <ReferenceLine
              y={profitTargetEquity}
              stroke="#059669"
              strokeDasharray="4 4"
              label={{ value: "Target", position: "insideTopRight", fill: "#059669", fontSize: 10 }}
            />
          ) : null}
          <Area
            type="monotone"
            dataKey="equity"
            name="Equity"
            stroke="#16a34a"
            strokeWidth={2.2}
            fill="url(#traderEquityFill)"
          />
          <Line
            type="monotone"
            dataKey="balance"
            name="Balance"
            stroke="#0284c7"
            strokeWidth={1.8}
            strokeDasharray="4 3"
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Interactive Recharts Risk & Correlated Exposure BarChart (used in Risk Dashboard & Options Greeks).
 */
export function TraderSignedBarChart({
  data,
  xKey,
  yKey,
  unit = "",
  height = 220,
  testId = "recharts-signed-bar",
}: {
  data: Array<Record<string, string | number>>;
  xKey: string;
  yKey: string;
  unit?: string;
  height?: number;
  testId?: string;
}) {
  if (!data || data.length === 0) return null;

  return (
    <div className="w-full" style={{ height }} data-testid={testId}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: 4, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.12} />
          <XAxis dataKey={xKey} tick={{ fontSize: 11 }} stroke="currentColor" strokeOpacity={0.55} />
          <YAxis tick={{ fontSize: 11 }} stroke="currentColor" strokeOpacity={0.55} width={48} />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            formatter={(value) => [`${Number(value ?? 0).toFixed(2)}${unit}`, yKey]}
          />
          <ReferenceLine y={0} stroke="currentColor" strokeOpacity={0.35} />
          <Bar dataKey={yKey} radius={[4, 4, 0, 0]}>
            {data.map((row, idx) => {
              const v = Number(row[yKey] ?? 0);
              return <Cell key={idx} fill={v >= 0 ? "#16a34a" : "#dc2626"} />;
            })}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Interactive Recharts Trade Replay Execution Trajectory ComposedChart (Entry, Exit, SL, TP levels).
 */
export function TraderReplayExecutionChart({
  bars,
  entryPrice,
  exitPrice,
  stopLoss,
  takeProfit,
  decimals = 4,
  height = 240,
}: {
  bars: Array<{ bar: number; label: string; o: number; h: number; l: number; c: number }>;
  entryPrice: number;
  exitPrice: number;
  stopLoss?: number;
  takeProfit?: number;
  decimals?: number;
  height?: number;
}) {
  if (!bars || bars.length === 0) return null;

  return (
    <div className="w-full" style={{ height }} data-testid="recharts-trade-replay">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={bars} margin={{ top: 10, right: 16, left: 6, bottom: 2 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.12} />
          <XAxis dataKey="bar" tick={{ fontSize: 11 }} stroke="currentColor" strokeOpacity={0.55} />
          <YAxis
            domain={["auto", "auto"]}
            tick={{ fontSize: 10 }}
            stroke="currentColor"
            strokeOpacity={0.55}
            tickFormatter={(v: number) => Number(v).toFixed(Math.min(4, decimals))}
            width={64}
          />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            formatter={(value, name) => [Number(value ?? 0).toFixed(decimals), String(name ?? "")]}
            labelFormatter={(bar) => `Bar #${bar}`}
          />
          <Legend wrapperStyle={{ fontSize: "11px" }} />
          <ReferenceLine y={entryPrice} stroke="#0284c7" strokeDasharray="3 3" label={{ value: "ENTRY", fill: "#0284c7", fontSize: 10 }} />
          <ReferenceLine y={exitPrice} stroke="#16a34a" strokeDasharray="2 2" label={{ value: "EXIT", fill: "#16a34a", fontSize: 10 }} />
          {stopLoss && stopLoss > 0 ? (
            <ReferenceLine y={stopLoss} stroke="#dc2626" strokeDasharray="5 4" label={{ value: "SL", fill: "#dc2626", fontSize: 10 }} />
          ) : null}
          {takeProfit && takeProfit > 0 ? (
            <ReferenceLine y={takeProfit} stroke="#10b981" strokeDasharray="5 4" label={{ value: "TP", fill: "#10b981", fontSize: 10 }} />
          ) : null}
          <Area type="monotone" dataKey="h" name="High" stroke="#94a3b8" fill="#94a3b8" fillOpacity={0.12} strokeWidth={1} />
          <Line type="monotone" dataKey="c" name="Close Price" stroke="#16a34a" strokeWidth={2.2} dot={{ r: 3 }} />
          <Line type="monotone" dataKey="l" name="Low" stroke="#f59e0b" strokeWidth={1} strokeDasharray="3 3" dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Interactive Recharts Drawdown Stress & Buffer Curve (Risk Dashboard).
 */
export function TraderDrawdownBufferChart({
  data,
  dailyFloor,
  maxFloor,
  height = 220,
}: {
  data: Array<{ step: string; equity: number; dailyFloor: number; maxFloor: number }>;
  dailyFloor: number;
  maxFloor: number;
  height?: number;
}) {
  if (!data || data.length === 0) return null;

  return (
    <div className="w-full" style={{ height }} data-testid="recharts-drawdown-buffer">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 14, left: 8, bottom: 2 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.12} />
          <XAxis dataKey="step" tick={{ fontSize: 11 }} stroke="currentColor" strokeOpacity={0.55} />
          <YAxis
            domain={["auto", "auto"]}
            tick={{ fontSize: 11 }}
            stroke="currentColor"
            strokeOpacity={0.55}
            tickFormatter={(v: number) => `$${(v / 1000).toFixed(1)}k`}
            width={58}
          />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            formatter={(value, name) => [
              `$${Number(value ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
              String(name ?? ""),
            ]}
          />
          <Legend wrapperStyle={{ fontSize: "11px" }} />
          <ReferenceLine y={dailyFloor} stroke="#f59e0b" strokeDasharray="4 4" />
          <ReferenceLine y={maxFloor} stroke="#dc2626" strokeDasharray="5 4" />
          <Line type="monotone" dataKey="equity" name="Projected Equity" stroke="#0284c7" strokeWidth={2.4} dot={{ r: 3 }} />
          <Line type="monotone" dataKey="dailyFloor" name="Daily Floor" stroke="#f59e0b" strokeWidth={1.4} strokeDasharray="4 4" dot={false} />
          <Line type="monotone" dataKey="maxFloor" name="Max DD Floor" stroke="#dc2626" strokeWidth={1.4} strokeDasharray="5 4" dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
