// /scripts/setup-storage.ts
// Buat bucket private di Supabase Storage (sekali saja).
//   npx tsx --env-file=.env scripts/setup-storage.ts
import { createClient } from '@supabase/supabase-js'

async function main() {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'lms-files'
  if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum di-set di .env')

  const sb = createClient(url, key, { auth: { persistSession: false } })
  const { data: buckets, error: listErr } = await sb.storage.listBuckets()
  if (listErr) throw listErr
  if (buckets?.some((b) => b.name === bucket)) {
    console.log(`✓ Bucket "${bucket}" sudah ada`)
    return
  }
  const { error } = await sb.storage.createBucket(bucket, {
    public: false,
    fileSizeLimit: 50 * 1024 * 1024,
  })
  if (error) throw error
  console.log(`✓ Bucket private "${bucket}" dibuat`)
}

main().catch((e) => {
  console.error('✗', e.message || e)
  process.exit(1)
})