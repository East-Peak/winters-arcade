export interface SizeRow {
  file: string;
  gz: number;
  raw?: number;
}
export const LIMIT: number;
export function measureDist(root?: string): { rows: SizeRow[]; total: number };
export function initialLoadFiles(root?: string): string[];
export function printTable(rows: SizeRow[], total: number, label?: string): void;
export function requestedDistSize(
  rows: SizeRow[],
  urls: string[],
  base: string,
): { total: number; files: string[] };
export function serverResponseSize(
  response: { url(): string; status(): number; body(): Promise<Buffer> },
  base: string,
): Promise<SizeRow | null>;
