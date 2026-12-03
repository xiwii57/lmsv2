// /src/app/api/mahasiswa/absensi/scan/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { db } from '@/lib/db'
import { logAction } from '@/lib/logger'

// ============================================================================
// POST - mahasiswa scan QR absensi → otomatis tercatat HADIR
// ----------------------------------------------------------------------------
// Body JSON: { qrData: string }
// Isi QR (dibuat di /api/dosen/absensi/[id]/qr): {"absenId":"<id>","type":"absensi"}
// ============================================================================
function parseAbsenId(qrData: unknown): string | null {
  if (typeof qrData !== 'string' || !qrData.trim() || qrData.length > 500) return null
  const raw = qrData.trim()
  try {
    const obj = JSON.parse(raw)
    if (obj && typeof obj === 'object') {
      if (obj.type && obj.type !== 'absensi') return null
      return typeof obj.absenId === 'string' && obj.absenId ? obj.absenId : null
    }
  } catch {
    // bukan JSON → coba anggap sebagai id polos di bawah
  }
  return /^[a-z0-9]{20,40}$/i.test(raw) ? raw : null
}

export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session || session.role !== 'MAHASISWA') {
    return NextResponse.json({ error: 'Sesi berakhir, silakan login ulang.' }, { status: 401 })
  }
  try {
    const body = await req.json().catch(() => null)
    const absenId = parseAbsenId(body?.qrData)
    if (!absenId) {
      return NextResponse.json({ error: 'QR tidak valid. Pastikan yang dipindai adalah QR absensi dari dosen.' }, { status: 400 })
    }

    // 1 query: sesi absen + apakah mahasiswa terdaftar di kelasnya + apakah sudah absen
    const absensi = await db.absensi.findUnique({
      relationLoadStrategy: 'join',
      where: { id: absenId },
      select: {
        id: true,
        pertemuan: true,
        status: true,
        expiresAt: true,
        records: { where: { mahasiswaId: session.id }, select: { id: true, status: true } },
        dosenAjar: {
          select: {
            kelas: {
              select: { mahasiswaKelas: { where: { mahasiswaId: session.id }, select: { mahasiswaId: true }, take: 1 } },
            },
          },
        },
      },
    })
    if (!absensi) {
      return NextResponse.json({ error: 'Sesi absen tidak ditemukan. QR mungkin sudah tidak berlaku.' }, { status: 404 })
    }

    const now = new Date()
    if (absensi.status === 'CLOSED') {
      return NextResponse.json({ error: 'Sesi absen sudah ditutup dosen.' }, { status: 400 })
    }
    if (absensi.status === 'EXPIRED' || (absensi.expiresAt && new Date(absensi.expiresAt) < now)) {
      return NextResponse.json({ error: 'Sesi absen berakhir (waktu habis).' }, { status: 400 })
    }
    if (absensi.status !== 'OPEN') {
      return NextResponse.json({ error: 'Sesi absen tidak aktif.' }, { status: 400 })
    }
    if (absensi.dosenAjar.kelas.mahasiswaKelas.length === 0) {
      return NextResponse.json({ error: 'Anda tidak terdaftar di kelas ini.' }, { status: 403 })
    }
    if (absensi.records.length > 0) {
      return NextResponse.json(
        { error: `Anda sudah absen untuk pertemuan ${absensi.pertemuan} (status: ${absensi.records[0].status}).` },
        { status: 400 },
      )
    }

    let record
    try {
      record = await db.absensiRecord.create({
        data: { absensiId: absensi.id, mahasiswaId: session.id, status: 'HADIR', note: 'Scan QR' },
        select: { id: true, status: true, recordedAt: true },
      })
    } catch (e: any) {
      // dua scan bersamaan → unique constraint (absensiId, mahasiswaId)
      if (e?.code === 'P2002') {
        return NextResponse.json({ error: 'Anda sudah absen untuk sesi ini.' }, { status: 400 })
      }
      throw e
    }

    void logAction(session.id, 'SUBMIT_ABSENSI', `Absen HADIR via QR untuk pertemuan ${absensi.pertemuan}`, 'INFO')
    return NextResponse.json({
      message: `Kehadiran pertemuan ${absensi.pertemuan} berhasil dicatat! Status: HADIR`,
      record,
    })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Gagal memproses absensi.' }, { status: 500 })
  }
}

// ============================================================================
// GET - daftar sesi absen untuk mahasiswa (tidak berubah)
// ============================================================================
export async function GET() {
  const session = await getSession()
  if (!session || session.role !== 'MAHASISWA') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const mhsKelas = await db.mahasiswaKelas.findMany({
      where: { mahasiswaId: session.id },
      select: { kelasId: true },
    })
    const kelasIds = mhsKelas.map((mk) => mk.kelasId)
    if (kelasIds.length === 0) return NextResponse.json({ absensi: [] })

    const dosenAjar = await db.dosenAjar.findMany({
      where: { kelasId: { in: kelasIds } },
      select: { id: true },
    })
    const dosenAjarIds = dosenAjar.map((da) => da.id)

    // Auto-expire OPEN sessions past expiresAt
    const now = new Date()
    const openSessions = await db.absensi.findMany({
      where: { dosenAjarId: { in: dosenAjarIds }, status: 'OPEN' },
      select: { id: true, expiresAt: true },
    })
    const toExpireIds = openSessions
      .filter((s) => s.expiresAt && new Date(s.expiresAt) < now)
      .map((s) => s.id)
    if (toExpireIds.length > 0) {
      await db.absensi.updateMany({
        where: { id: { in: toExpireIds } },
        data: { status: 'EXPIRED', closedAt: now },
      })
    }

    const absensi = await db.absensi.findMany({
      where: { dosenAjarId: { in: dosenAjarIds } },
      include: {
        dosenAjar: {
          include: { mataKuliah: true, kelas: true, dosen: { select: { name: true } } },
        },
        records: { where: { mahasiswaId: session.id } },
      },
      orderBy: { tanggal: 'desc' },
    })

    return NextResponse.json({ absensi })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 })
  }
}