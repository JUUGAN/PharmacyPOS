import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function fmt(n: number, decimals = 2) {
  return new Intl.NumberFormat("en-KE", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n);
}

export function fmtDate(d: string | Date) {
  return new Date(d).toLocaleDateString("en-KE", { day: "2-digit", month: "short", year: "numeric" });
}

export function fmtDateTime(d: string | Date) {
  return new Date(d).toLocaleString("en-KE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function daysUntil(d: string | Date) {
  const diff = new Date(d).getTime() - Date.now();
  return Math.ceil(diff / 86400000);
}

export function today() {
  return new Date().toISOString().slice(0, 10);
}
