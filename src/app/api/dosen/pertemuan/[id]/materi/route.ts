// /src/app/api/dosen/pertemuan/[id]/materi/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/session'
import { logAction } from '@/lib/logger'
import { validateFile, validateFileContent } from '@/lib/security'
import { uploadFile, removeFile } from '@/lib/storage'

// ============================================================================
// POST - upload materi file untuk pertemuan
// ----------------------------------------------------------------------------
// Body FormData:
//   - title (wajib) — judul materi (display)
//   - file (wajib) — file materi (PDF/DOCX/PPTX/dll)
//
// Security:
//   - Validate ownership dosen → pertemuan → dosenAjar → dosenId
//   - validateFile (extension blocklist + allowlist + double extension check)
//   - validateFileContent (magic bytes + content pattern scan)
//   - sanitizeFilename (strip path traversal + null bytes)
// ============================================================================
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession()
    if (!session || session.role !== 'DOSEN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { id } = await params

    // Validate ownership
    const pertemuan = await db.pertemuan.findUnique({
      where: { id },
      select: { dosenAjar: { select: { dosenId: true } } },
    })
    if (!pertemuan) {
      return NextResponse.json({ error: 'Pertemuan tidak ditemukan' }, { status: 404 })
    }
    if (pertemuan.dosenAjar.dosenId !== session.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const formData = await req.formData()
    const title = formData.get('title') as string | null
    const file = formData.get('file') as File | null

    if (!title || !title.trim()) {
      return NextResponse.json({ error: 'Judul materi wajib diisi' }, { status: 400 })
    }
    if (title.length > 200) {
      return NextResponse.json({ error: 'Judul materi maksimal 200 karakter' }, { status: 400 })
    }
    if (!file || file.size === 0) {
      return NextResponse.json({ error: 'File materi wajib' }, { status: 400 })
    }

    // Validate file (extension + MIME + double extension + null byte)
    const fileValidation = validateFile(file)
    if (!fileValidation.valid) {
      return NextResponse.json({ error: fileValidation.error }, { status: 400 })
    }

    // Validate file content (magic bytes + content pattern scan)
    const contentValidation = await validateFileContent(file)
    if (!contentValidation.valid) {
      return NextResponse.json({ error: contentValidation.error }, { status: 400 })
    }

    // Simpan file ke Supabase Storage
    const storageKey = await uploadFile('materi', file)

    // Simpan ke database (kalau gagal, file di storage dibersihkan)
    let materi
    try {
      materi = await db.materiPertemuan.create({
        data: {
          pertemuanId: id,
          title: title.trim(),
          fileName: file.name,
          filePath: storageKey,
          fileSize: file.size,
          fileType: file.type || null,
        },
        select: {
          id: true,
          title: true,
          fileName: true,
          filePath: true,
          fileSize: true,
          fileType: true,
          createdAt: true,
        },
      })
    } catch (err) {
      await removeFile(storageKey)
      throw err
    }

    logAction(
      session.id,
      'UPLOAD_MATERI',
      `Upload materi "${title}" untuk pertemuan ${id}`,
      'INFO',
    ).catch(() => {})

    return NextResponse.json({ materi })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 })
  }
}