import type { Result } from '../../game/race';
import { PODIUM_COPY as WORDS } from '../copy';
import { ordinal } from '../format';

/** What it costs to turn up. Every figure here is the joke, so the receipt is computed from it. */
const AMOUNTS = [9400, 2100, 86, 62, 14] as const;
export const EXPENSES: readonly { label: string; amount: number }[] = WORDS.expenses.map(
  (label, i) => ({ label, amount: AMOUNTS[i] ?? 0 }),
);

export type PrizeKind = 'check' | 'socks' | 'walnuts' | 'sock' | 'nothing';

export interface Prize {
  readonly kind: PrizeKind;
  /** Dollars handed over; the only kind of prize that reduces the loss. */
  readonly cash: number;
  /** "1ST PLACE WINS…", or the whole straight-faced line for last. */
  readonly caption: string;
  /** What is held up for the cameras. Empty when nothing is handed over. */
  readonly name: string;
  /** How the prize reads on the receipt. */
  readonly ledger: string;
}

function prize(place: number, kind: PrizeKind, name: string, ledger: string, cash = 0): Prize {
  return {
    kind,
    cash,
    caption: `${WORDS.placeLine(ordinal(place))} ${WORDS.winsLine}`,
    name,
    ledger,
  };
}

/** Nothing is handed over, and it is written straight. */
const LAST_PLACE: Prize = {
  kind: 'nothing',
  cash: 0,
  caption: WORDS.prizes.last.caption,
  name: '',
  ledger: WORDS.prizes.last.ledger,
};

const PRIZES: readonly Prize[] = [
  prize(1, 'check', WORDS.prizes.check.name, WORDS.prizes.check.ledger, 20),
  prize(2, 'socks', WORDS.prizes.socks.name, WORDS.prizes.socks.ledger),
  prize(3, 'walnuts', WORDS.prizes.walnuts.name, WORDS.prizes.walnuts.ledger),
  prize(4, 'sock', WORDS.prizes.sock.name, WORDS.prizes.sock.ledger),
  prize(5, 'sock', WORDS.prizes.sock.name, WORDS.prizes.sock.ledger),
  LAST_PLACE,
];

/** The prize for a finishing place; beyond the table, the last rule applies. */
export function prizeFor(place: number): Prize {
  const i = Math.min(Math.max(Math.trunc(place), 1), PRIZES.length) - 1;
  return PRIZES[i] ?? LAST_PLACE;
}

/** 9400 → "$9,400". */
export function formatMoney(dollars: number): string {
  return `$${Math.abs(dollars).toLocaleString('en-US')}`;
}

/** −11662 → "−$11,662" (a real minus sign), 20 → "+$20". */
export function formatSigned(dollars: number): string {
  if (dollars === 0) return formatMoney(0);
  return `${dollars < 0 ? '−' : '+'}${formatMoney(dollars)}`;
}

export interface LedgerLine {
  readonly label: string;
  readonly value: string;
}

export interface Ledger {
  readonly lines: readonly LedgerLine[];
  readonly net: number;
  readonly netText: string;
}

/** The till receipt for a finishing place: expenses, then the prize, then where that leaves you. */
export function ledgerFor(place: number): Ledger {
  const won = prizeFor(place);
  const spent = EXPENSES.reduce((sum, e) => sum + e.amount, 0);
  const net = won.cash - spent;
  return {
    lines: [
      ...EXPENSES.map((e) => ({ label: e.label, value: formatMoney(e.amount) })),
      { label: WORDS.prizeLine, value: won.ledger },
    ],
    net,
    netText: formatSigned(net),
  };
}

export interface PodiumSlot {
  readonly place: 1 | 2 | 3;
  readonly rider: Result | null;
}

/** Left to right: 2nd, 1st, 3rd. Only riders who finished stand on a box; the rest stay empty. */
export function podiumSlots(results: readonly Result[]): readonly PodiumSlot[] {
  const finishers = results
    .filter((r) => r.status === 'finished')
    .sort((a, b) => a.place - b.place);
  const at = (place: 1 | 2 | 3): PodiumSlot => ({ place, rider: finishers[place - 1] ?? null });
  return [at(2), at(1), at(3)];
}
