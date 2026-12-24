import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { Badge, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, EmptyState, Spinner, StatCard } from "@/components/ui";
import api from "@/lib/api";
import type { StockBatch } from "@/lib/api";
import { fmt, fmtDate, daysUntil } from "@/lib/utils";

export default function ExpiryAlerts() {
  const { data: batches = [], isLoading } = useQuery<StockBatch[]>({
    queryKey: ["expiring-90"],
    queryFn: () => api.get("/inventory/stock/expiring?days=90").then(r => r.data),
  });

  const expired = batches.filter(b => b.expiryDate && daysUntil(b.expiryDate) < 0);
  const critical = batches.filter(b => b.expiryDate && daysUntil(b.expiryDate) >= 0 && daysUntil(b.expiryDate) <= 30);
  const warning = batches.filter(b => b.expiryDate && daysUntil(b.expiryDate) > 30 && daysUntil(b.expiryDate) <= 90);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-4">
        <StatCard title="Expired" value={expired.length} icon={AlertTriangle} color="text-red-600" />
        <StatCard title="Expiring ≤ 30 Days" value={critical.length} icon={AlertTriangle} color="text-orange-600" />
        <StatCard title="Expiring ≤ 90 Days" value={warning.length} icon={AlertTriangle} color="text-yellow-600" />
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>
      ) : (
        <div className="rounded-xl border bg-white overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead><TableHead>Batch</TableHead>
                <TableHead>Warehouse</TableHead><TableHead className="text-right">Qty</TableHead>
                <TableHead>Expiry Date</TableHead><TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!batches.length && (
                <TableRow><TableCell colSpan={6}><EmptyState title="No expiry issues found" icon={AlertTriangle} description="All stock is within acceptable expiry range" /></TableCell></TableRow>
              )}
              {batches.map(b => {
                const days = b.expiryDate ? daysUntil(b.expiryDate) : 999;
                const v = days < 0 ? "destructive" : days <= 30 ? "destructive" : "warning";
                return (
                  <TableRow key={b.id}>
                    <TableCell>
                      <p className="font-medium text-sm">{b.item?.name ?? "—"}</p>
                      <p className="text-xs text-muted-foreground">{b.item?.code}</p>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{b.batchNo}</TableCell>
                    <TableCell className="text-xs">{b.warehouse?.name}</TableCell>
                    <TableCell className="text-right font-semibold">{fmt(b.quantity, 0)}</TableCell>
                    <TableCell>{b.expiryDate ? fmtDate(b.expiryDate) : "—"}</TableCell>
                    <TableCell>
                      <Badge variant={v as any}>
                        {days < 0 ? "EXPIRED" : days <= 30 ? `${days} days` : `${days} days`}
                      </Badge>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
