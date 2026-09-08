import React, { useMemo } from "react";
import { Area, RESPONSIBILITY_RINGS, Responsibility, Task } from "@/src/types";
import { dueState } from "@/src/lib/dates";
import { cn } from "@/src/lib/utils";

/**
 * The wheel itself: areas are slices, responsibility is rings, tasks are dots.
 * Pure — it takes data and callbacks, never fetches. Keeping it free of the
 * network is what makes the geometry testable on its own.
 *
 * Geometry comes straight from the design handoff and is reproduced exactly.
 */

/** Ring boundaries, centre outwards. The 40 leaves the middle empty. */
const R = [40, 111, 182, 253, 324];
/** Degrees of breathing room between slices. */
const GAP = 1.6;
/** Beyond this many tasks a cell shows a count instead of dots. */
const COLLAPSE_AT = 5;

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
  return `M${x1} ${y1} A${r2} ${r2} 0 0 1 ${x2} ${y2} L${x3} ${y3} A${r1} ${r1} 0 0 0 ${x4} ${y4} Z`;
}

/** Inner rings read stronger: the closer to the centre, the more it is yours. */
const RING_OPACITY = [0.55, 0.4, 0.26, 0.14];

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

/** Key for the cell lookup. */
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
  onDropTask,
}) => {
  const SPAN = 360 / Math.max(areas.length, 1);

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
    // Most urgent first, so the eye finds the pressing work at the start of
    // the slice. No date sorts last.
    for (const list of map.values()) {
      list.sort((a, b) => (a.dueDate ?? Infinity) - (b.dueDate ?? Infinity));
    }
    return map;
  }, [tasks]);

  const maxCount = useMemo(() => {
    let m = 0;
    for (const l of byCell.values()) m = Math.max(m, l.length);
    return m;
  }, [byCell]);

  if (areas.length === 0) return null;

  return (
    <svg
      viewBox="-470 -420 940 840"
      className="w-full h-auto overflow-visible text-slate-900 dark:text-slate-100"
      role="img"
      aria-label="Roda de responsabilidade"
    >
      {areas.map((area, i) => {
        const a1 = i * SPAN + GAP / 2;
        const a2 = (i + 1) * SPAN - GAP / 2;

        return (
          <g key={area.id}>
            {RESPONSIBILITY_RINGS.map(({ value: ring, name: ringName }) => {
              const cellTasks = byCell.get(cellKey(area.id, ring)) ?? [];
              const n = cellTasks.length;
              const isSelected = selected?.areaId === area.id && selected?.ring === ring;

              const fill = dense
                ? "currentColor"
                : area.color;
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
                    // Without preventDefault the browser refuses the drop.
                    onDragOver={(e) => {
                      if (picked || e.dataTransfer.types.includes("text/plain")) e.preventDefault();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      // AppLayout listens for drops app-wide to turn a dragged
                      // email into a task. Without this the id we are carrying
                      // would reach it and become a new task's title.
                      e.stopPropagation();
                      const id = e.dataTransfer.getData("text/plain");
                      if (id) onDropTask(id, { areaId: area.id, ring });
                    }}
                  >
                    <title>{`${area.name} / ${ringName} — ${n} tarefa${n === 1 ? "" : "s"}`}</title>
                  </path>

                  {/* Dots, or a count when the cell is too full to read. */}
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
                      // Stagger the radius once a cell holds more than two, or
                      // neighbouring dots overlap.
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
                          // Dots used to be pointer-events:none so the cell got
                          // the mouse, which left no way to tell which task a
                          // dot was. They now take the pointer and forward every
                          // cell behaviour, adding only the identification.
                          onMouseEnter={() => {
                            onHoverCell({ areaId: area.id, ring });
                            onHoverTask(t);
                          }}
                          onMouseLeave={() => onHoverTask(null)}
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
                          <title>{t.title}</title>
                        </circle>
                      );
                    })
                  )}
                </g>
              );
            })}

            {/* Area label, outside the outer ring. */}
            {(() => {
              const [x, y] = pt(346, i * SPAN + SPAN / 2);
              const anchor = x > 10 ? "start" : x < -10 ? "end" : "middle";
              const [line1, line2] = splitLabel(area.name);
              return (
                <text
                  x={x}
                  textAnchor={anchor}
                  className="pointer-events-none fill-current text-sm font-semibold"
                >
                  <tspan x={x} y={y - 2}>{line1}</tspan>
                  {line2 && <tspan x={x} y={y + 18}>{line2}</tspan>}
                </text>
              );
            })()}
          </g>
        );
      })}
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
