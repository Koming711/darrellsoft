#!/bin/bash
# Deploy ke Vercel project "darrellsoft70" → https://darrellsoft70.vercel.app
# Usage: VERCEL_TOKEN=<token> bash scripts/deploy-darrellsoft70.sh
# Token: https://vercel.com/account/settings/tokens (scope: full account)
#
# Adaptasi resep tervalidasi worklog Task 116 (scripts/deploy.sh → project
# "darrellsoft"), dengan penyesuaian untuk project darrellsoft70:
#   0. link project (auto-create bila belum ada)
#   1. bootstrap env: copy semua env production dari project "darrellsoft"
#      bila satu tim/account; NEXT_PUBLIC_BASE_URL di-override ke domain baru
#      (variabel NEXT_PUBLIC_* dibake saat build, jadi harus benar SEBELUM deploy);
#      bila pull gagal (beda account), fallback DATABASE_URL Supabase yang
#      dikenal + secret wajib offline-mode v294 + CRON_SECRET vercel.json.
#   2. schema sqlite → postgresql + prisma generate
#   3. prisma db push ke Supabase (SESSION 5432) — v294 punya model BARU
#      IdempotencyKey → push ini BUKAN no-op (beda dgn era v272-v289)
#   4. hapus .env.production.local/.env.local SEBELUM upload (pelajaran worklog)
#   5. vercel --prod --yes
#   6. revert schema ke sqlite + prisma generate (dev lokal tetap cepat)
#   7. verifikasi: /api/health, sw.js (harus darrell-soft-v294), homepage
#
# CATATAN: setelah script ini, RESTART dev server lokal (scripts/devd.py) —
# dev process lama masih memegang Prisma client era PostgreSQL (pelajaran
# worklog Task 96/109: endpoint 500 "the URL must start with postgresql://").

set -e

TOKEN=${VERCEL_TOKEN:?VERCEL_TOKEN belum diset. Ambil dari https://vercel.com/account/settings/tokens lalu jalankan: VERCEL_TOKEN=xxx bash scripts/deploy-darrellsoft70.sh}
PROJ="darrellsoft70"
URL70="https://darrellsoft70.vercel.app"
SRC_PROJ="darrellsoft"   # project lama = sumber env production (bila satu tim)

echo "🚀 Deploy darrellsoft → $URL70 (project: $PROJ)"
echo ""

# ── Step 0: link project (auto-create bila belum ada) ────────────────────
if ! npx vercel link --yes --project "$PROJ" --token "$TOKEN" 2>/dev/null; then
  echo "📦 Project '$PROJ' belum ada di scope ini — membuat baru..."
  npx vercel project create "$PROJ" --token "$TOKEN"
  npx vercel link --yes --project "$PROJ" --token "$TOKEN"
fi
echo "✅ Linked ke project $PROJ"

# ── Step 1: bootstrap env production ─────────────────────────────────────
set_env() { # set_env NAME VALUE
  local name="$1" val="$2"
  [ -z "$val" ] && return 0
  npx vercel env remove "$name" production --yes --token "$TOKEN" >/dev/null 2>&1 || true
  printf "%s" "$val" | npx vercel env add "$name" --environment production --token "$TOKEN" >/dev/null
  echo "✅ env $name"
}

ENVFILE=/tmp/darrellsoft-prod.env
rm -rf /tmp/vercel-src && mkdir -p /tmp/vercel-src
COPY_OK=0
if (cd /tmp/vercel-src \
      && npx vercel link --yes --project "$SRC_PROJ" --token "$TOKEN" >/dev/null 2>&1 \
      && npx vercel env pull "$ENVFILE" --environment production --token "$TOKEN" >/dev/null 2>&1) \
   && [ -s "$ENVFILE" ]; then
  COPY_OK=1
  echo "✅ Env production '$SRC_PROJ' terpull — meng-copy ke $PROJ (BASE_URL diarahkan ke domain baru)..."
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in ''|\#*) continue ;; esac
    name="${line%%=*}"
    val="${line#*=}"
    val="${val%\"}"; val="${val#\"}"          # strip kutip bila ada
    case "$name" in
      DATABASE_URL) continue ;;               # diset eksplisit di bawah (anti basi)
      NEXT_PUBLIC_BASE_URL) val="$URL70" ;;   # domain baru dibake saat build
      NEXT_PUBLIC_REALTIME_URL|NOTIF_WS_URL)
        val="${val//www.darrellsoft.com/darrellsoft70.vercel.app}" ;;
    esac
    [ -z "$val" ] && continue
    set_env "$name" "$val" || echo "⚠️  gagal set $name (lanjut)"
  done < "$ENVFILE"
else
  echo "⚠️  Tidak bisa pull env dari project '$SRC_PROJ' (beda tim/account?)."
  echo "    Pakai DATABASE_URL Supabase yang dikenal. Secret lain"
  echo "    (MIDTRANS_*/SMTP_*/VAPID_*/NOTIF_WS_SECRET/HEALTH_MONITOR_KEY)"
  echo "    bila dibutuhkan → input manual di dashboard project $PROJ."
fi
rm -rf /tmp/vercel-src

# DATABASE_URL runtime — Supabase pooler transaction 6543 (sumber: scripts/
# deploy-vercel.sh; db push di Step 3 otomatis dikonversi ke SESSION 5432)
SUPA_URL=$(grep -o 'postgresql://postgres[^"]*' scripts/deploy-vercel.sh | head -1)
if [ -n "$SUPA_URL" ]; then
  set_env DATABASE_URL "$SUPA_URL"
else
  echo "❌ DATABASE_URL Supabase tidak ketemu di scripts/deploy-vercel.sh — set manual dulu di dashboard, lalu ulangi script ini."; exit 1
fi

set_env NEXT_PUBLIC_BASE_URL "$URL70"
set_env SUPABASE_REGION "ap-southeast-1"

# Offline mode v294: secret penandatanganan entitlement offline (random)
ENT=$(openssl rand -hex 32 2>/dev/null || echo 'darrell-offline-entitlement-v1-2026')
set_env OFFLINE_ENTITLEMENT_SECRET "$ENT"

# vercel.json crons (/api/cron/subscription-reminders + /api/health) butuh ini
CRON=$(openssl rand -hex 24 2>/dev/null || echo "ds-cron-$(date +%s)")
set_env CRON_SECRET "$CRON"

echo ""

# ── Step 2: schema sqlite → postgresql ───────────────────────────────────
echo "📦 Step 2: swap schema sqlite → postgresql..."
node scripts/prepare-build.js
npx prisma generate

# ── Step 3: push schema ke Supabase (v294: model IdempotencyKey BARU) ────
echo "📦 Step 3: push schema ke Supabase (SESSION 5432 via build-push-url)..."
PUSH_URL="$(DATABASE_URL="$SUPA_URL" node scripts/build-push-url.js)"
DATABASE_URL="$PUSH_URL" npx prisma db push --skip-generate

# ── Step 4: bersihkan file env SEBELUM upload ────────────────────────────
echo "📦 Step 4: hapus file env lokal (anti ikut ter-upload)..."
rm -f "$ENVFILE" .env.production.local .env.local

# ── Step 5: deploy production ────────────────────────────────────────────
echo "📦 Step 5: vercel --prod (build di Vercel ±2 menit)..."
npx vercel --prod --yes --token "$TOKEN"

# ── Step 6: revert schema utk dev lokal ──────────────────────────────────
echo "📦 Step 6: revert schema ke sqlite..."
node scripts/revert-schema.js
npx prisma generate

# ── Step 7: verifikasi pasca-deploy ──────────────────────────────────────
echo ""
echo "🔍 Step 7: verifikasi $URL70 ..."
sleep 8
echo -n "  /api/health : "; curl -s --max-time 20 "$URL70/api/health" | head -c 220; echo
echo -n "  sw.js       : "; curl -s --max-time 20 "$URL70/sw.js" | grep -o "darrell-soft-v[0-9]*" | head -1
echo -n "  homepage    : "; curl -s -o /dev/null -w "%{http_code}\n" --max-time 20 "$URL70/"
echo ""
echo "✅ Deploy selesai! Live di $URL70 — dev lokal tetap SQLite 🚀"
echo "   ⚠️  Restart dev server lokal (python3 .zscripts/spawn-daemon.py scripts/devd.py)"
echo "      bila endpoint mulai 500 (Prisma client era pg tertahan di memori)."
