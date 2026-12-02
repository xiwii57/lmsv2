// /src/lib/client-cache.ts
// ============================================================================
// Client-side fetch cache dengan TTL (supaya pindah halaman tidak lambat)
// ----------------------------------------------------------------------------
// Strategi:
//   1. Saat fetch sukses, simpan response ke localStorage dengan timestamp
//   2. Saat fetch berikutnya, langsung pakai cache untuk instant render
//   3. Background refetch untuk update data (stale-while-revalidate pattern)
//
// Manfaat:
//   - Pindah halaman sidebar: instant (data dari cache, 0ms)
//   - Refresh halaman: render dari cache dulu, lalu refetch background
//   - Tidak bebankan server: cache TTL 30 detik untuk data dinamis
// ============================================================================

interface CacheEntry<T> {
  data: T
  timestamp: number
  ttl: number // milliseconds
}

const PREFIX = 'lms_cache:'

/**
 * Ambil data dari cache. Return null kalau cache tidak ada atau expired.
 */
export function getCached<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    if (!raw) return null
    const entry: CacheEntry<T> = JSON.parse(raw)
    if (Date.now() - entry.timestamp > entry.ttl) {
      // Expired — tetap return data (stale) supaya instant render,
      // tapi caller harus refetch di background
      return entry.data
    }
    return entry.data
  } catch {
    return null
  }
}

/**
 * Cek apakah cache masih fresh (belum expired).
 */
export function isCacheFresh(key: string): boolean {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    if (!raw) return false
    const entry: CacheEntry<unknown> = JSON.parse(raw)
    return Date.now() - entry.timestamp < entry.ttl
  } catch {
    return false
  }
}

/**
 * Simpan data ke cache dengan TTL.
 */
export function setCached<T>(key: string, data: T, ttlMs = 30_000): void {
  try {
    const entry: CacheEntry<T> = { data, timestamp: Date.now(), ttl: ttlMs }
    localStorage.setItem(PREFIX + key, JSON.stringify(entry))
  } catch {
    // localStorage penuh atau disabled — ignore
  }
}

/**
 * Hapus cache tertentu.
 */
export function clearCached(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key)
  } catch {
    // ignore
  }
}

/**
 * Hapus SEMUA cache LMS (misalnya saat logout).
 */
export function clearAllCache(): void {
  try {
    const keys = Object.keys(localStorage).filter((k) => k.startsWith(PREFIX))
    localStorage.removeItem('lms_cache_uid')
    keys.forEach((k) => localStorage.removeItem(k))
  } catch {
    // ignore
  }
  invalidateAdminCache()
}

/**
 * Fetch dengan cache: stale-while-revalidate pattern.
 *
 * @param key cache key (unik per endpoint + user)
 * @param url URL yang di-fetch
 * @param options fetch options
 * @param ttlMs TTL cache (default 30 detik)
 * @param onStaleUpdate callback kalau data fresh diterima dari server (untuk re-render)
 *
 * @returns { data: T | null, isStale: boolean }
 *   - data: dari cache (instant) atau null kalau tidak ada cache
 *   - isStale: true kalau data dari cache expired (caller harus refetch background)
 */
export async function fetchWithCache<T>(
  key: string,
  url: string,
  options?: RequestInit,
  ttlMs = 30_000,
): Promise<{ data: T | null; isStale: boolean; fresh: T | null }> {
  // 1. Cek cache dulu
  const cached = getCached<T>(key)
  const fresh = isCacheFresh(key)
  if (cached && fresh) {
    // Cache masih fresh — return langsung, tidak perlu fetch
    return { data: cached, isStale: false, fresh: null }
  }

  // 2. Cache expired atau tidak ada — fetch dari server
  try {
    const res = await fetch(url, { credentials: 'include', ...options })
    const d = await res.json()
    if (d.error) throw new Error(d.error)
    setCached(key, d, ttlMs)
    return { data: d, isStale: false, fresh: d }
  } catch (e) {
    // Fetch gagal — return cache stale kalau ada, supaya UI tidak blank
    if (cached) {
      return { data: cached, isStale: true, fresh: null }
    }
    throw e
  }
}

// ============================================================================
// Cache di MEMORI untuk halaman admin
// ----------------------------------------------------------------------------
// Tujuan: pindah menu di sidebar admin tidak memanggil database lagi selama
// data masih baru (60 detik), dan request yang sama dari beberapa komponen
// digabung menjadi satu.
//
// Pemakaian: ganti `fetch(...)` dengan `adminFetch(...)` (parameter sama).
//   - GET            : dipakai dari cache kalau masih baru
//   - GET + cache: 'reload'   : abaikan cache, ambil ulang, simpan hasilnya
//   - GET + cache: 'no-store' : tidak memakai cache sama sekali
//   - POST/PUT/DELETE : dijalankan biasa, lalu SEMUA cache dikosongkan
//     supaya daftar berikutnya langsung menampilkan perubahan.
//
// Cache hanya di memori (hilang saat halaman di-refresh atau logout), jadi
// data user tidak tersimpan di localStorage.
// ============================================================================

const ADMIN_TTL_MS = 60_000

const memCache = new Map<string, { body: string; at: number }>()
const inflight = new Map<string, Promise<{ body: string; status: number }>>()
let memVersion = 0

export function invalidateAdminCache(): void {
  memVersion++
  memCache.clear()
  inflight.clear()
}

function toResponse(body: string, status: number): Response {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

export async function adminFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method || 'GET').toUpperCase()
  const options: RequestInit = { credentials: 'include', ...init }

  if (method !== 'GET') {
    const res = await fetch(url, options)
    if (res.ok) invalidateAdminCache()
    return res
  }
  if (init.cache === 'no-store') return fetch(url, options)

  if (init.cache !== 'reload') {
    const hit = memCache.get(url)
    if (hit && Date.now() - hit.at < ADMIN_TTL_MS) return toResponse(hit.body, 200)

    const pending = inflight.get(url)
    if (pending) {
      const r = await pending
      return toResponse(r.body, r.status)
    }
  }

  const version = memVersion
  const request = fetch(url, options).then(async (res) => {
    const body = await res.text()
    // Hanya simpan respons sukses, dan hanya kalau tidak ada perubahan data
    // (invalidasi) selama request berjalan.
    if (res.ok && version === memVersion) memCache.set(url, { body, at: Date.now() })
    return { body, status: res.status }
  })
  inflight.set(url, request)

  try {
    const r = await request
    return toResponse(r.body, r.status)
  } finally {
    if (inflight.get(url) === request) inflight.delete(url)
  }
}