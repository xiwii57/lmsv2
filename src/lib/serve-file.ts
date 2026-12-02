// /src/lib/serve-file.ts
// Handler bersama untuk membuka file dari Supabase Storage.
// Alur: cek login (HMAC cookie, TANPA query DB) → buat signed URL → redirect.
// File dikirim langsung dari CDN Supabase, bukan lewat server Next.js,
// jadi cepat dan tidak membebani function serverless.
import { NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { createSignedUrl, toStorageKey, isPublicKey, publicFileUrl } from '@/lib/storage'

// Tipe yang aman dibuka langsung di browser. Selain ini → diunduh.
const INLINE_EXT = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.txt'])

export async function serveStoredFile(rawPath: string, displayName?: string | null) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const key = toStorageKey(rawPath)
  if (!key) return NextResponse.json({ error: 'Path file tidak valid' }, { status: 400 })

  const dot = key.lastIndexOf('.')
  const ext = dot > -1 ? key.slice(dot).toLowerCase() : ''
  const inline = INLINE_EXT.has(ext)
  const safeName = displayName ? displayName.replace(/[\r\n"\\/]/g, '_').slice(0, 150) : undefined

  // Lampiran dosen (bucket public): langsung ke URL publik, tidak perlu signing.
  // Menjaga link lama /api/files/... tetap jalan.
  if (isPublicKey(key)) {
    const res = NextResponse.redirect(
      publicFileUrl(key, inline ? undefined : safeName || key.split('/')[1]),
      302,
    )
    res.headers.set('Cache-Control', 'private, max-age=300')
    return res
  }

  try {
    const url = await createSignedUrl(key, {
      expiresIn: 120,
      // Non-inline → paksa unduh dengan nama asli (bukan uuid)
      downloadName: inline ? undefined : safeName || key.split('/')[1],
    })
    if (!url) {
      return NextResponse.json(
        { error: 'File tidak ditemukan di storage. Minta pengirim untuk upload ulang.' },
        { status: 404 },
      )
    }
    const res = NextResponse.redirect(url, 302)
    res.headers.set('Cache-Control', 'private, no-store')
    return res
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 })
  }
}