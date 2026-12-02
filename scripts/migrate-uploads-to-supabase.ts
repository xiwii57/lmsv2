// /scripts/migrate-uploads-to-supabase.ts
// Pindahkan file lama dari folder lokal ke Supabase Storage, dengan key yang SAMA
// dengan yang tersimpan di database → data lama langsung bisa dibuka lagi,
// tanpa perlu mengubah baris database.
//
// Jalankan di komputer yang masih punya folder uploads/ (atau /tmp/uploads):
//   npx tsx --env-file=.env scripts/migrate-uploads-to-supabase.ts [folder-sumber]
//
// folder-sumber default: ./uploads  (isi: tugas/, materi/, absensi/, submissions/)
import { createClient } from '@supabase/supabase-js'
import { readdir, readFile, stat } from 'fs/promises'
import path from 'path'

const FOLDERS = ['tugas', 'materi', 'absensi', 'submissions']
const MIME: Record<string, string> = {
  '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.txt': 'text/plain', '.md': 'text/markdown',
  '.zip': 'application/zip', '.rar': 'application/vnd.rar',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}

async function main() {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'lms-files'
  if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum di-set di .env')
  const root = path.resolve(process.argv[2] || 'uploads')
  const sb = createClient(url, key, { auth: { persistSession: false } })

  let ok = 0, skipped = 0, failed = 0
  for (const folder of FOLDERS) {
    const dir = path.join(root, folder)
    let names: string[] = []
    try { names = await readdir(dir) } catch { console.log(`- ${dir} tidak ada, dilewati`); continue }
    for (const name of names) {
      const full = path.join(dir, name)
      if (!(await stat(full)).isFile()) continue
      const objectKey = `${folder}/${name}`
      const { error } = await sb.storage.from(bucket).upload(objectKey, await readFile(full), {
        contentType: MIME[path.extname(name).toLowerCase()] || 'application/octet-stream',
        upsert: false,
      })
      if (!error) { ok++; console.log(`✓ ${objectKey}`) }
      else if (/already exists|Duplicate/i.test(error.message)) { skipped++; console.log(`= ${objectKey} (sudah ada)`) }
      else { failed++; console.error(`✗ ${objectKey}: ${error.message}`) }
    }
  }
  console.log(`\nSelesai: ${ok} diupload, ${skipped} sudah ada, ${failed} gagal`)
  if (failed) process.exit(1)
}

main().catch((e) => { console.error('✗', e.message || e); process.exit(1) })