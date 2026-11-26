import {
  pooledFieldShares,
  summarizePersona,
  summarizeScenario,
  type PersonaSummary,
  type ScenarioSummary,
} from './metrics';
import { HUMAN_PERSONAS, type PersonaId } from './personas';
import type { LabResults } from './plan';
import type { Summaries } from './targets';

export interface Analysis {
  readonly summaries: Summaries;
  /** The undisturbed competent races the scenarios were paired with. */
  readonly baseline: PersonaSummary | null;
  /** Rider ids in roster order, for table headers. */
  readonly ids: readonly string[];
}

/** Boils the raw records down to the summaries the targets and tables read. */
export function analyse(results: LabResults): Analysis {
  const personas: Summaries['personas'] = {};
  for (const [id, records] of Object.entries(results.personas)) {
    if (records && records.length > 0) personas[id as PersonaId] = summarizePersona(records);
  }
  const scenarios: Record<string, ScenarioSummary> = {};
  for (const [id, records] of Object.entries(results.scenarios)) {
    if (records.length > 0) scenarios[id] = summarizeScenario(results.baseline, records);
  }
  // What crossing the line unseen is worth: the sly line-crosser against the same bot that never crosses.
  const sly = results.personas['sly-line-crosser'];
  const legal = results.personas['legal-rider'];
  if (sly && legal && sly.length > 0 && legal.length > 0) {
    scenarios['sly-gain'] = summarizeScenario(legal, sly);
  }
  const humans = HUMAN_PERSONAS.map((id) => results.personas[id]);
  const pooled = humans.every((r) => r && r.length > 0)
    ? pooledFieldShares(humans as RaceRecordList[])
    : null;
  const ids =
    results.baseline[0]?.ids ?? Object.values(results.personas)[0]?.[0]?.ids ?? ([] as string[]);
  return {
    summaries: { personas, scenarios, pooledField: pooled },
    baseline: results.baseline.length > 0 ? summarizePersona(results.baseline) : null,
    ids,
  };
}

type RaceRecordList = Parameters<typeof pooledFieldShares>[0][number];
