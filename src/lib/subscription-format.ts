/**
 * Format mata uang & tanggal untuk alur langganan — implementasi manual agar
 * deterministik di server maupun browser (menghindari hydration mismatch).
 * Nama file dibedakan dari lib/format.ts (punya helper aplikasi lain).
 */

/** Format Rupiah: 150000 → "Rp150.000" */
export function formatRupiah(n: number | null | undefined): string {
  if (n === null || n === undefined) return "-";
  const isNeg = n < 0;
  const abs = Math.abs(Math.round(n));
  const s = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${isNeg ? "-" : ""}Rp${s}`;
}

/** Kode unik 3 digit: 7 → "007" */
export function formatUniqueCode(code: number | null | undefined): string {
  if (!code) return "-";
  return code.toString().padStart(3, "0");
}

const BULAN = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

export function formatDate(d: Date | string | null | undefined): string {
  if (!d) return "-";
  const date = typeof d === "string" ? new Date(d) : d;
  if (isNaN(date.getTime())) return "-";
  return `${date.getDate()} ${BULAN[date.getMonth()]} ${date.getFullYear()}`;
}

export function formatDateTime(d: Date | string | null | undefined): string {
  if (!d) return "-";
  const date = typeof d === "string" ? new Date(d) : d;
  if (isNaN(date.getTime())) return "-";
  const hh = date.getHours().toString().padStart(2, "0");
  const mm = date.getMinutes().toString().padStart(2, "0");
  return `${date.getDate()} ${BULAN[date.getMonth()].slice(0, 3)} ${date.getFullYear()}, ${hh}.${mm}`;
}

/** Sisa hari (bulat ke atas), minimal 0. */
export function daysLeft(endDate: Date | string | null | undefined): number {
  if (!endDate) return 0;
  const end = typeof endDate === "string" ? new Date(endDate) : endDate;
  if (isNaN(end.getTime())) return 0;
  const diff = end.getTime() - Date.now();
  return Math.max(0, Math.ceil(diff / (24 * 60 * 60 * 1000)));
}

/** Label durasi: 30 → "30 hari", 365 → "1 tahun" */
export function formatDuration(days: number): string {
  if (days % 365 === 0 && days >= 365) {
    const y = days / 365;
    return `${y} tahun`;
  }
  if (days % 30 === 0 && days >= 30) {
    const m = days / 30;
    return `${m} bulan`;
  }
  return `${days} hari`;
}

// ===== TIER DURASI LANGGANAN (Task 160 — permintaan owner) =====
// Paket Basic / Pro / Premium bisa dibeli dlm durasi panjang dgn diskon:
// 3 bulan (5%), 6 bulan (10%), 12 bulan (15%). Paket Semi Basic (slug "trial")
// TIDAK punya dropdown — durasinya tetap (15 hari) dan tidak bisa diperpanjang
// dgn paket yang sama.
export interface DurationTier {
  months: number;
  discountPct: number;
}

export const DURATION_TIERS: DurationTier[] = [
  { months: 1, discountPct: 0 },
  { months: 3, discountPct: 5 },
  { months: 6, discountPct: 10 },
  { months: 12, discountPct: 15 },
];

export function getDurationTier(months: number): DurationTier {
  return DURATION_TIERS.find((t) => t.months === months) ?? DURATION_TIERS[0];
}

export function isValidMonths(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && DURATION_TIERS.some((t) => t.months === n);
}

/** Total harga paket utk N bulan SETELAH diskon durasi (dibulatkan ke rupiah). */
export function tierTotal(monthlyPrice: number, months: number): number {
  const tier = getDurationTier(months);
  return Math.round(monthlyPrice * tier.months * (1 - tier.discountPct / 100));
}

/** Harga normal N bulan (SEBELUM diskon durasi) — tampil dicoret. */
export function tierOriginal(monthlyPrice: number, months: number): number {
  return Math.round(monthlyPrice * getDurationTier(months).months);
}

/** Masa berlaku efektif N bulan (durasi dasar paket × N bulan). */
export function tierDurationDays(baseDurationDays: number, months: number): number {
  return Math.round(baseDurationDays * getDurationTier(months).months);
}

/** Label singkat: 1 → "1 Bulan", 12 → "12 Bulan". */
export function tierLabel(months: number): string {
  return `${getDurationTier(months).months} Bulan`;
}

/** Label + diskon utk dropdown: "3 Bulan (Diskon 5%)" / "1 Bulan". */
export function tierOptionLabel(months: number): string {
  const tier = getDurationTier(months);
  return tier.discountPct > 0 ? `${tier.months} Bulan (Diskon ${tier.discountPct}%)` : `${tier.months} Bulan`;
}

/** Apakah paket ini mendapat dropdown durasi — semua paket berbayar KECUALI Semi Basic (slug trial). */
export function planEligibleForDuration(plan: { slug: string; monthlyPrice: number }): boolean {
  return plan.monthlyPrice > 0 && plan.slug !== "trial";
}
