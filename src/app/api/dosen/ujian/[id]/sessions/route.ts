// /src/app/api/dosen/ujian/[id]/sessions/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/session'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'DOSEN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { id } = await params
    // Tiga query independen -> paralel. Otorisasi tetap dicek sebelum data dikembalikan.
    const [ujian, sessions, jawabanAgg] = await Promise.all([
      db.ujian.findUnique({
        where: { id },
        include: { soal: { select: { id: true, points: true } } },
      }),
      db.ujianSession.findMany({
        where: { ujianId: id },
        include: {
          mahasiswa: { select: { id: true, name: true, nim: true, email: true } },
        },
        orderBy: { mahasiswa: { name: 'asc' } },
      }),
      db.jawabanUjian.groupBy({
        by: ['mahasiswaId'],
        where: { ujianId: id },
        _sum: { nilai: true },
        _count: { _all: true },
      }),
    ])
    if (!ujian) return NextResponse.json({ error: 'Ujian tidak ditemukan' }, { status: 404 })
    if (ujian.dosenId !== session.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const totalPoints = ujian.soal.reduce((sum, s) => sum + (s.points || 0), 0)
    const totalSoal = ujian.soal.length

    const aggByMhs: Record<string, { count: number; sum: number }> = {}
    for (const a of jawabanAgg) {
      aggByMhs[a.mahasiswaId] = {
        count: a._count?._all ?? 0,
        sum: a._sum?.nilai ?? 0,
      }
    }
    const enrichedSessions = sessions.map((s) => {
      const agg = aggByMhs[s.mahasiswaId]
      return {
        ...s,
        jawabanAnswered: agg?.count ?? 0,
        totalSoal,
        totalPointsPossible: totalPoints,
        totalNilai: agg?.sum ?? 0,
      }
    })

    return NextResponse.json({
      sessions: enrichedSessions,
      totalPointsPossible: totalPoints,
      totalSoal,
    })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 })
  }
}