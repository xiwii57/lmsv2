// src/app/api/admin/kelas/route.ts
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

    const prodiId = new URL(req.url).searchParams.get('prodiId')

    const kelas = await db.kelas.findMany({
      where: prodiId ? { prodiId } : undefined,
      orderBy: { name: 'asc' },
      include: {
        prodi: true,
        _count: { select: { mahasiswaKelas: true, dosenAjar: true } },
      },
    })
    return NextResponse.json({ kelas })
  } catch (e) {
    console.error('Admin kelas GET error:', e)
    return NextResponse.json({ error: 'Gagal memuat kelas' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { name, prodiId } = await req.json()
    if (!name || !prodiId) {
      return NextResponse.json({ error: 'name dan prodiId wajib diisi' }, { status: 400 })
    }

    // Tanpa cek prodi lebih dulu: kalau prodi tidak ada, database menolak (P2003).
    const kelas = await db.kelas.create({ data: { name, prodiId } })
    await logAction(session.id, 'CREATE_KELAS', `Create kelas ${kelas.name}`, 'INFO')
    return NextResponse.json({ kelas })
  } catch (e) {
    if (prismaErrorCode(e) === 'P2003') {
      return NextResponse.json({ error: 'Prodi tidak ditemukan' }, { status: 400 })
    }
    console.error('Admin kelas POST error:', e)
    return NextResponse.json({ error: 'Gagal membuat kelas' }, { status: 500 })
  }
}