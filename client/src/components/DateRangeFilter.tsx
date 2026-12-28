import { useState } from "react";

function todayStr() { return new Date().toISOString().slice(0, 10); }
function firstOfMonth() { const d = new Date(); d.setDate(1); return d.toISOString().slice(0, 10); }
function firstOfLastMonth() { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 10); }
function lastOfLastMonth() { const d = new Date(); d.setDate(0); return d.toISOString().slice(0, 10); }
function firstOfYear() { const d = new Date(); d.setMonth(0); d.setDate(1); return d.toISOString().slice(0, 10); }

const CHIPS: { label: string; getFrom: () => string; getTo: () => string }[] = [
  { label: "Today",      getFrom: todayStr,        getTo: todayStr },
  { label: "This month", getFrom: firstOfMonth,    getTo: todayStr },
  { label: "Last month", getFrom: firstOfLastMonth, getTo: lastOfLastMonth },
  { label: "This year",  getFrom: firstOfYear,     getTo: todayStr },
];

export function DateRangeFilter({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
}) {
  const [pendFrom, setPendFrom] = useState(from);
  const [pendTo, setPendTo] = useState(to);

  const activeChip = CHIPS.find(c => c.getFrom() === from && c.getTo() === to)?.label ?? null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-end gap-2 flex-wrap">
        <div>
          <p className="text-xs text-gray-500 mb-1">From date</p>
          <input
            type="date"
            value={pendFrom}
            onChange={e => setPendFrom(e.target.value)}
            className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
          />
        </div>
        <div>
          <p className="text-xs text-gray-500 mb-1">To date</p>
          <input
            type="date"
            value={pendTo}
            onChange={e => setPendTo(e.target.value)}
            className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
          />
        </div>
        <button
          onClick={() => onChange(pendFrom, pendTo)}
          className="px-5 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-medium rounded-lg"
        >
          Show
        </button>
      </div>
      <div className="flex gap-2 flex-wrap">
        {CHIPS.map(chip => (
          <button
            key={chip.label}
            onClick={() => {
              const f = chip.getFrom(); const t = chip.getTo();
              setPendFrom(f); setPendTo(t); onChange(f, t);
            }}
            className={`px-3 py-1 rounded-full text-xs font-medium transition ${
              activeChip === chip.label
                ? "bg-indigo-700 text-white"
                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>
    </div>
  );
}
