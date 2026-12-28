import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const MONTH_SHORT = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

function parseYMD(v: string): { y: number; m: number; d: number } | null {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, m, d] = v.split("-").map(Number);
  return { y, m, d };
}

function toYMD(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
}

function daysInMonth(y: number, m: number): number {
  return new Date(y, m, 0).getDate();
}

function firstDayOfWeek(y: number, m: number): number {
  return new Date(y, m - 1, 1).getDay();
}

interface DatePickerProps {
  value: string;
  onChange: (v: string) => void;
  className?: string;
  placeholder?: string;
  min?: string;
  max?: string;
  disabled?: boolean;
}

export function DatePicker({ value, onChange, className, placeholder = "dd / mm / yyyy", min, disabled }: DatePickerProps) {
  const parsed = parseYMD(value);
  const today = new Date();

  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"days"|"months"|"years">("days");
  const [curY, setCurY] = useState(parsed?.y ?? today.getFullYear());
  const [curM, setCurM] = useState(parsed?.m ?? (today.getMonth() + 1));
  const [yearBase, setYearBase] = useState(Math.floor((parsed?.y ?? today.getFullYear()) / 12) * 12);
  const [popupPos, setPopupPos] = useState<{ top: number; left: number } | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handler(e: MouseEvent) {
      const target = e.target as Node;
      if (inputRef.current?.contains(target) || popupRef.current?.contains(target)) return;
      setOpen(false);
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  function openPicker() {
    if (disabled) return;
    const p = parseYMD(value);
    const y = p?.y ?? today.getFullYear();
    const m = p?.m ?? (today.getMonth() + 1);
    setCurY(y);
    setCurM(m);
    setYearBase(Math.floor(y / 12) * 12);
    setView("days");

    if (inputRef.current) {
      const r = inputRef.current.getBoundingClientRect();
      const popupH = 280;
      const spaceBelow = window.innerHeight - r.bottom - 8;
      const top = spaceBelow >= popupH ? r.bottom + 4 : r.top - popupH - 4;
      let left = r.left;
      if (left + 288 > window.innerWidth - 8) left = window.innerWidth - 8 - 288;
      setPopupPos({ top, left });
    }
    setOpen(true);
  }

  function selectDay(d: number) {
    onChange(toYMD(curY, curM, d));
    setOpen(false);
  }

  function selectMonth(m: number) {
    setCurM(m);
    setView("days");
  }

  function selectYear(y: number) {
    setCurY(y);
    setView("months");
  }

  const displayValue = parsed
    ? `${String(parsed.d).padStart(2,"0")} / ${String(parsed.m).padStart(2,"0")} / ${parsed.y}`
    : "";

  const minParsed = parseYMD(min ?? "");

  function isDisabledDay(d: number): boolean {
    if (!minParsed) return false;
    const { y: my, m: mm, d: md } = minParsed;
    if (curY < my) return true;
    if (curY === my && curM < mm) return true;
    if (curY === my && curM === mm && d < md) return true;
    return false;
  }

  const firstDow = firstDayOfWeek(curY, curM);
  const days = daysInMonth(curY, curM);
  const cells: (number | null)[] = [...Array(firstDow).fill(null), ...Array.from({length: days}, (_, i) => i + 1)];
  while (cells.length % 7 !== 0) cells.push(null);

  const popup = open && popupPos ? (
    <div
      ref={popupRef}
      style={{ position: "fixed", zIndex: 9999, top: popupPos.top, left: popupPos.left, width: 288 }}
      className="bg-white border border-gray-200 rounded-lg shadow-xl p-3 select-none"
    >
      {/* ── DAYS VIEW ─────────────────────────────────────────── */}
      {view === "days" && (
        <>
          <div className="flex items-center justify-between mb-2">
            <button onClick={() => { if (curM === 1) { setCurM(12); setCurY(y => y - 1); } else setCurM(m => m - 1); }} className="p-1 hover:bg-gray-100 rounded">
              <ChevronLeft size={16} />
            </button>
            <button onClick={() => { setYearBase(Math.floor(curY / 12) * 12); setView("years"); }} className="text-sm font-semibold hover:bg-orange-50 px-2 py-0.5 rounded flex items-center gap-1">
              {MONTHS[curM - 1]} {curY}
              <svg width="10" height="6" viewBox="0 0 10 6" className="text-gray-400"><path d="M1 1l4 4 4-4" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round"/></svg>
            </button>
            <button onClick={() => { if (curM === 12) { setCurM(1); setCurY(y => y + 1); } else setCurM(m => m + 1); }} className="p-1 hover:bg-gray-100 rounded">
              <ChevronRight size={16} />
            </button>
          </div>
          <div className="grid grid-cols-7 text-center text-xs text-gray-400 mb-1">
            {["Su","Mo","Tu","We","Th","Fr","Sa"].map(d => <div key={d}>{d}</div>)}
          </div>
          <div className="grid grid-cols-7 text-center text-sm">
            {cells.map((d, i) => {
              if (!d) return <div key={i} />;
              const isToday = d === today.getDate() && curM === today.getMonth() + 1 && curY === today.getFullYear();
              const isSelected = parsed && d === parsed.d && curM === parsed.m && curY === parsed.y;
              const dis = isDisabledDay(d);
              return (
                <button key={i} disabled={dis}
                  onClick={() => selectDay(d)}
                  className={cn(
                    "w-8 h-8 mx-auto rounded-full text-sm transition-colors",
                    isSelected && "bg-orange-500 text-white hover:bg-orange-600",
                    !isSelected && isToday && "font-bold text-orange-600 ring-1 ring-orange-400",
                    !isSelected && !dis && "hover:bg-orange-50",
                    dis && "text-gray-300 cursor-not-allowed"
                  )}
                >{d}</button>
              );
            })}
          </div>
        </>
      )}

      {/* ── MONTHS VIEW ───────────────────────────────────────── */}
      {view === "months" && (
        <>
          <div className="flex items-center justify-between mb-3">
            <button onClick={() => setCurY(y => y - 1)} className="p-1 hover:bg-gray-100 rounded"><ChevronLeft size={16} /></button>
            <button onClick={() => { setYearBase(Math.floor(curY / 12) * 12); setView("years"); }} className="text-sm font-semibold hover:bg-orange-50 px-2 py-0.5 rounded">
              {curY}
            </button>
            <button onClick={() => setCurY(y => y + 1)} className="p-1 hover:bg-gray-100 rounded"><ChevronRight size={16} /></button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {MONTH_SHORT.map((mn, i) => {
              const isSelected = parsed && i + 1 === parsed.m && curY === parsed.y;
              return (
                <button key={mn} onClick={() => selectMonth(i + 1)}
                  className={cn(
                    "py-2 rounded text-sm transition-colors",
                    isSelected ? "bg-orange-500 text-white" : "hover:bg-orange-50"
                  )}
                >{mn}</button>
              );
            })}
          </div>
        </>
      )}

      {/* ── YEARS VIEW ────────────────────────────────────────── */}
      {view === "years" && (
        <>
          <div className="flex items-center justify-between mb-3">
            <button onClick={() => setYearBase(b => b - 12)} className="p-1 hover:bg-gray-100 rounded"><ChevronLeft size={16} /></button>
            <span className="text-sm font-semibold text-gray-600">{yearBase} – {yearBase + 11}</span>
            <button onClick={() => setYearBase(b => b + 12)} className="p-1 hover:bg-gray-100 rounded"><ChevronRight size={16} /></button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {Array.from({length: 12}, (_, i) => yearBase + i).map(y => {
              const isSelected = parsed && y === parsed.y;
              return (
                <button key={y} onClick={() => selectYear(y)}
                  className={cn(
                    "py-2 rounded text-sm transition-colors",
                    isSelected ? "bg-orange-500 text-white" : "hover:bg-orange-50"
                  )}
                >{y}</button>
              );
            })}
          </div>
        </>
      )}
    </div>
  ) : null;

  return (
    <>
      <input
        ref={inputRef}
        readOnly
        value={displayValue}
        placeholder={placeholder}
        disabled={disabled}
        onClick={openPicker}
        className={cn(
          "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm cursor-pointer",
          "placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-orange-400",
          disabled && "opacity-50 cursor-not-allowed",
          className
        )}
      />
      {typeof document !== "undefined" && popup
        ? createPortal(popup, document.body)
        : popup}
    </>
  );
}
