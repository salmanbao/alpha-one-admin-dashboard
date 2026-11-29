const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  AED: "د.إ",
  JPY: "¥",
  AUD: "A$",
  CAD: "C$",
  CHF: "Fr",
  SGD: "S$",
  BTC: "₿",
};

function currencySymbol(currency = "USD"): string {
  return CURRENCY_SYMBOLS[currency.toUpperCase()] ?? `${currency} `;
}

export function formatCurrencyValue(value: number, currency = "USD"): string {
  const safe = Number.isFinite(value) ? value : 0;
  const code = currency.toUpperCase();
  const abs = Math.abs(safe);
  const sign = safe < 0 ? "-" : "";
  if (code === "BTC") {
    return `${sign}${currencySymbol(code)}${abs.toLocaleString("en-US", {
      minimumFractionDigits: abs < 1 ? 6 : 2,
      maximumFractionDigits: abs < 1 ? 6 : 2,
    })}`;
  }
  if (code === "JPY") {
    return `${sign}${currencySymbol(code)}${abs.toLocaleString("en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })}`;
  }
  return `${sign}${currencySymbol(code)}${abs.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCompactCurrencyValue(value: number, currency = "USD"): string {
  const safe = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? "-" : "";
  const sym = currencySymbol(currency);
  if (abs >= 1_000_000) {
    return `${sign}${sym}${(abs / 1_000_000).toFixed(1)}M`;
  }
  if (abs >= 1_000) {
    return `${sign}${sym}${(abs / 1_000).toFixed(1)}k`;
  }
  return formatCurrencyValue(safe, currency);
}

export function formatSignedCurrencyValue(value: number, currency = "USD"): string {
  const safe = Number.isFinite(value) ? value : 0;
  const formatted = formatCurrencyValue(Math.abs(safe), currency);
  if (safe > 0) return `+${formatted}`;
  if (safe < 0) return `-${formatted}`;
  return formatted;
}

export function formatPercentValue(value: number, decimals = 1): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe.toFixed(decimals)}%`;
}
