// /src/app/api/dosen/tugas/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/session'
import { logAction } from '@/lib/logger'
import { uploadFile, removeFile } from '@/lib/storage'
import { validateFile, validateFileContent } from '@/lib/security'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'DOSEN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { id } = await params
    const tugas = await db.tugas.findUnique({
      where: { id },
      include: {
        dosenAjar: { include: { mataKuliah: true, kelas: true } },
        _count: { select: { submissions: true } },
      },
    })
    if (!tugas) return NextResponse.json({ error: 'Tugas tidak ditemukan' }, { status: 404 })
    if (tugas.dosenId !== session.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    return NextResponse.json({ tugas })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 })
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'DOSEN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { id } = await params
    const existing = await db.tugas.findUnique({ where: { id } })
    if (!existing) return NextResponse.json({ error: 'Tugas tidak ditemukan' }, { status: 404 })
    if (existing.dosenId !== session.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const formData = await req.formData()
    const title = formData.get('title') as string | null
    const description = formData.get('description') as string | null
    const deadlineStr = formData.get('deadline') as string | null
    const file = formData.get('file') as File | null

    const data: any = {}
    if (title) data.title = title
    if (description !== null) data.description = description
    if (deadlineStr) {
      const deadline = new Date(deadlineStr)
      if (isNaN(deadline.getTime())) {
        return NextResponse.json({ error: 'deadline tidak valid' }, { status: 400 })
      }
      data.deadline = deadline
    }

    if (file && file.size > 0) {
      const fileValidation = validateFile(file)
      if (!fileValidation.valid) {
        return NextResponse.json({ error: fileValidation.error }, { status: 400 })
      }
      const contentValidation = await validateFileContent(file)
      if (!contentValidation.valid) {
        return NextResponse.json({ error: contentValidation.error }, { status: 400 })
      }
      // Upload yang baru dulu; file lama dihapus setelah DB berhasil diupdate
      data.filePath = await uploadFile('tugas', file)
      data.fileName = file.name
      data.fileSize = file.size
      data.fileType = file.type || null
    }

    let tugas
    try {
      tugas = await db.tugas.update({
        where: { id },
        data,
        include: {
          dosenAjar: { include: { mataKuliah: true, kelas: true } },
        },
      })
    } catch (err) {
      if (data.filePath) await removeFile(data.filePath)
      throw err
    }
    if (data.filePath && existing.filePath) await removeFile(existing.filePath)

    await logAction(session.id, 'UPDATE_TUGAS', `Update tugas ${id}`, 'INFO')
    return NextResponse.json({ tugas })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 })
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'DOSEN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { id } = await params
    const existing = await db.tugas.findUnique({ where: { id } })
    if (!existing) return NextResponse.json({ error: 'Tugas tidak ditemukan' }, { status: 404 })
    if (existing.dosenId !== session.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const subs = await db.tugasSubmission.findMany({
      where: { tugasId: id },
      select: { filePath: true },
    })

    await db.tugas.delete({ where: { id } })
    // File tugas dosen + semua file submission mahasiswa ikut dihapus dari storage
    await removeFile(existing.filePath)
    await Promise.all(subs.map((x) => removeFile(x.filePath)))
    await logAction(session.id, 'DELETE_TUGAS', `Delete tugas ${existing.title}`, 'INFO')
    return NextResponse.json({ success: true })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 })
  }
}