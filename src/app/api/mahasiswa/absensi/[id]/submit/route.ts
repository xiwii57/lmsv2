// /src/app/api/mahasiswa/absensi/[id]/submit/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { db } from '@/lib/db'
import { logAction } from '@/lib/logger'
import { validateFile, validateFileContent } from '@/lib/security'
import { uploadFile, removeFile } from '@/lib/storage'

// POST - mahasiswa submit absen with optional file (surat sakit / bukti izin)
// Body: FormData with fields:
//   - status: 'HADIR' | 'IZIN' | 'SAKIT'
//   - note?: string
//   - file?: File (required for SAKIT, optional for IZIN)
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session || session.role !== 'MAHASISWA') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const { id } = await params
    const formData = await req.formData()
    const status = formData.get('status') as string || 'HADIR'
    const note = (formData.get('note') as string) || null
    const file = formData.get('file') as File | null

    if (!['HADIR', 'IZIN', 'SAKIT'].includes(status)) {
      return NextResponse.json({ error: 'Status tidak valid' }, { status: 400 })
    }

    // SAKIT wajib upload surat dokter
    if (status === 'SAKIT' && !file) {
      return NextResponse.json({
        error: 'Untuk status Sakit, wajib upload surat dokter (foto/pdf)'
      }, { status: 400 })
    }

    const absensi = await db.absensi.findUnique({
      where: { id },
      include: { dosenAjar: { include: { kelas: true } } },
    })
    if (!absensi) {
      return NextResponse.json({ error: 'Sesi absen tidak ditemukan' }, { status: 404 })
    }

    // Check expiry - both status and expiresAt
    const now = new Date()
    const isExpired = absensi.status === 'CLOSED' ||
      absensi.status === 'EXPIRED' ||
      (absensi.expiresAt && new Date(absensi.expiresAt) < now)
    if (isExpired) {
      const reason = absensi.status === 'EXPIRED' || (absensi.expiresAt && new Date(absensi.expiresAt) < now)
        ? 'sesi absen berakhir (waktu habis)'
        : 'sesi absen sudah ditutup dosen'
      return NextResponse.json({ error: reason }, { status: 400 })
    }
    if (absensi.status !== 'OPEN') {
      return NextResponse.json({ error: 'Sesi absen sudah ditutup' }, { status: 400 })
    }

    const mhsKelas = await db.mahasiswaKelas.findFirst({
      where: { mahasiswaId: session.id, kelasId: absensi.dosenAjar.kelasId },
    })
    if (!mhsKelas) {
      return NextResponse.json({ error: 'Anda tidak terdaftar di kelas ini' }, { status: 403 })
    }

    const existing = await db.absensiRecord.findUnique({
      where: { absensiId_mahasiswaId: { absensiId: id, mahasiswaId: session.id } },
    })
    if (existing) {
      return NextResponse.json({ error: 'Anda sudah absen untuk sesi ini', record: existing }, { status: 400 })
    }

    // Save uploaded file if present
    let fileName: string | null = null
    let filePath: string | null = null
    let fileSize: number | null = null
    let fileType: string | null = null
    if (file) {
      // Validate file (server-side) - extension + content check
      const fileValidation = validateFile(file)
      if (!fileValidation.valid) {
        return NextResponse.json({ error: fileValidation.error }, { status: 400 })
      }
      const contentValidation = await validateFileContent(file)
      if (!contentValidation.valid) {
        return NextResponse.json({ error: contentValidation.error }, { status: 400 })
      }
      filePath = await uploadFile('absensi', file)
      fileName = file.name
      fileSize = file.size
      fileType = file.type
    }

    let record
    try {
      record = await db.absensiRecord.create({
        data: {
          absensiId: id,
          mahasiswaId: session.id,
          status,
          note,
          fileName,
          filePath,
          fileSize,
          fileType,
        },
      })
    } catch (err) {
      await removeFile(filePath)
      throw err
    }

    await logAction(session.id, 'SUBMIT_ABSENSI', `Absen ${status} untuk pertemuan ${absensi.pertemuan}${file ? ' (with file)' : ''}`, 'INFO')

    return NextResponse.json({ record })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Gagal submit absen' }, { status: 500 })
  }
}