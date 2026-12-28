import { useQuery } from "@tanstack/react-query";
import api from "../lib/api";
import type { PrintSettings } from "../lib/printTemplates";

export function usePrintSettings(): PrintSettings {
  const { data: settings = [] } = useQuery<{ key: string; value: string }[]>({
    queryKey: ["settings"],
    queryFn: () => api.get("/settings").then((r: any) => r.data),
    staleTime: 60_000,
  });

  const get = (key: string) => settings.find((s) => s.key === key)?.value ?? "";

  return {
    pharmacyName: get("pharmacy_name") || "MediFlow Pharmacy",
    address: get("address") || "",
    phone: get("phone") || "",
    email: get("email") || "",
    county: get("county") || "",
    vatRate: parseFloat(get("vat_rate") || "16"),
    logo: get("logo") || "",
    currency: get("currency") || "KES",
  };
}
