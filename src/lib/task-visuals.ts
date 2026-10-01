/**
 * Shared visual tokens for a task's "rectangle" — the list row and the kanban
 * card, which have to read identically across the two views.
 *
 * Priority is carried by the border colour; "due today" has its own chip.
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
 * A borda de qualquer cartão de tarefa: neutra, sempre a mesma.
 *
 * A prioridade vivia aqui e no círculo, e dita duas vezes ocupava o quadro
 * inteiro — um terço dos cartões de produção tinha borda laranja ou vermelha,
 * e a cor deixava de se ler. Fica só no círculo, que é onde o olho já vai.
 */
export const CARD_BORDER = priorityBorderClass[4];
