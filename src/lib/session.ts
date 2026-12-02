// src/lib/session.ts
// Session berbasis cookie HTTP-only yang ditandatangani (HMAC).
import { cache } from 'react'
import { cookies } from 'next/headers'
import crypto from 'crypto'

// Secret dari environment variable (JANGAN di-hardcode).
// Di production wajib diset SESSION_SECRET (minimal 32 karakter).
const SESSION_SECRET =
  process.env.SESSION_SECRET ||
  (process.env.NODE_ENV === 'production'
    ? (() => {
        throw new Error('SESSION_SECRET must be set in production')
      })()
    : 'dev-only-secret-do-not-use-in-prod')

const SESSION_COOKIE = 'lms_session'
const ROLES = ['ADMIN', 'DOSEN', 'MAHASISWA', 'OPERATOR'] as const

export interface SessionUser {
  id: string
  email: string
  name: string
  role: (typeof ROLES)[number]
  nip?: string | null
  nim?: string | null
}

function sign(payload: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex')
}

export function createSessionToken(user: SessionUser): string {
  const payload = `${user.id}:${user.role}:${user.email}`
  return Buffer.from(`${payload}:${sign(payload)}`).toString('base64')
}

export function verifySessionToken(token: string): SessionUser | null {
  try {
    const decoded = Buffer.from(token, 'base64').toString('utf-8')
    const [id, role, email, hmac] = decoded.split(':')
    if (!id || !role || !email || !hmac) return null
    if (!(ROLES as readonly string[]).includes(role)) return null

    const expected = Buffer.from(sign(`${id}:${role}:${email}`))
    const given = Buffer.from(hmac)
    if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) {
      return null
    }
    return { id, role: role as SessionUser['role'], email, name: '' }
  } catch {
    return null
  }
}

/**
 * Sesi ringan: hanya memverifikasi cookie, TANPA query database.
 * Dipakai oleh semua API route (cukup butuh id, role, email), sehingga
 * setiap request menghemat satu round trip ke database. Data lengkap user
 * (nama, NIP, NIM) diambil di /api/auth/session.
 */
export const getSession = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value
  return token ? verifySessionToken(token) : null
})

export async function setSessionCookie(token: string) {
  const cookieStore = await cookies()
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production', // HTTPS saja di production
    path: '/',
    maxAge: 60 * 60 * 24 * 7, // 7 hari
  })
}

export async function clearSessionCookie() {
  const cookieStore = await cookies()
  cookieStore.delete(SESSION_COOKIE)
}

export const SESSION_COOKIE_NAME = SESSION_COOKIE

// Helper client-side: fetch dengan credentials
export async function apiFetch<T = any>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error((data as any)?.error || `HTTP ${res.status}`)
  }
  return data as T
}