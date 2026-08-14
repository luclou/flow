import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { pt } from "date-fns/locale";
import { ArrowLeft, Sparkles, Wand2, Bug, Server } from "lucide-react";
import { CHANGELOG, KIND_META, KIND_ORDER, type ChangeEntry, type ChangeKind } from "@/src/lib/changelog";
import { Logo } from "./ui/logo";

const KIND_ICON: Record<ChangeKind, typeof Sparkles> = {
  novo: Sparkles,
  melhoria: Wand2,
  "correção": Bug,
  bastidores: Server,
};

const kindColor = (kind: ChangeKind) => `var(${KIND_META[kind].cssVar})`;

/** Three waves, the same motif as the logo, used as a divider between days. */
const WaveDivider = () => (
  <svg viewBox="0 0 240 24" className="h-5 w-32 text-blue-500/25 dark:text-blue-400/25" fill="none" aria-hidden="true">
    {[0, 8, 16].map((y, i) => (
      <path
        key={y}
        d={`M 4 ${20 - y} q 20 -12 40 0 t 40 0 t 40 0 t 40 0 t 40 0`}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        opacity={1 - i * 0.3}
      />
    ))}
  </svg>
);

export const ChangelogPage = () => {
  const { byDay, counts, days } = useMemo(() => {
    const sorted = [...CHANGELOG].sort((a, b) => b.date.localeCompare(a.date));
    const byDay = new Map<string, ChangeEntry[]>();
    for (const entry of sorted) {
      const list = byDay.get(entry.date) ?? [];
      list.push(entry);
      byDay.set(entry.date, list);
    }
    const counts = KIND_ORDER.map((kind) => ({
      kind,
      count: sorted.filter((e) => e.kind === kind).length,
    }));
    return { byDay, counts, days: byDay.size };
  }, []);

  const total = CHANGELOG.length;

  return (
    <div className="viz-root min-h-dvh bg-[#fdfdfd] font-sans text-slate-900 dark:bg-slate-950 dark:text-slate-50">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[30rem] overflow-hidden">
        <div className="absolute left-1/2 top-[-16rem] h-[26rem] w-[46rem] -translate-x-1/2 rounded-full bg-blue-500/10 blur-3xl" />
      </div>

      <div className="relative mx-auto max-w-3xl px-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(3rem,env(safe-area-inset-bottom))] lg:px-8">
        <header className="flex items-center justify-between">
          <Link to="/" className="transition-opacity hover:opacity-80">
            <Logo className="h-8 w-8" textClassName="text-xl" />
          </Link>
          <Link
            to="/"
            className="flex items-center gap-1.5 text-sm font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-50"
          >
            <ArrowLeft size={15} /> Voltar
          </Link>
        </header>

        <div className="py-14 sm:py-20">
          <span className="ui-eyebrow">Registo de alterações</span>
          <h1 className="mt-4 text-4xl font-semibold leading-[1.1] tracking-[-0.03em] sm:text-5xl">
            Tudo o que mudou,
            <br />
            <span className="text-slate-400 dark:text-slate-500">desde o princípio.</span>
          </h1>

          {/* Stat row + distribution. The bar is a proportion of one whole, so a
              single stacked track beats four separate bars. */}
          <div className="mt-10 rounded-2xl border border-slate-200/80 bg-white/60 p-5 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/50">
            <div className="flex items-baseline gap-6">
              <div>
                <div className="text-3xl font-semibold tracking-tight tabular-nums">{total}</div>
                <div className="ui-eyebrow mt-0.5">alterações</div>
              </div>
              <div>
                <div className="text-3xl font-semibold tracking-tight tabular-nums">{days}</div>
                <div className="ui-eyebrow mt-0.5">{days === 1 ? "dia" : "dias"}</div>
              </div>
            </div>

            <div className="mt-5 flex h-2.5 gap-0.5 overflow-hidden rounded-full" role="presentation">
              {counts
                .filter((c) => c.count > 0)
                .map(({ kind, count }) => (
                  <div
                    key={kind}
                    className="first:rounded-l-full last:rounded-r-full"
                    style={{ backgroundColor: kindColor(kind), width: `${(count / total) * 100}%` }}
                  />
                ))}
            </div>

            {/* The legend carries the count as text: the two lighter hues sit
                under 3:1 on this surface, so colour never stands alone. */}
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5">
              {counts.map(({ kind, count }) => (
                <li key={kind} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: kindColor(kind) }} />
                  {KIND_META[kind].label}
                  <span className="tabular-nums text-slate-400 dark:text-slate-500">{count}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="space-y-14">
          {[...byDay.entries()].map(([date, entries], dayIndex) => (
            <section key={date}>
              <div className="mb-6 flex items-center gap-4">
                <h2 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                  {format(parseISO(date), "d 'de' MMMM 'de' yyyy", { locale: pt })}
                </h2>
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                {dayIndex === 0 && (
                  <span className="ui-chip bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-400">
                    mais recente
                  </span>
                )}
              </div>

              {/* Timeline: the rail is drawn by the items themselves so it stops
                  exactly at the last dot instead of dangling. */}
              <ol className="space-y-6">
                {entries.map((entry, i) => {
                  const Icon = KIND_ICON[entry.kind];
                  const isLast = i === entries.length - 1;
                  return (
                    <li key={entry.title} className="relative flex gap-4">
                      <div className="flex flex-col items-center">
                        <span
                          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white"
                          style={{ backgroundColor: kindColor(entry.kind) }}
                        >
                          <Icon size={14} />
                        </span>
                        {/* The rail fades out of the dot it leaves. slate-800 was
                            invisible against slate-950 — the dots floated with
                            nothing joining them. */}
                        {!isLast && (
                          <span
                            className="mt-1 w-px flex-1 rounded-full"
                            style={{ background: `linear-gradient(to bottom, ${kindColor(entry.kind)}, var(--rail))` }}
                          />
                        )}
                      </div>

                      <div className="flex-1 pb-1">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <h3 className="text-base font-semibold tracking-tight">{entry.title}</h3>
                          <span
                            className="ui-chip border"
                            style={{ color: kindColor(entry.kind), borderColor: kindColor(entry.kind) }}
                          >
                            {KIND_META[entry.kind].label}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{entry.body}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>

              <div className="mt-12 flex justify-center">
                <WaveDivider />
              </div>
            </section>
          ))}
        </div>

        <p className="mt-6 text-center text-xs text-slate-400 dark:text-slate-500">
          O princípio de tudo.
        </p>
      </div>
    </div>
  );
};
