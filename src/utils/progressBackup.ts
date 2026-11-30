/**
 * Export and import all user progress and preferences.
 */

import { MIN_READING_SPEED_WPM, MAX_READING_SPEED_WPM } from './readingSpeed';
import { READING_TYPE_ORDER } from './readingPreference';

const BASE_KEYS = [
  'propaedia-reading-checklist-v1',
  'propaedia-reading-shelf-v1',
  'propaedia-reading-preference',
  'propaedia-reading-speed-wpm',
  'propaedia-hide-checked-readings',
  'propaedia-coverage-layer',
  'propaedia-reading-pool-scope',
  'propaedia-reading-library-scope',
  'propaedia-wiki-level',
] as const;

const PER_READING_TYPE_KEYS = READING_TYPE_ORDER.flatMap((readingType) => [
  `propaedia-coverage-layer:${readingType}`,
  `propaedia-reading-pool-scope:${readingType}`,
  `propaedia-reading-library-scope:${readingType}`,
]);

const KEYS = [...BASE_KEYS, ...PER_READING_TYPE_KEYS];

export interface ProgressBackup {
  version: 1;
  exportedAt: string;
  data: Record<string, string | null>;
}

export function exportProgress(): ProgressBackup {
  const data: Record<string, string | null> = {};
  for (const key of KEYS) {
    try {
      data[key] = localStorage.getItem(key);
    } catch {
      data[key] = null;
    }
  }
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    data,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validSetting(key: string, value: string): boolean {
  switch (key.split(':')[0]) {
    case 'propaedia-reading-checklist-v1':
    case 'propaedia-reading-shelf-v1': {
      try {
        const entries: unknown = JSON.parse(value);
        return isRecord(entries) && Object.entries(entries).every(([id, flag]) =>
          id.length > 0 && typeof flag === 'boolean');
      } catch {
        return false;
      }
    }
    case 'propaedia-reading-preference':
      return READING_TYPE_ORDER.some((type) => type === value);
    case 'propaedia-reading-speed-wpm': {
      const speed = Number(value);
      return Number.isInteger(speed) && speed >= MIN_READING_SPEED_WPM && speed <= MAX_READING_SPEED_WPM;
    }
    case 'propaedia-hide-checked-readings':
      return value === 'true' || value === 'false';
    case 'propaedia-coverage-layer':
      return ['part', 'division', 'section', 'subsection'].includes(value);
    case 'propaedia-reading-pool-scope':
      return value === 'all' || value === 'shelved';
    case 'propaedia-reading-library-scope':
      return value === 'library' || value === 'shelf';
    case 'propaedia-wiki-level':
      return ['1', '2', '3'].includes(value);
    default:
      return false;
  }
}

export function importProgress(backup: unknown): { imported: number; errors: string[] } {
  if (!isRecord(backup) || backup.version !== 1 || !isRecord(backup.data)) {
    return { imported: 0, errors: ['Invalid backup file format.'] };
  }

  const updates = new Map<string, string>();
  const errors: string[] = [];
  for (const key of KEYS) {
    const value = backup.data[key];
    // Version 1 exports use null for preferences that were never set.
    if (value === undefined || value === null) continue;
    if (typeof value !== 'string' || !validSetting(key, value)) {
      errors.push(`Invalid backup value for ${key}.`);
    } else {
      updates.set(key, value);
    }
  }
  if (errors.length) return { imported: 0, errors };

  const applied: Array<[string, string | null]> = [];
  let currentKey = '';
  try {
    for (const [key, value] of updates) {
      currentKey = key;
      const previous = localStorage.getItem(key);
      if (previous === value) continue;
      localStorage.setItem(key, value);
      applied.push([key, previous]);
    }
  } catch {
    errors.push(`Could not restore ${currentKey}.`);
    for (const [key, previous] of applied.reverse()) {
      try {
        if (previous === null) localStorage.removeItem(key);
        else localStorage.setItem(key, previous);
      } catch {
        errors.push(`Could not recover the previous value of ${key}.`);
      }
    }
    return { imported: 0, errors };
  }
  return { imported: updates.size, errors: [] };
}

export function downloadProgressFile(): void {
  const backup = exportProgress();
  const json = JSON.stringify(backup, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `propaedia-progress-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function getProgressSummary(): { checkedCount: number; lastExported: string | null } {
  let checkedCount = 0;
  try {
    const raw = localStorage.getItem('propaedia-reading-checklist-v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      checkedCount = Object.keys(parsed).filter(k => parsed[k] === true).length;
    }
  } catch {}

  let lastExported: string | null = null;
  try {
    lastExported = localStorage.getItem('propaedia-last-export');
  } catch {}

  return { checkedCount, lastExported };
}

export function recordExportTime(): void {
  try {
    localStorage.setItem('propaedia-last-export', new Date().toISOString());
  } catch {}
}
