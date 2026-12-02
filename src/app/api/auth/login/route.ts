// src/app/api/auth/login/route.ts
import { NextRequest, NextResponse, after } from 'next/server'
import { db } from '@/lib/db'
import { createSessionToken, setSessionCookie, type SessionUser } from '@/lib/session'
import { logAction } from '@/lib/logger'
import { verifyPassword, hashPassword, needsRehash, checkRateLimit } from '@/lib/security'

// Hash bcrypt VALID (cost 10) yang dibandingkan saat email tidak terdaftar,
// supaya waktu respons sama dan email yang terdaftar tidak bisa ditebak.
const DUMMY_HASH = '$2b$10$gjUOIzejCSSTKnAIVOiZbOXA/7q/qOss2uwT3dqKpqszhV11g0lx2'

export async function POST(req: NextRequest) {
  try {
    const clientIP =
      req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || 'unknown'
    const rateCheck = checkRateLimit(`login:${clientIP}`)
    if (!rateCheck.allowed) {
      const retry = Math.ceil(rateCheck.resetIn / 1000)
      return NextResponse.json(
        { error: `Terlalu banyak percobaan. Coba lagi dalam ${retry} detik.` },
        { status: 429, headers: { 'Retry-After': String(retry) } },
      )
    }

    const body = await req.json().catch(() => null)
    const email = typeof body?.email === 'string' ? body.email : ''
    const password = typeof body?.password === 'string' ? body.password : ''
    if (!email || !password) {
      return NextResponse.json({ error: 'Email dan password wajib diisi' }, { status: 400 })
    }

    const cleanEmail = email.toLowerCase().trim()
    if (cleanEmail.length > 255 || password.length > 255) {
      return NextResponse.json({ error: 'Input terlalu panjang' }, { status: 400 })
    }

    const user = await db.user.findUnique({ where: { email: cleanEmail } })
    const isValid = await verifyPassword(password, user?.password ?? DUMMY_HASH)
    if (!user || !isValid) {
      return NextResponse.json({ error: 'Email atau password salah' }, { status: 401 })
    }

    const sessionUser: SessionUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role as SessionUser['role'],
      nip: user.nip,
      nim: user.nim,
    }
    await setSessionCookie(createSessionToken(sessionUser))

    // Upgrade hash lama (plaintext atau cost tinggi) SETELAH respons terkirim,
    // supaya login tidak menunggu proses hashing ulang.
    if (needsRehash(user.password)) {
      after(async () => {
        try {
          const hashed = await hashPassword(password)
          await db.user.update({ where: { id: user.id }, data: { password: hashed } })
        } catch (e) {
          console.error('Gagal memperbarui hash password:', e)
        }
      })
    }

    await logAction(user.id, 'LOGIN', `User ${user.email} login sebagai ${user.role}`, 'INFO')
    return NextResponse.json({ user: sessionUser })
  } catch (e) {
    console.error('Login error:', e)
    return NextResponse.json({ error: 'Login gagal. Coba lagi.' }, { status: 500 })
  }
}