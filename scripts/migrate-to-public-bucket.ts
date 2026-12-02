// /scripts/migrate-to-public-bucket.ts
// Salin lampiran dosen lama (folder tugas/ dan materi/) dari bucket private
// ke bucket public, dengan key yang SAMA → baris database tidak perlu diubah.
// File asli di bucket private TIDAK dihapus (jadi cadangan).
//   npx tsx --env-file=.env scripts/migrate-to-public-bucket.ts
import { createClient } from '@supabase/supabase-js'

const FOLDERS = ['tugas', 'materi']

async function main() {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  const from = process.env.SUPABASE_STORAGE_BUCKET || 'lms-files'
  const to = process.env.SUPABASE_PUBLIC_BUCKET || 'lms-uploads'
  if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum di-set di .env')

  const sb = createClient(url, key, { auth: { persistSession: false } })
  let ok = 0, skipped = 0, failed = 0

  for (const folder of FOLDERS) {
    for (let offset = 0; ; offset += 100) {
      const { data, error } = await sb.storage.from(from).list(folder, { limit: 100, offset })
      if (error) throw error
      if (!data || data.length === 0) break
      for (const obj of data) {
        if (!obj.id) continue // lewati sub-folder
        const path = `${folder}/${obj.name}`
        const { error: e } = await sb.storage.from(from).copy(path, path, { destinationBucket: to })
        if (!e) { ok++; console.log(`✓ ${path}`) }
        else if (/exist|duplicate|409/i.test(e.message || '')) { skipped++; console.log(`- ${path} sudah ada`) }
        else { failed++; console.error(`✗ ${path}: ${e.message}`) }
      }
      if (data.length < 100) break
    }
  }
  console.log(`\nSelesai: ${ok} disalin, ${skipped} dilewati, ${failed} gagal`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error('✗', e.message || e)
  process.exit(1)
})