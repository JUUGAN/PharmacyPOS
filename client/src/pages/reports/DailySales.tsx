import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from "recharts";
import { StatCard, Card, CardHeader, CardTitle, CardContent, Spinner, Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui";
import api from "@/lib/api";
import { fmt, today } from "@/lib/utils";
import { ShoppingCart, TrendingUp, Smartphone, Banknote } from "lucide-react";
import { DateRangeFilter } from "@/components/DateRangeFilter";

const PAY_COLORS: Record<string, string> = {
  CASH: "#22c55e", MPESA: "#3b82f6", INSURANCE: "#f59e0b", CREDIT: "#8b5cf6", CHEQUE: "#ec4899", CARD: "#14b8a6",
};

export default function DailySales() {
  const [dateFrom, setDateFrom] = useState(today());
  const [dateTo, setDateTo] = useState(today());

  const { data, isLoading } = useQuery({
    queryKey: ["daily-report", dateFrom, dateTo],
    queryFn: () => api.get(`/sales/reports/daily?dateFrom=${dateFrom}&dateTo=${dateTo}`).then(r => r.data),
  });

  const count = data?.invoices?._count?.id ?? 0;
  const total = data?.invoices?._sum?.total ?? 0;
  const paid = data?.invoices?._sum?.paid ?? 0;
  const payBreak: any[] = data?.paymentBreakdown ?? [];

  const cash = payBreak.find(p => p.method === "CASH")?._sum?.amount ?? 0;
  const mpesa = payBreak.find(p => p.method === "MPESA")?._sum?.amount ?? 0;

  const pieData = payBreak.filter(p => p._sum?.amount > 0).map(p => ({
    name: p.method, value: p._sum.amount,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <DateRangeFilter from={dateFrom} to={dateTo} onChange={(f, t) => { setDateFrom(f); setDateTo(t); }} />
        <p className="text-sm text-muted-foreground">{isLoading ? "Loading…" : `${count} invoices`}</p>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard title="Total Sales" value={`KES ${fmt(total)}`} subtitle={`${count} invoices`} icon={ShoppingCart} />
            <StatCard title="Cash" value={`KES ${fmt(cash)}`} icon={Banknote} color="text-green-600" />
            <StatCard title="M-Pesa" value={`KES ${fmt(mpesa)}`} icon={Smartphone} color="text-blue-600" />
            <StatCard title="Total Collected" value={`KES ${fmt(paid)}`} icon={TrendingUp} />
          </div>

          {pieData.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Card>
                <CardHeader><CardTitle className="text-sm">Payment Methods</CardTitle></CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={200}>
                    <PieChart>
                      <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label={e => `${e.name} ${fmt((e.value / total) * 100, 0)}%`}>
                        {pieData.map(entry => <Cell key={entry.name} fill={PAY_COLORS[entry.name] ?? "#94a3b8"} />)}
                      </Pie>
                      <Tooltip formatter={(v: number) => `KES ${fmt(v)}`} />
                    </PieChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle className="text-sm">Breakdown</CardTitle></CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {payBreak.map(p => (
                      <div key={p.method} className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="h-3 w-3 rounded-full" style={{ background: PAY_COLORS[p.method] ?? "#94a3b8" }} />
                          <span className="text-sm">{p.method}</span>
                        </div>
                        <span className="text-sm font-medium">KES {fmt(p._sum?.amount ?? 0)}</span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {data?.topItems?.length > 0 && (
            <Card>
              <CardHeader><CardTitle className="text-sm">Top Selling Items</CardTitle></CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>#</TableHead>
                      <TableHead>Item</TableHead>
                      <TableHead className="text-right">Qty Sold</TableHead>
                      <TableHead className="text-right">Revenue</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.topItems.map((item: any, i: number) => (
                      <TableRow key={item.itemId}>
                        <TableCell className="text-muted-foreground text-xs">{i + 1}</TableCell>
                        <TableCell className="font-medium">{item.name}</TableCell>
                        <TableCell className="text-right">{item._sum?.quantity ?? 0}</TableCell>
                        <TableCell className="text-right font-semibold">KES {fmt(item._sum?.lineTotal ?? 0)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
