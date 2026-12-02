// /src/lib/db.ts
import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

// Supabase pooler (port 6543, transaction mode) wajib pgbouncer=true agar Prisma
// tidak membuat prepared statement yang gagal / membuka koneksi baru terus-menerus.
function resolveDatabaseUrl(): string | undefined {
  const raw = process.env.DATABASE_URL
  if (!raw) return undefined
  try {
    const url = new URL(raw)
    if (url.port === '6543') {
      if (!url.searchParams.has('pgbouncer')) url.searchParams.set('pgbouncer', 'true')
      if (!url.searchParams.has('connection_limit')) url.searchParams.set('connection_limit', '5')
    }
    return url.toString()
  } catch {
    return raw
  }
}

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasourceUrl: resolveDatabaseUrl(),
    log: process.env.NODE_ENV === 'production' ? ['error'] : ['error', 'warn'],
  })

// Simpan singleton juga di production supaya instance serverless yang hangat memakai ulang koneksi.
globalForPrisma.prisma = db