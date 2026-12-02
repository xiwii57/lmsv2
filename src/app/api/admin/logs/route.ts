// src/app/api/admin/logs/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/session'

const MAX_LIMIT = 200

function toInt(value: string | null, fallback: number, min: number, max: number) {
  const n = Number.parseInt(value ?? '', 10)
  if (Number.isNaN(n)) return fallback
  return Math.min(Math.max(n, min), max)
}

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { searchParams } = new URL(req.url)
    const level = searchParams.get('level')
    const action = searchParams.get('action')
    const userId = searchParams.get('userId')
    const limit = toInt(searchParams.get('limit'), 50, 1, MAX_LIMIT)
    const offset = toInt(searchParams.get('offset'), 0, 0, 1_000_000)

    const where: any = {}
    if (level) where.level = level.toUpperCase()
    if (action) where.action = { contains: action, mode: 'insensitive' }
    if (userId) where.userId = userId

    const [logs, total] = await Promise.all([
      db.logHistory.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
        select: {
          id: true,
          userId: true,
          action: true,
          detail: true,
          level: true,
          createdAt: true,
          user: { select: { id: true, name: true, email: true, role: true } },
        },
      }),
      db.logHistory.count({ where }),
    ])

    return NextResponse.json({ logs, total, limit, offset })
  } catch (e) {
    console.error('Admin logs error:', e)
    return NextResponse.json({ error: 'Gagal memuat log' }, { status: 500 })
  }
}