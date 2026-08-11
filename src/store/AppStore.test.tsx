import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AppStoreProvider, randomSpecies, uid, useStore } from './AppStore';
import type { AppData, TreeSpecies } from '../types';
import { makeActivity, makeRecovery, makeWeighIn } from '../test/factories';

const STORAGE_KEY = 'grove.appdata.v1';

function wrapper({ children }: { children: ReactNode }) {
  return <AppStoreProvider>{children}</AppStoreProvider>;
}

/** Mount the store fresh, optionally seeding localStorage first. */
function mountStore(seed?: string) {
  if (seed !== undefined) localStorage.setItem(STORAGE_KEY, seed);
  return renderHook(() => useStore(), { wrapper });
}

function stored(): AppData {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
}

describe('useStore', () => {
  it('throws when used outside the provider', () => {
    // React logs the thrown render error; silence it so the run stays readable.
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => renderHook(() => useStore())).toThrow(/AppStoreProvider/);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('loading persisted data', () => {
  it('starts empty when nothing is stored', () => {
    const { result } = mountStore();
    expect(result.current.data.sessions).toEqual([]);
    expect(result.current.data.supplements).toEqual([]);
    expect(result.current.data.settings.focusLengthMin).toBe(30);
  });

  it('falls back to empty data when the stored JSON is malformed', () => {
    const { result } = mountStore('{not valid json');
    expect(result.current.data.settings.weightUnit).toBe('kg');
    expect(result.current.data.study).toEqual([]);
  });

  it('restores previously stored data', () => {
    const { result } = mountStore(
      JSON.stringify({ study: [{ id: 's1', day: '2026-06-20', subject: 'Maths', minutes: 45 }] }),
    );
    expect(result.current.data.study).toHaveLength(1);
    expect(result.current.data.study[0].subject).toBe('Maths');
  });

  it('backfills collections missing from older stored data', () => {
    // Data written before a collection existed must not surface as undefined.
    const { result } = mountStore(JSON.stringify({ version: 1, study: [] }));
    expect(result.current.data.supplementLogs).toEqual([]);
    expect(result.current.data.weighIns).toEqual([]);
    expect(result.current.data.trees).toEqual([]);
  });

  it('merges partial settings over the defaults', () => {
    const { result } = mountStore(JSON.stringify({ settings: { studentName: 'Callum' } }));
    expect(result.current.data.settings.studentName).toBe('Callum');
    // Untouched keys keep their defaults rather than becoming undefined.
    expect(result.current.data.settings.dailyStudyGoalMin).toBe(120);
    expect(result.current.data.settings.whoopConnected).toBe(false);
  });
});

describe('persistence', () => {
  it('writes to localStorage on mount', () => {
    mountStore();
    expect(stored()).not.toBeNull();
  });

  it('persists a change immediately', () => {
    const { result } = mountStore();
    act(() => result.current.updateSettings({ studentName: 'Callum' }));
    expect(stored().settings.studentName).toBe('Callum');
  });

  it('keeps working when localStorage rejects the write', () => {
    // Quota exceeded / Safari private mode: persistence fails but the in-memory
    // store must stay usable rather than taking the app down.
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError');
    });
    try {
      const { result } = renderHook(() => useStore(), { wrapper });
      expect(() => act(() => result.current.updateSettings({ studentName: 'Callum' }))).not.toThrow();
      expect(result.current.data.settings.studentName).toBe('Callum');
    } finally {
      spy.mockRestore();
    }
  });

  it('survives a remount', () => {
    const first = mountStore();
    act(() => first.result.current.updateSettings({ dailyStudyGoalMin: 240 }));
    first.unmount();

    const { result } = renderHook(() => useStore(), { wrapper });
    expect(result.current.data.settings.dailyStudyGoalMin).toBe(240);
  });
});

describe('updateSettings', () => {
  it('patches only the given keys', () => {
    const { result } = mountStore();
    act(() => result.current.updateSettings({ weightUnit: 'lb' }));
    expect(result.current.data.settings.weightUnit).toBe('lb');
    expect(result.current.data.settings.focusLengthMin).toBe(30);
  });
});

describe('recordSession', () => {
  it('stores the session and its trees with generated ids', () => {
    const { result } = mountStore();
    act(() =>
      result.current.recordSession(
        {
          startedAt: '2026-06-20T09:00:00.000Z',
          endedAt: '2026-06-20T10:00:00.000Z',
          day: '2026-06-20',
          plannedMinutes: 60,
          actualMinutes: 60,
          completed: true,
          treesEarned: 2,
        },
        [
          { species: 'oak', plantedAt: '2026-06-20T10:00:00.000Z', day: '2026-06-20', minutes: 30, alive: true },
          { species: 'pine', plantedAt: '2026-06-20T10:00:00.000Z', day: '2026-06-20', minutes: 30, alive: true },
        ],
      ),
    );

    expect(result.current.data.sessions).toHaveLength(1);
    expect(result.current.data.sessions[0].id).toBeTruthy();
    expect(result.current.data.trees).toHaveLength(2);
    const ids = result.current.data.trees.map((t) => t.id);
    expect(new Set(ids).size).toBe(2);
  });

  it('puts the newest session first', () => {
    const { result } = mountStore();
    const base = {
      startedAt: '2026-06-20T09:00:00.000Z',
      endedAt: '2026-06-20T09:30:00.000Z',
      plannedMinutes: 30,
      actualMinutes: 30,
      completed: true,
      treesEarned: 1,
    };
    act(() => result.current.recordSession({ ...base, day: '2026-06-19' }, []));
    act(() => result.current.recordSession({ ...base, day: '2026-06-20' }, []));
    expect(result.current.data.sessions[0].day).toBe('2026-06-20');
  });
});

describe('recovery', () => {
  it('replaces rather than duplicates an entry for the same day', () => {
    const { result } = mountStore();
    act(() => result.current.upsertRecovery(makeRecovery('2026-06-20', 55)));
    act(() => result.current.upsertRecovery(makeRecovery('2026-06-20', 78)));

    expect(result.current.data.recovery).toHaveLength(1);
    expect(result.current.data.recovery[0].recovery).toBe(78);
  });

  it('keeps entries sorted newest first regardless of insertion order', () => {
    const { result } = mountStore();
    act(() => result.current.upsertRecovery(makeRecovery('2026-06-18', 50)));
    act(() => result.current.upsertRecovery(makeRecovery('2026-06-20', 60)));
    act(() => result.current.upsertRecovery(makeRecovery('2026-06-19', 70)));

    expect(result.current.data.recovery.map((r) => r.day)).toEqual([
      '2026-06-20',
      '2026-06-19',
      '2026-06-18',
    ]);
  });

  it('removes only the named day', () => {
    const { result } = mountStore();
    act(() => result.current.upsertRecovery(makeRecovery('2026-06-19', 50)));
    act(() => result.current.upsertRecovery(makeRecovery('2026-06-20', 60)));
    act(() => result.current.removeRecovery('2026-06-20'));

    expect(result.current.data.recovery.map((r) => r.day)).toEqual(['2026-06-19']);
  });
});

describe('activities', () => {
  it('adds with a generated id, newest first', () => {
    const { result } = mountStore();
    act(() => result.current.addActivity(makeActivity('2026-06-19', { name: 'Older' })));
    act(() => result.current.addActivity(makeActivity('2026-06-20', { name: 'Newer' })));

    expect(result.current.data.activities.map((a) => a.name)).toEqual(['Newer', 'Older']);
    expect(result.current.data.activities.every((a) => a.id)).toBe(true);
  });

  it('removes by id', () => {
    const { result } = mountStore();
    act(() => result.current.addActivity(makeActivity('2026-06-20')));
    const id = result.current.data.activities[0].id;
    act(() => result.current.removeActivity(id));

    expect(result.current.data.activities).toEqual([]);
  });
});

describe('study entries', () => {
  it('adds with a generated id, newest first', () => {
    const { result } = mountStore();
    act(() => result.current.addStudyEntry({ day: '2026-06-19', subject: 'Maths', minutes: 30 }));
    act(() => result.current.addStudyEntry({ day: '2026-06-20', subject: 'Physics', minutes: 45 }));

    expect(result.current.data.study.map((e) => e.subject)).toEqual(['Physics', 'Maths']);
  });

  it('removes by id without touching siblings', () => {
    const { result } = mountStore();
    act(() => result.current.addStudyEntry({ day: '2026-06-19', subject: 'Maths', minutes: 30 }));
    act(() => result.current.addStudyEntry({ day: '2026-06-20', subject: 'Physics', minutes: 45 }));
    const id = result.current.data.study[0].id;
    act(() => result.current.removeStudyEntry(id));

    expect(result.current.data.study.map((e) => e.subject)).toEqual(['Maths']);
  });
});

describe('weigh-ins', () => {
  it('replaces rather than duplicates an entry for the same day', () => {
    const { result } = mountStore();
    act(() => result.current.upsertWeighIn(makeWeighIn('2026-06-20', 80)));
    act(() => result.current.upsertWeighIn(makeWeighIn('2026-06-20', 79.4)));

    expect(result.current.data.weighIns).toHaveLength(1);
    expect(result.current.data.weighIns[0].weightKg).toBe(79.4);
  });

  it('keeps entries sorted newest first', () => {
    const { result } = mountStore();
    act(() => result.current.upsertWeighIn(makeWeighIn('2026-06-18', 81)));
    act(() => result.current.upsertWeighIn(makeWeighIn('2026-06-20', 80)));
    act(() => result.current.upsertWeighIn(makeWeighIn('2026-06-19', 80.5)));

    expect(result.current.data.weighIns.map((w) => w.day)).toEqual([
      '2026-06-20',
      '2026-06-19',
      '2026-06-18',
    ]);
  });

  it('removes only the named day', () => {
    const { result } = mountStore();
    act(() => result.current.upsertWeighIn(makeWeighIn('2026-06-20', 80)));
    act(() => result.current.removeWeighIn('2026-06-20'));

    expect(result.current.data.weighIns).toEqual([]);
  });
});

describe('supplements', () => {
  it('adds with a generated id and createdAt timestamp', () => {
    const { result } = mountStore();
    act(() => result.current.addSupplement({ name: 'Creatine', dose: '5g' }));

    const [supp] = result.current.data.supplements;
    expect(supp.id).toBeTruthy();
    expect(Number.isNaN(Date.parse(supp.createdAt))).toBe(false);
  });

  it('patches only the targeted supplement', () => {
    const { result } = mountStore();
    act(() => result.current.addSupplement({ name: 'Creatine' }));
    act(() => result.current.addSupplement({ name: 'Vitamin D' }));
    const id = result.current.data.supplements[0].id;
    act(() => result.current.updateSupplement(id, { archived: true }));

    expect(result.current.data.supplements[0].archived).toBe(true);
    expect(result.current.data.supplements[1].archived).toBeUndefined();
  });

  it('ignores an update for an unknown id', () => {
    const { result } = mountStore();
    act(() => result.current.addSupplement({ name: 'Creatine' }));
    act(() => result.current.updateSupplement('nope', { name: 'Changed' }));

    expect(result.current.data.supplements[0].name).toBe('Creatine');
  });

  it('cascades removal to that supplement’s logs only', () => {
    const { result } = mountStore();
    act(() => result.current.addSupplement({ name: 'Creatine' }));
    act(() => result.current.addSupplement({ name: 'Vitamin D' }));
    const [creatine, vitD] = result.current.data.supplements;

    act(() => result.current.toggleSupplementLog(creatine.id, '2026-06-20', true));
    act(() => result.current.toggleSupplementLog(vitD.id, '2026-06-20', true));
    act(() => result.current.removeSupplement(creatine.id));

    expect(result.current.data.supplements.map((s) => s.name)).toEqual(['Vitamin D']);
    expect(result.current.data.supplementLogs).toHaveLength(1);
    expect(result.current.data.supplementLogs[0].supplementId).toBe(vitD.id);
  });
});

describe('toggleSupplementLog', () => {
  it('replaces rather than duplicates a log for the same supplement and day', () => {
    const { result } = mountStore();
    act(() => result.current.addSupplement({ name: 'Creatine' }));
    const id = result.current.data.supplements[0].id;

    act(() => result.current.toggleSupplementLog(id, '2026-06-20', true));
    act(() => result.current.toggleSupplementLog(id, '2026-06-20', false));

    expect(result.current.data.supplementLogs).toHaveLength(1);
    expect(result.current.data.supplementLogs[0].taken).toBe(false);
  });

  it('keeps logs for different days separate', () => {
    const { result } = mountStore();
    act(() => result.current.addSupplement({ name: 'Creatine' }));
    const id = result.current.data.supplements[0].id;

    act(() => result.current.toggleSupplementLog(id, '2026-06-19', true));
    act(() => result.current.toggleSupplementLog(id, '2026-06-20', true));

    expect(result.current.data.supplementLogs).toHaveLength(2);
  });
});

describe('export / import', () => {
  it('exports the current data as parseable JSON', () => {
    const { result } = mountStore();
    act(() => result.current.updateSettings({ studentName: 'Callum' }));

    const parsed = JSON.parse(result.current.exportJSON()) as AppData;
    expect(parsed.settings.studentName).toBe('Callum');
  });

  it('exports the latest data, not a stale snapshot', () => {
    const { result } = mountStore();
    act(() => result.current.updateSettings({ studentName: 'First' }));
    act(() => result.current.updateSettings({ studentName: 'Second' }));

    expect(JSON.parse(result.current.exportJSON()).settings.studentName).toBe('Second');
  });

  it('round-trips an export back through import', () => {
    const { result } = mountStore();
    act(() => result.current.addStudyEntry({ day: '2026-06-20', subject: 'Maths', minutes: 45 }));
    const snapshot = result.current.exportJSON();

    act(() => result.current.resetAll());
    expect(result.current.data.study).toEqual([]);

    let ok = false;
    act(() => {
      ok = result.current.importJSON(snapshot);
    });
    expect(ok).toBe(true);
    expect(result.current.data.study).toHaveLength(1);
  });

  it('rejects malformed JSON without changing state', () => {
    const { result } = mountStore();
    act(() => result.current.addStudyEntry({ day: '2026-06-20', subject: 'Maths', minutes: 45 }));

    let ok = true;
    act(() => {
      ok = result.current.importJSON('{nope');
    });
    expect(ok).toBe(false);
    expect(result.current.data.study).toHaveLength(1);
  });

  it('rejects JSON that is not an object', () => {
    const { result } = mountStore();
    for (const input of ['null', '"a string"', '42']) {
      let ok = true;
      act(() => {
        ok = result.current.importJSON(input);
      });
      expect(ok, `expected ${input} to be rejected`).toBe(false);
    }
  });

  it('backfills missing collections on import', () => {
    const { result } = mountStore();
    let ok = false;
    act(() => {
      ok = result.current.importJSON(JSON.stringify({ version: 1 }));
    });
    expect(ok).toBe(true);
    expect(result.current.data.supplements).toEqual([]);
    expect(result.current.data.settings.focusLengthMin).toBe(30);
  });

  it('accepts any object shape, including an array (current behaviour)', () => {
    // Documents today's lenient guard: `typeof parsed === 'object'` lets an
    // array through, which resets the app to empty rather than being rejected.
    // Tightening this is a product decision — see the test-coverage notes.
    const { result } = mountStore();
    act(() => result.current.addStudyEntry({ day: '2026-06-20', subject: 'Maths', minutes: 45 }));

    let ok = false;
    act(() => {
      ok = result.current.importJSON('[]');
    });
    expect(ok).toBe(true);
    expect(result.current.data.study).toEqual([]);
  });
});

describe('resetAll', () => {
  it('clears every collection and restores default settings', () => {
    const { result } = mountStore();
    act(() => result.current.addStudyEntry({ day: '2026-06-20', subject: 'Maths', minutes: 45 }));
    act(() => result.current.updateSettings({ studentName: 'Callum' }));
    act(() => result.current.resetAll());

    expect(result.current.data.study).toEqual([]);
    expect(result.current.data.settings.studentName).toBe('');
  });

  it('clears the persisted copy too', () => {
    const { result } = mountStore();
    act(() => result.current.addStudyEntry({ day: '2026-06-20', subject: 'Maths', minutes: 45 }));
    act(() => result.current.resetAll());

    expect(stored().study).toEqual([]);
  });
});

describe('id helpers', () => {
  it('generates unique ids', () => {
    const ids = new Set(Array.from({ length: 500 }, () => uid()));
    expect(ids.size).toBe(500);
  });

  it('only ever returns a known species', () => {
    const known: TreeSpecies[] = ['oak', 'pine', 'cherry', 'maple', 'willow'];
    for (let i = 0; i < 100; i++) expect(known).toContain(randomSpecies());
  });
});
