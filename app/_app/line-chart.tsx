"use client";

import { useId } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type ChartPoint = { date: string; value: number; dot?: number };

/** "2026-01-05" as a local date. Date.parse would read it as UTC and could show the day before. */
export function formatDay(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

const TEXT = "var(--color-muted)";

/** One series, one axis. `dot` adds the raw readings behind an average line. */
export function TrendChart({
  title,
  points,
  format,
  dotLabel,
}: {
  title: string;
  points: ChartPoint[];
  format: (value: number) => string;
  dotLabel?: string;
}) {
  const fill = useId();
  // Each session gets its own slot, so two on the same date don't overlap.
  const data = points.map((point, slot) => ({ ...point, slot }));
  const latest = points.at(-1);
  if (!latest) return null;
  return (
    <figure>
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="text-muted">{title}</span>
        <span className="numeral text-4xl">{format(latest.value)}</span>
      </figcaption>
      {points.length > 1 ? (
        <div className="mt-2 h-52" role="img" aria-label={`${title} over ${points.length} entries. The numbers are listed below.`}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 10, right: 12, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="var(--color-accent)" stopOpacity={0.5} />
                  <stop offset="1" stopColor="var(--color-accent)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid horizontal={false} strokeDasharray="5 6" stroke="var(--color-line)" strokeOpacity={0.45} />
              <XAxis
                dataKey="slot"
                tickFormatter={(slot: number) => (data[slot] ? formatDay(data[slot].date) : "")}
                tick={{ fill: TEXT, fontSize: 13 }}
                tickLine={false}
                axisLine={false}
                minTickGap={32}
                tickMargin={8}
              />
              <YAxis
                width={44}
                domain={["auto", "auto"]}
                tickCount={4}
                allowDecimals={false}
                tick={{ fill: TEXT, fontSize: 13 }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                cursor={{ stroke: "var(--color-muted)", strokeWidth: 1 }}
                isAnimationActive={false}
                content={({ active, payload }) => {
                  const point = payload?.[0]?.payload as ChartPoint | undefined;
                  if (!active || !point) return null;
                  return (
                    <div className="rounded-lg border border-line bg-bg px-3 py-2">
                      <p className="text-sm text-muted">{formatDay(point.date)}</p>
                      <p className="font-bold tabular-nums">{format(point.value)}</p>
                      {dotLabel && point.dot !== undefined && (
                        <p className="text-sm tabular-nums">
                          {dotLabel}: {format(point.dot)}
                        </p>
                      )}
                    </div>
                  );
                }}
              />
              {dotLabel && (
                <Line
                  dataKey="dot"
                  stroke="none"
                  dot={{ r: 3, fill: "var(--color-line)", stroke: "none" }}
                  activeDot={false}
                  isAnimationActive={false}
                />
              )}
              <Area
                dataKey="value"
                fill={`url(#${fill})`}
                stroke="var(--color-accent)"
                strokeWidth={2}
                dot={
                  dotLabel || points.length > 20
                    ? false
                    : { r: 4, fill: "var(--color-accent)", stroke: "var(--color-surface)", strokeWidth: 2 }
                }
                activeDot={{ r: 6, stroke: "var(--color-surface)", strokeWidth: 2 }}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="mt-2 text-muted">One more entry and you&apos;ll see a chart here.</p>
      )}
    </figure>
  );
}

export function NumbersTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <details className="mt-3">
      <summary className="flex min-h-12 cursor-pointer list-none items-center font-semibold underline underline-offset-4 [&::-webkit-details-marker]:hidden">
        Show the numbers
      </summary>
      <table className="w-full text-left tabular-nums">
        <thead className="text-muted">
          <tr>
            {head.map((label) => (
              <th key={label} className="py-1 font-semibold">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-t border-line/40">
              {row.map((cell, j) => (
                <td key={j} className="py-1.5">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
