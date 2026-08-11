import type {
  Activity,
  AppData,
  FocusSession,
  ISODate,
  RecoveryEntry,
  StudyEntry,
  Supplement,
  WeighIn,
} from '../types';

/** An AppData with every collection empty; spread overrides on top. */
export function makeData(patch: Partial<AppData> = {}): AppData {
  return {
    version: 1,
    settings: {
      studentName: '',
      weightUnit: 'kg',
      focusLengthMin: 30,
      dailyStudyGoalMin: 120,
      whoopConnected: false,
      stravaConnected: false,
    },
    trees: [],
    sessions: [],
    recovery: [],
    activities: [],
    study: [],
    weighIns: [],
    supplements: [],
    supplementLogs: [],
    ...patch,
  };
}

export function makeSession(day: ISODate, actualMinutes: number): FocusSession {
  return {
    id: `session-${day}-${actualMinutes}`,
    startedAt: `${day}T09:00:00.000Z`,
    endedAt: `${day}T09:30:00.000Z`,
    day,
    plannedMinutes: 30,
    actualMinutes,
    completed: actualMinutes >= 30,
    treesEarned: Math.floor(actualMinutes / 30),
  };
}

export function makeStudy(day: ISODate, minutes: number, subject = 'Maths'): StudyEntry {
  return { id: `study-${day}-${minutes}`, day, subject, minutes };
}

export function makeSupplement(patch: Partial<Supplement> = {}): Supplement {
  return {
    id: 'supp-1',
    name: 'Creatine',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...patch,
  };
}

export function makeRecovery(day: ISODate, recovery: number): RecoveryEntry {
  return { day, recovery, source: 'manual' };
}

export function makeWeighIn(day: ISODate, weightKg: number): WeighIn {
  return { day, weightKg };
}

export function makeActivity(day: ISODate, patch: Partial<Activity> = {}): Omit<Activity, 'id'> {
  return { day, type: 'run', name: 'Morning Run', durationMin: 30, source: 'manual', ...patch };
}
