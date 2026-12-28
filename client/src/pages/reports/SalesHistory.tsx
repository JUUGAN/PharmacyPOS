import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell, Badge, Input, EmptyState, Spinner } from "@/components/ui";
import api from "@/lib/api";
import type { Invoice } from "@/lib/api";
import { fmt, fmtDateTime, today } from "@/lib/utils";
import { ShoppingCart } from "lucide-react";
import { DateRangeFilter } from "@/components/DateRangeFilter";

export default function SalesHistory() {
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState(today());
  const [dateTo, setDateTo] = useState(today());

  const { data, isLoading } = useQuery({
    queryKey: ["sales-history", dateFrom, dateTo, search],
    queryFn: () => api.get("/sales", { params: { dateFrom, dateTo, search, limit: 100 } }).then(r => r.data as { data: Invoice[]; total: number }),
  });

  const statusColors: Record<string, any> = { POSTED: "success", DRAFT: "secondary", CANCELLED: "destructive" };
  const payColors: Record<string, any> = { PAID: "success", PARTIAL: "warning", UNPAID: "destructive" };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <DateRangeFilter from={dateFrom} to={dateTo} onChange={(f, t) => { setDateFrom(f); setDateTo(t); }} />
        <Input className="w-64" placeholder="Search invoice no, customer…" value={search} onChange={e => setSearch(e.target.value)} />
        <span className="text-sm text-muted-foreground ml-auto">{data?.total ?? 0} invoices</span>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>
      ) : (
        <div className="rounded-xl border bg-white overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice No.</TableHead><TableHead>Date/Time</TableHead>
                <TableHead>Customer</TableHead><TableHead>Branch</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Paid</TableHead>
                <TableHead>Status</TableHead><TableHead>Payment</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!data?.data?.length && (
                <TableRow><TableCell colSpan={8}><EmptyState title="No sales found" icon={ShoppingCart} /></TableCell></TableRow>
              )}
              {data?.data?.map(inv => (
                <TableRow key={inv.id}>
                  <TableCell className="font-mono text-sm">{inv.invoiceNo}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{fmtDateTime(inv.date)}</TableCell>
                  <TableCell>{inv.customer?.name ?? "Walk-In"}</TableCell>
                  <TableCell className="text-xs">{inv.branch?.name}</TableCell>
                  <TableCell className="text-right font-semibold">KES {fmt(inv.total)}</TableCell>
                  <TableCell className="text-right">KES {fmt(inv.paid)}</TableCell>
                  <TableCell><Badge variant={statusColors[inv.status]}>{inv.status}</Badge></TableCell>
                  <TableCell><Badge variant={payColors[inv.paymentStatus]}>{inv.paymentStatus}</Badge></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
