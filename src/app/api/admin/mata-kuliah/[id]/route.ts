// src/app/api/admin/mata-kuliah/[id]/route.ts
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
    const { name, code, sks, semester, prodiId } = await req.json()

    const data: {
      name?: string
      code?: string
      sks?: number
      semester?: number
      prodiId?: string
    } = {}
    if (name) data.name = name
    if (sks !== undefined) data.sks = Number(sks)
    if (semester !== undefined) data.semester = Number(semester)
    if (prodiId) data.prodiId = prodiId
    if (code) {
      data.code = String(code).toUpperCase()
      // Cek kode ganda di mata kuliah LAIN, tanpa mengambil data ini dulu.
      const dup = await db.mataKuliah.findFirst({
        where: { code: data.code, NOT: { id } },
        select: { id: true },
      })
      if (dup) return NextResponse.json({ error: 'Kode mata kuliah sudah ada' }, { status: 400 })
    }

    const mk = await db.mataKuliah.update({ where: { id }, data })
    await logAction(session.id, 'UPDATE_MATAKULIAH', `Update mata kuliah ${mk.id}`, 'INFO')
    return NextResponse.json({ mataKuliah: mk })
  } catch (e) {
    const code = prismaErrorCode(e)
    if (code === 'P2025') return NextResponse.json({ error: 'Mata kuliah tidak ditemukan' }, { status: 404 })
    if (code === 'P2003') return NextResponse.json({ error: 'Prodi tidak ditemukan' }, { status: 400 })
    console.error('Admin mata-kuliah PUT error:', e)
    return NextResponse.json({ error: 'Gagal mengubah mata kuliah' }, { status: 500 })
  }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { id } = await params
    const deleted = await db.mataKuliah.delete({ where: { id } })
    await logAction(session.id, 'DELETE_MATAKULIAH', `Delete mata kuliah ${deleted.code}`, 'INFO')
    return NextResponse.json({ success: true })
  } catch (e) {
    const code = prismaErrorCode(e)
    if (code === 'P2025') return NextResponse.json({ error: 'Mata kuliah tidak ditemukan' }, { status: 404 })
    if (code === 'P2003') return NextResponse.json({ error: 'Mata kuliah masih dipakai data lain' }, { status: 409 })
    console.error('Admin mata-kuliah DELETE error:', e)
    return NextResponse.json({ error: 'Gagal menghapus mata kuliah' }, { status: 500 })
  }
}