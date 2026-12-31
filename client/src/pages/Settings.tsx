import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Card, CardContent, CardHeader, CardTitle, Button, Input, Field, useToast } from "@/components/ui";
import api from "@/lib/api";
import { useAuthStore } from "@/stores/authStore";
import { hasPermission } from "@/lib/permissions";
import UsersSettings from "./settings/Users";
import { Building2, Smartphone, Receipt, Users, Info, Store, Package, Upload, Image } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "pharmacy",  label: "Pharmacy Info", icon: Building2 },
  { id: "branch",    label: "Branch",        icon: Store },
  { id: "inventory", label: "Inventory",     icon: Package },
  { id: "mpesa",     label: "M-Pesa",        icon: Smartphone },
  { id: "kra",       label: "KRA / ETR",     icon: Receipt },
  { id: "users",     label: "Users",         icon: Users },
  { id: "system",    label: "System",        icon: Info },
];

function SettingsSection({ keys, title, fields, onSave }: {
  keys: string[];
  title: string;
  fields: Array<{ key: string; label: string; placeholder?: string; type?: string; hint?: string }>;
  onSave: (vals: Record<string, string>) => Promise<void>;
}) {
  const { toast } = useToast();
  const { data: settings = [] } = useQuery<{ key: string; value: string }[]>({
    queryKey: ["settings"], queryFn: () => api.get("/settings").then(r => r.data).catch(() => []),
  });
  const getVal = (key: string) => settings.find(s => s.key === key)?.value ?? "";

  const { register, handleSubmit, formState: { isSubmitting } } = useForm({
    values: Object.fromEntries(keys.map(k => [k, getVal(k)])),
  });

  const onSubmit = async (data: any) => {
    try { await onSave(data); toast(`${title} saved`); }
    catch (e: any) { toast(e.message, "error"); }
  };

  return (
    <Card>
      <CardHeader><CardTitle className="text-sm">{title}</CardTitle></CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
          {fields.map(f => (
            <Field key={f.key} label={f.label}>
              <Input type={f.type ?? "text"} placeholder={f.placeholder} {...register(f.key)} />
            </Field>
          ))}
          <Button type="submit" loading={isSubmitting}>Save {title}</Button>
        </form>
      </CardContent>
    </Card>
  );
}

function LogoUpload() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data: settings = [] } = useQuery<{ key: string; value: string }[]>({
    queryKey: ["settings"], queryFn: () => api.get("/settings").then(r => r.data).catch(() => []),
  });
  const currentLogo = settings.find(s => s.key === "logo")?.value ?? "";

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 500_000) { toast("Image must be under 500 KB", "error"); return; }
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const base64 = ev.target?.result as string;
      try {
        await api.put("/settings", { key: "logo", value: base64 }).catch(() =>
          api.post("/settings", { key: "logo", value: base64 })
        );
        qc.invalidateQueries({ queryKey: ["settings"] });
        toast("Logo saved");
      } catch { toast("Failed to save logo", "error"); }
    };
    reader.readAsDataURL(file);
  }

  async function handleRemove() {
    await api.put("/settings", { key: "logo", value: "" }).catch(() =>
      api.post("/settings", { key: "logo", value: "" })
    );
    qc.invalidateQueries({ queryKey: ["settings"] });
    toast("Logo removed");
  }

  return (
    <Card>
      <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Image className="h-4 w-4" /> Pharmacy Logo</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-gray-500">Upload your pharmacy logo. It will appear on all printed documents (invoices, receipts, statements). Recommended: PNG or JPG, max 500 KB.</p>
        {currentLogo && (
          <div className="flex items-center gap-4">
            <img src={currentLogo} alt="Logo" className="max-h-16 max-w-[160px] object-contain border rounded-lg p-2 bg-gray-50" />
            <button onClick={handleRemove} className="text-xs text-red-600 hover:text-red-700 underline">Remove logo</button>
          </div>
        )}
        <label className="flex items-center gap-2 cursor-pointer">
          <div className="flex items-center gap-2 px-4 py-2 bg-teal-50 text-teal-700 border border-teal-200 rounded-lg text-sm font-medium hover:bg-teal-100 transition-colors">
            <Upload className="h-4 w-4" />
            {currentLogo ? "Replace Logo" : "Upload Logo"}
          </div>
          <input type="file" accept="image/png,image/jpeg,image/svg+xml" className="hidden" onChange={handleFile} />
          <span className="text-xs text-gray-400">PNG, JPG or SVG · Max 500 KB</span>
        </label>
      </CardContent>
    </Card>
  );
}

function SystemConfigLock() {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-5 text-sm text-red-700">
      <p className="font-semibold mb-1">Access Restricted</p>
      <p>This configuration section requires Super Admin access. Contact your system administrator.</p>
    </div>
  );
}

const VALUATION_OPTIONS = [
  { value: "WAVG",      label: "Moving Average (Weighted Avg Cost)", hint: "Recalculates average cost per unit on each receipt. Best for most pharmacies." },
  { value: "FIFO",      label: "FIFO – First In, First Out",          hint: "Oldest stock is sold first; COGS uses cost of oldest batch." },
  { value: "LAST_COST", label: "Last Purchase Cost",                  hint: "Cost per unit is always the most recent purchase price." },
];

function InventorySettings({ onSave }: { onSave: (vals: Record<string, string>) => Promise<void> }) {
  const { toast } = useToast();
  const { data: settings = [] } = useQuery<{ key: string; value: string }[]>({
    queryKey: ["settings"], queryFn: () => api.get("/settings").then(r => r.data).catch(() => []),
  });
  const currentMethod = settings.find(s => s.key === "inventory_valuation")?.value ?? "WAVG";
  const [method, setMethod] = useState(currentMethod);
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setSaving(true);
    try { await onSave({ inventory_valuation: method }); toast("Inventory settings saved"); }
    catch (e: any) { toast(e.message, "error"); }
    finally { setSaving(false); }
  }

  return (
    <Card>
      <CardHeader><CardTitle className="text-sm">Inventory Valuation Method</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-gray-500">Controls how cost of goods is calculated when receiving stock. Applies to Supplier Invoices and Goods Receipts.</p>
        {VALUATION_OPTIONS.map(opt => (
          <label key={opt.value} className={cn(
            "flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors",
            method === opt.value ? "border-orange-400 bg-orange-50" : "border-gray-200 hover:border-gray-300"
          )}>
            <input type="radio" name="valuation" value={opt.value} checked={method === opt.value} onChange={() => setMethod(opt.value)} className="mt-0.5 accent-orange-500" />
            <div>
              <div className="text-sm font-medium text-gray-800">{opt.label}</div>
              <div className="text-xs text-gray-500 mt-0.5">{opt.hint}</div>
            </div>
          </label>
        ))}
        <Button onClick={handleSave} loading={saving} className="mt-2">Save Inventory Settings</Button>
      </CardContent>
    </Card>
  );
}

function SystemInfoTab({ user }: { user: any }) {
  const { data: health } = useQuery({
    queryKey: ["health"],
    queryFn: () => api.get("/health").then(r => r.data).catch(() => null),
    staleTime: 30_000,
  });
  const { data: settings = [] } = useQuery<{ key: string; value: string }[]>({
    queryKey: ["settings"],
    queryFn: () => api.get("/settings").then(r => r.data).catch(() => []),
  });
  const currency = (settings as any[]).find((s: any) => s.key === "currency")?.value ?? "KES";
  const vat      = (settings as any[]).find((s: any) => s.key === "defaultVat")?.value ?? "16";
  const dbStatus = health?.checks?.database ?? "–";
  const dbLabel  = dbStatus === "ok" ? "PostgreSQL" : dbStatus === "error" ? "PostgreSQL (error)" : "–";
  const Row = ({ label, value }: { label: string; value: string }) => (
    <div className="flex justify-between">
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
  return (
    <Card>
      <CardHeader><CardTitle className="text-sm">System Info</CardTitle></CardHeader>
      <CardContent className="text-sm space-y-2 text-gray-500">
        <Row label="Version"      value={health?.version ?? "–"} />
        <Row label="Database"     value={dbLabel} />
        <Row label="DB status"    value={dbStatus} />
        <Row label="Currency"     value={currency} />
        <Row label="Default VAT"  value={`${vat}%`} />
        <Row label="Uptime"       value={health?.uptime != null ? `${Math.floor(health.uptime / 60)}m` : "–"} />
        {health?.checks?.etrPending != null && (
          <Row label="eTIMS pending" value={String(health.checks.etrPending)} />
        )}
        {health?.checks?.mpesaPending != null && (
          <Row label="M-Pesa pending (24h)" value={String(health.checks.mpesaPending)} />
        )}
        <div className="flex justify-between">
          <span>Logged in as</span>
          <span>{user?.name} <span className="text-xs text-gray-400">({user?.role})</span></span>
        </div>
      </CardContent>
    </Card>
  );
}

export default function Settings() {
  const qc = useQueryClient();
  const user = useAuthStore(s => s.user);
  const [tab, setTab] = useState("pharmacy");
  const canSystemConfig = hasPermission(user?.role, "canSystemConfig");

  async function saveSettings(data: Record<string, string>) {
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined && value !== null) {
        await api.put("/settings", { key, value: String(value) }).catch(() =>
          api.post("/settings", { key, value: String(value) })
        );
      }
    }
    qc.invalidateQueries({ queryKey: ["settings"] });
  }

  return (
    <div className="max-w-3xl space-y-4">
      {/* Tab bar */}
      <div className="flex gap-1 border-b">
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "flex items-center gap-1.5 px-3 py-2 text-sm border-b-2 -mb-px transition-colors",
              tab === t.id
                ? "border-primary text-primary font-medium"
                : "border-transparent text-gray-500 hover:text-gray-800 hover:border-gray-300"
            )}
          >
            <t.icon className="h-3.5 w-3.5" />
            {t.label}
          </button>
        ))}
      </div>

      {tab === "pharmacy" && (
        <div className="space-y-4">
          <SettingsSection
            title="Pharmacy Information"
            keys={["pharmacy_name", "tagline", "kra_pin", "nhif_no", "phone", "email", "address", "county", "website", "paybill_no", "till_no", "currency", "vat_rate"]}
            fields={[
              { key: "pharmacy_name", label: "Pharmacy Name", placeholder: "My Pharmacy" },
              { key: "tagline", label: "Tagline / Slogan", placeholder: "Pharmaceutical Importers, Wholesalers & Distributors..." },
              { key: "kra_pin", label: "KRA PIN", placeholder: "A123456789Z" },
              { key: "nhif_no", label: "NHIF Contract No." },
              { key: "phone", label: "Phone", placeholder: "+254..." },
              { key: "email", label: "Email", placeholder: "pharmacy@example.com" },
              { key: "address", label: "Address" },
              { key: "county", label: "County" },
              { key: "website", label: "Website", placeholder: "www.example.co.ke" },
              { key: "paybill_no", label: "M-Pesa Paybill No.", placeholder: "800750" },
              { key: "till_no", label: "M-Pesa Till No.", placeholder: "4116834" },
              { key: "currency", label: "Currency Code", placeholder: "KES" },
              { key: "vat_rate", label: "VAT Rate (%)", placeholder: "16" },
            ]}
            onSave={saveSettings}
          />
          <LogoUpload />
        </div>
      )}

      {tab === "branch" && (
        <SettingsSection
          title="Branch Info"
          keys={["phone", "email", "branch_mpesa_till", "address"]}
          fields={[
            { key: "phone", label: "Phone Number", placeholder: "+254 712 345 678" },
            { key: "email", label: "Email Address", placeholder: "pharmacy@example.com" },
            { key: "branch_mpesa_till", label: "M-Pesa Till Number", placeholder: "123456" },
            { key: "address", label: "Physical Location / Address" },
          ]}
          onSave={saveSettings}
        />
      )}

      {tab === "inventory" && <InventorySettings onSave={saveSettings} />}

      {tab === "mpesa" && (
        canSystemConfig ? (
          <SettingsSection
            title="M-Pesa (Daraja API)"
            keys={["mpesa_consumer_key", "mpesa_consumer_secret", "mpesa_shortcode", "mpesa_passphrase", "mpesa_callback_url", "mpesa_tx_type", "mpesa_sandbox"]}
            fields={[
              { key: "mpesa_consumer_key", label: "Consumer Key", placeholder: "From Safaricom Developer Portal" },
              { key: "mpesa_consumer_secret", label: "Consumer Secret", type: "password" },
              { key: "mpesa_shortcode", label: "Business Shortcode / Till No.", placeholder: "174379 (sandbox)" },
              { key: "mpesa_passphrase", label: "Passphrase / Lipa Na M-Pesa Passkey", type: "password" },
              { key: "mpesa_callback_url", label: "Callback URL", placeholder: "https://your-public-ip/api/mpesa/callback", hint: "Must be publicly accessible from the internet" },
              { key: "mpesa_tx_type", label: "Transaction Type", placeholder: "CustomerBuyGoodsOnline or CustomerPayBillOnline" },
              { key: "mpesa_sandbox", label: "Sandbox Mode (true/false)", placeholder: "true", hint: "Set to false in production" },
            ]}
            onSave={saveSettings}
          />
        ) : <SystemConfigLock />
      )}

      {tab === "kra" && (
        canSystemConfig ? (
          <SettingsSection
            title="KRA ETR / TIMS Integration"
            keys={["kra_pin", "kra_branch_id", "kra_sandbox"]}
            fields={[
              { key: "kra_pin", label: "Trader KRA PIN", placeholder: "A123456789Z" },
              { key: "kra_branch_id", label: "Branch / BHF ID", placeholder: "00 (Head Office)", hint: "2-digit branch code from KRA TIMS registration" },
              { key: "kra_sandbox", label: "Sandbox Mode (true/false)", placeholder: "true", hint: "Use etims-sbx.kra.go.ke when true" },
            ]}
            onSave={saveSettings}
          />
        ) : <SystemConfigLock />
      )}

      {tab === "users" && <UsersSettings />}

      {tab === "system" && <SystemInfoTab user={user} />}
    </div>
  );
}
