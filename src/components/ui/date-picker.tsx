import React, { useState, useEffect } from "react";
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { pt } from "date-fns/locale";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { cn } from "@/src/lib/utils";

interface DatePickerProps {
  /** Timestamp in ms, or null for no date. */
  value: number | null;
  onChange: (value: number | null) => void;
  /** The control that opens the calendar. */
  children: React.ReactNode;
  align?: "start" | "center" | "end";
}

// Due dates are compared against end-of-day elsewhere (the "Hoje" filter), and
// midnight is ambiguous across DST changes, so anchor every pick at noon.
const atNoon = (date: Date) => new Date(date).setHours(12, 0, 0, 0);

export const DatePicker: React.FC<DatePickerProps> = ({ value, onChange, children, align = "start" }) => {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => startOfMonth(value ?? Date.now()));

  // Reopening on a task with a different date should land on that date's month.
  useEffect(() => {
    if (open) setMonth(startOfMonth(value ?? Date.now()));
  }, [open]);

  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }),
  });

  const select = (day: Date) => {
    onChange(atNoon(day));
    setOpen(false);
  };

  return (
    // `modal` puts the calendar on its own dismissable layer. Without it, a
    // popover nested inside a modal Dialog (the task modal) sits below the
    // dialog's layer, which swallows the outside click that should close it.
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align={align} className="w-auto p-3">
        <div className="flex items-center justify-between mb-3">
          <button
            type="button"
            aria-label="Mês anterior"
            onClick={() => setMonth(addMonths(month, -1))}
            className="w-7 h-7 rounded-md flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors"
          >
            <ChevronLeft size={16} />
          </button>
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-50 capitalize">
            {format(month, "MMMM yyyy", { locale: pt })}
          </div>
          <button
            type="button"
            aria-label="Mês seguinte"
            onClick={() => setMonth(addMonths(month, 1))}
            className="w-7 h-7 rounded-md flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors"
          >
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-0.5">
          {days.slice(0, 7).map((day) => (
            <div key={`h-${day.getTime()}`} className="ui-eyebrow h-7 flex items-center justify-center">
              {format(day, "EEEEE", { locale: pt })}
            </div>
          ))}
          {days.map((day) => {
            const isSelected = value != null && isSameDay(day, value);
            return (
              <button
                key={day.getTime()}
                type="button"
                onClick={() => select(day)}
                className={cn(
                  "w-8 h-8 rounded-md text-xs font-medium transition-colors",
                  !isSameMonth(day, month) && "text-slate-300 dark:text-slate-600",
                  isSameMonth(day, month) && "text-slate-700 dark:text-slate-300",
                  isToday(day) && !isSelected && "text-blue-600 dark:text-blue-400 font-bold",
                  isSelected
                    ? "bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-50 dark:text-slate-900 dark:hover:bg-slate-200"
                    : "hover:bg-slate-100 dark:hover:bg-slate-800",
                )}
              >
                {format(day, "d")}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => select(new Date())}
            className="text-xs font-medium text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-50 transition-colors"
          >
            Hoje
          </button>
          {value != null && (
            <button
              type="button"
              onClick={() => { onChange(null); setOpen(false); }}
              className="text-xs font-medium text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 transition-colors"
            >
              Remover data
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
};
