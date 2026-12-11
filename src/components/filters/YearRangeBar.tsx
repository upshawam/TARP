import type { YearRangeFilter } from "../../lib/analysis/trends";

type Props = {
  years: number[];
  range: YearRangeFilter;
  onChange: (next: YearRangeFilter) => void;
  filteredCount: number;
  totalCount: number;
};

function isSameRange(a: YearRangeFilter, b: YearRangeFilter): boolean {
  return a.startYear === b.startYear && a.endYear === b.endYear;
}

export default function YearRangeBar({
  years,
  range,
  onChange,
  filteredCount,
  totalCount
}: Props) {
  const latestYear = years.length ? years[years.length - 1] : null;
  const earliestYear = years.length ? years[0] : null;
  const descendingYears = [...years].reverse();

  const allTimeRange: YearRangeFilter = { startYear: null, endYear: null };
  const latestOnlyRange: YearRangeFilter = latestYear !== null
    ? { startYear: latestYear, endYear: latestYear }
    : allTimeRange;
  const last3Range: YearRangeFilter = latestYear !== null && earliestYear !== null
    ? { startYear: Math.max(earliestYear, latestYear - 2), endYear: latestYear }
    : allTimeRange;
  const last5Range: YearRangeFilter = latestYear !== null && earliestYear !== null
    ? { startYear: Math.max(earliestYear, latestYear - 4), endYear: latestYear }
    : allTimeRange;

  function handleStartChange(value: string) {
    const nextStart = value === "" ? null : Number(value);
    const nextEnd =
      nextStart !== null && range.endYear !== null && nextStart > range.endYear
        ? nextStart
        : range.endYear;
    onChange({ startYear: nextStart, endYear: nextEnd });
  }

  function handleEndChange(value: string) {
    const nextEnd = value === "" ? null : Number(value);
    const nextStart =
      nextEnd !== null && range.startYear !== null && nextEnd < range.startYear
        ? nextEnd
        : range.startYear;
    onChange({ startYear: nextStart, endYear: nextEnd });
  }

  return (
    <div className="card year-range-bar">
      <div className="year-range-presets">
        <span className="label">Date range:</span>
        <button
          type="button"
          className={isSameRange(range, allTimeRange) ? "btn-active" : ""}
          onClick={() => onChange(allTimeRange)}
        >
          All Time
        </button>
        {latestYear !== null && (
          <>
            <button
              type="button"
              className={isSameRange(range, latestOnlyRange) ? "btn-active" : ""}
              onClick={() => onChange(latestOnlyRange)}
            >
              Latest ({latestYear})
            </button>
            <button
              type="button"
              className={isSameRange(range, last3Range) ? "btn-active" : ""}
              onClick={() => onChange(last3Range)}
            >
              Last 3 Years
            </button>
            <button
              type="button"
              className={isSameRange(range, last5Range) ? "btn-active" : ""}
              onClick={() => onChange(last5Range)}
            >
              Last 5 Years
            </button>
          </>
        )}
      </div>

      <div className="year-range-custom">
        <label htmlFor="year-range-from">From</label>
        <select
          id="year-range-from"
          value={range.startYear ?? ""}
          onChange={(event) => handleStartChange(event.target.value)}
        >
          <option value="">Any</option>
          {descendingYears.map((year) => (
            <option key={year} value={year}>{year}</option>
          ))}
        </select>

        <label htmlFor="year-range-to">To</label>
        <select
          id="year-range-to"
          value={range.endYear ?? ""}
          onChange={(event) => handleEndChange(event.target.value)}
        >
          <option value="">Any</option>
          {descendingYears.map((year) => (
            <option key={year} value={year}>{year}</option>
          ))}
        </select>

        <span className="label year-range-summary">
          Showing {filteredCount.toLocaleString()} of {totalCount.toLocaleString()} records
        </span>
      </div>
    </div>
  );
}
