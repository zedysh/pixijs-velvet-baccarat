/**
 * Money is a whole number of cents everywhere: in the engine, on the wire and in the store.
 * Floats cannot hold 0.10 exactly, so a float balance drifts after enough bets; an integer cannot.
 * Amounts only become decimals at the very edge, when they are formatted for the screen.
 */
export type Cents = number;

const display = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 125050 → "1,250.50". The demo has no currency, so there is no symbol. */
export const formatCents = (cents: Cents): string => display.format(cents / 100);

/**
 * Compact label for a chip or a stack: 50 → "½", 500 → "5", 250000 → "2.5K".
 * Sub-unit amounts other than a half show one decimal ("1.5").
 */
export function formatChip(cents: Cents): string {
  if (cents === 50) return '½';
  const units = cents / 100;
  if (units >= 1000) return `${Math.round(units / 100) / 10}K`;
  return Number.isInteger(units) ? String(units) : units.toFixed(1);
}

/** True for a value that is safe to treat as money: a whole, non-negative, exactly representable number. */
export const isCents = (value: unknown): value is Cents => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
