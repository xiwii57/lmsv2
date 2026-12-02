// src/app/api/admin/users/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/session'
import { logAction } from '@/lib/logger'
import { hashPassword, generateSecurePassword } from '@/lib/security'
import { prismaErrorCode } from '@/lib/utils'

const VALID_ROLES = ['ADMIN', 'DOSEN', 'MAHASISWA', 'OPERATOR']
const MAX_ROWS = 500

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { searchParams } = new URL(req.url)
    const role = searchParams.get('role')
    const search = searchParams.get('search')?.trim()
    // view=options: hanya data dasar untuk dropdown (tanpa relasi kelas/dosenAjar)
    const optionsOnly = searchParams.get('view') === 'options'

    const where: any = {}
    if (role) where.role = role.toUpperCase()
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ]
    }

    if (optionsOnly) {
      const users = await db.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: MAX_ROWS,
        select: { id: true, email: true, name: true, role: true, nip: true, nim: true },
      })
      return NextResponse.json({ users })
    }

    // select (bukan include): password tidak pernah diambil dari database,
    // dan relasi hanya membawa kolom yang benar-benar dipakai tampilan.
    const users = await db.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: MAX_ROWS,
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        nip: true,
        nim: true,
        phone: true,
        createdAt: true,
        updatedAt: true,
        mahasiswaKelas: {
          select: {
            kelas: { select: { id: true, name: true, prodi: { select: { name: true } } } },
          },
        },
        dosenAjar: { select: { id: true } },
      },
    })

    return NextResponse.json({ users })
  } catch (e) {
    console.error('Admin users GET error:', e)
    return NextResponse.json({ error: 'Gagal memuat user' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { email, password, name, role, nip, nim, phone, kelasIds } = await req.json()

    if (!email || !name || !role) {
      return NextResponse.json({ error: 'email, name, role wajib diisi' }, { status: 400 })
    }
    const roleUpper = String(role).toUpperCase()
    if (!VALID_ROLES.includes(roleUpper)) {
      return NextResponse.json({ error: 'role tidak valid' }, { status: 400 })
    }

    const cleanEmail = String(email).toLowerCase().trim()
    const hasCustomPassword = password && String(password).trim().length > 0
    const finalPassword = hasCustomPassword ? String(password) : generateSecurePassword(12)
    const hashedPassword = await hashPassword(finalPassword)

    const kelasList: string[] =
      roleUpper === 'MAHASISWA' && Array.isArray(kelasIds)
        ? [...new Set(kelasIds.filter((k): k is string => typeof k === 'string'))]
        : []

    // Satu query: user + penempatan kelas. Email ganda ditolak database (P2002),
    // jadi tidak perlu findUnique lebih dulu.
    const user = await db.user.create({
      data: {
        email: cleanEmail,
        password: hashedPassword,
        name,
        role: roleUpper,
        nip: nip || null,
        nim: nim || null,
        phone: phone || null,
        ...(kelasList.length > 0 && {
          mahasiswaKelas: {
            createMany: { data: kelasList.map((kelasId) => ({ kelasId })), skipDuplicates: true },
          },
        }),
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        nip: true,
        nim: true,
        phone: true,
        createdAt: true,
        updatedAt: true,
      },
    })

    await logAction(session.id, 'CREATE_USER', `Create user ${user.email} role ${user.role}`, 'INFO')

    return NextResponse.json({
      user,
      generatedPassword: hasCustomPassword ? undefined : finalPassword,
    })
  } catch (e) {
    const code = prismaErrorCode(e)
    if (code === 'P2002') return NextResponse.json({ error: 'Email sudah terdaftar' }, { status: 400 })
    if (code === 'P2003') return NextResponse.json({ error: 'Kelas tidak ditemukan' }, { status: 400 })
    console.error('Admin users POST error:', e)
    return NextResponse.json({ error: 'Gagal membuat user' }, { status: 500 })
  }
}