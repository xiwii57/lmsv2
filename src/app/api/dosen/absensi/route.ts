// /src/app/api/dosen/absensi/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/session'
import { logAction } from '@/lib/logger'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session || session.role !== 'DOSEN') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const dosenAjarId = searchParams.get('dosenAjarId')

    const where: any = { dosenAjar: { dosenId: session.id } }
    if (dosenAjarId) where.dosenAjarId = dosenAjarId

    // Auto-expire: satu updateMany (sebelumnya findMany + filter + updateMany)
    const now = new Date()
    await db.absensi.updateMany({
      where: { ...where, status: 'OPEN', expiresAt: { lt: now } },
      data: { status: 'EXPIRED', closedAt: now },
    })

    const absensi = await db.absensi.findMany({
      where,
      orderBy: [{ tanggal: 'desc' }, { pertemuan: 'asc' }],
      include: {
        dosenAjar: { include: { mataKuliah: true, kelas: true } },
        _count: { select: { records: true } },
      },
    })

    return NextResponse.json({ absensi })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session || session.role !== 'DOSEN') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const { dosenAjarId, tanggal, pertemuan, topic, durationMin } = body
    if (!dosenAjarId || !tanggal || pertemuan === undefined) {
      return NextResponse.json({ error: 'dosenAjarId, tanggal, pertemuan wajib diisi' }, { status: 400 })
    }

    const da = await db.dosenAjar.findUnique({ where: { id: dosenAjarId } })
    if (!da || da.dosenId !== session.id) {
      return NextResponse.json({ error: 'dosenAjar tidak ditemukan' }, { status: 403 })
    }

    const tanggalDate = new Date(tanggal)
    if (isNaN(tanggalDate.getTime())) {
      return NextResponse.json({ error: 'tanggal tidak valid' }, { status: 400 })
    }

    const now = new Date()
    const dur = Number(durationMin) || 60
    const expiresAt = new Date(now.getTime() + dur * 60 * 1000)

    const absensi = await db.absensi.create({
      data: {
        dosenAjarId, tanggal: tanggalDate, pertemuan: Number(pertemuan),
        topic: topic || null, status: 'OPEN', openedAt: now,
        expiresAt, durationMin: dur,
      },
      include: { dosenAjar: { include: { mataKuliah: true, kelas: true } } },
    })

    await logAction(session.id, 'CREATE_ABSENSI', `Open absensi pertemuan ${absensi.pertemuan} (${dur} min expiry)`, 'INFO')
    return NextResponse.json({ absensi })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 })
  }
}