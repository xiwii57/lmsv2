// /src/app/api/dosen/nilai/route.ts
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/session'

export async function GET() {
  try {
    const session = await getSession()
    if (!session)
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'DOSEN')
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const dosenId = session.id

    // Dua query independen dijalankan paralel (sebelumnya 3 query berurutan).
    const [tugasSubmissions, ujianJawaban] = await Promise.all([
      db.tugasSubmission.findMany({
        where: {
          tugas: {
            dosenId,
          },
          nilai: { not: null },
        },
        include: {
          tugas: {
            select: {
              id: true,
              title: true,
              dosenAjarId: true,
              dosenAjar: { include: { mataKuliah: true, kelas: true } },
            },
          },
          mahasiswa: {
            select: { id: true, name: true, nim: true },
          },
        },
        orderBy: { submittedAt: 'desc' },
      }),
      db.jawabanUjian.findMany({
        where: {
          ujian: {
            dosenId,
          },
          nilai: { not: null },
        },
        include: {
          ujian: {
            select: {
              id: true,
              title: true,
              type: true,
              dosenAjarId: true,
              dosenAjar: { include: { mataKuliah: true, kelas: true } },
            },
          },
          soal: {
            select: { id: true, pertanyaan: true, points: true },
          },
          mahasiswa: {
            select: { id: true, name: true, nim: true },
          },
        },
        orderBy: { updatedAt: 'desc' },
      }),
    ])

    return NextResponse.json({
      tugasSubmissions,
      ujianJawaban,
    })
  } catch (e: any) {
    return NextResponse.json(
      { error: e.message || 'Server error' },
      { status: 500 },
    )
  }
}