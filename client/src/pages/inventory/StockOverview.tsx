import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Package, AlertTriangle } from "lucide-react";
import { Input, Select, Badge, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, EmptyState, Spinner } from "@/components/ui";
import api from "@/lib/api";
import type { StockBatch } from "@/lib/api";
import { fmt, fmtDate, daysUntil } from "@/lib/utils";

function expiryBadge(date?: string) {
  if (!date) return null;
  const days = daysUntil(date);
  if (days < 0) return <Badge variant="destructive">Expired</Badge>;
  if (days <= 30) return <Badge variant="destructive">{days}d</Badge>;
  if (days <= 90) return <Badge variant="warning">{days}d</Badge>;
  return <Badge variant="outline">{fmtDate(date)}</Badge>;
}

export default function StockOverview() {
  const [search, setSearch] = useState("");
  const [expiringFilter, setExpiringFilter] = useState("");

  const { data: batches = [], isLoading } = useQuery<StockBatch[]>({
    queryKey: ["stock", expiringFilter],
    queryFn: () => api.get("/inventory/stock", { params: { expiringDays: expiringFilter || undefined } }).then(r => r.data),
  });

  const filtered = search
    ? batches.filter(b =>
        b.item?.name?.toLowerCase().includes(search.toLowerCase()) ||
        b.batchNo?.toLowerCase().includes(search.toLowerCase()) ||
        b.item?.code?.toLowerCase().includes(search.toLowerCase())
      )
    : batches;

  const totalValue = batches.reduce((s, b) => s + b.quantity * b.costPrice, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input className="w-72" placeholder="Search item name, code, batch…" value={search} onChange={e => setSearch(e.target.value)} />
        <Select className="w-48" value={expiringFilter} onChange={e => setExpiringFilter(e.target.value)}>
          <option value="">All Stock</option>
          <option value="30">Expiring ≤ 30 days</option>
          <option value="60">Expiring ≤ 60 days</option>
          <option value="90">Expiring ≤ 90 days</option>
        </Select>
        <div className="ml-auto text-sm text-muted-foreground">
          {filtered.length} batches · Stock value: <strong>KES {fmt(totalValue)}</strong>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>
      ) : (
        <div className="rounded-xl border bg-white overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead><TableHead>Generic</TableHead>
                <TableHead>Category</TableHead><TableHead>Batch</TableHead>
                <TableHead>Warehouse</TableHead><TableHead className="text-right">Qty</TableHead>
                <TableHead className="text-right">Cost</TableHead>
                <TableHead>Expiry</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!filtered.length && (
                <TableRow><TableCell colSpan={8}><EmptyState title="No stock found" icon={Package} /></TableCell></TableRow>
              )}
              {filtered.map(b => (
                <TableRow key={b.id}>
                  <TableCell>
                    <p className="font-medium text-sm">{b.item?.name ?? "—"}</p>
                    <p className="text-xs text-muted-foreground font-mono">{b.item?.code}</p>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{(b.item as any)?.genericName ?? "—"}</TableCell>
                  <TableCell className="text-xs">{b.item?.category?.name ?? "—"}</TableCell>
                  <TableCell className="font-mono text-xs">{b.batchNo}</TableCell>
                  <TableCell className="text-xs">{b.warehouse?.name}{b.warehouse?.branch && ` · ${b.warehouse.branch.name}`}</TableCell>
                  <TableCell className="text-right font-semibold">{fmt(b.quantity, 0)} {b.item?.uom?.code}</TableCell>
                  <TableCell className="text-right text-xs">KES {fmt(b.costPrice)}</TableCell>
                  <TableCell>{expiryBadge(b.expiryDate)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
