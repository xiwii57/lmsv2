// /src/app/api/dosen/pertemuan/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/session'
import { logAction } from '@/lib/logger'

// ============================================================================
// GET - list pertemuan untuk dosen yang login
// ----------------------------------------------------------------------------
// Query params:
//   - dosenAjarId (optional) — filter by kelas tertentu
//
// Response: { pertemuan: [...] }
// Security: hanya return pertemuan milik DosenAjar dosen yang login
// ============================================================================
export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session || session.role !== 'DOSEN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { searchParams } = new URL(req.url)
    const dosenAjarId = searchParams.get('dosenAjarId')

    // Filter lewat relasi: hanya pertemuan milik dosen ini (dosenAjarId milik orang lain -> kosong).
    const where: any = { dosenAjar: { dosenId: session.id } }
    if (dosenAjarId) where.dosenAjarId = dosenAjarId

    const [pertemuan, dosenAjarList] = await Promise.all([
      db.pertemuan.findMany({
        where,
        select: {
          id: true,
          dosenAjarId: true,
          pertemuanKe: true,
          tanggal: true,
          topic: true,
          description: true,
          createdAt: true,
          updatedAt: true,
          dosenAjar: {
            select: {
              mataKuliah: { select: { name: true, code: true } },
              kelas: { select: { name: true } },
            },
          },
          _count: {
            select: { materi: true, tugas: true },
          },
        },
        orderBy: [{ dosenAjarId: 'asc' }, { pertemuanKe: 'asc' }],
      }),
      db.dosenAjar.findMany({
        where: { dosenId: session.id },
        select: {
          id: true,
          mataKuliah: { select: { name: true, code: true } },
          kelas: { select: { name: true } },
        },
      }),
    ])

    return NextResponse.json({ pertemuan, dosenAjarList })
  } catch (e: any) {
    return NextResponse.json(
      { error: e.message || 'Server error' },
      { status: 500 },
    )
  }
}

// ============================================================================
// POST - create pertemuan baru
// ----------------------------------------------------------------------------
// Body JSON: { dosenAjarId, pertemuanKe, tanggal, topic, description? }
//
// Security:
//   - Validate dosenAjarId belongs to this dosen
//   - Cek duplikasi (dosenAjarId, pertemuanKe) — di-handle oleh @@unique di schema
// ============================================================================
export async function POST(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session || session.role !== 'DOSEN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const body = await req.json()
    const { dosenAjarId, pertemuanKe, tanggal, topic, description } = body

    // Validation
    if (!dosenAjarId || !pertemuanKe || !tanggal || !topic) {
      return NextResponse.json(
        { error: 'dosenAjarId, pertemuanKe, tanggal, topic wajib diisi' },
        { status: 400 },
      )
    }
    if (
      typeof pertemuanKe !== 'number' ||
      pertemuanKe < 1 ||
      pertemuanKe > 100
    ) {
      return NextResponse.json(
        { error: 'pertemuanKe harus angka 1-100' },
        { status: 400 },
      )
    }
    if (topic.length > 200) {
      return NextResponse.json(
        { error: 'topic maksimal 200 karakter' },
        { status: 400 },
      )
    }
    if (description && description.length > 2000) {
      return NextResponse.json(
        { error: 'description maksimal 2000 karakter' },
        { status: 400 },
      )
    }

    // Validate tanggal
    const tanggalDate = new Date(tanggal)
    if (isNaN(tanggalDate.getTime())) {
      return NextResponse.json(
        { error: 'tanggal tidak valid' },
        { status: 400 },
      )
    }

    // Validate ownership
    const da = await db.dosenAjar.findUnique({
      where: { id: dosenAjarId },
      select: { dosenId: true },
    })
    if (!da || da.dosenId !== session.id) {
      return NextResponse.json(
        { error: 'dosenAjar tidak ditemukan' },
        { status: 403 },
      )
    }

    // Create
    const pertemuan = await db.pertemuan.create({
      data: {
        dosenAjarId,
        pertemuanKe,
        tanggal: tanggalDate,
        topic: topic.trim(),
        description: description?.trim() || null,
      },
      select: {
        id: true,
        pertemuanKe: true,
        tanggal: true,
        topic: true,
        description: true,
      },
    })

    logAction(
      session.id,
      'CREATE_PERTEMUAN',
      `Create pertemuan ke-${pertemuanKe} untuk dosenAjar ${dosenAjarId}`,
      'INFO',
    ).catch(() => {})

    return NextResponse.json({ pertemuan })
  } catch (e: any) {
    // Handle unique constraint violation
    if (e.code === 'P2002') {
      return NextResponse.json(
        {
          error: `Pertemuan ke-${e.target?.includes('pertemuanKe') ? 'sudah ada' : 'duplikat'} untuk kelas ini`,
        },
        { status: 409 },
      )
    }
    return NextResponse.json(
      { error: e.message || 'Server error' },
      { status: 500 },
    )
  }
}