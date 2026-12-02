// /src/app/api/mahasiswa/tugas/submit/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { db } from '@/lib/db'
import { logAction } from '@/lib/logger'
import { validateFile, validateFileContent } from '@/lib/security'
import { uploadFile, removeFile } from '@/lib/storage'

// Submit tugas (upload file jawaban) → file disimpan di Supabase Storage.
// Urutan sengaja murah: 1 query validasi (tugas + keanggotaan kelas sekaligus),
// validasi file, upload, 1 upsert. Log ditulis setelah respons terkirim.
export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session || session.role !== 'MAHASISWA') {
    return NextResponse.json({ error: 'Sesi berakhir, silakan login ulang.' }, { status: 401 })
  }

  let newKey: string | null = null
  try {
    const formData = await req.formData()
    const tugasId = formData.get('tugasId')
    const note = ((formData.get('note') as string | null) || '').slice(0, 500)
    const file = formData.get('file')

    if (typeof tugasId !== 'string' || !tugasId) {
      return NextResponse.json({ error: 'Tugas tidak valid.' }, { status: 400 })
    }
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: 'Pilih file jawaban terlebih dahulu.' }, { status: 400 })
    }

    // 1 query: tugas + cek mahasiswa terdaftar di kelas tugas ini + submission lama
    const tugas = await db.tugas.findFirst({
      where: {
        id: tugasId,
        dosenAjar: { kelas: { mahasiswaKelas: { some: { mahasiswaId: session.id } } } },
      },
      select: {
        id: true,
        title: true,
        deadline: true,
        submissions: {
          where: { mahasiswaId: session.id },
          select: { filePath: true, nilai: true },
        },
      },
    })
    if (!tugas) {
      return NextResponse.json(
        { error: 'Tugas tidak ditemukan atau Anda tidak terdaftar di kelas ini.' },
        { status: 404 },
      )
    }
    if (new Date(tugas.deadline) < new Date()) {
      return NextResponse.json(
        { error: 'Deadline sudah lewat, tugas tidak bisa dikumpulkan lagi.' },
        { status: 400 },
      )
    }
    const previous = tugas.submissions[0]
    if (previous?.nilai != null) {
      return NextResponse.json(
        { error: 'Tugas sudah dinilai dosen, file tidak bisa diganti lagi.' },
        { status: 400 },
      )
    }

    const basic = validateFile(file)
    if (!basic.valid) return NextResponse.json({ error: basic.error }, { status: 400 })
    const deep = await validateFileContent(file)
    if (!deep.valid) return NextResponse.json({ error: deep.error }, { status: 400 })

    newKey = await uploadFile('submissions', file)

    const submission = await db.tugasSubmission.upsert({
      where: { tugasId_mahasiswaId: { tugasId, mahasiswaId: session.id } },
      update: {
        fileName: file.name,
        filePath: newKey,
        fileSize: file.size,
        fileType: file.type,
        note,
        submittedAt: new Date(),
      },
      create: {
        tugasId,
        mahasiswaId: session.id,
        fileName: file.name,
        filePath: newKey,
        fileSize: file.size,
        fileType: file.type,
        note,
      },
      select: {
        id: true,
        fileName: true,
        filePath: true,
        fileSize: true,
        submittedAt: true,
        nilai: true,
        feedback: true,
      },
    })

    // Submission lama diganti → hapus file lamanya dari storage (tidak menahan respons)
    if (previous?.filePath) void removeFile(previous.filePath)

    void logAction(session.id, 'SUBMIT_TUGAS', `Submit tugas \"${tugas.title}\"`, 'INFO')
    return NextResponse.json({ submission, replaced: !!previous })
  } catch (e: any) {
    if (newKey) await removeFile(newKey)
    return NextResponse.json({ error: e.message || 'Upload gagal, coba lagi.' }, { status: 500 })
  }
}