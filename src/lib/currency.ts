const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const inrDecimalFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formats an amount in Indian Rupees (INR) using the en-IN locale
 * (e.g. ₹290, ₹1,299, ₹12,500, or ₹299.50 when fractional paise exist).
 */
export function formatINR(amount: number | null | undefined): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return '₹0';
  const rounded = Math.round(num * 100) / 100;
  if (Math.abs(rounded - Math.round(rounded)) < 0.005) {
    return inrWholeFormatter.format(Math.round(rounded));
  }
  return inrDecimalFormatter.format(rounded);
}

export const DEMO_CURRENCY_NOTICE =
  'Demo Prices (INR ₹) — Simulated local demonstration cinema pricing. No real payment or currency API is used.';
