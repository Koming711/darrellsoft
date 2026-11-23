import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server-auth'
import fs from 'fs/promises'
import fss from 'fs'
import path from 'path'
import { Readable } from 'stream'

/**
 * TEMP FILE DROP — DOWNLOAD arsip workspace dari folder upload.
 *
 * Pasangan dari POST /api/temp-file-drop (upload chunk 4MB): file besar
 * (mis. arsip workspace ~50MB per part) tidak bisa dikirim lewat IM/chat
 * gateway, jadi diunduh langsung lewat aplikasi via browser.
 *
 * GET  /api/temp-file-drop/download?name=<nama file di folder upload>
 *      - Streaming (createReadStream → Readable.toWeb) — TIDAK memuat
 *        seluruh file ke memori, aman untuk file ratusan MB.
 *      - Keamanan: wajib login; nama yang diminta HARUS persis sama dengan
 *        salah satu entri folder upload (tidak ada resolusi path → traversal
 *        mustahil); header attachment + nosniff.
 *
 * Sifatnya sementara — dihapus setelah proses transfer selesai.
 */

const UPLOAD_DIR = path.join(process.cwd(), 'upload')

/** Nama aman untuk header Content-Disposition ASCII fallback. */
function asciiFallbackName(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '_')
  return clean || 'download.bin'
}

export async function GET(request: NextRequest) {
  const authErr = requireAuth(request)
  if (authErr) return authErr

  const { searchParams } = new URL(request.url)
  const requested = searchParams.get('name') || ''
  if (!requested) {
    return NextResponse.json({ error: 'Parameter "name" wajib diisi' }, { status: 400 })
  }

  // Tolak sejak awal pola traversal yang jelas (defensif; cek entri di bawah
  // sudah menjamin kecocokan persis dengan nama berkas di folder upload).
  if (requested.includes('/') || requested.includes('\\') || requested.includes('..')) {
    return NextResponse.json({ error: 'Nama file tidak valid' }, { status: 400 })
  }

  let st: Awaited<ReturnType<typeof fs.stat>>
  try {
    await fs.mkdir(UPLOAD_DIR, { recursive: true })
    const entries = await fs.readdir(UPLOAD_DIR)
    if (!entries.includes(requested)) {
      return NextResponse.json({ error: 'File tidak ditemukan' }, { status: 404 })
    }
    st = await fs.stat(path.join(UPLOAD_DIR, requested))
  } catch {
    return NextResponse.json({ error: 'File tidak ditemukan' }, { status: 404 })
  }
  if (!st.isFile()) {
    return NextResponse.json({ error: 'Bukan file biasa' }, { status: 400 })
  }

  // Streaming: Node Readable → Web ReadableStream (tanpa buffer penuh).
  const nodeStream = fss.createReadStream(path.join(UPLOAD_DIR, requested))
  nodeStream.on('error', () => nodeStream.destroy())
  const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>

  return new NextResponse(webStream as unknown as BodyInit, {
    status: 200,
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(st.size),
      'Content-Disposition': `attachment; filename="${asciiFallbackName(requested)}"; filename*=UTF-8''${encodeURIComponent(requested)}`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
