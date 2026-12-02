// src/app/api/admin/users/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/session'
import { logAction } from '@/lib/logger'
import { hashPassword } from '@/lib/security'
import { prismaErrorCode } from '@/lib/utils'

type Ctx = { params: Promise<{ id: string }> }

const VALID_ROLES = ['ADMIN', 'DOSEN', 'MAHASISWA', 'OPERATOR']

const SAFE_FIELDS = {
  id: true,
  email: true,
  name: true,
  role: true,
  nip: true,
  nim: true,
  phone: true,
  createdAt: true,
  updatedAt: true,
} as const

export async function GET(_req: NextRequest, { params }: Ctx) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { id } = await params
    const user = await db.user.findUnique({
      where: { id },
      select: {
        ...SAFE_FIELDS,
        mahasiswaKelas: { include: { kelas: { include: { prodi: true } } } },
        dosenAjar: { include: { mataKuliah: true, kelas: { include: { prodi: true } } } },
      },
    })
    if (!user) return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 })
    return NextResponse.json({ user })
  } catch (e) {
    console.error('Admin user GET error:', e)
    return NextResponse.json({ error: 'Gagal memuat user' }, { status: 500 })
  }
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { id } = await params
    const { email, password, name, role, nip, nim, phone, kelasIds } = await req.json()

    const data: Record<string, unknown> = {}
    if (email) data.email = String(email).toLowerCase().trim()
    if (name) data.name = name
    if (role) {
      const roleUpper = String(role).toUpperCase()
      if (!VALID_ROLES.includes(roleUpper)) {
        return NextResponse.json({ error: 'role tidak valid' }, { status: 400 })
      }
      data.role = roleUpper
    }
    if (password && String(password).trim().length > 0) {
      data.password = await hashPassword(String(password).trim())
    }
    if (nip !== undefined) data.nip = nip || null
    if (nim !== undefined) data.nim = nim || null
    if (phone !== undefined) data.phone = phone || null

    // Penempatan ulang kelas ikut dalam SATU update (transaksi): hapus semua,
    // lalu buat sekaligus. Sebelumnya: deleteMany + create per kelas, tanpa transaksi.
    if (Array.isArray(kelasIds)) {
      const kelasList = [...new Set(kelasIds.filter((k): k is string => typeof k === 'string'))]
      data.mahasiswaKelas = {
        deleteMany: {},
        ...(kelasList.length > 0 && {
          createMany: { data: kelasList.map((kelasId) => ({ kelasId })), skipDuplicates: true },
        }),
      }
    }

    // Tanpa findUnique sebelumnya: user tidak ada -> P2025, email ganda -> P2002.
    const user = await db.user.update({ where: { id }, data, select: SAFE_FIELDS })
    await logAction(session.id, 'UPDATE_USER', `Update user ${user.email}`, 'INFO')
    return NextResponse.json({ user })
  } catch (e) {
    const code = prismaErrorCode(e)
    if (code === 'P2025') return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 })
    if (code === 'P2002') return NextResponse.json({ error: 'Email sudah digunakan' }, { status: 400 })
    if (code === 'P2003') return NextResponse.json({ error: 'Kelas tidak ditemukan' }, { status: 400 })
    console.error('Admin user PUT error:', e)
    return NextResponse.json({ error: 'Gagal mengubah user' }, { status: 500 })
  }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { id } = await params
    const deleted = await db.user.delete({ where: { id }, select: { email: true } })
    await logAction(session.id, 'DELETE_USER', `Delete user ${deleted.email}`, 'INFO')
    return NextResponse.json({ success: true })
  } catch (e) {
    const code = prismaErrorCode(e)
    if (code === 'P2025') return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 })
    if (code === 'P2003') return NextResponse.json({ error: 'User masih dipakai data lain' }, { status: 409 })
    console.error('Admin user DELETE error:', e)
    return NextResponse.json({ error: 'Gagal menghapus user' }, { status: 500 })
  }
}