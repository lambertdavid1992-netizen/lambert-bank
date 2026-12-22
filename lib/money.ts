// Wallet and pending maximum; the database enforces the same figure.
export const MAX_BALANCE_CENTS = Number.MAX_SAFE_INTEGER;

export function formatDollars(dollars: number, decimals = 2): string {
  return `$${Math.abs(dollars).toLocaleString("en-AU", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

// Exact at any size: whole cents plus a tenth-of-a-cent digit, e.g. "$90,000,000,000,000.193".
export function formatCentsWithTenths(wholeCents: number, tenths: number): string {
  const cents = BigInt(Math.max(0, Math.round(wholeCents)));
  const dollars = (cents / BigInt(100)).toLocaleString("en-AU");
  const rest = (cents % BigInt(100)).toString().padStart(2, "0");
  return `$${dollars}.${rest}${Math.max(0, Math.min(9, Math.floor(tenths)))}`;
}

export function formatMoney(cents: number): string {
  return formatDollars(cents / 100);
}

export function formatRetail(cents: number): string {
  const dollars = cents / 100;
  return formatDollars(dollars, Number.isInteger(dollars) ? 0 : 2);
}
