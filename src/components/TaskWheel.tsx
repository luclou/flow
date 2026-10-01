import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Area, RESPONSIBILITY_RINGS, Responsibility, Task } from "@/src/types";
import { dueState } from "@/src/lib/dates";
import { cn } from "@/src/lib/utils";

/**
 * The wheel itself: areas are slices, responsibility is rings, tasks are dots.
 * Pure — it takes data and callbacks, never fetches. Keeping it off the network
 * is what makes the geometry testable on its own.
 */

/** Empty hole in the middle, and the outer edge of the last ring. */
const R_INNER = 40;
const R_OUTER = 324;

/**
 * Relative thickness of each ring, centre outwards — wide inside, narrow
 * outside. Not only for looks: an inner ring has far less circumference than an
 * outer one, so at equal thickness it holds a fraction of the area and its dots
 * crowd together while the outside has room to spare. Widening inwards evens
 * out how much space a task actually gets.
 */
const RING_WEIGHTS = [1.35, 1.15, 0.9, 0.6];

/** Ring boundaries, derived from the weights. */
const R = (() => {
  const span = R_OUTER - R_INNER;
  const total = RING_WEIGHTS.reduce((a, b) => a + b, 0);
  const out = [R_INNER];
  let acc = R_INNER;
  for (const w of RING_WEIGHTS) {
    acc += (span * w) / total;
    out.push(Math.round(acc));
  }
  return out;
})();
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
/** Raio de um ponto numa célula folgada, e o mínimo a que pode encolher. */
const DOT_MAX = 7;
const DOT_MIN = 2.5;

/**
 * Onde cai cada ponto de uma célula: fiadas concêntricas dentro do sector, com
 * o maior raio de ponto em que cabem todos.
 *
 * Substitui o número que a célula mostrava a partir de cinco tarefas. Um
 * número diz "muitas" mas obriga a lê-lo; os pontos todos à vista dizem-no de
 * relance, e comparar duas células passa a ser comparar manchas. O preço é o
 * ponto encolher numa célula cheia — e isso também é informação.
 *
 * Usa-se o menor número de fiadas que chega, centradas na banda, para três
 * tarefas não ficarem espalhadas por quatro fiadas meio vazias. Cada fiada leva
 * uma parte proporcional ao seu comprimento de arco: as de fora são mais
 * compridas e levam mais.
 */
export function packCell(
  n: number,
  r1: number,
  r2: number,
  a1: number,
  a2: number,
): { dot: number; points: { r: number; a: number }[] } {
  if (n === 0) return { dot: DOT_MAX, points: [] };
  const band = r2 - r1;
  const spanRad = ((a2 - a1) * Math.PI) / 180;

  const plan = (dot: number) => {
    const step = dot * 2 + Math.max(2, dot * 0.6);
    const rowsFit = Math.max(1, Math.floor((band - dot) / step));
    // A capacidade de uma fiada no raio r: o arco útil, descontada uma margem
    // de um ponto em cada ponta para não tocar no vão entre fatias.
    const capAt = (r: number) => Math.max(1, Math.floor((r * spanRad - dot * 2) / step) + 1);
    for (let rows = 1; rows <= rowsFit; rows++) {
      const mid = (r1 + r2) / 2;
      const radii = Array.from({ length: rows }, (_, i) => mid + (i - (rows - 1) / 2) * step);
      const caps = radii.map(capAt);
      if (caps.reduce((a, b) => a + b, 0) >= n) return { radii, caps };
    }
    return null;
  };

  let dot = DOT_MAX;
  let chosen = plan(dot);
  while (!chosen && dot > DOT_MIN) {
    dot = Math.max(DOT_MIN, dot - 0.5);
    chosen = plan(dot);
  }
  // Mesmo no mínimo não cabe: usa-se tudo o que há e os pontos tocam-se. Num
  // Pi com 185 tarefas não acontece, mas não pode desaparecer nenhum.
  if (!chosen) {
    const step = dot * 2 + 1;
    const rows = Math.max(1, Math.floor((band - dot) / step));
    const mid = (r1 + r2) / 2;
    const radii = Array.from({ length: rows }, (_, i) => mid + (i - (rows - 1) / 2) * step);
    chosen = { radii, caps: radii.map((r) => r) };
  }

  // Repartição proporcional à capacidade, com os restos para as fiadas maiores.
  const { radii, caps } = chosen;
  const capTotal = caps.reduce((a, b) => a + b, 0);
  const counts = caps.map((c) => Math.min(c, Math.floor((n * c) / capTotal)));
  let left = n - counts.reduce((a, b) => a + b, 0);
  const byRoom = caps.map((_, i) => i).sort((a, b) => caps[b] - caps[a]);
  while (left > 0) {
    let placed = false;
    for (const i of byRoom) {
      if (left === 0) break;
      if (counts[i] < caps[i] || !caps.some((c, j) => counts[j] < c)) {
        counts[i]++;
        left--;
        placed = true;
      }
    }
    if (!placed) break;
  }

  const points: { r: number; a: number }[] = [];
  radii.forEach((r, i) => {
    const c = counts[i];
    for (let k = 0; k < c; k++) points.push({ r, a: a1 + ((a2 - a1) * (k + 1)) / (c + 1) });
  });
  return { dot, points };
}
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

  /**
   * Dragging a dot to re-file it.
   *
   * Pointer events rather than HTML5 drag-and-drop: `draggable` is an HTML
   * attribute and does not work on SVG elements, so the tray's native drag has
   * no equivalent here. That also means this never reaches AppLayout's
   * app-wide drop handler, which is the thing that turns a drop into a task.
   */
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [drag, setDrag] = useState<{ task: Task; from: Cell; over: Cell | null; moved: boolean } | null>(null);
  const dragRef = useRef(drag);
  dragRef.current = drag;

  /** Client pixels → the cell under them, or null when outside the rings. */
  const cellAt = useCallback(
    (clientX: number, clientY: number): Cell | null => {
      const svg = svgRef.current;
      if (!svg) return null;
      const ctm = svg.getScreenCTM();
      if (!ctm) return null;
      const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());

      const radius = Math.hypot(p.x, p.y);
      if (radius < R[0] || radius > R[4]) return null;
      const ring = R.findIndex((r, i) => i < 4 && radius >= r && radius < R[i + 1]);
      if (ring < 0) return null;

      let angle = (Math.atan2(p.y, p.x) * 180) / Math.PI + 90;
      if (angle < 0) angle += 360;
      const hit = layout.find((l) => angle >= l.a1 && angle < l.a2);
      if (!hit) return null; // the axis wedge, or a gap
      return { areaId: hit.area.id, ring: ring as Responsibility };
    },
    [layout],
  );

  useEffect(() => {
    if (!drag) return;
    const onMove = (e: MouseEvent) => {
      const d = dragRef.current;
      if (!d) return;
      setDrag({ ...d, over: cellAt(e.clientX, e.clientY), moved: true });
    };
    const onUp = (e: MouseEvent) => {
      const d = dragRef.current;
      setDrag(null);
      if (!d) return;
      const target = cellAt(e.clientX, e.clientY);
      // A press that never moved is a click: open the task instead.
      if (!d.moved) { onOpenTask(d.task); return; }
      if (!target) return;
      if (target.areaId === d.from.areaId && target.ring === d.from.ring) return;
      onDropTask(d.task.id, target);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [drag, cellAt, onDropTask, onOpenTask]);

  if (areas.length === 0) return null;

  return (
    <svg
      ref={svgRef}
      viewBox="-470 -430 940 850"
      className={cn(
        "w-full h-auto overflow-visible text-slate-900 dark:text-slate-100",
        drag?.moved && "cursor-grabbing select-none",
      )}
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
              const isDropTarget =
                !!drag?.moved && drag.over?.areaId === area.id && drag.over?.ring === ring;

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
                    strokeOpacity={isDropTarget ? 1 : isSelected ? 0.9 : 0.12}
                    strokeWidth={isDropTarget ? 4 : isSelected ? 3 : 1}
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

                  {(() => {
                    const { dot, points } = packCell(n, R[ring], R[ring + 1], a1, a2);
                    // O traço acompanha o ponto: com 2px num ponto de 3 o
                    // anel engolia o miolo branco e "por fazer" lia-se "hoje".
                    const scale = dot / DOT_MAX;
                    return cellTasks.map((t, k) => {
                      const { r, a } = points[k];
                      const [x, y] = pt(r, a);
                      const st = dotState(t);
                      return (
                        <circle
                          key={t.id}
                          cx={x}
                          cy={y}
                          r={st === "done" ? dot * 0.7 : dot}
                          className={cn(
                            "cursor-grab active:cursor-grabbing",
                            drag?.moved && drag.task.id === t.id && "opacity-40",
                            st === "done" && "fill-slate-300 dark:fill-slate-600",
                            st === "today" && "fill-slate-900 dark:fill-slate-100",
                            st === "overdue" && "fill-white dark:fill-slate-950",
                            st === "todo" && "fill-white dark:fill-slate-950",
                          )}
                          stroke={st === "overdue" ? "#dc2626" : "currentColor"}
                          strokeWidth={st === "overdue" ? Math.max(1.2, 3 * scale) : st === "todo" ? Math.max(0.9, 2 * scale) : 0}
                          strokeOpacity={st === "overdue" ? 1 : 0.75}
                          onMouseEnter={() => {
                            onHoverCell({ areaId: area.id, ring });
                            onHoverTask(t);
                          }}
                          onMouseLeave={() => onHoverTask(null)}
                          // With a task waiting to be allocated the dot is just
                          // part of its cell. Otherwise pressing it starts a
                          // drag; the mouseup decides whether that was a move
                          // to another cell or, if nothing moved, a plain click.
                          onMouseDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            if (picked) { onActivateCell({ areaId: area.id, ring }); return; }
                            setDrag({ task: t, from: { areaId: area.id, ring }, over: null, moved: false });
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
                    });
                  })()}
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
