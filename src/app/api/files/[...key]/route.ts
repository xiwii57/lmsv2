// /src/app/api/files/[...key]/route.ts
import { NextRequest } from 'next/server'
import { serveStoredFile } from '@/lib/serve-file'

// GET /api/files/<folder>/<nama-file>?name=<nama asli>
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ key: string[] }> },
) {
  const { key } = await params
  return serveStoredFile(key.join('/'), req.nextUrl.searchParams.get('name'))
}