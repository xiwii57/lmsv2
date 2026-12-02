// /src/lib/use-cached-fetch.ts
'use client'
// Hook stale-while-revalidate yang BENAR:
//   1. Render langsung dari cache (0 ms, tanpa spinner) kalau ada
//   2. Kalau cache sudah lewat TTL / belum ada → ambil dari server di background
//   3. mutate() untuk update tampilan + cache secara lokal setelah aksi
//      (misal submit tugas) tanpa perlu fetch ulang seluruh daftar
import { useCallback, useEffect, useRef, useState } from 'react'
import { getCached, isCacheFresh, setCached, clearCached } from '@/lib/client-cache'

export function useCachedFetch<T>(key: string, url: string, ttlMs = 60_000) {
  const [data, setData] = useState<T | null>(() => (typeof window === 'undefined' ? null : getCached<T>(key)))
  const [loading, setLoading] = useState<boolean>(() => (typeof window === 'undefined' ? true : getCached<T>(key) == null))
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const alive = useRef(true)

  const fetchNow = useCallback(async () => {
    setRefreshing(true)
    try {
      const res = await fetch(url, { credentials: 'include' })
      const body = await res.json().catch(() => ({}))
      if (!res.ok || body?.error) throw new Error(body?.error || `HTTP ${res.status}`)
      if (!alive.current) return
      setCached(key, body, ttlMs)
      setData(body as T)
      setError(null)
    } catch (e: any) {
      // Kalau sudah ada data (dari cache), jangan hilangkan tampilan karena gagal refresh
      if (alive.current) setError(e?.message || 'Gagal memuat data')
    } finally {
      if (alive.current) {
        setLoading(false)
        setRefreshing(false)
      }
    }
  }, [key, url, ttlMs])

  useEffect(() => {
    alive.current = true
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sinkronisasi dengan server (revalidate)
    if (!isCacheFresh(key)) void fetchNow()
    else setLoading(false)
    return () => {
      alive.current = false
    }
  }, [key, fetchNow])

  /** Update data lokal + cache tanpa request ke server. */
  const mutate = useCallback(
    (updater: (prev: T) => T) => {
      setData((prev) => {
        if (prev == null) return prev
        const next = updater(prev)
        setCached(key, next, ttlMs)
        return next
      })
    },
    [key, ttlMs],
  )

  const refresh = useCallback(async () => {
    clearCached(key)
    await fetchNow()
  }, [key, fetchNow])

  return { data, loading, error, refreshing, refresh, mutate }
}