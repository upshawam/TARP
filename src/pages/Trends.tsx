import { useMemo, useRef, useState } from "react";
import type { CatchRecord } from "../types/CatchRecord";
import {
  buildDropoffWatchlist,
  buildEntityTrends,
  buildYearlySeries,
  formatMonthDayKey,
  getAvailableYears,
  getNotableMovers,
  getYearCoverage,
  trendsToCsv,
  type BaselineMode,
  type EntityTrendRow
} from "../lib/analysis/trends";
import YearlyTrendChart from "../components/charts/YearlyTrendChart";

type Props = {
  records: CatchRecord[];
  species: string[];
  waterbodies: string[];
};

type SortKey =
  | "deltaDesc"
  | "deltaAsc"
  | "pctDesc"
  | "pctAsc"
  | "countDesc"
  | "sizeDesc"
  | "sizeAsc"
  | "name";

function baselineTitle(mode: BaselineMode, targetYear: number): string {
  if (mode === "prev1") return `${targetYear - 1}`;
  if (mode === "avg3") return "Prior 3-Yr Avg";
  return "Prior 5-Yr Avg";
}

function formatSignedNumber(value: number, decimals = 1): string {
  const fixed = Number.isInteger(value) ? String(value) : value.toFixed(decimals);
  return value > 0 ? `+${fixed}` : fixed;
}

function formatDeltaPill(delta: number, pctChange: number | null): string {
  const signDelta = formatSignedNumber(delta, 1);
  if (pctChange === null) return `${signDelta} (New)`;
  const signPct = pctChange > 0 ? `+${pctChange.toFixed(0)}%` : `${pctChange.toFixed(0)}%`;
  return `${signDelta} (${signPct})`;
}

function formatLengthDelta(delta: number | null): string {
  if (delta === null) return "-";
  const sign = delta > 0 ? "+" : "";
  return `${sign}${delta.toFixed(2)}"`;
}

function pillClass(direction: EntityTrendRow["trendDirection"]): string {
  if (direction === "up") return "trend-pill trend-pill-up";
  if (direction === "down") return "trend-pill trend-pill-down";
  if (direction === "new") return "trend-pill trend-pill-new";
  return "trend-pill trend-pill-flat";
}

export default function Trends({ records, species, waterbodies }: Props) {
  const availableYears = useMemo(() => getAvailableYears(records), [records]);
  const descendingYears = useMemo(() => [...availableYears].reverse(), [availableYears]);
  const latestYear = availableYears.length ? availableYears[availableYears.length - 1] : null;
  const earliestYear = availableYears.length ? availableYears[0] : null;

  const [targetYear, setTargetYear] = useState<number | null>(null);
  const [baselineMode, setBaselineMode] = useState<BaselineMode>("avg3");
  const [matchYtdCutoff, setMatchYtdCutoff] = useState(true);
  const [drillSpecies, setDrillSpecies] = useState("All");
  const [drillWaterbody, setDrillWaterbody] = useState("All");
  const [tableTab, setTableTab] = useState<"species" | "waterbody">("species");
  const [searchQuery, setSearchQuery] = useState("");
  const [minActivity, setMinActivity] = useState(3);
  const [sortBy, setSortBy] = useState<SortKey>("deltaDesc");

  const drilldownRef = useRef<HTMLDivElement | null>(null);

  const activeTargetYear =
    targetYear !== null && availableYears.includes(targetYear) ? targetYear : latestYear;

  const coverage = useMemo(
    () =>
      activeTargetYear !== null
        ? getYearCoverage(records, activeTargetYear)
        : { year: 0, maxDate: null, maxMonthDay: null, isPartial: false, count: 0 },
    [records, activeTargetYear]
  );

  const applyCutoff = coverage.isPartial && matchYtdCutoff;

  const speciesTrends = useMemo(() => {
    if (activeTargetYear === null) return [];
    return buildEntityTrends(records, "species", {
      targetYear: activeTargetYear,
      baselineMode,
      matchYtdCutoff: applyCutoff,
      maxMonthDay: coverage.maxMonthDay
    });
  }, [records, activeTargetYear, baselineMode, applyCutoff, coverage.maxMonthDay]);

  const waterbodyTrends = useMemo(() => {
    if (activeTargetYear === null) return [];
    return buildEntityTrends(records, "waterbody", {
      targetYear: activeTargetYear,
      baselineMode,
      matchYtdCutoff: applyCutoff,
      maxMonthDay: coverage.maxMonthDay
    });
  }, [records, activeTargetYear, baselineMode, applyCutoff, coverage.maxMonthDay]);

  const speciesMovers = useMemo(() => getNotableMovers(speciesTrends, 3, 6), [speciesTrends]);
  const waterbodyMovers = useMemo(() => getNotableMovers(waterbodyTrends, 3, 6), [waterbodyTrends]);

  const dropoffs = useMemo(() => {
    if (activeTargetYear === null) return [];
    return buildDropoffWatchlist(records, activeTargetYear, { minHistoricalTotal: 15, limit: 20 });
  }, [records, activeTargetYear]);

  const yearlySeries = useMemo(() => {
    if (earliestYear === null || latestYear === null) return [];
    const modernStart = earliestYear < 2003 && latestYear >= 2003 ? 2003 : earliestYear;
    return buildYearlySeries(records, {
      species: drillSpecies,
      waterbody: drillWaterbody,
      minYear: modernStart,
      maxYear: latestYear
    });
  }, [records, drillSpecies, drillWaterbody, earliestYear, latestYear]);

  const drillSummary = useMemo(() => {
    const filtered = records.filter((record) => {
      if (drillSpecies !== "All" && record.normalizedSpecies !== drillSpecies) return false;
      if (drillWaterbody !== "All" && record.normalizedWaterbody !== drillWaterbody) return false;
      return true;
    });

    let peakYear: number | null = null;
    let peakCount = 0;
    for (const point of yearlySeries) {
      if (point.count > peakCount || (point.count === peakCount && (peakYear === null || point.year > peakYear))) {
        peakCount = point.count;
        peakYear = point.year;
      }
    }

    let lastSeenYear: number | null = null;
    for (const record of filtered) {
      if (record.year !== null && record.year >= 1990) {
        if (lastSeenYear === null || record.year > lastSeenYear) {
          lastSeenYear = record.year;
        }
      }
    }

    if (activeTargetYear === null) {
      return {
        allTimeCount: filtered.length,
        lastSeenYear,
        peakYear,
        peakCount,
        targetCount: 0,
        baselineCount: 0,
        countDelta: 0,
        targetAvgLength: null as number | null,
        lengthDelta: null as number | null
      };
    }

    const baseYears =
      baselineMode === "prev1"
        ? [activeTargetYear - 1]
        : baselineMode === "avg3"
          ? [activeTargetYear - 3, activeTargetYear - 2, activeTargetYear - 1]
          : [activeTargetYear - 5, activeTargetYear - 4, activeTargetYear - 3, activeTargetYear - 2, activeTargetYear - 1];
    const baseYearSet = new Set<number>(baseYears);

    const targetRecords: CatchRecord[] = [];
    const baseRecords: CatchRecord[] = [];

    for (const record of filtered) {
      if (record.year === null) continue;
      if (applyCutoff && coverage.maxMonthDay !== null) {
        if (record.month === null || record.day === null) continue;
        if (record.month * 100 + record.day > coverage.maxMonthDay) continue;
      }
      if (record.year === activeTargetYear) targetRecords.push(record);
      if (baseYearSet.has(record.year)) baseRecords.push(record);
    }

    const targetCount = targetRecords.length;
    const baselineCount = Math.round((baseRecords.length / baseYears.length) * 10) / 10;
    const countDelta = Math.round((targetCount - baselineCount) * 10) / 10;

    let targetLenSum = 0;
    let targetLenN = 0;
    for (const r of targetRecords) {
      if (r.lengthInches !== null) {
        targetLenSum += r.lengthInches;
        targetLenN += 1;
      }
    }

    let baseLenSum = 0;
    let baseLenN = 0;
    for (const r of baseRecords) {
      if (r.lengthInches !== null) {
        baseLenSum += r.lengthInches;
        baseLenN += 1;
      }
    }

    const targetAvgLength = targetLenN > 0 ? Math.round((targetLenSum / targetLenN) * 100) / 100 : null;
    const baseAvgLength = baseLenN > 0 ? Math.round((baseLenSum / baseLenN) * 100) / 100 : null;
    const lengthDelta =
      targetAvgLength !== null && baseAvgLength !== null
        ? Math.round((targetAvgLength - baseAvgLength) * 100) / 100
        : null;

    return {
      allTimeCount: filtered.length,
      lastSeenYear,
      peakYear,
      peakCount,
      targetCount,
      baselineCount,
      countDelta,
      targetAvgLength,
      lengthDelta
    };
  }, [records, drillSpecies, drillWaterbody, yearlySeries, activeTargetYear, baselineMode, applyCutoff, coverage.maxMonthDay]);

  const activeTableRows = useMemo(() => {
    const source = tableTab === "species" ? speciesTrends : waterbodyTrends;
    const q = searchQuery.trim().toLowerCase();

    const filtered = source.filter((row) => {
      if (q && !row.name.toLowerCase().includes(q)) return false;
      if (minActivity > 0 && Math.max(row.targetCount, row.baselineCount) < minActivity) return false;
      return true;
    });

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "deltaDesc":
          return b.countDelta - a.countDelta || b.targetCount - a.targetCount;
        case "deltaAsc":
          return a.countDelta - b.countDelta || b.baselineCount - a.baselineCount;
        case "pctDesc":
          return (b.pctChange ?? Number.NEGATIVE_INFINITY) - (a.pctChange ?? Number.NEGATIVE_INFINITY);
        case "pctAsc":
          return (a.pctChange ?? Number.POSITIVE_INFINITY) - (b.pctChange ?? Number.POSITIVE_INFINITY);
        case "countDesc":
          return b.targetCount - a.targetCount || b.allTimeCount - a.allTimeCount;
        case "sizeDesc":
          return (b.lengthDelta ?? Number.NEGATIVE_INFINITY) - (a.lengthDelta ?? Number.NEGATIVE_INFINITY);
        case "sizeAsc":
          return (a.lengthDelta ?? Number.POSITIVE_INFINITY) - (b.lengthDelta ?? Number.POSITIVE_INFINITY);
        case "name":
          return a.name.localeCompare(b.name);
      }
    });
  }, [tableTab, speciesTrends, waterbodyTrends, searchQuery, minActivity, sortBy]);

  if (!records.length || activeTargetYear === null) {
    return (
      <section>
        <div className="page-header">
          <h2>Trends &amp; Year-over-Year Changes</h2>
          <p>Loading TARP catch history...</p>
        </div>
      </section>
    );
  }

  const baseLabel = baselineTitle(baselineMode, activeTargetYear);
  const cutoffLabel = formatMonthDayKey(coverage.maxMonthDay);

  function jumpToDrilldown(nextSpecies: string, nextWaterbody: string) {
    setDrillSpecies(nextSpecies);
    setDrillWaterbody(nextWaterbody);
    drilldownRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function handleExportCsv() {
    if (activeTargetYear === null) return;
    const csv = trendsToCsv(
      activeTableRows,
      tableTab === "species" ? "Species" : "Waterbody",
      activeTargetYear,
      baseLabel
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `tarp-${tableTab}-trends-${activeTargetYear}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const drillTitleParts = [
    drillSpecies === "All" ? "All Species" : drillSpecies,
    drillWaterbody === "All" ? "All Waterbodies" : drillWaterbody
  ];

  function renderMoverCard(
    title: string,
    rows: EntityTrendRow[],
    dimension: "species" | "waterbody"
  ) {
    return (
      <div className="card">
        <h3>{title}</h3>
        {rows.length ? (
          <table className="table">
            <thead>
              <tr>
                <th>{dimension === "species" ? "Species" : "Waterbody"}</th>
                <th>{activeTargetYear} vs {baseLabel}</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.name}
                  className="clickable-row"
                  title="Click to inspect year-by-year chart"
                  onClick={() =>
                    dimension === "species"
                      ? jumpToDrilldown(row.name, "All")
                      : jumpToDrilldown("All", row.name)
                  }
                >
                  <td>
                    <div>{row.name}</div>
                    {dimension === "species" && row.lengthDelta !== null && (
                      <div className="mover-row-meta">
                        Avg size {row.targetAvgLength?.toFixed(1)}" ({formatLengthDelta(row.lengthDelta)})
                      </div>
                    )}
                  </td>
                  <td>{row.targetCount} vs {row.baselineCount}</td>
                  <td>
                    <span className={pillClass(row.trendDirection)}>
                      {formatDeltaPill(row.countDelta, row.pctChange)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="label">No notable changes for this filter.</p>
        )}
      </div>
    );
  }

  return (
    <section>
      <div className="page-header">
        <h2>Trends &amp; Year-over-Year Changes</h2>
        <p>
          Track whether species and waterbodies are producing more or fewer TARP entries, getting bigger or smaller, or dropping off over time.
        </p>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="controls" style={{ marginBottom: coverage.isPartial ? 12 : 0 }}>
          <label htmlFor="trend-target-year">Target Year</label>
          <select
            id="trend-target-year"
            value={activeTargetYear}
            onChange={(event) => setTargetYear(Number(event.target.value))}
          >
            {descendingYears.map((year) => (
              <option key={year} value={year}>{year}</option>
            ))}
          </select>

          <label htmlFor="trend-baseline-mode">Compare Against</label>
          <select
            id="trend-baseline-mode"
            value={baselineMode}
            onChange={(event) => setBaselineMode(event.target.value as BaselineMode)}
          >
            <option value="avg3">Prior 3-Year Avg</option>
            <option value="avg5">Prior 5-Year Avg</option>
            <option value="prev1">Previous Year ({activeTargetYear - 1})</option>
          </select>

          {coverage.isPartial && cutoffLabel && (
            <label className="trend-checkbox">
              <input
                type="checkbox"
                checked={matchYtdCutoff}
                onChange={(event) => setMatchYtdCutoff(event.target.checked)}
              />
              <span>Match calendar cutoff (Jan 1 – {cutoffLabel})</span>
            </label>
          )}
        </div>

        {coverage.isPartial && (
          <div className="notice" style={{ marginBottom: 0 }}>
            {activeTargetYear} entries currently run through <strong>{coverage.maxDate}</strong> ({coverage.count} records).
            {matchYtdCutoff && cutoffLabel
              ? ` Comparing Jan 1 – ${cutoffLabel} across baseline years for an apples-to-apples check.`
              : " Comparing full baseline years against partial target-year data."}
          </div>
        )}
      </div>

      <div className="grid cols-2">
        {renderMoverCard("Rising Species", speciesMovers.risers, "species")}
        {renderMoverCard("Declining Species", speciesMovers.decliners, "species")}
        {renderMoverCard("Rising Waterbodies", waterbodyMovers.risers, "waterbody")}
        {renderMoverCard("Declining Waterbodies", waterbodyMovers.decliners, "waterbody")}
      </div>

      <div ref={drilldownRef} style={{ marginTop: 20 }}>
        <div className="card" style={{ marginBottom: 16 }}>
          <h3 style={{ marginBottom: 12 }}>Year-over-Year Drilldown</h3>
          <div className="controls" style={{ marginBottom: 0 }}>
            <label htmlFor="drill-species">Species</label>
            <select
              id="drill-species"
              value={drillSpecies}
              onChange={(event) => setDrillSpecies(event.target.value)}
            >
              <option value="All">All Species</option>
              {species.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>

            <label htmlFor="drill-waterbody">Waterbody</label>
            <select
              id="drill-waterbody"
              value={drillWaterbody}
              onChange={(event) => setDrillWaterbody(event.target.value)}
            >
              <option value="All">All Waterbodies</option>
              {waterbodies.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>

            {(drillSpecies !== "All" || drillWaterbody !== "All") && (
              <button
                type="button"
                onClick={() => {
                  setDrillSpecies("All");
                  setDrillWaterbody("All");
                }}
              >
                Reset Selection
              </button>
            )}
          </div>
        </div>

        <div className="grid cols-4" style={{ marginBottom: 16 }}>
          <div className="card">
            <div className="metric">{drillSummary.targetCount}</div>
            <div className="label">
              {activeTargetYear} catches ({formatSignedNumber(drillSummary.countDelta)} vs {baseLabel})
            </div>
          </div>
          <div className="card">
            <div className="metric">
              {drillSpecies === "All"
                ? "-"
                : drillSummary.targetAvgLength !== null
                  ? `${drillSummary.targetAvgLength.toFixed(1)}"`
                  : "No data"}
            </div>
            <div className="label">
              {drillSpecies === "All"
                ? "Select a species for size"
                : `${activeTargetYear} avg length (${formatLengthDelta(drillSummary.lengthDelta)})`}
            </div>
          </div>
          <div className="card">
            <div className="metric">
              {drillSummary.peakYear !== null ? `${drillSummary.peakYear}` : "-"}
            </div>
            <div className="label">
              Peak year ({drillSummary.peakCount} catches)
            </div>
          </div>
          <div className="card">
            <div className="metric">{drillSummary.allTimeCount}</div>
            <div className="label">
              All-time catches (last seen: {drillSummary.lastSeenYear ?? "-"})
            </div>
          </div>
        </div>

        <YearlyTrendChart
          title={`Yearly Trend: ${drillTitleParts.join(" on ")}`}
          subtitle="Click any species, waterbody, or watchlist row on this page to update this chart."
          data={yearlySeries}
          showLengthLines={drillSpecies !== "All"}
        />
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>Sharp Drop-offs / &ldquo;Gone Quiet&rdquo; Watchlist</h3>
        <p className="label" style={{ marginTop: 0 }}>
          Species &amp; waterbody pairings that historically averaged at least 1.5 catches/year (15+ all-time) but fell to near zero in {activeTargetYear - 1}–{activeTargetYear}. Click a row to inspect its chart.
        </p>
        {dropoffs.length ? (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Species</th>
                  <th>Waterbody</th>
                  <th>Peak Year</th>
                  <th>Prior Avg/Yr</th>
                  <th>Last 2 Yrs</th>
                  <th>All-Time</th>
                  <th>Last Seen</th>
                </tr>
              </thead>
              <tbody>
                {dropoffs.map((alert) => (
                  <tr
                    key={`${alert.species}-${alert.waterbody}`}
                    className="clickable-row"
                    title="Click to inspect year-by-year chart"
                    onClick={() => jumpToDrilldown(alert.species, alert.waterbody)}
                  >
                    <td>{alert.species}</td>
                    <td>{alert.waterbody}</td>
                    <td>{alert.peakYear} ({alert.peakCount})</td>
                    <td>{alert.priorAvgPerYear}/yr</td>
                    <td>
                      <span className="trend-pill trend-pill-down">
                        {alert.recent2YrTotal} ({alert.targetYearCount} in {activeTargetYear})
                      </span>
                    </td>
                    <td>{alert.historicalTotal}</td>
                    <td>{alert.lastSeenYear ?? "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="label">No sharp drop-offs detected.</p>
        )}
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>Full Year-over-Year Comparison</h3>
        <div className="controls">
          <button
            type="button"
            className={tableTab === "species" ? "btn-active" : ""}
            onClick={() => setTableTab("species")}
          >
            Species ({speciesTrends.length})
          </button>
          <button
            type="button"
            className={tableTab === "waterbody" ? "btn-active" : ""}
            onClick={() => setTableTab("waterbody")}
          >
            Waterbodies ({waterbodyTrends.length})
          </button>

          <input
            type="search"
            className="trend-input"
            placeholder={`Search ${tableTab === "species" ? "species" : "waterbodies"}...`}
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />

          <select
            aria-label="Minimum catches filter"
            value={minActivity}
            onChange={(event) => setMinActivity(Number(event.target.value))}
          >
            <option value={0}>All activity</option>
            <option value={3}>3+ catches</option>
            <option value={10}>10+ catches</option>
          </select>

          <select
            aria-label="Sort trends"
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value as SortKey)}
          >
            <option value="deltaDesc">Biggest Increase</option>
            <option value="deltaAsc">Biggest Decline</option>
            <option value="pctDesc">Highest % Increase</option>
            <option value="pctAsc">Largest % Decline</option>
            <option value="countDesc">Most {activeTargetYear} Catches</option>
            <option value="sizeDesc">Biggest Avg Size Gain</option>
            <option value="sizeAsc">Biggest Avg Size Drop</option>
            <option value="name">Name (A–Z)</option>
          </select>

          <button type="button" onClick={handleExportCsv}>
            Export CSV
          </button>
        </div>

        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>{tableTab === "species" ? "Species" : "Waterbody"}</th>
                <th>{activeTargetYear}</th>
                <th>{activeTargetYear - 1}</th>
                <th>{baseLabel}</th>
                <th>Change</th>
                <th>{tableTab === "species" ? "Avg Length (Delta)" : "Max Length"}</th>
                <th>All-Time</th>
              </tr>
            </thead>
            <tbody>
              {activeTableRows.map((row) => (
                <tr
                  key={row.name}
                  className="clickable-row"
                  title="Click to inspect year-by-year chart"
                  onClick={() =>
                    tableTab === "species"
                      ? jumpToDrilldown(row.name, "All")
                      : jumpToDrilldown("All", row.name)
                  }
                >
                  <td>{row.name}</td>
                  <td>{row.targetCount}</td>
                  <td>{row.prevYearCount}</td>
                  <td>{row.baselineCount}</td>
                  <td>
                    <span className={pillClass(row.trendDirection)}>
                      {formatDeltaPill(row.countDelta, row.pctChange)}
                    </span>
                  </td>
                  <td>
                    {tableTab === "species"
                      ? row.targetAvgLength !== null
                        ? `${row.targetAvgLength.toFixed(1)}" (${formatLengthDelta(row.lengthDelta)})`
                        : "-"
                      : row.targetMaxLength !== null
                        ? `${row.targetMaxLength.toFixed(1)}"`
                        : "-"}
                  </td>
                  <td>{row.allTimeCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
