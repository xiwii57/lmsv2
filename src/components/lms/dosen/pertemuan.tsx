// /src/components/lms/dosen/pertemuan.tsx
'use client'
import { useEffect, useState, useCallback, useRef } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { PageHeader, EmptyState } from '@/components/lms/shared/ui'
import { formatDateTime, formatDate, bytesToSize, fileHref } from '@/components/lms/shared/format'
import {
  CalendarDays, Plus, Trash2, Upload, FileText, FileUp, Download, Loader2,
  AlertCircle, BookOpen, Pencil, ChevronRight, FileCheck, Clock,
} from 'lucide-react'
import { toast } from 'sonner'
import { fetchWithCache, clearCached } from '@/lib/client-cache'

// ============================================================================
// TYPES
// ============================================================================
interface DosenAjarInfo {
  id: string
  mataKuliah: { name: string; code: string }
  kelas: { name: string }
}

interface PertemuanItem {
  id: string
  dosenAjarId: string
  pertemuanKe: number
  tanggal: string
  topic: string
  description: string | null
  createdAt: string
  dosenAjar: { mataKuliah: { name: string; code: string }; kelas: { name: string } }
  _count: { materi: number; tugas: number }
}

interface MateriItem {
  id: string
  title: string
  fileName: string
  filePath: string
  fileSize: number | null
  fileType: string | null
  createdAt: string
}

interface TugasItem {
  id: string
  title: string
  description: string
  deadline: string
  fileName: string | null
  filePath: string | null
  createdAt: string
  _count: { submissions: number }
}

interface PertemuanDetail extends PertemuanItem {
  materi: MateriItem[]
  tugas: TugasItem[]
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================
export function DosenPertemuan() {
  const [pertemuanList, setPertemuanList] = useState<PertemuanItem[]>([])
  const [dosenAjarList, setDosenAjarList] = useState<DosenAjarInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filterDosenAjar, setFilterDosenAjar] = useState<string>('all')

  // Dialog create pertemuan
  const [createOpen, setCreateOpen] = useState(false)
  const [createLoading, setCreateLoading] = useState(false)

  // Dialog kelola pertemuan (materi + tugas)
  const [kelolaTarget, setKelolaTarget] = useState<PertemuanItem | null>(null)
  const [kelolaDetail, setKelolaDetail] = useState<PertemuanDetail | null>(null)
  const [kelolaLoading, setKelolaLoading] = useState(false)
  const [activeTab, setActiveTab] = useState<string>('materi')

  // Edit pertemuan
  const [editTarget, setEditTarget] = useState<PertemuanItem | null>(null)
  const [editLoading, setEditLoading] = useState(false)

  // Delete pertemuan
  const [deleteTarget, setDeleteTarget] = useState<PertemuanItem | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)

  // Materi upload (dalam dialog kelola)
  const [materiLoading, setMateriLoading] = useState(false)

  // Materi delete
  const [materiDeleteTarget, setMateriDeleteTarget] = useState<MateriItem | null>(null)
  const [materiDeleteLoading, setMateriDeleteLoading] = useState(false)

  // Tugas create (dalam dialog kelola)
  const [tugasLoading, setTugasLoading] = useState(false)

  // Refs
  const pertemuanListRef = useRef<PertemuanItem[]>([])
  useEffect(() => {
    pertemuanListRef.current = pertemuanList
  }, [pertemuanList])

  // ============================================================================
  // LOAD LIST PERTEMUAN (with cache)
  // ============================================================================
  const loadList = useCallback(async (skipCache = false) => {
    const cacheKey = `dosen-pertemuan-${filterDosenAjar}`
    if (skipCache) clearCached(cacheKey)
    try {
      setError(null)
      const url = filterDosenAjar === 'all'
        ? '/api/dosen/pertemuan'
        : `/api/dosen/pertemuan?dosenAjarId=${filterDosenAjar}`

      const { data: cached, fresh } = await fetchWithCache<{ pertemuan: PertemuanItem[]; dosenAjarList: DosenAjarInfo[] }>(
        cacheKey,
        url,
        undefined,
        30_000,
      )

      if (cached) {
        setPertemuanList(cached.pertemuan || [])
        setDosenAjarList(cached.dosenAjarList || [])
        setLoading(false)
      }
      if (fresh) {
        setPertemuanList(fresh.pertemuan || [])
        setDosenAjarList(fresh.dosenAjarList || [])
        setLoading(false)
      }
    } catch (e: any) {
      setError(e.message)
      setLoading(false)
    }
  }, [filterDosenAjar])

  useEffect(() => {
    loadList()
  }, [loadList])

  // ============================================================================
  // LOAD DETAIL PERTEMUAN (saat buka dialog kelola)
  // ============================================================================
  const loadDetail = useCallback(async (pertemuanId: string) => {
    setKelolaLoading(true)
    setKelolaDetail(null)
    try {
      const res = await fetch(`/api/dosen/pertemuan/${pertemuanId}`, { credentials: 'include' })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Gagal memuat detail')
      setKelolaDetail(d.pertemuan)
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setKelolaLoading(false)
    }
  }, [])

  // Buka dialog kelola
  function openKelola(p: PertemuanItem) {
    setKelolaTarget(p)
    setActiveTab('materi')
    loadDetail(p.id)
  }

  // Tutup dialog kelola + refresh list
  function closeKelola() {
    setKelolaTarget(null)
    setKelolaDetail(null)
    clearCached(`dosen-pertemuan-${filterDosenAjar}`)
    loadList(true)
  }

  // ============================================================================
  // CREATE PERTEMUAN
  // ============================================================================
  async function handleCreatePertemuan(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setCreateLoading(true)
    const fd = new FormData(e.currentTarget)
    const body = {
      dosenAjarId: fd.get('dosenAjarId') as string,
      pertemuanKe: parseInt(fd.get('pertemuanKe') as string, 10),
      tanggal: fd.get('tanggal') as string,
      topic: fd.get('topic') as string,
      description: (fd.get('description') as string) || undefined,
    }
    if (!body.dosenAjarId || !body.pertemuanKe || !body.tanggal || !body.topic) {
      toast.error('Semua field wajib diisi')
      setCreateLoading(false)
      return
    }
    try {
      const res = await fetch('/api/dosen/pertemuan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Gagal')
      toast.success(`Pertemuan ke-${body.pertemuanKe} berhasil dibuat`)
      setCreateOpen(false)
      clearCached(`dosen-pertemuan-${filterDosenAjar}`)
      await loadList(true)
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setCreateLoading(false)
    }
  }

  // ============================================================================
  // EDIT PERTEMUAN
  // ============================================================================
  async function handleEditPertemuan(e: React.FormEvent<HTMLFormElement>) {
    if (!editTarget) return
    e.preventDefault()
    setEditLoading(true)
    const fd = new FormData(e.currentTarget)
    const body = {
      topic: fd.get('topic') as string,
      description: (fd.get('description') as string) || '',
      tanggal: fd.get('tanggal') as string,
    }
    try {
      const res = await fetch(`/api/dosen/pertemuan/${editTarget.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Gagal')
      toast.success('Pertemuan diupdate')
      setEditTarget(null)
      clearCached(`dosen-pertemuan-${filterDosenAjar}`)
      await loadList(true)
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setEditLoading(false)
    }
  }

  // ============================================================================
  // DELETE PERTEMUAN
  // ============================================================================
  async function handleDeletePertemuan() {
    if (!deleteTarget) return
    setDeleteLoading(true)
    try {
      const res = await fetch(`/api/dosen/pertemuan/${deleteTarget.id}`, {
        method: 'DELETE',
        credentials: 'include',
      })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Gagal')
      toast.success('Pertemuan dihapus')
      setDeleteTarget(null)
      clearCached(`dosen-pertemuan-${filterDosenAjar}`)
      await loadList(true)
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setDeleteLoading(false)
    }
  }

  // ============================================================================
  // UPLOAD MATERI (dalam dialog kelola)
  // ============================================================================
  async function handleUploadMateri(e: React.FormEvent<HTMLFormElement>) {
    if (!kelolaTarget) return
    e.preventDefault()
    setMateriLoading(true)
    const fd = new FormData(e.currentTarget)
    if (!fd.get('file')) {
      toast.error('File wajib')
      setMateriLoading(false)
      return
    }
    try {
      const res = await fetch(`/api/dosen/pertemuan/${kelolaTarget.id}/materi`, {
        method: 'POST',
        body: fd,
        credentials: 'include',
      })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Gagal')
      toast.success('Materi berhasil diupload')
      // Reset form
      ;(e.target as HTMLFormElement).reset()
      // Reload detail
      loadDetail(kelolaTarget.id)
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setMateriLoading(false)
    }
  }

  // ============================================================================
  // DELETE MATERI
  // ============================================================================
  async function handleDeleteMateri() {
    if (!materiDeleteTarget || !kelolaTarget) return
    setMateriDeleteLoading(true)
    try {
      const res = await fetch(
        `/api/dosen/pertemuan/${kelolaTarget.id}/materi/${materiDeleteTarget.id}`,
        { method: 'DELETE', credentials: 'include' },
      )
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Gagal')
      toast.success('Materi dihapus')
      setMateriDeleteTarget(null)
      loadDetail(kelolaTarget.id)
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setMateriDeleteLoading(false)
    }
  }

  // ============================================================================
  // CREATE TUGAS (dalam dialog kelola)
  // ============================================================================
  async function handleCreateTugas(e: React.FormEvent<HTMLFormElement>) {
    if (!kelolaTarget) return
    e.preventDefault()
    setTugasLoading(true)
    const fd = new FormData(e.currentTarget)
    fd.append('dosenAjarId', kelolaTarget.dosenAjarId)
    fd.append('pertemuanId', kelolaTarget.id)
    try {
      const res = await fetch('/api/dosen/tugas', {
        method: 'POST',
        body: fd,
        credentials: 'include',
      })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Gagal')
      toast.success('Tugas berhasil dibuat')
      ;(e.target as HTMLFormElement).reset()
      loadDetail(kelolaTarget.id)
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setTugasLoading(false)
    }
  }

  // ============================================================================
  // RENDER
  // ============================================================================
  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-10 w-full" />
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}
      </div>
    )
  }

  if (error) {
    return (
      <Card><CardContent className="p-6">
        <EmptyState icon={AlertCircle} title="Gagal memuat" description={error} />
      </CardContent></Card>
    )
  }

  const filteredList = filterDosenAjar === 'all'
    ? pertemuanList
    : pertemuanList.filter((p) => p.dosenAjarId === filterDosenAjar)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pertemuan"
        description="Kelola pertemuan, materi, dan tugas"
        action={
          <Button onClick={() => setCreateOpen(true)} disabled={dosenAjarList.length === 0}>
            <Plus className="w-4 h-4 mr-2" />
            Tambah Pertemuan
          </Button>
        }
      />

      {/* Filter by kelas — native select supaya reliable di semua browser */}
      {dosenAjarList.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm text-muted-foreground">Filter:</span>
          <select
            value={filterDosenAjar}
            onChange={(e) => setFilterDosenAjar(e.target.value)}
            className="h-9 px-3 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
          >
            <option value="all">Semua Kelas</option>
            {dosenAjarList.map((da) => (
              <option key={da.id} value={da.id}>
                {da.mataKuliah.name} - {da.kelas.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {dosenAjarList.length === 0 ? (
        <Card><CardContent className="p-6">
          <EmptyState
            icon={BookOpen}
            title="Belum ada kelas mengajar"
            description="Hubungi admin untuk tambahkan Anda ke kelas mengajar terlebih dahulu"
          />
        </CardContent></Card>
      ) : filteredList.length === 0 ? (
        <Card><CardContent className="p-6">
          <EmptyState
            icon={CalendarDays}
            title="Belum ada pertemuan"
            description="Klik 'Tambah Pertemuan' untuk membuat pertemuan pertama"
          />
        </CardContent></Card>
      ) : (
        <div className="grid gap-3">
          {filteredList.map((p) => (
            <Card key={p.id} className="hover:border-primary/50 transition-colors">
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  {/* Left: Info */}
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-12 h-12 rounded-lg bg-primary/10 text-primary flex items-center justify-center flex-shrink-0 font-bold">
                      {p.pertemuanKe}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-sm sm:text-base truncate">{p.topic}</div>
                      <div className="text-xs text-muted-foreground mt-0.5 truncate">
                        {p.dosenAjar?.mataKuliah?.name} · {p.dosenAjar?.kelas?.name}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                        <CalendarDays className="w-3 h-3" />
                        {formatDate(p.tanggal)}
                      </div>
                    </div>
                  </div>

                  {/* Right: Badges + Actions */}
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <Badge variant="outline" className="text-xs">
                      <FileText className="w-3 h-3 mr-1" />
                      {p._count?.materi || 0}
                    </Badge>
                    <Badge variant="outline" className="text-xs">
                      <BookOpen className="w-3 h-3 mr-1" />
                      {p._count?.tugas || 0}
                    </Badge>
                    <Button size="sm" onClick={() => openKelola(p)}>
                      Kelola
                      <ChevronRight className="w-3.5 h-3.5 ml-1" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* === DIALOG CREATE PERTEMUAN === */}
      <Dialog open={createOpen} onOpenChange={(o) => !o && !createLoading && setCreateOpen(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah Pertemuan Baru</DialogTitle>
            <DialogDescription>Buat pertemuan untuk kelas yang Anda ajar</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreatePertemuan} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="dosenAjarId">Kelas Mengajar</Label>
              <select
                name="dosenAjarId"
                required
                defaultValue=""
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
              >
                <option value="" disabled>Pilih kelas...</option>
                {dosenAjarList.map((da) => (
                  <option key={da.id} value={da.id}>
                    {da.mataKuliah.name} - {da.kelas.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="pertemuanKe">Pertemuan Ke-</Label>
                <Input name="pertemuanKe" type="number" min={1} max={100} required placeholder="1" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="tanggal">Tanggal</Label>
                <Input name="tanggal" type="datetime-local" required />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="topic">Topik Pertemuan</Label>
              <Input name="topic" maxLength={200} required placeholder="mis: Pengenalan Keamanan Jaringan" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="description">Deskripsi (opsional)</Label>
              <Textarea name="description" maxLength={2000} rows={3} placeholder="Rangkuman materi pertemuan..." />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)} disabled={createLoading}>Batal</Button>
              <Button type="submit" disabled={createLoading} className="min-w-[120px]">
                {createLoading ? (
                  <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Membuat...</>
                ) : (
                  <><Plus className="w-4 h-4 mr-2" /> Buat Pertemuan</>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* === DIALOG KELOLA PERTEMUAN (Materi + Tugas) === */}
      <Dialog open={!!kelolaTarget} onOpenChange={(o) => !o && !materiLoading && !tugasLoading && closeKelola()}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 flex-wrap">
              {kelolaTarget && (
                <>
                  <Badge variant="secondary">Pertemuan ke-{kelolaTarget.pertemuanKe}</Badge>
                  <span className="text-base">{kelolaTarget.topic}</span>
                </>
              )}
            </DialogTitle>
            <DialogDescription>
              {kelolaTarget && `${kelolaTarget.dosenAjar?.mataKuliah?.name} · ${kelolaTarget.dosenAjar?.kelas?.name}`}
            </DialogDescription>
          </DialogHeader>

          {kelolaLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
            </div>
          ) : kelolaDetail ? (
            <>
              {/* Description */}
              {kelolaDetail.description && (
                <div className="p-3 rounded-md bg-muted/30 text-sm text-muted-foreground">
                  {kelolaDetail.description}
                </div>
              )}

              {/* Tabs: Materi + Tugas + Edit */}
              <Tabs value={activeTab} onValueChange={setActiveTab}>
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger value="materi">
                    <FileText className="w-4 h-4 mr-1.5" />
                    Materi ({kelolaDetail.materi.length})
                  </TabsTrigger>
                  <TabsTrigger value="tugas">
                    <BookOpen className="w-4 h-4 mr-1.5" />
                    Tugas ({kelolaDetail.tugas.length})
                  </TabsTrigger>
                  <TabsTrigger value="setting">
                    <Pencil className="w-4 h-4 mr-1.5" />
                    Setting
                  </TabsTrigger>
                </TabsList>

                {/* === TAB MATERI === */}
                <TabsContent value="materi" className="space-y-3 mt-4">
                  {/* Upload form */}
                  <form onSubmit={handleUploadMateri} className="space-y-3 p-3 rounded-lg border bg-muted/20">
                    <div className="text-sm font-medium flex items-center gap-1.5">
                      <Upload className="w-4 h-4 text-primary" />
                      Upload Materi Baru
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="materi-title">Judul Materi</Label>
                      <Input id="materi-title" name="title" maxLength={200} required placeholder="mis: Slide Pertemuan 1" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="materi-file">File</Label>
                      <Input
                        id="materi-file"
                        name="file"
                        type="file"
                        required
                        accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.rar,.txt,.md"
                        onChange={(e) => {
                          const f = e.target.files?.[0]
                          if (f && f.size > 50 * 1024 * 1024) {
                            toast.error('File terlalu besar (max 50MB)')
                            e.target.value = ''
                          }
                        }}
                      />
                      <p className="text-xs text-muted-foreground">PDF, DOCX, PPTX, JPG, PNG, ZIP (max 50MB)</p>
                    </div>
                    <Button type="submit" disabled={materiLoading} className="w-full">
                      {materiLoading ? (
                        <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Upload...</>
                      ) : (
                        <><Upload className="w-4 h-4 mr-2" /> Upload Materi</>
                      )}
                    </Button>
                  </form>

                  {/* List materi */}
                  <div className="space-y-2">
                    {kelolaDetail.materi.length === 0 ? (
                      <div className="text-center py-6 text-sm text-muted-foreground border border-dashed rounded-lg">
                        <FileText className="w-8 h-8 mx-auto mb-2 opacity-50" />
                        Belum ada materi diupload
                      </div>
                    ) : (
                      kelolaDetail.materi.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-md bg-card border"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-medium truncate">{m.title}</div>
                            <div className="text-xs text-muted-foreground truncate">
                              {m.fileName} · {bytesToSize(m.fileSize)}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <a
                              href={fileHref(m.filePath, m.fileName)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center w-8 h-8 rounded hover:bg-accent"
                              title="Download"
                            >
                              <Download className="w-4 h-4" />
                            </a>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-8 w-8 p-0 text-destructive"
                              onClick={() => setMateriDeleteTarget(m)}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </TabsContent>

                {/* === TAB TUGAS === */}
                <TabsContent value="tugas" className="space-y-3 mt-4">
                  {/* Create form */}
                  <form onSubmit={handleCreateTugas} className="space-y-3 p-3 rounded-lg border bg-muted/20">
                    <div className="text-sm font-medium flex items-center gap-1.5">
                      <Plus className="w-4 h-4 text-primary" />
                      Tambah Tugas Baru
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="tugas-title">Judul Tugas</Label>
                      <Input id="tugas-title" name="title" maxLength={200} required placeholder="mis: Tugas Individu Pertemuan 1" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="tugas-description">Deskripsi</Label>
                      <Textarea id="tugas-description" name="description" maxLength={2000} rows={3} required placeholder="Instruksi tugas..." />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-2">
                        <Label htmlFor="tugas-deadline">Deadline</Label>
                        <Input id="tugas-deadline" name="deadline" type="datetime-local" required />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="tugas-file">File (opsional)</Label>
                        <Input
                          id="tugas-file"
                          name="file"
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.rar,.txt,.md"
                          onChange={(e) => {
                            const f = e.target.files?.[0]
                            if (f && f.size > 50 * 1024 * 1024) {
                              toast.error('File terlalu besar (max 50MB)')
                              e.target.value = ''
                            }
                          }}
                        />
                      </div>
                    </div>
                    <Button type="submit" disabled={tugasLoading} className="w-full">
                      {tugasLoading ? (
                        <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Membuat...</>
                      ) : (
                        <><Plus className="w-4 h-4 mr-2" /> Buat Tugas</>
                      )}
                    </Button>
                  </form>

                  {/* List tugas */}
                  <div className="space-y-2">
                    {kelolaDetail.tugas.length === 0 ? (
                      <div className="text-center py-6 text-sm text-muted-foreground border border-dashed rounded-lg">
                        <BookOpen className="w-8 h-8 mx-auto mb-2 opacity-50" />
                        Belum ada tugas di pertemuan ini
                      </div>
                    ) : (
                      kelolaDetail.tugas.map((t) => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-md bg-card border"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-medium truncate">{t.title}</div>
                            <div className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              Deadline: {formatDateTime(t.deadline)}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              <FileCheck className="w-3 h-3 inline mr-1" />
                              {t._count?.submissions || 0} submission
                            </div>
                          </div>
                          {t.filePath && (
                            <a
                              href={fileHref(t.filePath, t.fileName)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center w-8 h-8 rounded hover:bg-accent flex-shrink-0"
                              title="Download file tugas"
                            >
                              <Download className="w-4 h-4" />
                            </a>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </TabsContent>

                {/* === TAB SETTING (Edit + Delete) === */}
                <TabsContent value="setting" className="space-y-3 mt-4">
                  {kelolaTarget && (
                    <>
                      <div className="space-y-2">
                        <Button
                          variant="outline"
                          className="w-full justify-start"
                          onClick={() => {
                            setEditTarget(kelolaTarget)
                            setKelolaTarget(null)
                          }}
                        >
                          <Pencil className="w-4 h-4 mr-2" />
                          Edit Pertemuan
                        </Button>
                        <Button
                          variant="outline"
                          className="w-full justify-start text-destructive hover:text-destructive"
                          onClick={() => {
                            setDeleteTarget(kelolaTarget)
                            setKelolaTarget(null)
                          }}
                        >
                          <Trash2 className="w-4 h-4 mr-2" />
                          Hapus Pertemuan
                        </Button>
                      </div>
                    </>
                  )}
                </TabsContent>
              </Tabs>
            </>
          ) : (
            <div className="text-center py-12 text-sm text-muted-foreground">
              Gagal memuat detail pertemuan
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={closeKelola} disabled={materiLoading || tugasLoading}>
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* === DIALOG EDIT PERTEMUAN === */}
      <Dialog open={!!editTarget} onOpenChange={(o) => !o && !editLoading && setEditTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Pertemuan</DialogTitle>
            <DialogDescription>
              {editTarget && `Pertemuan ke-${editTarget.pertemuanKe} - ${editTarget.topic}`}
            </DialogDescription>
          </DialogHeader>
          {editTarget && (
            <form onSubmit={handleEditPertemuan} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="edit-topic">Topik Pertemuan</Label>
                <Input id="edit-topic" name="topic" defaultValue={editTarget.topic} maxLength={200} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-tanggal">Tanggal</Label>
                <Input
                  id="edit-tanggal"
                  name="tanggal"
                  type="datetime-local"
                  required
                  defaultValue={new Date(editTarget.tanggal).toISOString().slice(0, 16)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-description">Deskripsi (opsional)</Label>
                <Textarea id="edit-description" name="description" defaultValue={editTarget.description || ''} maxLength={2000} rows={3} />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditTarget(null)} disabled={editLoading}>Batal</Button>
                <Button type="submit" disabled={editLoading} className="min-w-[120px]">
                  {editLoading ? (
                    <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Menyimpan...</>
                  ) : (
                    <>Simpan Perubahan</>
                  )}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* === DIALOG DELETE PERTEMUAN === */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && !deleteLoading && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Trash2 className="w-5 h-5 text-destructive" />
              Hapus Pertemuan?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Pertemuan <strong>{deleteTarget?.topic}</strong> akan dihapus beserta semua materi.
              Tugas yang terkait akan tetap ada (status: tanpa pertemuan).
              <span className="block mt-2 p-2 rounded bg-destructive/5 text-destructive text-xs">
                ⚠ Aksi ini tidak bisa dibatalkan.
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteLoading}>Batal</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeletePertemuan}
              disabled={deleteLoading}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 min-w-[120px]"
            >
              {deleteLoading ? (
                <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Menghapus...</>
              ) : (
                <>Ya, Hapus</>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* === DIALOG DELETE MATERI === */}
      <AlertDialog
        open={!!materiDeleteTarget}
        onOpenChange={(o) => !o && !materiDeleteLoading && setMateriDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Trash2 className="w-5 h-5 text-destructive" />
              Hapus Materi?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Materi <strong>{materiDeleteTarget?.title}</strong> akan dihapus permanen.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={materiDeleteLoading}>Batal</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteMateri}
              disabled={materiDeleteLoading}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 min-w-[120px]"
            >
              {materiDeleteLoading ? (
                <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Menghapus...</>
              ) : (
                <>Ya, Hapus</>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}