// src/app/api/admin/kelas/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/session'
import { logAction } from '@/lib/logger'
import { prismaErrorCode } from '@/lib/utils'

type Ctx = { params: Promise<{ id: string }> }

export async function PUT(req: NextRequest, { params }: Ctx) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { id } = await params
    const { name, prodiId } = await req.json()

    const data: { name?: string; prodiId?: string } = {}
    if (name) data.name = name
    if (prodiId) data.prodiId = prodiId

    // Satu query. Data tidak ada -> P2025, prodi tidak ada -> P2003.
    const kelas = await db.kelas.update({ where: { id }, data })
    await logAction(session.id, 'UPDATE_KELAS', `Update kelas ${kelas.id}`, 'INFO')
    return NextResponse.json({ kelas })
  } catch (e) {
    const code = prismaErrorCode(e)
    if (code === 'P2025') return NextResponse.json({ error: 'Kelas tidak ditemukan' }, { status: 404 })
    if (code === 'P2003') return NextResponse.json({ error: 'Prodi tidak ditemukan' }, { status: 400 })
    console.error('Admin kelas PUT error:', e)
    return NextResponse.json({ error: 'Gagal mengubah kelas' }, { status: 500 })
  }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { id } = await params
    // delete mengembalikan data yang dihapus, jadi tidak perlu findUnique dulu.
    const deleted = await db.kelas.delete({ where: { id } })
    await logAction(session.id, 'DELETE_KELAS', `Delete kelas ${deleted.name}`, 'INFO')
    return NextResponse.json({ success: true })
  } catch (e) {
    const code = prismaErrorCode(e)
    if (code === 'P2025') return NextResponse.json({ error: 'Kelas tidak ditemukan' }, { status: 404 })
    if (code === 'P2003') return NextResponse.json({ error: 'Kelas masih dipakai data lain' }, { status: 409 })
    console.error('Admin kelas DELETE error:', e)
    return NextResponse.json({ error: 'Gagal menghapus kelas' }, { status: 500 })
  }
}