import { useCallback, useEffect, useRef } from "react";
import type { FluidDragActions, PreDragActions, SensorAPI } from "@hello-pangea/dnd";

/**
 * A replacement for @hello-pangea/dnd's built-in mouse sensor, with a larger
 * movement threshold before a press becomes a drag.
 *
 * The library hardcodes a 5px "sloppy click" threshold (`sloppyClickThreshold`
 * in dnd.cjs.js) and does not expose it. Drift 5px between pressing and
 * releasing and the drag wins, so the click is swallowed and never reaches the
 * card. On a trackpad that much drift during an ordinary click is routine,
 * which is why kanban cards felt dead: clicking them did not open the task.
 * Measured before the change: 4px still opened the task, 5px did not.
 *
 * Everything else mirrors the original sensor, including blocking the click
 * that follows a genuine drag so a drop does not also open the task.
 *
 * Pair it with the stock keyboard and touch sensors:
 *
 *   <DragDropContext
 *     enableDefaultSensors={false}
 *     sensors={[useTolerantMouseSensor, useKeyboardSensor, useTouchSensor]}
 *   />
 */
const DRAG_THRESHOLD = 12;
const PRIMARY_BUTTON = 0;
const ESCAPE = "Escape";

type Point = { x: number; y: number };

type Phase =
  | { type: "IDLE" }
  | { type: "PENDING"; point: Point; actions: PreDragActions }
  | { type: "DRAGGING"; actions: FluidDragActions };

const IDLE: Phase = { type: "IDLE" };

const isThresholdExceeded = (from: Point, to: Point) =>
  Math.abs(to.x - from.x) >= DRAG_THRESHOLD || Math.abs(to.y - from.y) >= DRAG_THRESHOLD;

export function useTolerantMouseSensor(api: SensorAPI): void {
  const phaseRef = useRef<Phase>(IDLE);
  const unbindRef = useRef<() => void>(() => {});

  const stop = useCallback(() => {
    if (phaseRef.current.type === "IDLE") return;
    phaseRef.current = IDLE;
    unbindRef.current();
    unbindRef.current = () => {};
  }, []);

  const cancel = useCallback(() => {
    const phase = phaseRef.current;
    stop();
    if (phase.type === "DRAGGING") phase.actions.cancel({ shouldBlockNextClick: true });
    // Aborting a pending drag releases the lock without blocking the click,
    // which is exactly what makes a short press register as a click.
    if (phase.type === "PENDING") phase.actions.abort();
  }, [stop]);

  const bindDragEvents = useCallback(() => {
    const opts = { capture: true, passive: false } as const;

    const onMouseMove = (event: MouseEvent) => {
      const phase = phaseRef.current;
      const point: Point = { x: event.clientX, y: event.clientY };

      if (phase.type === "DRAGGING") {
        event.preventDefault();
        phase.actions.move(point);
        return;
      }
      if (phase.type !== "PENDING") return;
      if (!isThresholdExceeded(phase.point, point)) return;

      event.preventDefault();
      phaseRef.current = { type: "DRAGGING", actions: phase.actions.fluidLift(point) };
    };

    const onMouseUp = (event: MouseEvent) => {
      const phase = phaseRef.current;
      if (phase.type !== "DRAGGING") {
        // Never crossed the threshold: let the click through.
        cancel();
        return;
      }
      event.preventDefault();
      phase.actions.drop({ shouldBlockNextClick: true });
      stop();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (phaseRef.current.type === "PENDING" || event.key === ESCAPE) {
        if (event.key === ESCAPE) event.preventDefault();
        cancel();
      }
    };

    const onScroll = () => {
      if (phaseRef.current.type === "PENDING") cancel();
    };

    window.addEventListener("mousemove", onMouseMove, opts);
    window.addEventListener("mouseup", onMouseUp, opts);
    window.addEventListener("keydown", onKeyDown, opts);
    window.addEventListener("resize", cancel, opts);
    window.addEventListener("scroll", onScroll, { capture: false, passive: true });

    unbindRef.current = () => {
      window.removeEventListener("mousemove", onMouseMove, opts);
      window.removeEventListener("mouseup", onMouseUp, opts);
      window.removeEventListener("keydown", onKeyDown, opts);
      window.removeEventListener("resize", cancel, opts);
      window.removeEventListener("scroll", onScroll, { capture: false });
    };
  }, [cancel, stop]);

  useEffect(() => {
    const opts = { capture: true, passive: false } as const;

    const onMouseDown = (event: MouseEvent) => {
      if (phaseRef.current.type !== "IDLE") {
        cancel();
        return;
      }
      if (event.defaultPrevented) return;
      if (event.button !== PRIMARY_BUTTON) return;
      // Modifier-clicks belong to the browser (open in new tab, extend selection).
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;

      const id = api.findClosestDraggableId(event);
      if (!id) return;

      const actions = api.tryGetLock(id, stop, { sourceEvent: event });
      if (!actions) return;

      // Suppresses text selection while pressing; does not suppress the click.
      event.preventDefault();
      phaseRef.current = { type: "PENDING", point: { x: event.clientX, y: event.clientY }, actions };
      bindDragEvents();
    };

    window.addEventListener("mousedown", onMouseDown, opts);
    return () => {
      window.removeEventListener("mousedown", onMouseDown, opts);
      cancel();
    };
  }, [api, bindDragEvents, cancel, stop]);
}
