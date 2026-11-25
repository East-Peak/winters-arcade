/** 83.42 → "1:23.4". Race clocks read in tenths. */
export function formatTime(seconds: number): string {
  const tenths = Math.max(0, Math.round(seconds * 10));
  const minutes = Math.floor(tenths / 600);
  const rest = tenths - minutes * 600;
  return `${minutes}:${String(Math.floor(rest / 10)).padStart(2, '0')}.${rest % 10}`;
}

/** 1 → "1ST", 2 → "2ND", 11 → "11TH". */
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}TH`;
  return `${n}${['TH', 'ST', 'ND', 'RD'][n % 10] ?? 'TH'}`;
}

/** Gap to the winner for the results table: "+2.3". */
export function formatGap(seconds: number): string {
  return `+${(Math.max(0, Math.round(seconds * 10)) / 10).toFixed(1)}`;
}
