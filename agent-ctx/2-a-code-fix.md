# Task 2-a — Group-aware API fixes (work record)

## Scope
22 API route files converted to company-group semantics (`getDataFilter` / `canAccessRecord` /
`requireGroupMenu` from `@/lib/server-auth`) plus fire-and-forget `emitDataChange` broadcasts
from `@/lib/realtime-data` after successful mutations only. Reference pattern: `src/app/api/papers/[id]/route.ts`.

## Files changed (all edits via Edit/MultiEdit/Write)
1. `src/app/api/customers/[id]/route.ts` — GET/PUT/DELETE strict ownership → `canAccessRecord` (404 'Customer not found'); PUT/DELETE add `requireGroupMenu('master-customer')`; PUT/DELETE emit `['customers']`.
2. `src/app/api/customers/[id]/history/route.ts` — GET customer gate → `canAccessRecord` merged into existing 404 'Customer tidak ditemukan'; invoice list already getDataFilter (untouched); read-only, no emit.
3. `src/app/api/customers/route.ts` — GET invoiceCount findMany where `{userId: user.id, docType:'invoice'}` → `{docType:'invoice', ...filter}` (reuses existing group filter); POST emit `['customers']` after create.
4. `src/app/api/finishings/route.ts` — POST: `requireGroupMenu('master-finishing')` + emit `['finishings']`.
5. `src/app/api/finishings/[id]/route.ts` — GET/PUT/DELETE → `canAccessRecord` (404 'Finishing not found'); PUT/DELETE guard 'master-finishing' + emit `['finishings']` (DELETE emits after `checkAndSetMasterCleared`).
6. `src/app/api/printing-costs/route.ts` — POST guard 'master-ongkos-cetak' + emit `['printing-costs']`.
7. `src/app/api/printing-costs/[id]/route.ts` — GET/PUT/DELETE → `canAccessRecord` (404 'Printing cost not found'); PUT/DELETE guard + emit.
8. `src/app/api/master-kertas/route.ts` — POST guard 'master-harga-kertas' + emit `['master-kertas']`.
9. `src/app/api/master-kertas/[id]/route.ts` — GET/PUT/DELETE → `canAccessRecord` (404 'Data kertas tidak ditemukan'); PUT/DELETE guard + emit. No related-kategori validation exists in this file, so nothing to widen there.
10. `src/app/api/toko-pemasok/route.ts` — POST guard 'master-toko-pemasok' + emit `['toko-pemasok']`.
11. `src/app/api/toko-pemasok/[id]/route.ts` — GET/PUT/DELETE → `canAccessRecord` (404 'Toko pemasok not found'); PUT/DELETE guard + emit.
12. `src/app/api/kategori/route.ts` — POST/PUT/DELETE guard 'daftar-kategori'; POST dup-check scope → `{nama, ...getDataFilter(user)}` (group-wide duplicate names rejected); emit `['kategori']` on POST/PUT/DELETE success. PUT dup-check left as-is per instructions.
13. `src/app/api/barang/route.ts` — POST customer validation → `canAccessRecord` (404 'Customer tidak ditemukan'); kode-prefix taken-check findMany → `where: await getDataFilter(user)` (group prefixes respected); emit `['items']` after create. Guard 'master-barang' was already present.
14. `src/app/api/items/route.ts` — GET where → `await getDataFilter(user)`; GET customer gate → `canAccessRecord`; GET BarangCustomer regs where → `{customerId, ...getDataFilter}`; POST guard 'master-barang' + customer gate → `canAccessRecord` + emit `['items']`. Pagination/shape untouched.
15. `src/app/api/items/[id]/route.ts` — PUT/DELETE item ownership → `canAccessRecord` (404 'Item tidak ditemukan', incl. inside DELETE self-heal `attempt()`); PUT customer gate → `canAccessRecord`; PUT/DELETE guard 'master-barang' + emit `['items']`.
16. `src/app/api/customer-items/route.ts` — CRITICAL LEAK FIXED: `loadFlat` now takes `dataFilter` param threaded from GET; BarangCustomer where always group-scoped (`{customerId, ...dataFilter}` or `dataFilter` alone); response shape unchanged (retry/self-heal path passes same filter); GET+POST customer gates → `canAccessRecord` (404); POST guard 'harga-customer' + emit `['harga-customer','customers']`.
17. `src/app/api/customer-items/[id]/route.ts` — PUT/DELETE ownership → `canAccessRecord(user, existing.userId ?? existing.customer?.userId ?? null)` (BarangCustomer.userId is nullable String? — falls back to owner via related customer), merged into 404 'Barang tidak ditemukan'; guard 'harga-customer' + emit `['harga-customer','customers']`.
18. `src/app/api/prices/route.ts` — GET+PUT customer gate → `canAccessRecord` (404 'Pelanggan tidak ditemukan'); GET barang/barangCustomer queries → getDataFilter; PUT foundItems/deleteMany/findFirst → getDataFilter scope (create keeps `userId: user.id` as creator); PUT guard 'harga-customer' + emit `['harga-customer']`.
19. `src/app/api/barang-customer/route.ts` — GET regs where `{customerId, userId}` → `{customerId, ...getDataFilter}`; PUT guard 'harga-customer' + emit `['harga-customer']`; DELETE: adds customer `canAccessRecord` gate (404 'Customer tidak ditemukan'), replaces own-user deleteMany with group-scoped `findFirst` + `delete by id` (semantics preserved: no-match still returns `{success: true}`); guard + emit.
20. `src/app/api/dokupro-history/route.ts` — SECURITY: no auth anywhere → POST/GET now `requireAuth` + `getServerUser`; GET findMany scoped via getDataFilter (`where` widened to `Record<string, unknown>`); POST ignores body-supplied `userId`, stores `user.id`. No emit (no DataEntity for DocumentHistory).
21. `src/app/api/dokupro-history/[id]/route.ts` — SECURITY: GET/DELETE now `requireAuth`; record fetched then `canAccessRecord(user, doc.userId)` else 404 'Not found'. No emit.
22. `src/app/api/biaya/kategori/route.ts` — POST guard 'biaya' after requireAuth (per-user UserSetting; no emit, no other change).

Grep for `/api/dokupro-history` across `src/` and `src/components`: **no references** → per instructions applied the minimal auth fix (routes kept, not deleted).

## Verification
- `npx eslint <22 files>` → clean: files: 22, errors: 0, warnings: 0 (exit 0).
- `npx tsc --noEmit` full-project **OOM-killed in this sandbox** (4GB RAM, exit 137 SIGKILL) — verified instead with a temporary scoped tsconfig (`extends` main tsconfig, include = the 22 files) deleted afterwards: only pre-existing diagnostics surface — `db.masterKertas` (model absent from schema.prisma; those exact lines pre-date this task) and 2 pre-existing errors in untouched `src/lib/server-auth.ts`. Zero TS errors introduced by this task's edits.
- Schema/.env/worklog/db untouched. Dev server not started. No test files written.

## Deviations (minor, reasoned)
- Foreign-record 403s were folded into the file's existing 404 not-found message (per reference pattern / hide-existence rule) for every strict-ownership gate, including customer gates in files 2/14/15/16/17/18/19.
- File 19 DELETE: chose `findFirst` (group scope) + `delete by id` as explicitly suggested; response stays `{success: true}` even when nothing matched, preserving old semantics.
- File 15 DELETE emit placed after the self-heal retry result (`ok`) and before `return { ok: true }` so it never fires on the 404 path.
