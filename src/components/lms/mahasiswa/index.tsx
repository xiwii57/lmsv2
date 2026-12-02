// /src/components/lms/mahasiswa/index.tsx
'use client'
import { useEffect } from 'react'
import { DashboardShell } from '@/components/lms/shared/shell'
import { useUIStore } from '@/lib/store'
import { LayoutDashboard, FileText, FileCheck, CalendarDays, ClipboardCheck } from 'lucide-react'
import dynamic from 'next/dynamic'
import { Skeleton } from '@/components/ui/skeleton'
import { MahasiswaDashboard } from './dashboard'

// Halaman selain dashboard dimuat saat dibuka (code-splitting): jsQR (absensi),
// exam-runner + anti-cheat (ujian) tidak ikut diunduh di awal.
function PageSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-10 w-64" />
      {[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}
    </div>
  )
}
const MahasiswaPertemuan = dynamic(() => import('./pertemuan').then((m) => m.MahasiswaPertemuan), { ssr: false, loading: PageSkeleton })
const MahasiswaUjian = dynamic(() => import('./ujian').then((m) => m.MahasiswaUjian), { ssr: false, loading: PageSkeleton })
const MahasiswaJadwal = dynamic(() => import('./jadwal').then((m) => m.MahasiswaJadwal), { ssr: false, loading: PageSkeleton })
const MahasiswaAbsensi = dynamic(() => import('./absensi').then((m) => m.MahasiswaAbsensi), { ssr: false, loading: PageSkeleton })

// Tugas sekarang jadi sub-feature dari Pertemuan (akses via dialog di halaman Pertemuan)
const NAV_ITEMS = [
  { id: 'mhs-dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'mhs-pertemuan', label: 'Pertemuan', icon: FileText },
  { id: 'mhs-ujian', label: 'Ujian', icon: FileCheck },
  { id: 'mhs-absensi', label: 'Absensi', icon: ClipboardCheck },
  { id: 'mhs-jadwal', label: 'Jadwal Kuliah', icon: CalendarDays },
]

export function MahasiswaApp() {
  const { currentPage, setPage } = useUIStore()

  // Reset to default if invalid or stale
  // Auto-redirect dari 'mhs-tugas' (lama) ke 'mhs-pertemuan' (baru)
  useEffect(() => {
    const validIds = NAV_ITEMS.map((n) => n.id)
    if (!currentPage || !validIds.includes(currentPage)) {
      // Kalau user punya bookmark 'mhs-tugas', redirect ke 'mhs-pertemuan'
      if (currentPage === 'mhs-tugas') {
        setPage('mhs-pertemuan')
      } else {
        setPage('mhs-dashboard')
      }
    }
  }, [currentPage, setPage])

  const page = (() => {
    switch (currentPage) {
      case 'mhs-dashboard': return <MahasiswaDashboard />
      case 'mhs-pertemuan': return <MahasiswaPertemuan />
      case 'mhs-ujian': return <MahasiswaUjian />
      case 'mhs-absensi': return <MahasiswaAbsensi />
      case 'mhs-jadwal': return <MahasiswaJadwal />
      default: return <MahasiswaDashboard />
    }
  })()

  return (
    <DashboardShell navItems={NAV_ITEMS} roleLabel="Mahasiswa">
      {page}
    </DashboardShell>
  )
}