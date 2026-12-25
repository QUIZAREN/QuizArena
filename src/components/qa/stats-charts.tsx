import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  usePrefersReducedMotion,
  type GroupComparisonPoint,
  type QuizComparisonPoint,
  type ScoreEvolutionPoint,
} from "./stats-ui";

const evolutionConfig: ChartConfig = {
  average: {
    label: "Moyenne (%)",
    color: "var(--primary)",
  },
};

export function ScoreEvolutionChart({ data }: { data: ScoreEvolutionPoint[] }) {
  const reducedMotion = usePrefersReducedMotion();
  return (
    <ChartContainer config={evolutionConfig} className="h-[250px] w-full">
      <AreaChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
        <defs>
          <linearGradient id="qaScoreGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.28} />
            <stop offset="95%" stopColor="var(--primary)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis domain={[0, 100]} tickLine={false} axisLine={false} unit="%" />
        <ChartTooltip
          content={
            <ChartTooltipContent
              formatter={(value, _name, item) => (
                <div className="flex flex-col gap-0.5">
                  <span className="font-semibold">{value} %</span>
                  <span className="text-xs text-muted-foreground">
                    {(item.payload as ScoreEvolutionPoint).note20}/20 ·{" "}
                    {(item.payload as ScoreEvolutionPoint).count} copie(s)
                  </span>
                </div>
              )}
            />
          }
        />
        <Area
          type="monotone"
          dataKey="average"
          stroke="var(--primary)"
          strokeWidth={2.5}
          fill="url(#qaScoreGradient)"
          isAnimationActive={!reducedMotion}
          animationDuration={550}
        />
      </AreaChart>
    </ChartContainer>
  );
}

const distributionConfig: ChartConfig = {
  count: {
    label: "Copies",
    color: "var(--primary)",
  },
};

export function QuizDistributionChart({ data }: { data: { label: string; count: number }[] }) {
  const reducedMotion = usePrefersReducedMotion();
  return (
    <ChartContainer config={distributionConfig} className="h-[240px] w-full">
      <BarChart data={data} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar
          dataKey="count"
          fill="var(--primary)"
          radius={[8, 8, 0, 0]}
          isAnimationActive={!reducedMotion}
          animationDuration={500}
        />
      </BarChart>
    </ChartContainer>
  );
}

const comparisonConfig: ChartConfig = {
  average: {
    label: "Moyenne (%)",
    color: "var(--primary)",
  },
  passRate: {
    label: "Réussite (%)",
    color: "var(--success)",
  },
};

export function QuizComparisonChart({ data }: { data: QuizComparisonPoint[] }) {
  const reducedMotion = usePrefersReducedMotion();
  return (
    <ChartContainer config={comparisonConfig} className="h-[250px] w-full">
      <BarChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey="shortTitle" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis domain={[0, 100]} tickLine={false} axisLine={false} unit="%" />
        <ChartTooltip
          content={
            <ChartTooltipContent
              labelFormatter={(_label, payload) => {
                const first = payload?.[0]?.payload as QuizComparisonPoint | undefined;
                return first?.title ?? "";
              }}
            />
          }
        />
        <Bar
          dataKey="average"
          fill="var(--primary)"
          radius={[6, 6, 0, 0]}
          isAnimationActive={!reducedMotion}
          animationDuration={500}
        />
        <Bar
          dataKey="passRate"
          fill="var(--success)"
          radius={[6, 6, 0, 0]}
          isAnimationActive={!reducedMotion}
          animationDuration={500}
        />
      </BarChart>
    </ChartContainer>
  );
}

export function GroupComparisonChart({ data }: { data: GroupComparisonPoint[] }) {
  const reducedMotion = usePrefersReducedMotion();
  return (
    <ChartContainer config={comparisonConfig} className="h-[250px] w-full">
      <BarChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis domain={[0, 100]} tickLine={false} axisLine={false} unit="%" />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar
          dataKey="average"
          fill="var(--primary)"
          radius={[6, 6, 0, 0]}
          isAnimationActive={!reducedMotion}
          animationDuration={500}
        />
        <Bar
          dataKey="passRate"
          fill="var(--success)"
          radius={[6, 6, 0, 0]}
          isAnimationActive={!reducedMotion}
          animationDuration={500}
        />
      </BarChart>
    </ChartContainer>
  );
}

export interface StudentEvolutionPoint {
  label: string;
  quizTitle: string;
  score: number;
  note20: number;
}

const studentEvoConfig: ChartConfig = {
  score: {
    label: "Score (%)",
    color: "var(--primary)",
  },
};

export function StudentEvolutionChart({ data }: { data: StudentEvolutionPoint[] }) {
  const reducedMotion = usePrefersReducedMotion();
  return (
    <ChartContainer config={studentEvoConfig} className="h-[220px] w-full">
      <AreaChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
        <defs>
          <linearGradient id="qaStudentScoreGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.28} />
            <stop offset="95%" stopColor="var(--primary)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis domain={[0, 100]} tickLine={false} axisLine={false} unit="%" />
        <ChartTooltip
          content={
            <ChartTooltipContent
              formatter={(value, _name, item) => (
                <div className="flex flex-col gap-0.5">
                  <span className="font-semibold">
                    {value} % ({(item.payload as StudentEvolutionPoint).note20}/20)
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {(item.payload as StudentEvolutionPoint).quizTitle}
                  </span>
                </div>
              )}
            />
          }
        />
        <Area
          type="monotone"
          dataKey="score"
          stroke="var(--primary)"
          strokeWidth={2.5}
          fill="url(#qaStudentScoreGradient)"
          isAnimationActive={!reducedMotion}
          animationDuration={550}
        />
      </AreaChart>
    </ChartContainer>
  );
}
