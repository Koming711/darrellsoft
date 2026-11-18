import { redirect } from 'next/navigation'

// Halaman "Pengguna & Pembeli" DIHAPUS (permintaan user, Task 42).
// Seluruh kontennya (kelola Pengguna/Calon Pembeli/Pembeli, ±1500 baris) dan
// API-nya (/api/pengguna, /api/pembeli, /api/calon-pembeli) sudah dihapus karena
// hanya dipakai halaman ini. Fungsi kelola akun pelanggan kini di Panel Admin.
//
// Rute lama tetap diarahkan (pola sama dgn /panel-admin/pengguna) agar link
// notifikasi pendaftaran yang tersimpan di DB tidak menuju 404.
export default function Page() {
  redirect('/panel-admin?tab=pelanggan&sub=baru')
}
