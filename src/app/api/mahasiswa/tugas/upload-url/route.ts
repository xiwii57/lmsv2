// /src/app/api/mahasiswa/tugas/upload-url/route.ts
// Langkah 1 upload tugas: validasi ringan lalu beri URL upload langsung ke storage.
import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { validateFileMeta } from '@/lib/security'
import { createSignedUploadUrl } from '@/lib/storage'
import { getSubmittableTugas } from '@/lib/tugas-submit'

export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session || session.role !== 'MAHASISWA') {
    return NextResponse.json({ error: 'Sesi berakhir, silakan login ulang.' }, { status: 401 })
  }
  try {
    const body = await req.json().catch(() => null)
    const { tugasId, fileName, fileSize } = body ?? {}
    if (typeof tugasId !== 'string' || !tugasId) {
      return NextResponse.json({ error: 'Tugas tidak valid.' }, { status: 400 })
    }
    const meta = validateFileMeta(fileName, fileSize)
    if (!meta.valid) return NextResponse.json({ error: meta.error }, { status: 400 })

    const check = await getSubmittableTugas(tugasId, session.id)
    if ('error' in check) return NextResponse.json({ error: check.error }, { status: check.status })

    // Key diikat ke pemilik: submit hanya menerima key berawalan id mahasiswa ini.
    const { key, signedUrl } = await createSignedUploadUrl('submissions', fileName, `${session.id}_`)
    return NextResponse.json({ key, signedUrl })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Gagal menyiapkan upload.' }, { status: 500 })
  }
}