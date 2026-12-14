/** Local best-run record. Storage is optional: every access is guarded for file:// / private mode. */

export interface BestRecord {
  score: number;
  grade: string;
  value: number;
  items: number;
  timeUsed: number;
  alarmPeak: number;
}

const KEY = 'museum-heist-best-v1';

function isRecord(v: unknown): v is BestRecord {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.score === 'number' &&
    typeof o.grade === 'string' &&
    typeof o.value === 'number' &&
    typeof o.items === 'number' &&
    typeof o.timeUsed === 'number' &&
    typeof o.alarmPeak === 'number'
  );
}

export function loadBestRecord(): BestRecord | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveBestRecord(run: BestRecord): { isNew: boolean; best: BestRecord } {
  const prev = loadBestRecord();
  if (prev && prev.score >= run.score) return { isNew: false, best: prev };
  try {
    localStorage.setItem(KEY, JSON.stringify(run));
  } catch {
    /* keep the in-memory record even when storage is blocked */
  }
  return { isNew: true, best: run };
}
