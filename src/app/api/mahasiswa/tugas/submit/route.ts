// /src/app/api/mahasiswa/tugas/submit/route.ts
// Langkah 3 upload tugas: file sudah ada di storage (diupload browser langsung),
// di sini hanya mencatat ke database. Tidak ada file yang lewat server ini.
import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { db } from '@/lib/db'
import { logAction } from '@/lib/logger'
import { validateFileMeta } from '@/lib/security'
import { removeFile, toStorageKey } from '@/lib/storage'
import { getSubmittableTugas } from '@/lib/tugas-submit'

export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session || session.role !== 'MAHASISWA') {
    return NextResponse.json({ error: 'Sesi berakhir, silakan login ulang.' }, { status: 401 })
  }

  const body = await req.json().catch(() => null)
  const { tugasId, key, fileName, fileSize, fileType } = body ?? {}
  const note = (typeof body?.note === 'string' ? body.note : '').slice(0, 500)

  if (typeof tugasId !== 'string' || !tugasId || typeof key !== 'string') {
    return NextResponse.json({ error: 'Data pengumpulan tidak valid.' }, { status: 400 })
  }
  // Hanya key yang diterbitkan untuk mahasiswa ini (lihat upload-url).
  if (toStorageKey(key) !== key || !key.startsWith(`submissions/${session.id}_`)) {
    return NextResponse.json({ error: 'File tidak valid.' }, { status: 400 })
  }

  try {
    const meta = validateFileMeta(fileName, fileSize)
    const check = meta.valid
      ? await getSubmittableTugas(tugasId, session.id)
      : { error: meta.error!, status: 400 as const }
    if ('error' in check) {
      void removeFile(key) // file sudah terlanjur terupload → buang
      return NextResponse.json({ error: check.error }, { status: check.status })
    }
    const { tugas } = check
    const previous = tugas.submissions[0]

    const submission = await db.tugasSubmission.upsert({
      where: { tugasId_mahasiswaId: { tugasId, mahasiswaId: session.id } },
      update: {
        fileName: String(fileName).slice(0, 255),
        filePath: key,
        fileSize,
        fileType: typeof fileType === 'string' ? fileType.slice(0, 120) : '',
        note,
        submittedAt: new Date(),
      },
      create: {
        tugasId,
        mahasiswaId: session.id,
        fileName: String(fileName).slice(0, 255),
        filePath: key,
        fileSize,
        fileType: typeof fileType === 'string' ? fileType.slice(0, 120) : '',
        note,
      },
      select: {
        id: true, fileName: true, filePath: true, fileSize: true,
        submittedAt: true, nilai: true, feedback: true,
      },
    })

    if (previous?.filePath && previous.filePath !== key) void removeFile(previous.filePath)
    void logAction(session.id, 'SUBMIT_TUGAS', `Submit tugas "${tugas.title}"`, 'INFO')
    return NextResponse.json({ submission, replaced: !!previous })
  } catch (e: any) {
    void removeFile(key)
    return NextResponse.json({ error: e.message || 'Gagal menyimpan pengumpulan.' }, { status: 500 })
  }
}