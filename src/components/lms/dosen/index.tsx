// /src/components/lms/dosen/index.tsx
'use client'
import { useEffect } from 'react'
import {
  LayoutDashboard, Users, CalendarDays, ClipboardCheck, FileCheck, Award,
} from 'lucide-react'
import { DashboardShell } from '@/components/lms/shared/shell'
import { useUIStore } from '@/lib/store'
import { adminFetch } from '@/lib/client-cache'
import { DosenDashboard } from './dashboard'
import { DosenMahasiswa } from './mahasiswa'
import { DosenPertemuan } from './pertemuan'
import { DosenAbsensi } from './absensi'
import { DosenUjian } from './ujian'
import { DosenNilai } from './nilai'

// Tugas sekarang jadi sub-feature dari Pertemuan (akses via accordion di halaman Pertemuan)
const NAV_ITEMS = [
  { id: 'dosen-dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'dosen-mahasiswa', label: 'Mahasiswa', icon: Users },
  { id: 'dosen-pertemuan', label: 'Pertemuan', icon: CalendarDays },
  { id: 'dosen-absensi', label: 'Absensi', icon: ClipboardCheck },
  { id: 'dosen-ujian', label: 'Ujian', icon: FileCheck },
  { id: 'dosen-nilai', label: 'Nilai', icon: Award },
]

export function DosenApp() {
  const { currentPage, setPage } = useUIStore()

  // Daftar kelas yang diampu dipakai 4 halaman (Mahasiswa, Absensi, Ujian, Tugas).
  // Diambil sekali di awal, halaman lain memakai cache memori.
  useEffect(() => {
    void adminFetch('/api/dosen/dosen-ajar').catch(() => {})
  }, [])

  // Reset to default if invalid or stale
  // Auto-redirect dari 'dosen-tugas' (lama) ke 'dosen-pertemuan' (baru)
  useEffect(() => {
    const validIds = NAV_ITEMS.map((n) => n.id)
    if (!currentPage || !validIds.includes(currentPage)) {
      // Kalau user punya bookmark 'dosen-tugas', redirect ke 'dosen-pertemuan'
      if (currentPage === 'dosen-tugas') {
        setPage('dosen-pertemuan')
      } else {
        setPage('dosen-dashboard')
      }
    }
  }, [currentPage, setPage])

  const page = (() => {
    switch (currentPage) {
      case 'dosen-dashboard': return <DosenDashboard />
      case 'dosen-mahasiswa': return <DosenMahasiswa />
      case 'dosen-pertemuan': return <DosenPertemuan />
      case 'dosen-absensi': return <DosenAbsensi />
      case 'dosen-ujian': return <DosenUjian />
      case 'dosen-nilai': return <DosenNilai />
      default: return <DosenDashboard />
    }
  })()

  return (
    <DashboardShell navItems={NAV_ITEMS} roleLabel="Dosen">
      {page}
    </DashboardShell>
  )
}