import { useEffect, useState } from "react";
import { midiToName } from "@/lib/music";

function useRecharts() {
  const [mod, setMod] = useState<typeof import("recharts") | null>(null);
  useEffect(() => {
    let live = true;
    void import("recharts").then((m) => {
      if (live) setMod(m);
    });
    return () => {
      live = false;
    };
  }, []);
  return mod;
}

function Waiting({ label }: { label: string }) {
  return <div className="flex h-52 items-center justify-center text-sm text-muted">{label}</div>;
}

export function CentsChart({ data }: { data: { t: number; cents: number }[] }) {
  const R = useRecharts();
  if (data.length < 2) return <Waiting label="Not enough pitched moments to graph." />;
  if (!R) return <Waiting label="Drawing the cents curve…" />;
  const { ResponsiveContainer, LineChart, Line, XAxis, YAxis, ReferenceLine, Tooltip } = R;
  return (
    <div className="h-52 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
          <XAxis
            dataKey="t"
            tickFormatter={(v) => `${(Number(v) / 1000).toFixed(1)}s`}
            stroke="var(--muted)"
            fontSize={12}
            tickLine={false}
            axisLine={false}
            minTickGap={40}
          />
          <YAxis
            domain={[-100, 100]}
            stroke="var(--muted)"
            fontSize={12}
            tickLine={false}
            axisLine={false}
            width={36}
          />
          <ReferenceLine y={0} stroke="var(--line)" />
          <ReferenceLine y={50} stroke="var(--line)" strokeDasharray="3 3" />
          <ReferenceLine y={-50} stroke="var(--line)" strokeDasharray="3 3" />
          <Tooltip
            contentStyle={{
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: 12,
              color: "var(--fg)",
            }}
            formatter={(value) => [`${Math.round(Number(value))} cents`, "Error"]}
            labelFormatter={(label) => `${(Number(label) / 1000).toFixed(2)}s`}
          />
          <Line
            type="monotone"
            dataKey="cents"
            stroke="var(--primary)"
            dot={false}
            strokeWidth={2}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function RangeChart({ data }: { data: { day: string; low: number; high: number }[] }) {
  const R = useRecharts();
  if (data.length < 1) return <Waiting label="A range sweep or a finished take will draw this." />;
  if (!R) return <Waiting label="Drawing your range…" />;
  const { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip } = R;
  const midis = data.flatMap((d) => [d.low, d.high]);
  const min = Math.floor(Math.min(...midis) - 1);
  const max = Math.ceil(Math.max(...midis) + 1);
  return (
    <div className="h-56 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
          <XAxis dataKey="day" stroke="var(--muted)" fontSize={12} tickLine={false} axisLine={false} />
          <YAxis
            domain={[min, max]}
            stroke="var(--muted)"
            fontSize={12}
            tickLine={false}
            axisLine={false}
            width={44}
            tickFormatter={(v) => midiToName(Number(v))}
          />
          <Tooltip
            contentStyle={{
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: 12,
              color: "var(--fg)",
            }}
            formatter={(value, name) => [midiToName(Number(value)), name === "high" ? "Top" : "Bottom"]}
          />
          <Line type="monotone" dataKey="low" stroke="var(--clay)" dot={false} strokeWidth={2} isAnimationActive={false} />
          <Line type="monotone" dataKey="high" stroke="var(--primary)" dot={false} strokeWidth={2} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
