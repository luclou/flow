import React, { useMemo } from "react";
import { Area, RESPONSIBILITY_RINGS, Responsibility, Task } from "@/src/types";
import { dueState } from "@/src/lib/dates";
import { cn } from "@/src/lib/utils";

/**
 * The wheel itself: areas are slices, responsibility is rings, tasks are dots.
 * Pure — it takes data and callbacks, never fetches. Keeping it off the network
 * is what makes the geometry testable on its own.
 */

/** Ring boundaries, centre outwards. The 40 leaves the middle empty. */
const R = [40, 111, 182, 253, 324];
/** Degrees of breathing room between slices. */
const GAP = 1.6;
/**
 * An empty wedge kept at twelve o'clock. Nothing is ever drawn in it: it is the
 * radial axis, and the ring names sit there. Without it the only cue for what
 * each ring meant was a gradient of opacity, which is not readable — and
 * labelling the rings on top of the slices would have covered the very dots the
 * wheel exists to show.
 */
const AXIS = 22;
/** Beyond this many tasks a cell shows a count instead of dots. */
const COLLAPSE_AT = 5;
/** No slice narrower than this, so an empty area stays visible and droppable. */
const MIN_SPAN = 14;

/** 0° at the top, going clockwise. */
const pt = (r: number, a: number): readonly [number, number] => {
  const t = ((a - 90) * Math.PI) / 180;
  return [r * Math.cos(t), r * Math.sin(t)] as const;
};

function arcPath(r1: number, r2: number, a1: number, a2: number) {
  const [x1, y1] = pt(r2, a1);
  const [x2, y2] = pt(r2, a2);
  const [x3, y3] = pt(r1, a2);
  const [x4, y4] = pt(r1, a1);
  const large = a2 - a1 > 180 ? 1 : 0;
  return `M${x1} ${y1} A${r2} ${r2} 0 ${large} 1 ${x2} ${y2} L${x3} ${y3} A${r1} ${r1} 0 ${large} 0 ${x4} ${y4} Z`;
}

/** Inner rings read stronger: the closer to the centre, the more it is yours. */
const RING_OPACITY = [0.62, 0.42, 0.25, 0.12];

export type Cell = { areaId: string; ring: Responsibility };

/**
 * How a dot reads. The prototype's four states included "em curso", which came
 * from a kanban column the Flow data model has no equivalent of — nothing ever
 * sets status "doing". Swapped for "hoje", which keeps the four-way split using
 * a signal Flow actually has, and matches the golden halo used elsewhere.
 */
export type DotState = "done" | "overdue" | "today" | "todo";

export const dotState = (task: Task): DotState => {
  if (task.status === "done") return "done";
  if (!task.dueDate) return "todo";
  const s = dueState(task.dueDate, task.status);
  return s === "overdue" ? "overdue" : s === "today" ? "today" : "todo";
};

const cellKey = (areaId: string, ring: number) => `${areaId}:${ring}`;

interface TaskWheelProps {
  areas: Area[];
  /** Already decrypted for display. */
  tasks: Task[];
  dense: boolean;
  selected: Cell | null;
  picked: string | null;
  onHoverCell: (cell: Cell | null) => void;
  /** The dot under the pointer, so the status line can name it. */
  onHoverTask: (task: Task | null) => void;
  onActivateCell: (cell: Cell) => void;
  /** A dot was clicked with nothing waiting to be allocated. */
  onOpenTask: (task: Task) => void;
  /** A task id dropped onto a cell. */
  onDropTask: (taskId: string, cell: Cell) => void;
}

export const TaskWheel: React.FC<TaskWheelProps> = ({
  areas,
  tasks,
  dense,
  selected,
  picked,
  onHoverCell,
  onHoverTask,
  onActivateCell,
  onOpenTask,
  onDropTask,
}) => {
  // Grouped once per render. Filtering per cell would walk the task list 20
  // times, which the Pi 2 does not need to be doing on every hover.
  const byCell = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of tasks) {
      if (!t.areaId || t.responsibility == null) continue;
      const k = cellKey(t.areaId, t.responsibility);
      const list = map.get(k);
      if (list) list.push(t);
      else map.set(k, [t]);
    }
    // Most urgent first, so the eye finds the pressing work at the start of the
    // slice. No date sorts last.
    for (const list of map.values()) {
      list.sort((a, b) => (a.dueDate ?? Infinity) - (b.dueDate ?? Infinity));
    }
    return map;
  }, [tasks]);

  /**
   * Slice widths follow the workload: an area with a third of the tasks takes a
   * third of the wheel. Every area first gets MIN_SPAN so an empty one does not
   * collapse to an invisible sliver you cannot drop onto; the rest is shared in
   * proportion. With no tasks at all it falls back to equal slices.
   */
  const layout = useMemo(() => {
    const usable = 360 - AXIS;
    const counts = areas.map((a) =>
      tasks.reduce((n, t) => n + (t.areaId === a.id && t.responsibility != null ? 1 : 0), 0),
    );
    const total = counts.reduce((a, b) => a + b, 0);

    const floor = Math.min(MIN_SPAN, usable / Math.max(areas.length, 1));
    const shared = usable - floor * areas.length;
    const spans = counts.map((c) =>
      total > 0 ? floor + (shared * c) / total : usable / Math.max(areas.length, 1),
    );

    let cursor = AXIS / 2;
    return areas.map((area, i) => {
      const a1 = cursor;
      const a2 = cursor + spans[i];
      cursor = a2;
      return {
        area,
        count: counts[i],
        percent: total > 0 ? Math.round((counts[i] / total) * 100) : 0,
        a1,
        a2,
      };
    });
  }, [areas, tasks]);

  const maxCount = useMemo(() => {
    let m = 0;
    for (const l of byCell.values()) m = Math.max(m, l.length);
    return m;
  }, [byCell]);

  if (areas.length === 0) return null;

  return (
    <svg
      viewBox="-470 -430 940 850"
      className="w-full h-auto overflow-visible text-slate-900 dark:text-slate-100"
      role="img"
      aria-label="Roda de responsabilidade"
    >
      {layout.map(({ area, count, percent, a1: sliceStart, a2: sliceEnd }) => {
        const a1 = sliceStart + GAP / 2;
        const a2 = sliceEnd - GAP / 2;
        if (a2 <= a1) return null;

        return (
          <g key={area.id}>
            {RESPONSIBILITY_RINGS.map(({ value: ring, name: ringName }) => {
              const cellTasks = byCell.get(cellKey(area.id, ring)) ?? [];
              const n = cellTasks.length;
              const isSelected = selected?.areaId === area.id && selected?.ring === ring;

              const fill = dense ? "currentColor" : area.color;
              const fillOpacity = dense
                ? maxCount > 0
                  ? 0.06 + 0.5 * (n / maxCount)
                  : 0.06
                : RING_OPACITY[ring];

              return (
                <g key={ring}>
                  <path
                    d={arcPath(R[ring], R[ring + 1], a1, a2)}
                    fill={fill}
                    fillOpacity={fillOpacity}
                    stroke="currentColor"
                    strokeOpacity={isSelected ? 0.9 : 0.12}
                    strokeWidth={isSelected ? 3 : 1}
                    className="cursor-pointer transition-opacity duration-150"
                    onMouseEnter={() => onHoverCell({ areaId: area.id, ring })}
                    onMouseLeave={() => onHoverCell(null)}
                    onClick={() => onActivateCell({ areaId: area.id, ring })}
                    onDragOver={(e) => {
                      if (picked || e.dataTransfer.types.includes("text/plain")) e.preventDefault();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const id = e.dataTransfer.getData("text/plain");
                      if (id) onDropTask(id, { areaId: area.id, ring });
                    }}
                  >
                    <title>{`${area.name} / ${ringName} — ${n} tarefa${n === 1 ? "" : "s"}`}</title>
                  </path>

                  {n > 0 && (dense || n > COLLAPSE_AT) ? (
                    <text
                      {...(() => {
                        const [x, y] = pt((R[ring] + R[ring + 1]) / 2, (a1 + a2) / 2);
                        return { x, y };
                      })()}
                      textAnchor="middle"
                      dominantBaseline="central"
                      className="pointer-events-none fill-current font-mono"
                      fontSize={19}
                    >
                      {n}
                    </text>
                  ) : (
                    cellTasks.map((t, k) => {
                      const mid = (R[ring] + R[ring + 1]) / 2;
                      const r = n > 2 ? mid + (k % 2 === 0 ? -11 : 11) : mid;
                      const a = a1 + ((a2 - a1) * (k + 1)) / (n + 1);
                      const [x, y] = pt(r, a);
                      const st = dotState(t);
                      return (
                        <circle
                          key={t.id}
                          cx={x}
                          cy={y}
                          r={st === "done" ? 5 : 7}
                          className={cn(
                            "cursor-pointer",
                            st === "done" && "fill-slate-300 dark:fill-slate-600",
                            st === "today" && "fill-slate-900 dark:fill-slate-100",
                            st === "overdue" && "fill-white dark:fill-slate-950",
                            st === "todo" && "fill-white dark:fill-slate-950",
                          )}
                          stroke={st === "overdue" ? "#dc2626" : "currentColor"}
                          strokeWidth={st === "overdue" ? 3 : st === "todo" ? 2 : 0}
                          strokeOpacity={st === "overdue" ? 1 : 0.75}
                          onMouseEnter={() => {
                            onHoverCell({ areaId: area.id, ring });
                            onHoverTask(t);
                          }}
                          onMouseLeave={() => onHoverTask(null)}
                          // With a task waiting to be allocated the dot is just
                          // part of its cell; otherwise it is the task itself.
                          onClick={(e) => {
                            e.stopPropagation();
                            if (picked) onActivateCell({ areaId: area.id, ring });
                            else onOpenTask(t);
                          }}
                          onDragOver={(e) => {
                            if (picked || e.dataTransfer.types.includes("text/plain")) e.preventDefault();
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            const id = e.dataTransfer.getData("text/plain");
                            if (id) onDropTask(id, { areaId: area.id, ring });
                          }}
                        >
                          <title>{t.title}</title>
                        </circle>
                      );
                    })
                  )}
                </g>
              );
            })}

            {/* Area label, outside the outer ring, with its share of the load. */}
            {(() => {
              const [x, y] = pt(346, (a1 + a2) / 2);
              const anchor = x > 10 ? "start" : x < -10 ? "end" : "middle";
              const [line1, line2] = splitLabel(area.name);
              const dy = line2 ? -2 : 6;
              return (
                <text x={x} textAnchor={anchor} className="pointer-events-none fill-current">
                  <tspan x={x} y={y + dy} className="text-sm font-semibold">{line1}</tspan>
                  {line2 && <tspan x={x} y={y + 18} className="text-sm font-semibold">{line2}</tspan>}
                  <tspan
                    x={x}
                    y={y + (line2 ? 38 : 26)}
                    className="font-mono"
                    fontSize={13}
                    fillOpacity={0.5}
                  >
                    {percent}% · {count}
                  </tspan>
                </text>
              );
            })()}
          </g>
        );
      })}

      {/* The radial axis: ring names stacked up the empty wedge at the top. */}
      <g className="pointer-events-none">
        <line
          x1={0}
          y1={-R[0]}
          x2={0}
          y2={-R[4]}
          stroke="currentColor"
          strokeOpacity={0.18}
          strokeDasharray="3 4"
        />
        {RESPONSIBILITY_RINGS.map(({ value: ring, name }) => {
          const y = -(R[ring] + R[ring + 1]) / 2;
          return (
            <g key={ring}>
              <text
                x={0}
                y={y}
                textAnchor="middle"
                dominantBaseline="central"
                className="fill-current font-semibold"
                fontSize={13}
              >
                {name}
              </text>
              <text
                x={0}
                y={y + 15}
                textAnchor="middle"
                dominantBaseline="central"
                className="fill-current font-mono"
                fontSize={10}
                fillOpacity={0.45}
              >
                {ring === 0 ? "mais meu" : ring === 3 ? "menos meu" : ""}
              </text>
            </g>
          );
        })}
      </g>
    </svg>
  );
};

/** Two lines, split near the middle on a space — long area names do not fit. */
function splitLabel(name: string): [string, string | null] {
  const words = name.split(" ");
  if (words.length < 3) return [name, null];
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(" "), words.slice(mid).join(" ")];
}
