import { useRef, useState } from "react";
import { Upload, Download, CheckCircle, XCircle, RefreshCw, AlertCircle } from "lucide-react";
import api from "../../lib/api";

// ── CSV parser (handles quoted fields) ──────────────────────────────────────
function parseCSV(text: string) {
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n").filter(l => l.trim());
  return lines.map(line => {
    const cols: string[] = [];
    let cur = "", inQ = false;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '"') { inQ = !inQ; }
      else if (line[i] === "," && !inQ) { cols.push(cur); cur = ""; }
      else { cur += line[i]; }
    }
    cols.push(cur);
    return cols;
  });
}

function csvToObjects(text: string) {
  const rows = parseCSV(text);
  if (rows.length < 2) return [];
  const headers = rows[0].map(h => h.trim());
  return rows.slice(1).map(row => {
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => { obj[h] = (row[i] ?? "").trim(); });
    return obj;
  });
}

// ── Template definitions ─────────────────────────────────────────────────────
const TEMPLATES: Record<string, { label: string; headers: string[]; sample: string[][] }> = {
  items: {
    label: "Items / Drugs",
    headers: ["code","name","genericName","categoryCode","uomCode","sellingPrice","wholesalePrice","insurancePrice","taxGroupCode","uomGroupCode","barcode","requirePrescription","reorderLevel"],
    sample: [
      ["AMOX500","Amoxicillin 500mg Caps","Amoxicillin 500mg","ANTIBX","PCS","20","18","","VAT16","BOX100","","true","500"],
      ["PANADOL500","Panadol 500mg Tabs","Paracetamol 500mg","ANALG","PCS","5","4","","VAT16","BOX100","5000133301","false","1000"],
    ],
  },
  customers: {
    label: "Customers",
    headers: ["code","name","type","phone","email","address","creditLimit","taxPin","contactPerson"],
    sample: [
      ["CUST001","Acme Pharmacy Ltd","CUSTOMER","0712345678","info@acme.co.ke","Nairobi CBD","50000","P051234567A","Jane Doe"],
    ],
  },
  suppliers: {
    label: "Suppliers",
    headers: ["code","name","type","phone","email","address","creditLimit","taxPin","contactPerson"],
    sample: [
      ["SUP001","Pharma Distributors Ltd","SUPPLIER","0722000111","orders@pharmadist.co.ke","Industrial Area Nairobi","0","P051111222B","John Smith"],
    ],
  },
  "uom-groups": {
    label: "UOM Groups",
    headers: ["groupCode","groupName","altUomCode","factor"],
    sample: [
      ["BOX24","BOX24","PCS","1"],
      ["BOX24","BOX24","BOX","24"],
      ["BOX24","BOX24","CARTON","288"],
    ],
  },
};

function downloadTemplate(type: string) {
  const tpl = TEMPLATES[type];
  const rows = [tpl.headers, ...tpl.sample];
  const csv = rows.map(r => r.map(v => `"${v}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `import-template-${type}.csv`;
  a.click();
}

// ── Result badge ─────────────────────────────────────────────────────────────
function StatusBadge({ status }: { status: string }) {
  if (status === "created") return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700"><CheckCircle size={11}/>Created</span>;
  if (status === "updated") return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-blue-100 text-blue-700"><CheckCircle size={11}/>Updated</span>;
  if (status === "upserted") return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-teal-100 text-teal-700"><CheckCircle size={11}/>OK</span>;
  return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-red-100 text-red-700"><XCircle size={11}/>Error</span>;
}

// ── Import tab ───────────────────────────────────────────────────────────────
function ImportTab({ type }: { type: string }) {
  const tpl = TEMPLATES[type];
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [fileName, setFileName] = useState("");

  function handleFile(file: File) {
    setFileName(file.name);
    setResults([]);
    const reader = new FileReader();
    reader.onload = e => {
      const text = e.target?.result as string;
      const parsed = csvToObjects(text);
      setRows(parsed);
    };
    reader.readAsText(file);
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }

  async function doImport() {
    if (rows.length === 0) return;
    setLoading(true);
    try {
      const endpoint = type === "customers" || type === "suppliers" ? "business-partners" : type;
      const { data } = await api.post(`/import/${endpoint}`, { rows });
      setResults(data.results ?? []);
    } catch (err: any) {
      setResults([{ row: "–", code: "–", status: "error", error: err.response?.data?.error ?? err.message }]);
    } finally {
      setLoading(false);
    }
  }

  const errors = results.filter(r => r.status === "error").length;
  const ok = results.filter(r => r.status !== "error").length;

  return (
    <div className="space-y-5">
      {/* Template download */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-600">
          Upload a CSV file. Download the template below to see the expected columns.
        </p>
        <button
          onClick={() => downloadTemplate(type)}
          className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 rounded-lg text-sm text-gray-700 hover:bg-gray-50"
        >
          <Download size={14}/> Download template
        </button>
      </div>

      {/* Drop zone */}
      <div
        className="border-2 border-dashed border-gray-300 rounded-xl p-8 text-center cursor-pointer hover:border-indigo-400 hover:bg-indigo-50 transition"
        onDragOver={e => e.preventDefault()}
        onDrop={onDrop}
        onClick={() => fileRef.current?.click()}
      >
        <Upload className="mx-auto mb-2 text-gray-400" size={28}/>
        {fileName
          ? <p className="text-sm font-medium text-indigo-700">{fileName} — {rows.length} row{rows.length !== 1 ? "s" : ""} loaded</p>
          : <p className="text-sm text-gray-500">Drag & drop a CSV file here, or click to browse</p>
        }
        <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={e => { if (e.target.files?.[0]) handleFile(e.target.files[0]); }}/>
      </div>

      {/* Preview */}
      {rows.length > 0 && results.length === 0 && (
        <div>
          <p className="text-xs text-gray-500 mb-2">Preview — first 10 rows</p>
          <div className="overflow-x-auto rounded-lg border border-gray-200">
            <table className="text-xs w-full">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  {tpl.headers.map(h => <th key={h} className="px-3 py-2 text-left font-medium">{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.slice(0, 10).map((row, i) => (
                  <tr key={i}>
                    {tpl.headers.map(h => <td key={h} className="px-3 py-1.5 text-gray-700">{row[h] ?? ""}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > 10 && <p className="text-xs text-gray-400 mt-1">… and {rows.length - 10} more rows</p>}

          <button
            onClick={doImport}
            disabled={loading}
            className="mt-4 flex items-center gap-2 px-5 py-2 bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg"
          >
            {loading ? <RefreshCw size={14} className="animate-spin"/> : <Upload size={14}/>}
            Import {rows.length} row{rows.length !== 1 ? "s" : ""}
          </button>
        </div>
      )}

      {/* Results */}
      {results.length > 0 && (
        <div>
          <div className="flex items-center gap-4 mb-3">
            <span className="text-sm font-medium text-gray-700">Import complete</span>
            {ok > 0 && <span className="text-sm text-green-700">{ok} succeeded</span>}
            {errors > 0 && <span className="flex items-center gap-1 text-sm text-red-700"><AlertCircle size={14}/>{errors} failed</span>}
            <button onClick={() => { setRows([]); setResults([]); setFileName(""); }} className="ml-auto text-xs text-indigo-600 hover:underline">Reset</button>
          </div>
          <div className="overflow-x-auto rounded-lg border border-gray-200 max-h-96 overflow-y-auto">
            <table className="text-xs w-full">
              <thead className="bg-gray-50 text-gray-600 sticky top-0">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Row</th>
                  <th className="px-3 py-2 text-left font-medium">Code</th>
                  <th className="px-3 py-2 text-left font-medium">Status</th>
                  <th className="px-3 py-2 text-left font-medium">Error</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {results.map((r, i) => (
                  <tr key={i} className={r.status === "error" ? "bg-red-50" : ""}>
                    <td className="px-3 py-1.5 text-gray-500">{r.row}</td>
                    <td className="px-3 py-1.5 font-mono text-gray-800">{r.code}</td>
                    <td className="px-3 py-1.5"><StatusBadge status={r.status}/></td>
                    <td className="px-3 py-1.5 text-red-600">{r.error ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main page ────────────────────────────────────────────────────────────────
const TABS = [
  { key: "items", label: "Items / Drugs" },
  { key: "customers", label: "Customers" },
  { key: "suppliers", label: "Suppliers" },
  { key: "uom-groups", label: "UOM Groups" },
];

export default function DataImport() {
  const [tab, setTab] = useState("items");

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <h1 className="text-xl font-semibold text-gray-800 mb-1">Data Import</h1>
      <p className="text-sm text-gray-500 mb-6">Import master data from CSV files. Existing records with the same code are updated; new codes are created.</p>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-gray-200 mb-6">
        {TABS.map(t => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition ${tab === t.key ? "border-indigo-600 text-indigo-700" : "border-transparent text-gray-500 hover:text-gray-700"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <ImportTab key={tab} type={tab}/>
    </div>
  );
}
