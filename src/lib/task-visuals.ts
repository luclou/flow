import { dueState } from "@/src/lib/dates";

/**
 * Shared visual tokens for a task's "rectangle" — the list row and the kanban
 * card, which have to read identically across the two views.
 *
 * Two independent signals, deliberately carried by different properties so a
 * task can show both at once (an urgent task due today gets a red edge inside
 * a gold halo):
 *
 *   priority → the border colour
 *   due today → an outer glow
 */

/**
 * Border tint per priority, matching the colours the priority picker already
 * uses in TaskDetails (red / orange / blue / slate). Kept at the 200 step in
 * light mode and a 30% alpha in dark: enough to read at a glance across a
 * column of cards, not enough to compete with the task title.
 *
 * Priority 4 ("Baixa", and the server's default for any task created without
 * one) stays on the neutral slate the cards already had, so the common case
 * looks unchanged and only a deliberate priority stands out.
 */
export const priorityBorderClass: Record<number, string> = {
  1: "border-red-300 hover:border-red-400 dark:border-red-500/50 dark:hover:border-red-500/70",
  2: "border-orange-300 hover:border-orange-400 dark:border-orange-500/50 dark:hover:border-orange-500/70",
  3: "border-blue-300 hover:border-blue-400 dark:border-blue-500/50 dark:hover:border-blue-500/70",
  4: "border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700",
};

export const priorityBorder = (priority?: number | null) =>
  priorityBorderClass[priority ?? 4] ?? priorityBorderClass[4];

/**
 * The gold halo for a task due today: two blurred amber blooms, a tight one for
 * density and a wide one for falloff.
 *
 * Both are blurred with zero spread deliberately. An earlier version opened
 * with a crisp `0 0 0 1px` ring, which landed exactly on the border and
 * repainted it amber — an urgent task due today read orange instead of red, so
 * the glow was destroying the very priority colour it sits next to. Keeping the
 * light diffuse leaves the border to the priority alone.
 *
 * Dark mode moves up to amber-400: the lighter, warmer tone is what stays
 * visible against slate-950 without turning muddy.
 *
 * A `shadow-*` utility, so it replaces the card's resting `shadow-sm` through
 * tailwind-merge rather than stacking with it.
 */
export const todayGlowClass =
  "shadow-[0_0_14px_1px_rgba(245,158,11,0.50),0_0_30px_4px_rgba(217,119,6,0.22)] " +
  "dark:shadow-[0_0_16px_1px_rgba(251,191,36,0.38),0_0_34px_5px_rgba(251,191,36,0.16)]";

/**
 * Whether a task should glow. `dueState` already reports a finished task as
 * "upcoming", so a completed task due today correctly stops glowing.
 */
export const glowsToday = (dueDate?: number | null, status?: string) =>
  !!dueDate && dueState(dueDate, status) === "today";
