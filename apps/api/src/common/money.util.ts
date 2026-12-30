export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function toNumber(value: unknown): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Number(value);
  if (typeof value === 'object' && 'toNumber' in (value as object)) {
    return (value as { toNumber: () => number }).toNumber();
  }
  return Number(value);
}

export function formatLkr(value: number): string {
  return `LKR ${new Intl.NumberFormat('en-LK', { maximumFractionDigits: 0 }).format(Math.round(value))}`;
}
