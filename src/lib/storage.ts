// /src/lib/storage.ts
// ============================================================================
// Penyimpanan file: SEMUA file (tugas, materi, absensi, submission) disimpan
// di Supabase Storage (bucket private). Tidak ada lagi path lokal / folder
// /tmp, jadi file tidak hilang saat server restart, cold start, atau deploy.
//
// Yang disimpan di database hanya "key" objek, contoh: `tugas/<uuid>.pdf`.
// Key lama (`/uploads/tugas/xxx.pdf`, `/api/uploads/absensi/xxx.png`) tetap
// dikenali lewat toStorageKey(), jadi data lama tidak perlu diubah.
//
// Env yang dibutuhkan (SERVER ONLY, jangan pakai prefix NEXT_PUBLIC_):
//   SUPABASE_URL                 https://<project-ref>.supabase.co
//   SUPABASE_SERVICE_ROLE_KEY    service_role key (Project Settings → API)
//   SUPABASE_STORAGE_BUCKET      opsional, default "lms-files"
// ============================================================================
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { generateStorageFilename } from '@/lib/security'

export type StorageFolder = 'tugas' | 'materi' | 'absensi' | 'submissions'

const FOLDERS: readonly string[] = ['tugas', 'materi', 'absensi', 'submissions']
export const STORAGE_BUCKET = process.env.SUPABASE_STORAGE_BUCKET || 'lms-files'

let _client: SupabaseClient | null = null

function client(): SupabaseClient {
  if (_client) return _client
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new Error(
      'Storage belum dikonfigurasi. Set SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di .env',
    )
  }
  _client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return _client
}

/**
 * Normalisasi nilai filePath dari database (format lama maupun baru) menjadi
 * key storage `<folder>/<nama-file>`. Return null kalau tidak valid
 * (path traversal, folder tidak dikenal, dsb).
 */
export function toStorageKey(filePath: string | null | undefined): string | null {
  if (!filePath) return null
  let p = filePath.split('?')[0].trim()
  try {
    p = decodeURIComponent(p)
  } catch {
    return null
  }
  p = p.replace(/\\/g, '/')
  p = p.replace(/^\/?api\//, '')       // /api/uploads/x/y → uploads/x/y
  p = p.replace(/^\/?uploads\//, '')   // /uploads/x/y     → x/y
  p = p.replace(/^\/?files\//, '')     // /files/x/y       → x/y
  p = p.replace(/^\/+/, '')

  const parts = p.split('/')
  if (parts.length !== 2) return null
  const [folder, name] = parts
  if (!FOLDERS.includes(folder)) return null
  if (!name || name === '.' || name === '..' || name.includes('\0')) return null
  return `${folder}/${name}`
}

/** Upload satu file ke Supabase Storage. Return key yang disimpan ke DB. */
export async function uploadFile(folder: StorageFolder, file: File): Promise<string> {
  const key = `${folder}/${generateStorageFilename(file.name)}`
  const body = Buffer.from(await file.arrayBuffer())
  const { error } = await client()
    .storage.from(STORAGE_BUCKET)
    .upload(key, body, {
      contentType: file.type || 'application/octet-stream',
      cacheControl: '3600',
      upsert: false,
    })
  if (error) throw new Error(`Gagal menyimpan file ke storage: ${error.message}`)
  return key
}

/** Hapus file (best effort — tidak melempar error kalau file sudah tidak ada). */
export async function removeFile(filePath: string | null | undefined): Promise<void> {
  const key = toStorageKey(filePath)
  if (!key) return
  try {
    await client().storage.from(STORAGE_BUCKET).remove([key])
  } catch (e) {
    console.error('removeFile gagal:', key, e)
  }
}

/** URL sementara (default 2 menit) untuk membuka/mengunduh file private. */
export async function createSignedUrl(
  key: string,
  opts: { expiresIn?: number; downloadName?: string } = {},
): Promise<string | null> {
  const { data, error } = await client()
    .storage.from(STORAGE_BUCKET)
    .createSignedUrl(key, opts.expiresIn ?? 120, opts.downloadName ? { download: opts.downloadName } : undefined)
  if (error || !data?.signedUrl) return null
  return data.signedUrl
}