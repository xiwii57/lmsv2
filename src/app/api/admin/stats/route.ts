// src/app/api/admin/stats/route.ts
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/session'

export async function GET() {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const [roleGroups, prodi, kelas, mataKuliah, ujian, tugas, dosenAjar, recentLogs] =
      await Promise.all([
        // Satu query untuk semua role (sebelumnya tiga query count terpisah)
        db.user.groupBy({ by: ['role'], _count: { _all: true } }),
        db.prodi.count(),
        db.kelas.count(),
        db.mataKuliah.count(),
        db.ujian.count(),
        db.tugas.count(),
        db.dosenAjar.count(),
        db.logHistory.findMany({
          orderBy: { createdAt: 'desc' },
          take: 10,
          select: {
            id: true,
            action: true,
            detail: true,
            level: true,
            createdAt: true,
            user: { select: { id: true, name: true, email: true, role: true } },
          },
        }),
      ])

    const countOf = (role: string) =>
      roleGroups.find((g) => g.role === role)?._count._all ?? 0
    const admin = countOf('ADMIN')
    const dosen = countOf('DOSEN')
    const mahasiswa = countOf('MAHASISWA')

    return NextResponse.json({
      users: { ADMIN: admin, DOSEN: dosen, MAHASISWA: mahasiswa, total: admin + dosen + mahasiswa },
      prodi,
      kelas,
      mataKuliah,
      ujian,
      tugas,
      dosenAjar,
      recentLogs,
    })
  } catch (e) {
    console.error('Admin stats error:', e)
    return NextResponse.json({ error: 'Gagal memuat statistik' }, { status: 500 })
  }
}