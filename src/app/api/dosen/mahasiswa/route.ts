// /src/app/api/dosen/mahasiswa/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/session'

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'DOSEN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { searchParams } = new URL(req.url)
    const dosenAjarId = searchParams.get('dosenAjarId')

    // Dengan dosenAjarId: validasi kepemilikan (1 query). Tanpa: pakai filter relasi (0 query tambahan).
    let kelasFilter: any
    if (dosenAjarId) {
      const da = await db.dosenAjar.findFirst({
        where: { id: dosenAjarId, dosenId: session.id },
        select: { kelasId: true },
      })
      if (!da) {
        return NextResponse.json({ error: 'dosenAjarId tidak milik dosen ini' }, { status: 403 })
      }
      kelasFilter = { kelasId: da.kelasId }
    } else {
      kelasFilter = { kelas: { dosenAjar: { some: { dosenId: session.id } } } }
    }

    const mhsKelas = await db.mahasiswaKelas.findMany({
      where: kelasFilter,
      include: {
        mahasiswa: {
          select: {
            id: true,
            name: true,
            email: true,
            nim: true,
            phone: true,
          },
        },
        kelas: { include: { prodi: true } },
      },
      orderBy: { mahasiswa: { name: 'asc' } },
    })

    return NextResponse.json({ mahasiswa: mhsKelas })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 })
  }
}