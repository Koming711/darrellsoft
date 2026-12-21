// demo-prep.mjs — persiapan demo pendaftaran + popup notifikasi (LOKAL saja)
// 1) catat & set password admin 'admin' sementara (dipulihkan di demo-cleanup)
// 2) set Setting otp_dev_mode='true' (OTP dikembalikan di response — tanpa Fonnte)
// 3) pastikan ada minimal 2 admin penerima (user-admin + user-superadmin sudah ada)
import { Database } from 'bun:sqlite'
import bcrypt from 'bcryptjs'

const db = new Database('/home/z/my-project/db/custom.db')
const now = new Date().toISOString()

// --- password admin (simpan hash lama utk restore) ---
const admin = db.query("SELECT id, password FROM Pengguna WHERE username='admin'").get()
if (!admin) throw new Error('user admin tidak ditemukan')
const oldHash = admin.password
const tmpHash = bcrypt.hashSync('Demo322!', 10)
const stash = { savedAt: now, username: 'admin', oldHash }
await Bun.write('/home/z/my-project/.demo-admin-hash.json', JSON.stringify(stash))
db.query("UPDATE Pengguna SET password=? WHERE username='admin'").run(tmpHash)
console.log('password admin sementara diset (hash lama disimpan di .demo-admin-hash.json)')

// --- otp_dev_mode ---
const row = db.query("SELECT value FROM Setting WHERE key='otp_dev_mode'").get()
await Bun.write('/home/z/my-project/.demo-otpdev-before.txt', row ? row.value : '(kosong)')
db.query("INSERT INTO Setting (id, key, value, \"createdAt\", \"updatedAt\") VALUES (?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
  .run(`set-otpdev-${Date.now()}`, 'otp_dev_mode', 'true', now, now)
console.log('otp_dev_mode sebelumnya:', row ? row.value : '(kosong)', '→ true')

// --- penerima admin ---
const admins = db.query("SELECT id, username, role FROM Pengguna WHERE role IN ('admin','superadmin')").all()
console.log('penerima notifikasi (admin+superadmin):', JSON.stringify(admins))
db.close()
