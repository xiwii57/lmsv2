// src/app/api/admin/prodi/[id]/route.ts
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
    const { name, code } = await req.json()

    const data: { name?: string; code?: string } = {}
    if (name) data.name = name
    if (code) {
      data.code = String(code).toUpperCase()
      // Cek kode ganda di prodi LAIN, tanpa mengambil data prodi ini dulu.
      const dup = await db.prodi.findFirst({
        where: { code: data.code, NOT: { id } },
        select: { id: true },
      })
      if (dup) return NextResponse.json({ error: 'Kode prodi sudah ada' }, { status: 400 })
    }

    const prodi = await db.prodi.update({ where: { id }, data })
    await logAction(session.id, 'UPDATE_PRODI', `Update prodi ${prodi.id}`, 'INFO')
    return NextResponse.json({ prodi })
  } catch (e) {
    if (prismaErrorCode(e) === 'P2025') {
      return NextResponse.json({ error: 'Prodi tidak ditemukan' }, { status: 404 })
    }
    console.error('Admin prodi PUT error:', e)
    return NextResponse.json({ error: 'Gagal mengubah prodi' }, { status: 500 })
  }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { id } = await params
    const deleted = await db.prodi.delete({ where: { id } })
    await logAction(session.id, 'DELETE_PRODI', `Delete prodi ${deleted.code}`, 'INFO')
    return NextResponse.json({ success: true })
  } catch (e) {
    const code = prismaErrorCode(e)
    if (code === 'P2025') return NextResponse.json({ error: 'Prodi tidak ditemukan' }, { status: 404 })
    if (code === 'P2003') return NextResponse.json({ error: 'Prodi masih dipakai data lain' }, { status: 409 })
    console.error('Admin prodi DELETE error:', e)
    return NextResponse.json({ error: 'Gagal menghapus prodi' }, { status: 500 })
  }
}