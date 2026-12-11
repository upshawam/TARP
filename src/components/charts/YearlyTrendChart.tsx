import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import type { YearlyPoint } from "../../lib/analysis/trends";

type Props = {
  title: string;
  subtitle?: string;
  data: YearlyPoint[];
  showLengthLines: boolean;
};

export default function YearlyTrendChart({
  title,
  subtitle,
  data,
  showLengthLines
}: Props) {
  return (
    <div className="card">
      <h3>{title}</h3>
      {subtitle && <p className="label" style={{ marginTop: 0 }}>{subtitle}</p>}
      {!showLengthLines && (
        <p className="label" style={{ marginTop: 0 }}>
          Select a specific species to overlay average &amp; max fish length over time.
        </p>
      )}
      {data.length ? (
        <div style={{ height: 320 }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 10 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="year" />
              <YAxis yAxisId="count" allowDecimals={false} />
              {showLengthLines && (
                <YAxis
                  yAxisId="length"
                  orientation="right"
                  unit='"'
                  domain={["auto", "auto"]}
                />
              )}
              <Tooltip />
              <Legend />
              <Bar
                yAxisId="count"
                dataKey="count"
                name="Catches"
                fill="#2e4937"
                radius={[4, 4, 0, 0]}
              />
              {showLengthLines && (
                <Line
                  yAxisId="length"
                  type="monotone"
                  dataKey="avgLength"
                  name="Avg Length (in)"
                  stroke="#c47b2b"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  connectNulls
                />
              )}
              {showLengthLines && (
                <Line
                  yAxisId="length"
                  type="monotone"
                  dataKey="maxLength"
                  name="Max Length (in)"
                  stroke="#3b6ea5"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={{ r: 2 }}
                  connectNulls
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="label">No yearly data yet.</p>
      )}
    </div>
  );
}
