import { bestView, describeTargets, listMuscles, type Muscle, type Targets } from "@/lib/muscles";

type Shape = [muscle: Muscle | null, path: string];

// Our own drawing. Each path is the right-hand half of a 100 wide, 220 tall figure, mirrored at x = 50.
const LIMBS: Shape[] = [
  [null, "M50 3Q58 3 58.6 11Q58.6 20 54.5 24.5Q52.5 26.5 50 26.5Z"],
  ["forearms", "M75.6 79.5Q79 81.5 82.3 77.5Q86.6 84 87.3 94Q87.8 101 87.2 106L83 107Q78 96 75.6 79.5Z"],
  [null, "M83.2 109L87.6 108Q91.2 113 90.4 120Q88.6 125.5 86 122.5Q82.6 116 83.2 109Z"],
];
const FRONT: Shape[] = [
  ...LIMBS,
  [null, "M50 28.5Q53.5 28 55.6 25.5L56 31.5Q53 34 50 35.5Z"],
  ["traps", "M57.4 29Q61 33.6 69 36Q63 38 58 37.6Q54.5 37 52.4 35.4Q56 33 57.4 29Z"],
  ["front-delts", "M65.4 38.6Q71.4 38 74 42.4Q76 48 75 54Q71.6 51.4 70 47Q68 42.4 62.6 40Z"],
  ["side-delts", "M73 38.4Q80.6 40 81.4 49Q81.4 54 79.4 58Q77.6 57 76.4 54.8Q77.6 47 75.4 42Q74.6 40 73 38.4Z"],
  ["chest", "M50.8 40.4Q57 37.8 62.4 41.2Q67.8 44.4 69.6 50.4Q69 58 62 60.4Q55 61.4 50.8 58Z"],
  ["biceps", "M72.4 54.6Q77 57 79.6 60.4Q82.2 67 80.8 76Q78 79.4 75.4 76.4Q71.4 66 72.4 54.6Z"],
  ["abs", "M50.8 61.4Q55 63.4 58.8 62.6L58.8 70.4Q55 72 50.8 71.4Z"],
  ["abs", "M50.8 73Q55 73.8 58.8 72.2L59 81.2Q55 82.8 50.8 82Z"],
  ["abs", "M50.8 83.8Q55 84.4 59.2 83Q60 95 56.6 103Q53.6 109 50.8 110.4Z"],
  ["obliques", "M60.6 63Q66 62 69.2 57.4Q69.8 66 67.4 76Q66.8 86 69 93.4L61.4 101Q61.8 90 60.8 80Z"],
  ["quads", "M70.6 96Q76.4 110 75.2 126Q74 138 70.4 146Q69.8 130 68.4 118Q67.6 106 66.4 100.4Z"],
  ["quads", "M64.6 102Q67 114 68 128Q68.6 140 67.6 148Q63 147.6 61 139Q57 128 57.6 118Q59.4 109 64.6 102Z"],
  ["inner-thighs", "M59 107Q56 114 55.8 128Q52.6 120 51 112.6Q55 111 59 107Z"],
  [null, "M62 151Q66 149 70.4 150Q71.6 155 69.6 159.4Q66 161 62.6 159Q61 155 62 151Z"],
  [null, "M61.6 161.4Q64.4 163 65.6 170Q66 184 65.4 197Q61.4 186 60 176Q59.4 167 61.6 161.4Z"],
  [null, "M70.8 161Q74.2 170 72.8 181Q71 193 69.4 200Q68 186 68.2 172Q68.8 164 70.8 161Z"],
  [null, "M65 205L69.6 205Q73.8 211 74.2 215Q69 218 64 215.6Z"],
];
const BACK: Shape[] = [
  ...LIMBS,
  ["traps", "M50 28.5Q53.5 28 55.4 25.5Q56.6 32 67 36.4Q60 42 57 52Q54 62 50.6 70L50 70Z"],
  ["rear-delts", "M68.4 37.4Q77.4 37.4 80.4 44Q81.8 51 79.6 58Q73 53 64.2 45.6Q64.4 41 68.4 37.4Z"],
  ["upper-back", "M62.6 47.2Q69 52 73 55.4Q72 61 68 62.6Q62 60.4 58 56.6Q59.6 51 62.6 47.2Z"],
  ["lats", "M57 58.6Q63 63.4 71 64.2Q71 74 66.6 82Q60 88 55.4 90Q54.4 78 52.4 70.4Q55 65 57 58.6Z"],
  ["lower-back", "M50.8 74Q53 82 53.6 92Q60 90 65.4 85.4Q65.6 92 67.4 96Q58 96 50.8 102Z"],
  ["triceps", "M74.6 56.4Q78 58.4 80.2 61Q83.2 69 81.8 77Q78.6 79.4 76 77Q72.4 68 74.6 56.4Z"],
  ["glutes", "M50.8 104.4Q58 97.8 67.6 98.2Q74.4 104 73.8 114Q70 122 61 122Q53 121 50.8 115Z"],
  ["hamstrings", "M74.4 118Q76.4 132 72.6 148Q69.6 150 68 146Q66.6 134 67.2 123.6Q71.4 122 74.4 118Z"],
  ["hamstrings", "M55.4 122.4Q60 124.6 65.2 124Q64.8 136 65.8 149Q62.6 152 61 147Q56 134 55.4 122.4Z"],
  ["calves", "M67.6 153.4Q73 156 74.4 167Q74.6 178 71 185Q67.8 180 67.4 169Z"],
  ["calves", "M65.6 153.4Q60.6 157 59.6 167Q59.6 180 63.2 186.4Q66 180 65.8 169Z"],
  [null, "M64.6 189Q67 183 70 188L69.2 204L65 204Z"],
  [null, "M64.6 206L69.6 206Q72.4 211 72 215Q68 217 64 215Z"],
];

const VIEWS = { full: "7 0 86 220", upper: "10 24 80 80", lower: "10 92 80 80", tall: "15 94 70 124" };

const byRole = (targets: Targets) => (muscle: Muscle) =>
  targets.main.includes(muscle)
    ? "fill-accent"
    : targets.also.includes(muscle)
      ? "fill-accent-soft"
      : undefined;

function Figure({
  side,
  paint,
  view,
  className,
}: {
  side: "front" | "back";
  paint: (muscle: Muscle) => string | undefined;
  view: keyof typeof VIEWS;
  className?: string;
}) {
  const half = (side === "front" ? FRONT : BACK).map(([muscle, path], i) => (
    <path
      key={i}
      d={path}
      className={(muscle && paint(muscle)) ?? "fill-body"}
    />
  ));
  return (
    <svg aria-hidden viewBox={VIEWS[view]} className={className}>
      <g>{half}</g>
      <g transform="translate(100 0) scale(-1 1)">{half}</g>
    </svg>
  );
}

/** Front and back, with the worked muscles lit up. */
export function BodyMap({ targets, className = "h-64" }: { targets: Targets; className?: string }) {
  return (
    <div role="img" aria-label={describeTargets(targets)} className={`flex justify-center gap-3 ${className}`}>
      <Figure side="front" paint={byRole(targets)} view="full" className="h-full" />
      <Figure side="back" paint={byRole(targets)} view="full" className="h-full" />
    </div>
  );
}

/** Least to most trained. Written out in full so Tailwind finds them. */
export const HEAT = [
  { fill: "fill-heat-1", dot: "bg-heat-1" },
  { fill: "fill-heat-2", dot: "bg-heat-2" },
  { fill: "fill-heat-3", dot: "bg-heat-3" },
  { fill: "fill-heat-4", dot: "bg-heat-4" },
  { fill: "fill-heat-5", dot: "bg-heat-5" },
] as const;

/** Front and back, each muscle shaded by how much it was trained. */
export function HeatMap({
  muscles,
  className,
}: {
  muscles: { muscle: Muscle; sets: number; level: number }[];
  className: string;
}) {
  const paint = (muscle: Muscle) => {
    const level = muscles.find((m) => m.muscle === muscle)?.level;
    return level ? HEAT[level - 1].fill : undefined;
  };
  const label = muscles.length
    ? `Most to least trained: ${listMuscles(muscles.map((m) => m.muscle))}.`
    : "No muscles trained.";
  return (
    <div role="img" aria-label={label} className={`flex justify-center gap-3 ${className}`}>
      <Figure side="front" paint={paint} view="full" className="h-full" />
      <Figure side="back" paint={paint} view="full" className="h-full" />
    </div>
  );
}

/** A close-up of the main muscle. The exercise is always named beside it, so it's decoration. */
export function MuscleThumb({ targets, className = "size-16" }: { targets: Targets; className?: string }) {
  const { side, half } = bestView(targets);
  // Calves sit too low for the usual close-up.
  const view = targets.main[0] === "calves" ? "tall" : half;
  return <Figure side={side} paint={byRole(targets)} view={view} className={`shrink-0 ${className}`} />;
}
