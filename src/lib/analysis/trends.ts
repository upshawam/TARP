import type { CatchRecord } from "../../types/CatchRecord";

export type YearRangeFilter = {
  startYear: number | null;
  endYear: number | null;
};

export type BaselineMode = "prev1" | "avg3" | "avg5";

export type YearCoverage = {
  year: number;
  maxDate: string | null;
  maxMonthDay: number | null;
  isPartial: boolean;
  count: number;
};

export type YearlyPoint = {
  year: number;
  count: number;
  avgLength: number | null;
  maxLength: number | null;
};

export type EntityTrendRow = {
  name: string;
  targetCount: number;
  baselineCount: number;
  prevYearCount: number;
  allTimeCount: number;
  countDelta: number;
  pctChange: number | null;
  targetAvgLength: number | null;
  baselineAvgLength: number | null;
  lengthDelta: number | null;
  targetMaxLength: number | null;
  baselineMaxLength: number | null;
  lastSeenYear: number | null;
  trendDirection: "up" | "down" | "flat" | "new";
};

export type DropoffAlert = {
  species: string;
  waterbody: string;
  historicalTotal: number;
  peakYear: number;
  peakCount: number;
  priorAvgPerYear: number;
  recent2YrTotal: number;
  targetYearCount: number;
  lastSeenYear: number | null;
};

const SHORT_MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
];

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function meanLength(records: CatchRecord[]): number | null {
  let sum = 0;
  let count = 0;
  for (const record of records) {
    if (record.lengthInches !== null) {
      sum += record.lengthInches;
      count += 1;
    }
  }
  return count > 0 ? round2(sum / count) : null;
}

function maxLength(records: CatchRecord[]): number | null {
  let best: number | null = null;
  for (const record of records) {
    if (record.lengthInches !== null && (best === null || record.lengthInches > best)) {
      best = record.lengthInches;
    }
  }
  return best !== null ? round2(best) : null;
}

export function getAvailableYears(records: CatchRecord[]): number[] {
  const yearSet = new Set<number>();
  for (const record of records) {
    if (record.year !== null && record.year >= 1990) {
      yearSet.add(record.year);
    }
  }
  return Array.from(yearSet).sort((a, b) => a - b);
}

export function filterRecordsByYearRange(
  records: CatchRecord[],
  range: YearRangeFilter
): CatchRecord[] {
  if (range.startYear === null && range.endYear === null) {
    return records;
  }

  return records.filter((record) => {
    if (record.year === null) return false;
    if (range.startYear !== null && record.year < range.startYear) return false;
    if (range.endYear !== null && record.year > range.endYear) return false;
    return true;
  });
}

export function getYearCoverage(records: CatchRecord[], year: number): YearCoverage {
  let maxDate: string | null = null;
  let maxMonthDay: number | null = null;
  let count = 0;

  for (const record of records) {
    if (record.year !== year) continue;
    count += 1;

    if (record.dateCaught && (maxDate === null || record.dateCaught > maxDate)) {
      maxDate = record.dateCaught;
    }
    if (record.month !== null && record.day !== null) {
      const md = record.month * 100 + record.day;
      if (maxMonthDay === null || md > maxMonthDay) {
        maxMonthDay = md;
      }
    }
  }

  const isPartial = maxMonthDay !== null && maxMonthDay < 1215;
  return { year, maxDate, maxMonthDay, isPartial, count };
}

export function formatMonthDayKey(monthDay: number | null): string {
  if (monthDay === null) return "";
  const month = Math.floor(monthDay / 100);
  const day = monthDay % 100;
  const label = SHORT_MONTHS[month - 1] ?? "";
  return label ? `${label} ${day}` : "";
}

export function buildYearlySeries(
  records: CatchRecord[],
  options?: {
    species?: string;
    waterbody?: string;
    minYear?: number;
    maxYear?: number;
  }
): YearlyPoint[] {
  const allYears = getAvailableYears(records);
  if (!allYears.length) return [];

  const modernYears = allYears.filter((year) => year >= 2003);
  const defaultMin = modernYears.length ? modernYears[0] : allYears[0];
  const defaultMax = allYears[allYears.length - 1];

  const start = options?.minYear ?? defaultMin;
  const end = options?.maxYear ?? defaultMax;
  if (start > end) return [];

  const speciesFilter = options?.species && options.species !== "All" ? options.species : null;
  const waterbodyFilter = options?.waterbody && options.waterbody !== "All" ? options.waterbody : null;

  const byYear = new Map<number, CatchRecord[]>();
  for (const record of records) {
    if (record.year === null || record.year < start || record.year > end) continue;
    if (speciesFilter && record.normalizedSpecies !== speciesFilter) continue;
    if (waterbodyFilter && record.normalizedWaterbody !== waterbodyFilter) continue;

    const bucket = byYear.get(record.year);
    if (bucket) {
      bucket.push(record);
    } else {
      byYear.set(record.year, [record]);
    }
  }

  const points: YearlyPoint[] = [];
  for (let year = start; year <= end; year += 1) {
    const yearRecords = byYear.get(year) ?? [];
    points.push({
      year,
      count: yearRecords.length,
      avgLength: meanLength(yearRecords),
      maxLength: maxLength(yearRecords)
    });
  }

  return points;
}

function baselineYearsFor(targetYear: number, mode: BaselineMode): number[] {
  if (mode === "prev1") return [targetYear - 1];
  if (mode === "avg3") return [targetYear - 3, targetYear - 2, targetYear - 1];
  return [targetYear - 5, targetYear - 4, targetYear - 3, targetYear - 2, targetYear - 1];
}

export function buildEntityTrends(
  records: CatchRecord[],
  dimension: "species" | "waterbody",
  options: {
    targetYear: number;
    baselineMode: BaselineMode;
    matchYtdCutoff: boolean;
    maxMonthDay: number | null;
  }
): EntityTrendRow[] {
  const baselineYears = baselineYearsFor(options.targetYear, options.baselineMode);
  const baselineYearSet = new Set<number>(baselineYears);

  function passesCutoff(record: CatchRecord): boolean {
    if (!options.matchYtdCutoff || options.maxMonthDay === null) return true;
    if (record.month === null || record.day === null) return false;
    return record.month * 100 + record.day <= options.maxMonthDay;
  }

  const grouped = new Map<string, CatchRecord[]>();
  for (const record of records) {
    const name = dimension === "species" ? record.normalizedSpecies : record.normalizedWaterbody;
    if (!name) continue;
    const list = grouped.get(name);
    if (list) {
      list.push(record);
    } else {
      grouped.set(name, [record]);
    }
  }

  const rows: EntityTrendRow[] = [];

  for (const [name, entityRecords] of grouped.entries()) {
    let lastSeenYear: number | null = null;
    const targetRecords: CatchRecord[] = [];
    const baselineRecords: CatchRecord[] = [];
    let prevYearCount = 0;

    for (const record of entityRecords) {
      if (record.year !== null && record.year >= 1990) {
        if (lastSeenYear === null || record.year > lastSeenYear) {
          lastSeenYear = record.year;
        }
      }
      if (record.year === null || !passesCutoff(record)) continue;

      if (record.year === options.targetYear) {
        targetRecords.push(record);
      }
      if (record.year === options.targetYear - 1) {
        prevYearCount += 1;
      }
      if (baselineYearSet.has(record.year)) {
        baselineRecords.push(record);
      }
    }

    const targetCount = targetRecords.length;
    const baselineCount = round1(baselineRecords.length / baselineYears.length);
    const countDelta = round1(targetCount - baselineCount);
    const pctChange = baselineCount > 0
      ? round1(((targetCount - baselineCount) / baselineCount) * 100)
      : null;

    const targetAvgLength = meanLength(targetRecords);
    const baselineAvgLength = meanLength(baselineRecords);
    const lengthDelta = targetAvgLength !== null && baselineAvgLength !== null
      ? round2(targetAvgLength - baselineAvgLength)
      : null;

    const targetMaxLength = maxLength(targetRecords);
    const baselineMaxLength = maxLength(baselineRecords);

    let trendDirection: EntityTrendRow["trendDirection"] = "flat";
    if (baselineCount === 0 && targetCount > 0) {
      trendDirection = "new";
    } else if (countDelta >= 2 && (pctChange === null || pctChange >= 15)) {
      trendDirection = "up";
    } else if (countDelta <= -2 && pctChange !== null && pctChange <= -15) {
      trendDirection = "down";
    }

    rows.push({
      name,
      targetCount,
      baselineCount,
      prevYearCount,
      allTimeCount: entityRecords.length,
      countDelta,
      pctChange,
      targetAvgLength,
      baselineAvgLength,
      lengthDelta,
      targetMaxLength,
      baselineMaxLength,
      lastSeenYear,
      trendDirection
    });
  }

  return rows;
}

export function getNotableMovers(
  rows: EntityTrendRow[],
  minActivity = 3,
  limit = 8
): { risers: EntityTrendRow[]; decliners: EntityTrendRow[] } {
  const active = rows.filter((row) => Math.max(row.targetCount, row.baselineCount) >= minActivity);

  const risers = active
    .filter((row) => row.countDelta > 0)
    .sort((a, b) => {
      if (b.countDelta !== a.countDelta) return b.countDelta - a.countDelta;
      const pctA = a.pctChange ?? Number.POSITIVE_INFINITY;
      const pctB = b.pctChange ?? Number.POSITIVE_INFINITY;
      return pctB - pctA;
    })
    .slice(0, limit);

  const decliners = active
    .filter((row) => row.countDelta < 0)
    .sort((a, b) => {
      if (a.countDelta !== b.countDelta) return a.countDelta - b.countDelta;
      const pctA = a.pctChange ?? Number.NEGATIVE_INFINITY;
      const pctB = b.pctChange ?? Number.NEGATIVE_INFINITY;
      return pctA - pctB;
    })
    .slice(0, limit);

  return { risers, decliners };
}

export function buildDropoffWatchlist(
  records: CatchRecord[],
  targetYear: number,
  options?: { minHistoricalTotal?: number; limit?: number }
): DropoffAlert[] {
  const minTotal = options?.minHistoricalTotal ?? 15;
  const limit = options?.limit ?? 20;

  type ComboBucket = {
    species: string;
    waterbody: string;
    total: number;
    firstYear: number;
    lastSeenYear: number;
    byYear: Map<number, number>;
  };

  const combos = new Map<string, ComboBucket>();

  for (const record of records) {
    if (record.year === null || record.year < 1990 || record.year > targetYear) continue;
    if (!record.normalizedSpecies || !record.normalizedWaterbody) continue;

    const key = `${record.normalizedSpecies}|||${record.normalizedWaterbody}`;
    let bucket = combos.get(key);
    if (!bucket) {
      bucket = {
        species: record.normalizedSpecies,
        waterbody: record.normalizedWaterbody,
        total: 0,
        firstYear: record.year,
        lastSeenYear: record.year,
        byYear: new Map<number, number>()
      };
      combos.set(key, bucket);
    }

    bucket.total += 1;
    if (record.year < bucket.firstYear) bucket.firstYear = record.year;
    if (record.year > bucket.lastSeenYear) bucket.lastSeenYear = record.year;
    bucket.byYear.set(record.year, (bucket.byYear.get(record.year) ?? 0) + 1);
  }

  const alerts: DropoffAlert[] = [];

  for (const bucket of combos.values()) {
    if (bucket.total < minTotal) continue;
    if (bucket.firstYear > targetYear - 2) continue;

    let peakYear = bucket.firstYear;
    let peakCount = 0;
    let priorTotal = 0;

    for (const [year, count] of bucket.byYear.entries()) {
      if (count > peakCount || (count === peakCount && year > peakYear)) {
        peakCount = count;
        peakYear = year;
      }
      if (year <= targetYear - 2) {
        priorTotal += count;
      }
    }

    if (peakCount < 4) continue;

    const targetYearCount = bucket.byYear.get(targetYear) ?? 0;
    const prevYearCount = bucket.byYear.get(targetYear - 1) ?? 0;
    const recent2YrTotal = targetYearCount + prevYearCount;

    const priorSpan = Math.max(1, targetYear - 2 - bucket.firstYear + 1);
    const priorAvgPerYear = round1(priorTotal / priorSpan);

    if (
      priorAvgPerYear >= 1.5 &&
      targetYearCount <= 2 &&
      recent2YrTotal <= Math.max(2, Math.floor(priorAvgPerYear * 0.5)) &&
      recent2YrTotal < peakCount * 0.35
    ) {
      alerts.push({
        species: bucket.species,
        waterbody: bucket.waterbody,
        historicalTotal: bucket.total,
        peakYear,
        peakCount,
        priorAvgPerYear,
        recent2YrTotal,
        targetYearCount,
        lastSeenYear: bucket.lastSeenYear
      });
    }
  }

  return alerts
    .sort((a, b) => {
      const dropA = a.priorAvgPerYear - a.recent2YrTotal / 2;
      const dropB = b.priorAvgPerYear - b.recent2YrTotal / 2;
      if (dropB !== dropA) return dropB - dropA;
      return b.historicalTotal - a.historicalTotal;
    })
    .slice(0, limit);
}

function csvCell(value: string | number | null): string {
  const text = value === null ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export function trendsToCsv(
  rows: EntityTrendRow[],
  dimensionLabel: string,
  targetYear: number,
  baselineLabel: string
): string {
  const headers = [
    dimensionLabel,
    String(targetYear),
    String(targetYear - 1),
    baselineLabel,
    "Count Change",
    "% Change",
    `${targetYear} Avg Length (in)`,
    `${baselineLabel} Avg Length (in)`,
    "Length Change (in)",
    `${targetYear} Max Length (in)`,
    "All-Time Catches",
    "Last Seen Year",
    "Trend"
  ];

  const lines = [headers.map(csvCell).join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.name,
        row.targetCount,
        row.prevYearCount,
        row.baselineCount,
        row.countDelta,
        row.pctChange,
        row.targetAvgLength,
        row.baselineAvgLength,
        row.lengthDelta,
        row.targetMaxLength,
        row.allTimeCount,
        row.lastSeenYear,
        row.trendDirection
      ]
        .map(csvCell)
        .join(",")
    );
  }

  return lines.join("\n");
}
