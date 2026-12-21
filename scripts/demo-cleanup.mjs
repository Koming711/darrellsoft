// demo-cleanup.mjs — pulihkan password admin asli (setelah demo selesai)
import { Database } from 'bun:sqlite'
import { readFileSync, unlinkSync, existsSync } from 'fs'

const stashPath = '/home/z/my-project/.demo-admin-hash.json'
if (!existsSync(stashPath)) {
  console.log('stash tidak ada — tidak ada yang dipulihkan')
  process.exit(0)
}
const stash = JSON.parse(readFileSync(stashPath, 'utf8'))
const db = new Database('/home/z/my-project/db/custom.db')
db.query("UPDATE Pengguna SET password=? WHERE username=?").run(stash.oldHash, stash.username)
const row = db.query("SELECT length(password) n FROM Pengguna WHERE username=?").get(stash.username)
console.log(`password ${stash.username} dipulihkan (hash ${row.n} char, disimpan ${stash.savedAt})`)
db.close()
unlinkSync(stashPath)
const otpBefore = '/home/z/my-project/.demo-otpdev-before.txt'
if (existsSync(otpBefore)) unlinkSync(otpBefore)
console.log('file stash demo dihapus')
