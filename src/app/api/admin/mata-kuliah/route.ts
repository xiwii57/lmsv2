// src/app/api/admin/mata-kuliah/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/session'
import { logAction } from '@/lib/logger'
import { prismaErrorCode } from '@/lib/utils'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { searchParams } = new URL(req.url)
    const prodiId = searchParams.get('prodiId')
    const semester = searchParams.get('semester')

    const where: { prodiId?: string; semester?: number } = {}
    if (prodiId) where.prodiId = prodiId
    if (semester) where.semester = Number(semester)

    const mataKuliah = await db.mataKuliah.findMany({
      where,
      orderBy: [{ semester: 'asc' }, { name: 'asc' }],
      include: {
        prodi: true,
        _count: { select: { dosenAjar: true } },
      },
    })
    return NextResponse.json({ mataKuliah })
  } catch (e) {
    console.error('Admin mata-kuliah GET error:', e)
    return NextResponse.json({ error: 'Gagal memuat mata kuliah' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { name, code, sks, semester, prodiId } = await req.json()
    if (!name || !code || !prodiId) {
      return NextResponse.json({ error: 'name, code, prodiId wajib diisi' }, { status: 400 })
    }
    if (sks === undefined || semester === undefined) {
      return NextResponse.json({ error: 'sks, semester wajib diisi' }, { status: 400 })
    }

    const upperCode = String(code).toUpperCase()
    const dup = await db.mataKuliah.findFirst({ where: { code: upperCode }, select: { id: true } })
    if (dup) return NextResponse.json({ error: 'Kode mata kuliah sudah ada' }, { status: 400 })

    // Prodi tidak dicek terpisah: kalau tidak ada, database menolak (P2003).
    const mk = await db.mataKuliah.create({
      data: { name, code: upperCode, sks: Number(sks), semester: Number(semester), prodiId },
    })
    await logAction(session.id, 'CREATE_MATAKULIAH', `Create mata kuliah ${mk.name} (${mk.code})`, 'INFO')
    return NextResponse.json({ mataKuliah: mk })
  } catch (e) {
    if (prismaErrorCode(e) === 'P2003') {
      return NextResponse.json({ error: 'Prodi tidak ditemukan' }, { status: 400 })
    }
    console.error('Admin mata-kuliah POST error:', e)
    return NextResponse.json({ error: 'Gagal membuat mata kuliah' }, { status: 500 })
  }
}