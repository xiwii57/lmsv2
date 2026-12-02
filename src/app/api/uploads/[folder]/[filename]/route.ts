// /src/app/api/uploads/[folder]/[filename]/route.ts
import { NextRequest } from 'next/server'
import { serveStoredFile } from '@/lib/serve-file'

// Kompatibilitas URL lama: /api/uploads/<folder>/<filename>
// (tugas | materi | absensi | submissions). Sekarang diarahkan ke Supabase Storage.
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ folder: string; filename: string }> },
) {
  const { folder, filename } = await params
  return serveStoredFile(`${folder}/${filename}`, req.nextUrl.searchParams.get('name'))
}