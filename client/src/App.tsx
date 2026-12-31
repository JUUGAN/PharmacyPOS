import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "@/components/ui";
import Sidebar from "@/components/layout/Sidebar";
import Header from "@/components/layout/Header";
import ProtectedRoute from "@/components/layout/ProtectedRoute";
import Login from "@/pages/Login";
import Dashboard from "@/pages/Dashboard";
import POSScreen from "@/pages/pos/POSScreen";
import Branches from "@/pages/masters/Branches";
import BusinessPartners from "@/pages/masters/BusinessPartners";
import Items from "@/pages/masters/Items";
import ChartOfAccounts from "@/pages/masters/ChartOfAccounts";
import StockOverview from "@/pages/inventory/StockOverview";
import GRNList from "@/pages/inventory/GRNList";
import GoodsReceipt from "@/pages/inventory/GoodsReceipt";
import GoodsIssue from "@/pages/inventory/GoodsIssue";
import ExpiryAlerts from "@/pages/inventory/ExpiryAlerts";
import StockAdjustment from "@/pages/inventory/StockAdjustment";
import StockCount from "@/pages/inventory/StockCount";
import PurchaseOrders from "@/pages/purchasing/PurchaseOrders";
import SupplierInvoices from "@/pages/purchasing/SupplierInvoices";
import Quotations from "@/pages/sales/Quotations";
import Invoices from "@/pages/sales/Invoices";
import ARCreditMemos from "@/pages/sales/ARCreditMemos";
import APCreditMemos from "@/pages/purchasing/APCreditMemos"
import Payments from "@/pages/sales/Payments"
import CustomerStatement from "@/pages/sales/CustomerStatement";
import CashierPage from "@/pages/cashier/CashierPage";
import DailySales from "@/pages/reports/DailySales";
import SalesHistory from "@/pages/reports/SalesHistory";
import PurchasesReport from "@/pages/reports/PurchasesReport";
import StockLedger from "@/pages/reports/StockLedger";
import StockValuation from "@/pages/reports/StockValuation";
import StockAging from "@/pages/reports/StockAging";
import BatchDetails from "@/pages/reports/BatchDetails";
import StockAudit from "@/pages/reports/StockAudit";
import GeneralLedger from "@/pages/reports/GeneralLedger";
import AssetRegister from "@/pages/reports/AssetRegister";
import SalesTrend from "@/pages/reports/SalesTrend";
import GrossProfit from "@/pages/reports/GrossProfit";
import ItemwiseSales from "@/pages/reports/ItemwiseSales";
import ABCClassification from "@/pages/reports/ABCClassification";
import PurchasePlanner from "@/pages/reports/PurchasePlanner";
import ProfitLoss from "@/pages/reports/ProfitLoss";
import BranchProfitability from "@/pages/reports/BranchProfitability";
import Banks from "@/pages/masters/Banks";
import Settings from "@/pages/Settings";
import DataImport from "@/pages/admin/DataImport";

const qc = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 30000 } } });

function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden">
        <Header />
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/pos" element={<ProtectedRoute><POSScreen /></ProtectedRoute>} />
            <Route path="/*" element={
              <ProtectedRoute>
                <Layout>
                  <Routes>
                    <Route index element={<Dashboard />} />
                    <Route path="masters/branches" element={<Branches />} />
                    <Route path="masters/business-partners" element={<BusinessPartners />} />
                    <Route path="masters/items" element={<Items />} />
                    <Route path="masters/accounts" element={<ChartOfAccounts />} />
                    <Route path="inventory/stock" element={<StockOverview />} />
                    <Route path="inventory/goods-receipt" element={<GoodsReceipt />} />
                    <Route path="inventory/goods-issue" element={<GoodsIssue />} />
                    <Route path="inventory/grn" element={<GRNList />} />
                    <Route path="inventory/expiry" element={<ExpiryAlerts />} />
                    <Route path="inventory/adjustment" element={<StockAdjustment />} />
                    <Route path="inventory/count" element={<StockCount />} />
                    <Route path="purchasing/orders" element={<PurchaseOrders />} />
                    <Route path="purchasing/grn" element={<GRNList />} />
                    <Route path="purchasing/supplier-invoices" element={<SupplierInvoices />} />
                    <Route path="sales/quotations" element={<Quotations />} />
                    <Route path="sales/invoices" element={<Invoices />} />
                    <Route path="sales/ar-credit-memos" element={<ARCreditMemos />} />
                    <Route path="sales/payments" element={<Payments />} />
                    <Route path="sales/customer-statement" element={<CustomerStatement />} />
                    <Route path="purchasing/ap-credit-memos" element={<APCreditMemos />} />
                    <Route path="cashier" element={<CashierPage />} />
                    <Route path="reports/daily" element={<DailySales />} />
                    <Route path="reports/sales" element={<SalesHistory />} />
                    <Route path="reports/purchases" element={<PurchasesReport />} />
                    <Route path="reports/stock-ledger" element={<StockLedger />} />
                    <Route path="reports/stock-valuation" element={<StockValuation />} />
                    <Route path="reports/stock-aging" element={<StockAging />} />
                    <Route path="reports/batch-details" element={<BatchDetails />} />
                    <Route path="reports/stock-audit" element={<StockAudit />} />
                    <Route path="reports/general-ledger" element={<GeneralLedger />} />
                    <Route path="reports/asset-register" element={<AssetRegister />} />
                    <Route path="reports/sales-trend" element={<SalesTrend />} />
                    <Route path="reports/gross-profit" element={<GrossProfit />} />
                    <Route path="reports/itemwise" element={<ItemwiseSales />} />
                    <Route path="reports/abc" element={<ABCClassification />} />
                    <Route path="reports/purchase-planner" element={<PurchasePlanner />} />
                    <Route path="reports/pl" element={<ProfitLoss />} />
                    <Route path="reports/branch-profit" element={<BranchProfitability />} />
                    <Route path="masters/banks" element={<Banks />} />
                    <Route path="settings" element={<Settings />} />
                    <Route path="admin/import" element={<DataImport />} />
                  </Routes>
                </Layout>
              </ProtectedRoute>
            } />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}
