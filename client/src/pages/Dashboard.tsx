import { useQuery } from "@tanstack/react-query";
import { ShoppingCart, Package, AlertTriangle, TrendingUp, Users, Clock } from "lucide-react";
import { StatCard, Card, CardHeader, CardTitle, CardContent, Spinner, Badge } from "@/components/ui";
import { fmt, fmtDate, daysUntil } from "@/lib/utils";
import api from "@/lib/api";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import type { StockBatch } from "@/lib/api";

export default function Dashboard() {
  const today = new Date().toISOString().slice(0, 10);

  const { data: daily } = useQuery({
    queryKey: ["daily", today],
    queryFn: () => api.get(`/sales/reports/daily?date=${today}`).then(r => r.data),
  });

  const { data: expiring } = useQuery({
    queryKey: ["expiring-soon"],
    queryFn: () => api.get("/inventory/stock/expiring?days=90").then(r => r.data as StockBatch[]),
  });

  const salesCount = daily?.invoices?._count?.id ?? 0;
  const salesTotal = daily?.invoices?._sum?.total ?? 0;
  const payBreak = daily?.paymentBreakdown ?? [];

  const payChartData = [
    { name: "Cash", amount: payBreak.find((p: any) => p.method === "CASH")?._sum?.amount ?? 0 },
    { name: "M-Pesa", amount: payBreak.find((p: any) => p.method === "MPESA")?._sum?.amount ?? 0 },
    { name: "Insurance", amount: payBreak.find((p: any) => p.method === "INSURANCE")?._sum?.amount ?? 0 },
    { name: "Credit", amount: payBreak.find((p: any) => p.method === "CREDIT")?._sum?.amount ?? 0 },
  ].filter(d => d.amount > 0);

  const expiringSoon = (expiring ?? []).filter((b: StockBatch) => {
    const days = b.expiryDate ? daysUntil(b.expiryDate) : 999;
    return days <= 30;
  });
  const expiring90 = (expiring ?? []).filter((b: StockBatch) => {
    const days = b.expiryDate ? daysUntil(b.expiryDate) : 999;
    return days > 30 && days <= 90;
  });

  return (
    <div className="space-y-6">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Today's Sales" value={`KES ${fmt(salesTotal)}`} subtitle={`${salesCount} invoices`} icon={ShoppingCart} />
        <StatCard title="Expiring ≤ 30 Days" value={expiringSoon.length} subtitle="Items near expiry" icon={AlertTriangle} color={expiringSoon.length > 0 ? "text-red-600" : "text-primary"} />
        <StatCard title="Expiring ≤ 90 Days" value={expiring90.length} subtitle="Items due soon" icon={Clock} color="text-yellow-600" />
        <StatCard title="M-Pesa Today" value={`KES ${fmt(payBreak.find((p: any) => p.method === "MPESA")?._sum?.amount ?? 0)}`} subtitle="Received" icon={TrendingUp} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Payment breakdown chart */}
        <Card className="col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Today's Payment Breakdown</CardTitle>
          </CardHeader>
          <CardContent>
            {payChartData.length === 0 ? (
              <div className="flex items-center justify-center h-32 text-muted-foreground text-sm">No sales today</div>
            ) : (
              <ResponsiveContainer width="100%" height={160}>
                <BarChart data={payChartData}>
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} tickFormatter={v => `${(v / 1000).toFixed(0)}K`} />
                  <Tooltip formatter={(v: number) => [`KES ${fmt(v)}`, "Amount"]} />
                  <Bar dataKey="amount" fill="hsl(160 60% 32%)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Expiry alerts */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm">Expiry Alerts</CardTitle>
              {expiringSoon.length > 0 && <Badge variant="destructive">{expiringSoon.length} critical</Badge>}
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {expiring === undefined ? (
              <div className="flex justify-center py-8"><Spinner /></div>
            ) : expiringSoon.length === 0 ? (
              <div className="text-sm text-muted-foreground text-center py-8">No items expiring within 30 days</div>
            ) : (
              <div className="divide-y max-h-52 overflow-y-auto">
                {expiringSoon.slice(0, 10).map((b: StockBatch) => {
                  const days = b.expiryDate ? daysUntil(b.expiryDate) : 0;
                  return (
                    <div key={b.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{b.item?.name ?? b.itemId}</p>
                        <p className="text-xs text-muted-foreground">Batch {b.batchNo} · Qty {b.quantity}</p>
                      </div>
                      <Badge variant={days <= 7 ? "destructive" : "warning"} className="shrink-0">
                        {days <= 0 ? "Expired" : `${days}d`}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Quick links */}
      <div>
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Quick Actions</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: "New Sale", href: "/pos", icon: ShoppingCart, color: "bg-green-50 text-green-700 border-green-200" },
            { label: "Receive Goods", href: "/inventory/grn", icon: Package, color: "bg-blue-50 text-blue-700 border-blue-200" },
            { label: "Add Customer", href: "/masters/business-partners", icon: Users, color: "bg-purple-50 text-purple-700 border-purple-200" },
            { label: "Stock Check", href: "/inventory/stock", icon: TrendingUp, color: "bg-orange-50 text-orange-700 border-orange-200" },
          ].map(({ label, href, icon: Icon, color }) => (
            <a key={href} href={href} className={`flex items-center gap-3 p-4 rounded-xl border ${color} hover:opacity-80 transition-opacity`}>
              <Icon className="h-5 w-5 shrink-0" />
              <span className="text-sm font-medium">{label}</span>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
