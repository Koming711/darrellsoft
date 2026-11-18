# Task 2-b — RBAC guards + realtime emit on Documents / Hitung / Potong / Biaya / Stock Bahan APIs (work record)

## Scope
38 files (37 route files + `src/lib/potong-sync-apply.ts`). Every write endpoint now has the
group RBAC guard (`requireGroupMenu(request, '<menuId>')` after `requireAuth`), strict-ownership
gates were replaced by `canAccessRecord` (404 + file's existing not-found message; DELETE
orphan-cleanup exceptions kept verbatim), and `emitDataChange(['<entity>'], user)` fires
fire-and-forget right before each successful mutation return (never on GET, never on error
paths). Reference pattern: `src/app/api/papers/[id]/route.ts`.

## Files changed (all edits via Edit/MultiEdit)
**Documents**
1. `src/app/api/invoices/route.ts` — POST: guard `'invoice'` + emit `['invoice']`. GET already getDataFilter (untouched).
2. `src/app/api/invoices/[id]/route.ts` — PUT/DELETE: guard `'invoice'` (canAccessRecord already present, 403 'Akses ditolak' responses kept) + emit `['invoice']` after update/delete.
3. `src/app/api/surat-jalan/route.ts` — POST: guard `'surat-jalan'` + emit `['surat-jalan']`.
4. `src/app/api/surat-jalan/[id]/route.ts` — PUT/DELETE: guard `'surat-jalan'` + emit `['surat-jalan']`.
5. `src/app/api/purchase-order/route.ts` — POST: guard `'purchase-order'` + emit `['invoice']` (PO pages notify entity 'invoice' by convention).
6. `src/app/api/purchase-order/[id]/route.ts` — PUT/DELETE: guard `'purchase-order'` + emit `['invoice']`.
7. `src/app/api/purchase-order/receive/route.ts` — POST: guard `'purchase-order'`; Bahan matching widened `where: { userId }` → `where: { ...(await getDataFilter(user)) }` (owner-created PO received by member now increments shared stock instead of duplicating Bahan; surrounding logic verified — rows only used for name-matching/kode-scan/`update by id`; new rows still created under current `userId`, semantics kept); emit `['invoice', 'stock-bahan']` before success return.
8. `src/app/api/history/route.ts` — POST: fixed hard-coded `'invoice'` guard replaced with docType→menuId map (`invoice`/`invoice-pelunasan`→'invoice', `purchase-order`→'purchase-order', `surat-jalan`→'surat-jalan', else 'invoice') computed BEFORE the guard (body parse moved above the guard since docType lives in body; guard still precedes validation); emit `['invoice']` after successful create. GET already getDataFilter.
9. `src/app/api/history/[id]/route.ts` — PUT/POST(restore)/DELETE: guard `'invoice'` added after requireAuth in each method + emit `['invoice']` after each successful mutation. Linked-PEL cleanup logic untouched.
10. `src/app/api/history/generate-number/route.ts` — POST: guard `'invoice'` (read-only number preview — no emit).
11. `src/app/api/riwayat-cetakan/[id]/route.ts` — PUT/DELETE strict `item.userId !== user.id` → `canAccessRecord` (PUT denial now 404 'Riwayat tidak ditemukan' per reference pattern; DELETE keeps its own in-exception 403 'Riwayat ini milik akun lain'); guard `'hitung-cetakan'` on both; emit `['riwayat-cetakan']`. DELETE orphan-cleanup exception kept exactly as-is.
12. `src/app/api/riwayat-finishing/route.ts` — POST: guard `'hitung-finishing'` + emit `['finishings']`.
13. `src/app/api/riwayat-finishing/[id]/route.ts` — PUT/DELETE strict → `canAccessRecord` (404 'Riwayat tidak ditemukan'); guard `'hitung-finishing'`; emit `['finishings']`.
14. `src/app/api/riwayat-harga-kertas/route.ts` — POST: guard `'hitung-harga-kertas'` + emit `['papers']`.
15. `src/app/api/riwayat-harga-kertas/[id]/route.ts` — PUT/DELETE strict → `canAccessRecord`; guard `'hitung-harga-kertas'`; emit `['papers']`.
16. `src/app/api/riwayat-ongkos-cetak/route.ts` — POST: guard `'hitung-ongkos-cetak'` + emit `['printing-costs']`.
17. `src/app/api/riwayat-ongkos-cetak/[id]/route.ts` — PUT/DELETE strict → `canAccessRecord`; guard `'hitung-ongkos-cetak'`; emit `['printing-costs']`.
18. `src/app/api/riwayat-potong-kertas/route.ts` — POST already guarded 'potong-kertas' + group-aware: added emit `['riwayat-potong-kertas']` only.
19. `src/app/api/riwayat-potong-kertas/[id]/route.ts` — PUT/DELETE strict → `canAccessRecord` (DELETE orphan exception kept, own 403 kept); guard `'potong-kertas'` on both; PUT auto-sync scope fixed: `const gctx = await getGroupContext(user.id); const syncScope = gctx?.memberIds?.length ? gctx.memberIds : [user.id]` passed to `autoSyncLinkedHc(updated, syncScope)` (HC created by another group member now syncs too); emit `['riwayat-potong-kertas']` after PUT/DELETE success.
20. `src/lib/potong-sync-apply.ts` — `autoSyncLinkedHc(pk, ownerId: string)` → `autoSyncLinkedHc(pk, ownerIds: string | string[])`, normalized internally (`const ids = Array.isArray(ownerIds) ? ownerIds : [ownerIds]`, where `userId: { in: ids }`); doc comment updated. Single-string callers stay compatible; `applyPkToHcSync` untouched.
21. `src/app/api/cutting-records/route.ts` — POST: guard `'potong-kertas'` after requireAuth + emit `['riwayat-potong-kertas']` (GET already getDataFilter).
22. `src/app/api/cutting-records/[id]/route.ts` — GET/PUT/DELETE strict → `canAccessRecord` (404 'Riwayat potong tidak ditemukan'; GET no guard); guard `'potong-kertas'` on PUT/DELETE; emit `['riwayat-potong-kertas']` after PUT/DELETE success.
23. `src/app/api/gabungan-cetakan/route.ts` — POST: guard `'hitung-cetakan'` + emit `['riwayat-cetakan']`.
24. `src/app/api/gabungan-cetakan/[id]/route.ts` — PATCH/DELETE: guard `'hitung-cetakan'` + emit `['riwayat-cetakan']` (loadOwnedDoc via dataFilter already OK).
25. `src/app/api/potong-cetakan-sync/route.ts` — POST: guard `'hitung-cetakan'` + emit `['riwayat-cetakan']`. GET untouched.

**Biaya**
26. `src/app/api/biaya/[id]/route.ts` — GET/PUT/DELETE strict → `canAccessRecord` (404 'Biaya not found'; GET no guard); guard `'biaya'` on PUT/DELETE; emit `['biaya']` after PUT/DELETE success.
27. `src/app/api/expenses/route.ts` — POST: guard `'biaya'` + emit `['biaya']` (GET already getDataFilter).
28. `src/app/api/expenses/[id]/route.ts` — PUT/DELETE strict → `canAccessRecord` (404 'Biaya tidak ditemukan'); guard `'biaya'`; emit `['biaya']`.

**Stock bahan (entity 'stock-bahan')**
29. `src/app/api/stock-bahan/route.ts` — PUT/DELETE: guard `'stock-bahan'` after requireAuth (canAccessRecord already present) + emit `['stock-bahan']` after success. POST left untouched (guard already existed; emit not requested for it — see deviations).
30. `src/app/api/stock-bahan/[id]/route.ts` — DELETE: guard `'stock-bahan'` + emit. GET untouched.
31. `src/app/api/stock-bahan/masuk/route.ts` — POST/PUT/DELETE: guard `'stock-bahan'` + emit `['stock-bahan']` after each successful mutation.
32. `src/app/api/stock-bahan/keluar/route.ts` — POST/PUT/DELETE: same (guard + emit 'stock-bahan').
33. `src/app/api/stock-bahan/penyesuaian/route.ts` — POST/PUT/DELETE: same.
34. `src/app/api/stock-bahan/mutasi/route.ts` — POST (3 success paths: masuk/keluar/penyesuaian) + PUT: guard `'stock-bahan'` + emit `['stock-bahan']` on every success path. Special bahanLama/bahanBaru handling NOT altered.
35. `src/app/api/stock-bahan/kategori/route.ts` — POST/PUT/DELETE: guard `'stock-bahan'` + emit `['stock-bahan']` on success.
36. `src/app/api/stock-bahan/suplier/route.ts` — POST/PUT/DELETE: guard `'stock-bahan'` + emit `['stock-bahan']` (PUT emit placed after the suplierNama snapshot cascade so the broadcast follows the full write).
37. `src/app/api/stock-bahan/suppliers/route.ts` — POST/PUT/DELETE: guard `'stock-bahan'` + emit `['stock-bahan']`.
38. `src/app/api/potong-kertas/optimize/route.ts` — POST: guard `'potong-kertas'` after requireAuth (pure read-only calculation — no emit). `const where` dead-code line left as-is.

## Verification
- `npx eslint <38 files>` → exit 0, **0 problems** (no output).
- Full-project `npx tsc --noEmit` **OOM-killed in this sandbox** (4GB RAM, exit 137 SIGKILL — same as task 2-a). Verified instead with temporary scoped tsconfigs (`extends` main tsconfig, include = only the files in question; scaffolding deleted afterwards):
  - scoped tsc over the 38 changed files → only pre-existing diagnostics surface.
  - scoped tsc over the HEAD (pre-task) versions of the same files shows the **identical** diagnostic set: `db.cuttingRecord` / `db.expense` / `db.suplier` missing from the (stale) generated Prisma client — models genuinely absent from `prisma/schema.prisma` (pre-existing runtime concern, schema off-limits) — plus the pre-existing `item.userId` nullability error inside the untouched DELETE orphan blocks and 2 pre-existing errors in untouched `src/lib/server-auth.ts`. **Zero TS errors introduced by this task.**

## Deviations (minor, reasoned)
- `purchase-order/receive` Bahan filter written as `where: { ...(await getDataFilter(user)) }` (object-spread inside `where`, matching `papers/[id]` kategori pattern) — the literal `where: ...(await getDataFilter(user))` from the task text is invalid TS object syntax.
- Ownership-denial responses folded into each file's existing 404 not-found message per reference pattern, EXCEPT the two DELETE orphan-exception blocks (riwayat-cetakan/[id], riwayat-potong-kertas/[id]) which keep their original 403 'Riwayat ini milik akun lain' verbatim as required ("keep the exception exactly as-is; only replace the ownership gate").
- `history/route.ts` POST: body parse moved before the RBAC guard so docType→menuId can be computed first; guard still runs before the `docType/dataJson wajib diisi` validation, so group members without the menu still get 403 before any other handling.
- `stock-bahan/route.ts` POST (create bahan) was NOT given an emit: item 28 explicitly scoped changes to PUT/DELETE and listed POST only as the guard reference (contrast item 34, which explicitly calls out "(POST: add guard too, emit on success)"). No code in that POST was touched.
- Stale comments directly above replaced ownership gates ("Strict ownership: only the owner...") were updated to group-aware wording; no other comments/refactors.
