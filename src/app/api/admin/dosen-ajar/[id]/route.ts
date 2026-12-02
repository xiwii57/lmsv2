// src/app/api/admin/dosen-ajar/[id]/route.ts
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
    const { dosenId, mataKuliahId, kelasId, scheduleDay, scheduleTime, room } = await req.json()

    // Hanya cek role kalau dosen diganti.
    if (dosenId) {
      const dosen = await db.user.findUnique({ where: { id: dosenId }, select: { role: true } })
      if (!dosen || dosen.role !== 'DOSEN') {
        return NextResponse.json({ error: 'User bukan dosen' }, { status: 400 })
      }
    }

    const data: {
      dosenId?: string
      mataKuliahId?: string
      kelasId?: string
      scheduleDay?: string
      scheduleTime?: string
      room?: string | null
    } = {}
    if (dosenId) data.dosenId = dosenId
    if (mataKuliahId) data.mataKuliahId = mataKuliahId
    if (kelasId) data.kelasId = kelasId
    if (scheduleDay) data.scheduleDay = scheduleDay
    if (scheduleTime) data.scheduleTime = scheduleTime
    if (room !== undefined) data.room = room || null

    const da = await db.dosenAjar.update({ where: { id }, data })
    await logAction(session.id, 'UPDATE_DOSENAJAR', `Update dosenAjar ${da.id}`, 'INFO')
    return NextResponse.json({ dosenAjar: da })
  } catch (e) {
    const code = prismaErrorCode(e)
    if (code === 'P2025') return NextResponse.json({ error: 'DosenAjar tidak ditemukan' }, { status: 404 })
    if (code === 'P2003') return NextResponse.json({ error: 'Mata kuliah atau kelas tidak ditemukan' }, { status: 400 })
    console.error('Admin dosen-ajar PUT error:', e)
    return NextResponse.json({ error: 'Gagal mengubah penugasan dosen' }, { status: 500 })
  }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { id } = await params
    await db.dosenAjar.delete({ where: { id } })
    await logAction(session.id, 'DELETE_DOSENAJAR', `Delete dosenAjar ${id}`, 'INFO')
    return NextResponse.json({ success: true })
  } catch (e) {
    const code = prismaErrorCode(e)
    if (code === 'P2025') return NextResponse.json({ error: 'DosenAjar tidak ditemukan' }, { status: 404 })
    if (code === 'P2003') return NextResponse.json({ error: 'Penugasan masih dipakai data lain' }, { status: 409 })
    console.error('Admin dosen-ajar DELETE error:', e)
    return NextResponse.json({ error: 'Gagal menghapus penugasan dosen' }, { status: 500 })
  }
}