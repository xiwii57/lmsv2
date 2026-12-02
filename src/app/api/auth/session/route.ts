// src/app/api/auth/session/route.ts
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSession } from '@/lib/session'

export async function GET() {
  const payload = await getSession()
  if (!payload) return NextResponse.json({ user: null })

  // Satu query, hanya kolom yang dipakai tampilan. User yang sudah dihapus
  // menghasilkan null sehingga otomatis dianggap logout.
  const user = await db.user.findUnique({
    where: { id: payload.id },
    select: { id: true, email: true, name: true, role: true, nip: true, nim: true },
  })
  return NextResponse.json({ user })
}