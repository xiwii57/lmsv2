// /src/app/api/mahasiswa/pertemuan/route.ts
import { NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { db } from '@/lib/db'

export async function GET() {
  const session = await getSession()
  if (!session || session.role !== 'MAHASISWA') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    // 1 query: ambil semua pertemuan dari kelas mahasiswa ini
    // relationLoadStrategy 'join' → 1 query SQL (JOIN), bukan ~8 query terpisah
    // ke database remote (tiap query = 1 round trip). Butuh previewFeatures
    // ["relationJoins"] di schema.prisma, lalu `npx prisma generate`.
    const pertemuan = await db.pertemuan.findMany({
      relationLoadStrategy: 'join',
      where: {
        dosenAjar: {
          kelas: {
            mahasiswaKelas: { some: { mahasiswaId: session.id } },
          },
        },
      },
      select: {
        id: true,
        pertemuanKe: true,
        tanggal: true,
        topic: true,
        description: true,
        dosenAjar: {
          select: {
            id: true,
            mataKuliah: { select: { name: true, code: true } },
            kelas: { select: { name: true } },
            dosen: { select: { name: true } },
          },
        },
        materi: {
          select: {
            id: true,
            title: true,
            fileName: true,
            filePath: true,
            fileSize: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        tugas: {
          select: {
            id: true,
            title: true,
            description: true,
            deadline: true,
            fileName: true,
            filePath: true,
            createdAt: true,
            submissions: {
              where: { mahasiswaId: session.id },
              select: {
                id: true,
                fileName: true,
                filePath: true,
                fileSize: true,
                submittedAt: true,
                nilai: true,
                feedback: true,
              },
            },
          },
          orderBy: { deadline: 'asc' },
        },
      },
      orderBy: [{ tanggal: 'desc' }, { pertemuanKe: 'desc' }],
      take: 100,
    })

    return NextResponse.json({ pertemuan })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 })
  }
}