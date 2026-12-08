import {
  aggregateRecord,
  ExerciseType,
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  readRecords,
  requestPermission,
  SdkAvailabilityStatus,
  SleepStageType,
  type AggregateResultRecordType,
  type RecordType,
} from 'react-native-health-connect';

import { api } from '@/lib/api';

/** Record types uploaded individually (sessions and point-in-time samples). */
const RAW_TYPES = [
  'SleepSession',
  'ExerciseSession',
  'Weight',
  'BodyFat',
  'RestingHeartRate',
  'HeartRateVariabilityRmssd',
  'OxygenSaturation',
  'RespiratoryRate',
  'Vo2Max',
  'BloodPressure',
  'BodyTemperature',
  'BloodGlucose',
] as const satisfies readonly RecordType[];

/**
 * Per-day aggregates. Health Connect de-duplicates overlapping data from
 * several wearables here, which summing raw records ourselves would not.
 */
const DAILY: {
  type: AggregateResultRecordType;
  /** Sleep is counted on the day you wake up: 6pm the evening before to 6pm. */
  nightly?: boolean;
  pick: (result: any) => Record<string, number | undefined>;
}[] = [
  { type: 'Steps', pick: (r) => ({ steps: r.COUNT_TOTAL }) },
  { type: 'Distance', pick: (r) => ({ distance_m: r.DISTANCE?.inMeters }) },
  { type: 'FloorsClimbed', pick: (r) => ({ floors: r.FLOORS_CLIMBED_TOTAL }) },
  { type: 'ActiveCaloriesBurned', pick: (r) => ({ active_kcal: r.ACTIVE_CALORIES_TOTAL?.inKilocalories }) },
  { type: 'TotalCaloriesBurned', pick: (r) => ({ total_kcal: r.ENERGY_TOTAL?.inKilocalories }) },
  { type: 'HeartRate', pick: (r) => ({ hr_avg: r.BPM_AVG, hr_min: r.BPM_MIN, hr_max: r.BPM_MAX }) },
  { type: 'RestingHeartRate', pick: (r) => ({ resting_hr: r.BPM_AVG }) },
  { type: 'ExerciseSession', pick: (r) => ({ exercise_minutes: r.EXERCISE_DURATION_TOTAL?.inSeconds / 60 }) },
  { type: 'Weight', pick: (r) => ({ weight_kg: r.WEIGHT_AVG?.inKilograms }) },
  { type: 'Hydration', pick: (r) => ({ hydration_l: r.VOLUME_TOTAL?.inLiters }) },
  { type: 'SleepSession', nightly: true, pick: (r) => ({ sleep_minutes: r.SLEEP_DURATION_TOTAL / 60 }) },
];

const ALL_TYPES = [...new Set<RecordType>([...RAW_TYPES, ...DAILY.map((d) => d.type)])];

const FIRST_SYNC_DAYS = 30; // Health Connect's default history window
const RESYNC_OVERLAP_DAYS = 3; // re-read recent days: wearables backfill late

const nameOf = (table: Record<string, number>, value: unknown) =>
  Object.keys(table)
    .find((key) => table[key] === value)
    ?.toLowerCase();

export type HealthStatus = 'ready' | 'needs-permission' | 'unavailable';

export async function getHealthStatus(): Promise<HealthStatus> {
  if ((await getSdkStatus()) !== SdkAvailabilityStatus.SDK_AVAILABLE) return 'unavailable';
  await initialize();
  return (await grantedTypes()).size > 0 ? 'ready' : 'needs-permission';
}

export async function requestHealthPermissions() {
  await initialize();
  await requestPermission(ALL_TYPES.map((recordType) => ({ accessType: 'read', recordType })));
  return getHealthStatus();
}

async function grantedTypes() {
  const granted = await getGrantedPermissions();
  return new Set(granted.filter((p) => p.accessType === 'read').map((p) => p.recordType as string));
}

function localDate(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

async function readAll(type: RecordType, since: Date) {
  const records: any[] = [];
  let pageToken: string | undefined;

  do {
    const page = await readRecords(type, {
      timeRangeFilter: { operator: 'after', startTime: since.toISOString() },
      pageSize: 1000,
      pageToken,
    });
    records.push(...page.records);
    pageToken = page.pageToken || undefined;
  } while (pageToken);

  return records.map((record) => {
    const { metadata, ...payload } = record;

    if (type === 'ExerciseSession') {
      payload.exerciseTypeName = nameOf(ExerciseType, payload.exerciseType);
      delete payload.exerciseRoute; // GPS tracks are large and not needed for coaching
    }
    if (type === 'SleepSession') {
      payload.stages = payload.stages?.map((stage: any) => ({
        ...stage,
        stageName: nameOf(SleepStageType, stage.stage),
      }));
    }

    return {
      type,
      id: metadata?.id,
      start_time: record.startTime ?? record.time,
      end_time: record.endTime ?? null,
      data_origin: metadata?.dataOrigin ?? null,
      device: [metadata?.device?.manufacturer, metadata?.device?.model].filter(Boolean).join(' ') || null,
      payload,
    };
  });
}

async function readDaily(types: Set<string>, since: Date) {
  const rows: { date: string; metric: string; value: number }[] = [];
  const now = new Date();

  for (const day = new Date(since); day <= now; day.setDate(day.getDate() + 1)) {
    const midnight = new Date(day.getFullYear(), day.getMonth(), day.getDate());

    await Promise.all(
      DAILY.filter((d) => types.has(d.type)).map(async ({ type, nightly, pick }) => {
        const start = new Date(midnight);
        const end = new Date(midnight);
        if (nightly) {
          start.setHours(-6);
          end.setHours(18);
        } else {
          end.setDate(end.getDate() + 1);
        }
        if (start >= now) return;

        try {
          const result = await aggregateRecord({
            recordType: type,
            timeRangeFilter: {
              operator: 'between',
              startTime: start.toISOString(),
              endTime: (end < now ? end : now).toISOString(),
            },
          });

          // No contributing app means nothing was recorded, which is not the same as zero.
          if (!result.dataOrigins?.length) return;

          for (const [metric, value] of Object.entries(pick(result))) {
            if (typeof value === 'number' && Number.isFinite(value)) {
              rows.push({ date: localDate(midnight), metric, value });
            }
          }
        } catch (error) {
          console.warn(`Aggregate ${type} failed for ${localDate(midnight)}`, error);
        }
      }),
    );
  }

  return rows;
}

export type SyncResult = { records: number; daily: number };

/** Read from Health Connect and upload everything since the last sync. */
export async function syncHealthData(lastSyncedAt: string | null): Promise<SyncResult> {
  await initialize();
  const types = await grantedTypes();

  const since = new Date();
  since.setHours(0, 0, 0, 0);
  if (lastSyncedAt) {
    const daysBehind = Math.ceil((Date.now() - new Date(lastSyncedAt).getTime()) / 86_400_000);
    since.setDate(since.getDate() - Math.min(daysBehind + RESYNC_OVERLAP_DAYS, FIRST_SYNC_DAYS));
  } else {
    since.setDate(since.getDate() - FIRST_SYNC_DAYS);
  }

  const records = (
    await Promise.all(
      RAW_TYPES.filter((type) => types.has(type)).map((type) =>
        readAll(type, since).catch((error) => {
          console.warn(`Reading ${type} failed`, error);
          return [];
        }),
      ),
    )
  )
    .flat()
    .filter((record) => record.id && record.start_time);

  const daily = await readDaily(types, since);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  // Upload in batches; only the last one marks the sync as complete.
  const BATCH = 500;
  const batches = Math.max(1, Math.ceil(records.length / BATCH));
  for (let i = 0; i < batches; i++) {
    const final = i === batches - 1;
    await api('/health/sync', {
      method: 'POST',
      timeoutMs: 60_000,
      body: {
        timezone,
        final,
        records: records.slice(i * BATCH, (i + 1) * BATCH),
        daily: final ? daily : [],
      },
    });
  }

  return { records: records.length, daily: daily.length };
}
