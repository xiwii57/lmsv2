// /src/components/lms/shared/format.ts
'use client'
// Helper functions for formatting

export function formatDate(date: string | Date | null | undefined): string {
  if (!date) return '-'
  const d = new Date(date)
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatDateTime(date: string | Date | null | undefined): string {
  if (!date) return '-'
  const d = new Date(date)
  return d.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatTime(date: string | Date | null | undefined): string {
  if (!date) return '-'
  const d = new Date(date)
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
}

export function timeUntil(date: string | Date): string {
  const now = new Date()
  const target = new Date(date)
  const diff = target.getTime() - now.getTime()
  if (diff < 0) return 'Berakhir'
  const days = Math.floor(diff / (1000 * 60 * 60 * 24))
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60))
  if (days > 0) return `${days}h ${hours}j`
  if (hours > 0) return `${hours}j ${minutes}m`
  return `${minutes}m`
}

export function bytesToSize(bytes: number | null | undefined): string {
  if (!bytes) return '-'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function statusBadge(status: string): { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' } {
  const map: Record<string, { label: string; variant: any }> = {
    OPEN: { label: 'Dibuka', variant: 'default' },
    CLOSED: { label: 'Ditutup', variant: 'secondary' },
    EXPIRED: { label: 'Berakhir', variant: 'destructive' },
    DRAFT: { label: 'Draft', variant: 'outline' },
    PUBLISHED: { label: 'Terbit', variant: 'default' },
    ONGOING: { label: 'Berlangsung', variant: 'default' },
    FINISHED: { label: 'Selesai', variant: 'secondary' },
    HADIR: { label: 'Hadir', variant: 'default' },
    IZIN: { label: 'Izin', variant: 'secondary' },
    SAKIT: { label: 'Sakit', variant: 'secondary' },
    ALFA: { label: 'Alfa', variant: 'destructive' },
    NOT_STARTED: { label: 'Belum Mulai', variant: 'outline' },
    IN_PROGRESS: { label: 'Berlangsung', variant: 'default' },
    SUBMITTED: { label: 'Submitted', variant: 'secondary' },
    AUTO_SUBMITTED: { label: 'Auto-Submit', variant: 'destructive' },
  }
  return map[status] || { label: status, variant: 'outline' }
}

export const DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu']

// Lampiran dosen (folder tugas & materi) ada di bucket PUBLIC Supabase → link langsung,
// tanpa lewat server. Butuh NEXT_PUBLIC_SUPABASE_URL di .env (restart dev server
// setelah diubah). Kalau belum di-set, otomatis kembali ke /api/files/...
const PUBLIC_BASE = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '')
const PUBLIC_BUCKET = process.env.NEXT_PUBLIC_SUPABASE_PUBLIC_BUCKET || 'lms-uploads'
const PUBLIC_FOLDERS = ['tugas', 'materi']
const INLINE_EXT = ['.pdf', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.txt']

/**
 * URL untuk membuka/mengunduh file.
 * - tugas/materi  → URL publik Supabase langsung (cepat, tanpa panggilan API)
 * - submissions/absensi (private) → /api/files (cek login + signed URL)
 * Menerima format lama (`/uploads/x/y`, `/api/uploads/x/y`) maupun key baru (`x/y`).
 * `fileName` (nama asli) dipakai sebagai nama file saat diunduh.
 */
export function fileHref(filePath: string | null | undefined, fileName?: string | null): string {
  if (!filePath) return '#'
  const key = filePath
    .replace(/^\/?api\//, '')
    .replace(/^\/?uploads\//, '')
    .replace(/^\/?files\//, '')
    .replace(/^\/+/, '')
  const path = key.split('/').map(encodeURIComponent).join('/')

  const folder = key.split('/')[0]
  if (PUBLIC_BASE && PUBLIC_FOLDERS.includes(folder)) {
    const dot = key.lastIndexOf('.')
    const ext = dot > -1 ? key.slice(dot).toLowerCase() : ''
    const download = !INLINE_EXT.includes(ext) && fileName ? `?download=${encodeURIComponent(fileName)}` : ''
    return `${PUBLIC_BASE}/storage/v1/object/public/${PUBLIC_BUCKET}/${path}${download}`
  }

  return `/api/files/${path}${fileName ? `?name=${encodeURIComponent(fileName)}` : ''}`
}