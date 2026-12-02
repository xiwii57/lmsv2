// /src/app/api/dosen/tugas/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/session'
import { logAction } from '@/lib/logger'
import { validateFile, validateFileContent } from '@/lib/security'
import { uploadFile, removeFile } from '@/lib/storage'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'DOSEN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { searchParams } = new URL(req.url)
    const dosenAjarId = searchParams.get('dosenAjarId')
    const pertemuanId = searchParams.get('pertemuanId')

    // Validate dosenAjarId belongs to this dosen if provided
    if (dosenAjarId) {
      const da = await db.dosenAjar.findUnique({ where: { id: dosenAjarId }, select: { dosenId: true } })
      if (!da || da.dosenId !== session.id) {
        return NextResponse.json({ error: 'dosenAjar tidak ditemukan' }, { status: 403 })
      }
    }

    // Validate pertemuanId belongs to this dosen if provided
    if (pertemuanId) {
      const p = await db.pertemuan.findUnique({
        where: { id: pertemuanId },
        select: { dosenAjar: { select: { dosenId: true } } },
      })
      if (!p || p.dosenAjar.dosenId !== session.id) {
        return NextResponse.json({ error: 'pertemuan tidak ditemukan' }, { status: 403 })
      }
    }

    // Get all dosenAjar ids for this dosen
    const dosenAjarList = await db.dosenAjar.findMany({
      where: { dosenId: session.id },
      select: { id: true },
    })
    const dosenAjarIds = dosenAjarList.map((d) => d.id)

    const where: any = { dosenId: session.id }
    if (pertemuanId) {
      where.pertemuanId = pertemuanId
    }
    if (dosenAjarId) {
      where.dosenAjarId = dosenAjarId
    } else {
      where.dosenAjarId = { in: dosenAjarIds }
    }

    const tugas = await db.tugas.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        title: true,
        description: true,
        deadline: true,
        fileName: true,
        filePath: true,
        fileSize: true,
        fileType: true,
        createdAt: true,
        pertemuanId: true,
        dosenAjar: {
          select: {
            mataKuliah: { select: { name: true } },
            kelas: { select: { name: true } },
          },
        },
        _count: { select: { submissions: true } },
      },
    })

    return NextResponse.json({ tugas })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'DOSEN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const formData = await req.formData()
    const dosenAjarId = formData.get('dosenAjarId') as string | null
    const pertemuanId = (formData.get('pertemuanId') as string | null) || null
    const title = formData.get('title') as string | null
    const description = (formData.get('description') as string | null) || ''
    const deadlineStr = formData.get('deadline') as string | null
    const file = formData.get('file') as File | null

    if (!dosenAjarId || !title || !deadlineStr) {
      return NextResponse.json(
        { error: 'dosenAjarId, title, deadline wajib diisi' },
        { status: 400 }
      )
    }

    // Validate ownership dosenAjar
    const da = await db.dosenAjar.findUnique({ where: { id: dosenAjarId }, select: { dosenId: true } })
    if (!da || da.dosenId !== session.id) {
      return NextResponse.json({ error: 'dosenAjar tidak ditemukan' }, { status: 403 })
    }

    // Validate ownership pertemuan (kalau di-set)
    if (pertemuanId) {
      const p = await db.pertemuan.findUnique({
        where: { id: pertemuanId },
        select: { dosenAjarId: true },
      })
      if (!p || p.dosenAjarId !== dosenAjarId) {
        return NextResponse.json({ error: 'pertemuan tidak terkait dosenAjar ini' }, { status: 400 })
      }
    }

    const deadline = new Date(deadlineStr)
    if (isNaN(deadline.getTime())) {
      return NextResponse.json({ error: 'deadline tidak valid' }, { status: 400 })
    }

    let fileName: string | null = null
    let filePath: string | null = null
    let fileSize: number | null = null
    let fileType: string | null = null

    if (file && file.size > 0) {
      const fileValidation = validateFile(file)
      if (!fileValidation.valid) {
        return NextResponse.json({ error: fileValidation.error }, { status: 400 })
      }
      const contentValidation = await validateFileContent(file)
      if (!contentValidation.valid) {
        return NextResponse.json({ error: contentValidation.error }, { status: 400 })
      }
      filePath = await uploadFile('tugas', file)
      fileName = file.name
      fileSize = file.size
      fileType = file.type || null
    }

    let tugas
    try {
      tugas = await db.tugas.create({
        data: {
          dosenAjarId,
          pertemuanId,
          dosenId: session.id,
          title,
          description,
          deadline,
          fileName,
          filePath,
          fileSize,
          fileType,
        },
        select: {
          id: true,
          title: true,
          description: true,
          deadline: true,
          pertemuanId: true,
        },
      })
    } catch (err) {
      // Jangan tinggalkan file yatim di storage kalau insert DB gagal
      await removeFile(filePath)
      throw err
    }

    logAction(
      session.id,
      'CREATE_TUGAS',
      `Create tugas "${tugas.title}"${pertemuanId ? ` untuk pertemuan ${pertemuanId}` : ''}`,
      'INFO'
    ).catch(() => {})
    return NextResponse.json({ tugas })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 })
  }
}