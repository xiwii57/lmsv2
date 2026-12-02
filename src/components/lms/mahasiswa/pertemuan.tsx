// /src/components/lms/mahasiswa/pertemuan.tsx
'use client'
import { useMemo, useRef, useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Progress } from '@/components/ui/progress'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { PageHeader, EmptyState } from '@/components/lms/shared/ui'
import { formatDateTime, formatDate, bytesToSize, timeUntil, fileHref } from '@/components/lms/shared/format'
import {
  CalendarDays, FileText, FileUp, Download, Loader2, AlertCircle, BookOpen, ChevronRight,
  Clock, CheckCircle2, Upload, Award, X, RefreshCw, FileCheck2, AlertTriangle,
} from 'lucide-react'
import { toast } from 'sonner'
import { useAuthStore } from '@/lib/store'
import { clearCached } from '@/lib/client-cache'
import { useCachedFetch } from '@/lib/use-cached-fetch'

// ============================================================================
// TYPES
// ============================================================================
interface MateriItem {
  id: string
  title: string
  fileName: string
  filePath: string
  fileSize: number | null
  createdAt: string
}

interface Submission {
  id: string
  fileName: string
  filePath: string
  fileSize: number | null
  submittedAt: string
  nilai: number | null
  feedback: string | null
}

interface TugasItem {
  id: string
  title: string
  description: string
  deadline: string
  fileName: string | null
  filePath: string | null
  createdAt: string
  submissions: Submission[]
}

interface PertemuanItem {
  id: string
  pertemuanKe: number
  tanggal: string
  topic: string
  description: string | null
  dosenAjar: {
    id: string
    mataKuliah: { name: string; code: string }
    kelas: { name: string }
    dosen: { name: string }
  }
  materi: MateriItem[]
  tugas: TugasItem[]
}

type Filter = 'all' | 'pending' | 'done'

// ============================================================================
// UPLOAD (XHR supaya ada progress; fetch tidak punya upload progress)
// ============================================================================
const MAX_SIZE = 50 * 1024 * 1024
const ALLOWED_EXT = ['.pdf', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.zip', '.rar', '.txt', '.md']

function validateClientFile(f: File): string | null {
  const dot = f.name.lastIndexOf('.')
  const ext = dot > -1 ? f.name.slice(dot).toLowerCase() : ''
  if (!ALLOWED_EXT.includes(ext)) return `Format "${ext || 'tanpa ekstensi'}" tidak didukung. Gunakan PDF, DOCX, PPTX, XLSX, JPG, PNG, ZIP, atau TXT.`
  if (f.size === 0) return 'File kosong. Pilih file lain.'
  if (f.size > MAX_SIZE) return `File terlalu besar (${bytesToSize(f.size)}). Maksimal 50 MB.`
  return null
}

interface UploadResult { submission: Submission; replaced: boolean }

function uploadTugas(
  fd: FormData,
  onProgress: (pct: number) => void,
  xhrRef: React.MutableRefObject<XMLHttpRequest | null>,
): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhrRef.current = xhr
    xhr.open('POST', '/api/mahasiswa/tugas/submit')
    xhr.withCredentials = true
    xhr.responseType = 'json'
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100)))
    }
    xhr.onload = () => {
      const body = xhr.response
      if (xhr.status >= 200 && xhr.status < 300 && body?.submission) {
        onProgress(100)
        resolve(body as UploadResult)
      } else if (xhr.status === 413) {
        reject(new Error('File ditolak server karena terlalu besar. Kecilkan ukuran file lalu coba lagi.'))
      } else if (xhr.status === 401) {
        reject(new Error('Sesi Anda berakhir. Silakan login ulang, lalu upload kembali.'))
      } else {
        reject(new Error(body?.error || `Upload gagal (kode ${xhr.status}). Coba lagi.`))
      }
    }
    xhr.onerror = () => reject(new Error('Koneksi terputus saat upload. Periksa internet Anda lalu coba lagi.'))
    xhr.ontimeout = () => reject(new Error('Upload terlalu lama. Periksa koneksi Anda lalu coba lagi.'))
    xhr.onabort = () => reject(new Error('Upload dibatalkan.'))
    xhr.timeout = 5 * 60 * 1000
    xhr.send(fd)
  })
}

// ============================================================================
// HELPERS
// ============================================================================
function tugasState(t: TugasItem) {
  const sub = t.submissions[0]
  const overdue = new Date(t.deadline) < new Date()
  if (sub?.nilai != null) return 'graded' as const
  if (sub) return 'submitted' as const
  if (overdue) return 'overdue' as const
  return 'pending' as const
}

function pertemuanStats(p: PertemuanItem) {
  let pending = 0, overdue = 0, done = 0
  let nextDeadline: string | null = null
  for (const t of p.tugas) {
    const st = tugasState(t)
    if (st === 'pending') {
      pending++
      if (!nextDeadline || new Date(t.deadline) < new Date(nextDeadline)) nextDeadline = t.deadline
    } else if (st === 'overdue') overdue++
    else done++
  }
  return { pending, overdue, done, total: p.tugas.length, nextDeadline }
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================
export function MahasiswaPertemuan() {
  const user = useAuthStore((s) => s.user)
  const cacheKey = `mhs-pertemuan-${user?.id}`
  const { data, loading, error, refreshing, refresh, mutate } = useCachedFetch<{ pertemuan: PertemuanItem[] }>(
    cacheKey,
    '/api/mahasiswa/pertemuan',
    60_000,
  )
  const list = data?.pertemuan ?? []

  const [filter, setFilter] = useState<Filter>('all')
  // Simpan ID (bukan objek) supaya dialog selalu menampilkan data TERBARU
  // setelah submit — sebelumnya dialog memegang salinan lama sehingga tampak "belum terkirim".
  const [detailId, setDetailId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState('tugas')
  const [submitTarget, setSubmitTarget] = useState<{ pertemuanId: string; tugasId: string } | null>(null)

  const detail = useMemo(() => list.find((p) => p.id === detailId) ?? null, [list, detailId])
  const submitTugas = useMemo(
    () => (submitTarget ? detail?.tugas.find((t) => t.id === submitTarget.tugasId) ?? null : null),
    [detail, submitTarget],
  )

  const filtered = useMemo(() => {
    if (filter === 'all') return list
    return list.filter((p) => {
      const s = pertemuanStats(p)
      return filter === 'pending' ? s.pending + s.overdue > 0 && s.done < s.total : s.total > 0 && s.done === s.total
    })
  }, [list, filter])

  const totals = useMemo(() => {
    let pending = 0
    list.forEach((p) => p.tugas.forEach((t) => { if (tugasState(t) === 'pending') pending++ }))
    return { pending }
  }, [list])

  function openDetail(p: PertemuanItem) {
    const s = pertemuanStats(p)
    setActiveTab(s.pending > 0 || p.materi.length === 0 ? 'tugas' : 'materi')
    setDetailId(p.id)
  }

  function onSubmitted(tugasId: string, submission: Submission) {
    // Update tampilan langsung dari respons server (tanpa fetch ulang seluruh daftar)
    mutate((prev) => ({
      pertemuan: prev.pertemuan.map((p) => ({
        ...p,
        tugas: p.tugas.map((t) => (t.id === tugasId ? { ...t, submissions: [submission] } : t)),
      })),
    }))
    // Dashboard menampilkan status tugas juga → buang cache-nya
    clearCached(`mhs-dashboard-${user?.id}`)
  }

  // ---------------- RENDER ----------------
  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}
      </div>
    )
  }

  if (error && !data) {
    return (
      <Card><CardContent className="p-6">
        <EmptyState icon={AlertCircle} title="Gagal memuat pertemuan" description={error} />
        <div className="flex justify-center"><Button variant="outline" onClick={refresh}><RefreshCw className="w-4 h-4 mr-2" />Coba lagi</Button></div>
      </CardContent></Card>
    )
  }

  if (list.length === 0) {
    return (
      <Card><CardContent className="p-6">
        <EmptyState icon={CalendarDays} title="Belum ada pertemuan" description="Dosen belum membuat pertemuan untuk kelas Anda" />
      </CardContent></Card>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Pertemuan"
        description="Materi dan tugas dari setiap pertemuan kelas Anda"
        action={
          <Button variant="ghost" size="sm" onClick={refresh} disabled={refreshing}>
            <RefreshCw className={`w-4 h-4 mr-1.5 ${refreshing ? 'animate-spin' : ''}`} />
            Segarkan
          </Button>
        }
      />

      {totals.pending > 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-300/60 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-sm">
          <Clock className="w-4 h-4 text-amber-600 flex-shrink-0" />
          <span>Ada <strong>{totals.pending} tugas</strong> yang belum dikumpulkan.</span>
          <Button variant="link" size="sm" className="ml-auto h-auto p-0" onClick={() => setFilter('pending')}>
            Tampilkan
          </Button>
        </div>
      )}

      <div className="flex gap-2 flex-wrap">
        {([['all', 'Semua'], ['pending', 'Perlu dikerjakan'], ['done', 'Selesai']] as [Filter, string][]).map(([k, label]) => (
          <Button key={k} size="sm" variant={filter === k ? 'default' : 'outline'} onClick={() => setFilter(k)} className="rounded-full">
            {label}
          </Button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <Card><CardContent className="p-6">
          <EmptyState icon={CheckCircle2} title="Tidak ada pertemuan di filter ini" description="Coba pilih filter lain." />
        </CardContent></Card>
      ) : (
        <div className="grid gap-3">
          {filtered.map((p) => {
            const s = pertemuanStats(p)
            const allDone = s.total > 0 && s.done === s.total
            return (
              <Card
                key={p.id}
                role="button"
                tabIndex={0}
                onClick={() => openDetail(p)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && openDetail(p)}
                className="cursor-pointer hover:border-primary/50 hover:shadow-sm transition-all focus-visible:ring-2 focus-visible:ring-primary outline-none"
              >
                <CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    <div className="w-11 h-11 rounded-lg bg-primary/10 text-primary flex flex-col items-center justify-center flex-shrink-0 leading-none">
                      <span className="text-[10px] uppercase opacity-70">Ke</span>
                      <span className="text-base font-bold">{p.pertemuanKe}</span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-sm sm:text-base leading-snug">{p.topic}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {p.dosenAjar?.mataKuliah?.name} · {p.dosenAjar?.kelas?.name}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                        <CalendarDays className="w-3 h-3" /> {formatDate(p.tanggal)}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                        <Badge variant="outline" className="text-xs font-normal">
                          <FileText className="w-3 h-3 mr-1" /> {p.materi.length} materi
                        </Badge>
                        {s.total > 0 && (
                          <Badge variant="outline" className="text-xs font-normal">
                            <BookOpen className="w-3 h-3 mr-1" /> {s.done}/{s.total} tugas
                          </Badge>
                        )}
                        {s.pending > 0 && (
                          <Badge className="text-xs font-normal bg-amber-500 hover:bg-amber-500 text-white">
                            <Clock className="w-3 h-3 mr-1" />
                            {s.pending} belum dikumpulkan{s.nextDeadline ? ` · ${timeUntil(s.nextDeadline)} lagi` : ''}
                          </Badge>
                        )}
                        {s.overdue > 0 && (
                          <Badge variant="destructive" className="text-xs font-normal">{s.overdue} terlewat</Badge>
                        )}
                        {allDone && (
                          <Badge className="text-xs font-normal bg-emerald-600 hover:bg-emerald-600">
                            <CheckCircle2 className="w-3 h-3 mr-1" /> Semua terkumpul
                          </Badge>
                        )}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted-foreground mt-1 flex-shrink-0" />
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* ===================== DETAIL PERTEMUAN ===================== */}
      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetailId(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-4 sm:p-6">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 flex-wrap text-left">
                  <Badge variant="secondary">Pertemuan {detail.pertemuanKe}</Badge>
                  <span className="text-base">{detail.topic}</span>
                </DialogTitle>
                <DialogDescription className="text-left">
                  {detail.dosenAjar?.mataKuliah?.name} · {detail.dosenAjar?.kelas?.name} · {detail.dosenAjar?.dosen?.name} · {formatDate(detail.tanggal)}
                </DialogDescription>
              </DialogHeader>

              {detail.description && (
                <div className="p-3 rounded-md bg-muted/40 text-sm text-muted-foreground whitespace-pre-line">{detail.description}</div>
              )}

              <Tabs value={activeTab} onValueChange={setActiveTab}>
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="tugas"><BookOpen className="w-4 h-4 mr-1.5" />Tugas ({detail.tugas.length})</TabsTrigger>
                  <TabsTrigger value="materi"><FileText className="w-4 h-4 mr-1.5" />Materi ({detail.materi.length})</TabsTrigger>
                </TabsList>

                {/* ---- TUGAS ---- */}
                <TabsContent value="tugas" className="space-y-3 mt-4">
                  {detail.tugas.length === 0 ? (
                    <div className="text-center py-8 text-sm text-muted-foreground border border-dashed rounded-lg">
                      <BookOpen className="w-8 h-8 mx-auto mb-2 opacity-50" />
                      Belum ada tugas di pertemuan ini
                    </div>
                  ) : detail.tugas.map((t) => {
                    const st = tugasState(t)
                    const sub = t.submissions[0]
                    return (
                      <div key={t.id} className="rounded-lg border bg-card p-3.5 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold leading-snug">{t.title}</div>
                            <div className="text-xs text-muted-foreground mt-1 flex items-center gap-1 flex-wrap">
                              <Clock className="w-3 h-3" /> Batas: {formatDateTime(t.deadline)}
                              {st === 'pending' && <span className="text-amber-600 font-medium">· {timeUntil(t.deadline)} lagi</span>}
                              {st === 'overdue' && <span className="text-destructive font-medium">· sudah lewat</span>}
                            </div>
                          </div>
                          {st === 'graded' && <Badge className="bg-emerald-600 hover:bg-emerald-600 flex-shrink-0"><Award className="w-3 h-3 mr-1" />Nilai {sub.nilai}</Badge>}
                          {st === 'submitted' && <Badge variant="secondary" className="flex-shrink-0"><CheckCircle2 className="w-3 h-3 mr-1 text-emerald-600" />Terkumpul</Badge>}
                          {st === 'overdue' && <Badge variant="destructive" className="flex-shrink-0">Terlewat</Badge>}
                          {st === 'pending' && <Badge variant="outline" className="flex-shrink-0 border-amber-500 text-amber-700">Belum dikumpulkan</Badge>}
                        </div>

                        {t.description && <p className="text-xs text-muted-foreground whitespace-pre-line line-clamp-4">{t.description}</p>}

                        {t.filePath && (
                          <a href={fileHref(t.filePath, t.fileName)} target="_blank" rel="noopener noreferrer"
                             className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline">
                            <Download className="w-3.5 h-3.5" /> Lampiran dari dosen{t.fileName ? `: ${t.fileName}` : ''}
                          </a>
                        )}

                        {sub && (
                          <div className="rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900 p-2.5 text-xs space-y-1">
                            <div className="flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                              <FileCheck2 className="w-3.5 h-3.5" /> Jawaban terkirim · {formatDateTime(sub.submittedAt)}
                            </div>
                            <a href={fileHref(sub.filePath, sub.fileName)} target="_blank" rel="noopener noreferrer"
                               className="inline-flex items-center gap-1 text-primary hover:underline break-all">
                              <Download className="w-3 h-3 flex-shrink-0" /> {sub.fileName} ({bytesToSize(sub.fileSize)})
                            </a>
                            {sub.feedback && (
                              <div className="pt-1.5 mt-1 border-t border-emerald-200/70 dark:border-emerald-900">
                                <span className="font-medium">Feedback dosen:</span> <span className="text-muted-foreground">{sub.feedback}</span>
                              </div>
                            )}
                          </div>
                        )}

                        {(st === 'pending' || st === 'submitted') && (
                          <Button
                            size="sm"
                            variant={st === 'submitted' ? 'outline' : 'default'}
                            className="w-full sm:w-auto"
                            onClick={() => setSubmitTarget({ pertemuanId: detail.id, tugasId: t.id })}
                          >
                            <Upload className="w-4 h-4 mr-1.5" />
                            {st === 'submitted' ? 'Ganti file jawaban' : 'Kumpulkan tugas'}
                          </Button>
                        )}
                        {st === 'overdue' && (
                          <p className="text-xs text-destructive flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5" /> Batas waktu sudah lewat, pengumpulan ditutup.
                          </p>
                        )}
                        {st === 'graded' && (
                          <p className="text-xs text-muted-foreground">Tugas sudah dinilai, file tidak dapat diganti.</p>
                        )}
                      </div>
                    )
                  })}
                </TabsContent>

                {/* ---- MATERI ---- */}
                <TabsContent value="materi" className="space-y-2 mt-4">
                  {detail.materi.length === 0 ? (
                    <div className="text-center py-8 text-sm text-muted-foreground border border-dashed rounded-lg">
                      <FileText className="w-8 h-8 mx-auto mb-2 opacity-50" />
                      Belum ada materi di pertemuan ini
                    </div>
                  ) : detail.materi.map((m) => (
                    <a key={m.id} href={fileHref(m.filePath, m.fileName)} target="_blank" rel="noopener noreferrer"
                       className="flex items-center gap-3 p-3 rounded-lg border bg-card hover:border-primary/50 transition-colors">
                      <div className="w-9 h-9 rounded-md bg-primary/10 text-primary flex items-center justify-center flex-shrink-0"><FileText className="w-4 h-4" /></div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium truncate">{m.title}</div>
                        <div className="text-xs text-muted-foreground truncate">{m.fileName} · {bytesToSize(m.fileSize)}</div>
                      </div>
                      <Download className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                    </a>
                  ))}
                </TabsContent>
              </Tabs>

              <DialogFooter>
                <Button variant="outline" onClick={() => setDetailId(null)}>Tutup</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ===================== UPLOAD TUGAS ===================== */}
      {submitTugas && (
        <UploadDialog
          key={submitTugas.id}
          tugas={submitTugas}
          onClose={() => setSubmitTarget(null)}
          onDone={(sub) => onSubmitted(submitTugas.id, sub)}
        />
      )}
    </div>
  )
}

// ============================================================================
// DIALOG UPLOAD — state: idle → uploading → success | error
// ============================================================================
function UploadDialog({
  tugas, onClose, onDone,
}: {
  tugas: TugasItem
  onClose: () => void
  onDone: (s: Submission) => void
}) {
  const existing = tugas.submissions[0]
  const [file, setFile] = useState<File | null>(null)
  const [note, setNote] = useState('')
  const [fileError, setFileError] = useState<string | null>(null)
  const [phase, setPhase] = useState<'idle' | 'uploading' | 'success' | 'error'>('idle')
  const [progress, setProgress] = useState(0)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [result, setResult] = useState<Submission | null>(null)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const xhrRef = useRef<XMLHttpRequest | null>(null)
  const uploading = phase === 'uploading'

  function pick(f: File | undefined | null) {
    if (!f) return
    const err = validateClientFile(f)
    setErrorMsg(null)
    if (phase === 'error') setPhase('idle')
    if (err) {
      setFile(null)
      setFileError(err)
      if (inputRef.current) inputRef.current.value = ''
      return
    }
    setFileError(null)
    setFile(f)
  }

  async function submit() {
    if (!file || uploading) return
    setPhase('uploading')
    setProgress(0)
    setErrorMsg(null)
    const fd = new FormData()
    fd.append('tugasId', tugas.id)
    fd.append('note', note)
    fd.append('file', file)
    try {
      const { submission, replaced } = await uploadTugas(fd, setProgress, xhrRef)
      setResult(submission)
      setPhase('success')
      onDone(submission)
      toast.success(replaced ? 'File jawaban berhasil diganti' : 'Tugas berhasil dikumpulkan', {
        description: `${submission.fileName} · ${bytesToSize(submission.fileSize)}`,
      })
    } catch (e: any) {
      setPhase('error')
      setErrorMsg(e?.message || 'Upload gagal, coba lagi.')
    } finally {
      xhrRef.current = null
    }
  }

  function cancelUpload() {
    xhrRef.current?.abort()
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !uploading) onClose() }}>
      <DialogContent className="max-w-lg p-4 sm:p-6" onInteractOutside={(e) => uploading && e.preventDefault()}>
        {phase === 'success' && result ? (
          <div className="py-4 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-950 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8 text-emerald-600" />
            </div>
            <div>
              <div className="text-lg font-semibold">Tugas berhasil dikumpulkan</div>
              <div className="text-sm text-muted-foreground mt-1">{tugas.title}</div>
            </div>
            <div className="rounded-md bg-muted/50 p-3 text-sm text-left space-y-0.5">
              <div className="font-medium break-all">{result.fileName}</div>
              <div className="text-xs text-muted-foreground">{bytesToSize(result.fileSize)} · {formatDateTime(result.submittedAt)}</div>
            </div>
            <p className="text-xs text-muted-foreground">Anda masih bisa mengganti file sebelum batas waktu berakhir.</p>
            <Button className="w-full" onClick={onClose}>Selesai</Button>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-left">
                <Upload className="w-5 h-5 text-primary" />
                {existing ? 'Ganti file jawaban' : 'Kumpulkan tugas'}
              </DialogTitle>
              <DialogDescription className="text-left">
                {tugas.title} · Batas: {formatDateTime(tugas.deadline)}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              {existing && (
                <div className="text-xs rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 p-2.5">
                  File sebelumnya (<span className="font-medium break-all">{existing.fileName}</span>) akan digantikan oleh file baru.
                </div>
              )}

              <div className="space-y-2">
                <Label>File jawaban</Label>
                {/* input tidak lagi disembunyikan dengan `required` — penyebab form diam-diam tidak terkirim */}
                <input
                  ref={inputRef}
                  id="tugas-file"
                  type="file"
                  className="sr-only"
                  accept={ALLOWED_EXT.join(',')}
                  disabled={uploading}
                  onChange={(e) => pick(e.target.files?.[0])}
                />
                {!file ? (
                  <label
                    htmlFor="tugas-file"
                    onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files?.[0]) }}
                    className={`flex flex-col items-center gap-2 rounded-lg border-2 border-dashed p-6 text-center cursor-pointer transition-colors ${
                      dragging ? 'border-primary bg-primary/5' : fileError ? 'border-destructive/60' : 'border-border hover:border-primary'
                    }`}
                  >
                    <FileUp className="w-8 h-8 text-muted-foreground" />
                    <div className="text-sm font-medium">Klik untuk pilih file, atau seret ke sini</div>
                    <div className="text-xs text-muted-foreground">PDF, DOCX, PPTX, XLSX, JPG, PNG, ZIP · maks. 50 MB</div>
                  </label>
                ) : (
                  <div className="flex items-center gap-3 rounded-lg border bg-muted/30 p-3">
                    <div className="w-10 h-10 rounded-md bg-primary/10 text-primary flex items-center justify-center flex-shrink-0"><FileText className="w-5 h-5" /></div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium break-all">{file.name}</div>
                      <div className="text-xs text-muted-foreground">{bytesToSize(file.size)} · siap diupload</div>
                    </div>
                    {!uploading && (
                      <Button type="button" variant="ghost" size="icon" aria-label="Hapus file"
                        onClick={() => { setFile(null); setPhase('idle'); setErrorMsg(null); if (inputRef.current) inputRef.current.value = '' }}>
                        <X className="w-4 h-4" />
                      </Button>
                    )}
                  </div>
                )}
                {fileError && (
                  <p className="text-xs text-destructive flex items-start gap-1.5" role="alert">
                    <AlertCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" /> {fileError}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="tugas-note">Catatan untuk dosen (opsional)</Label>
                <Textarea id="tugas-note" rows={2} maxLength={500} value={note} disabled={uploading}
                  onChange={(e) => setNote(e.target.value)} placeholder="Contoh: file terlampir dalam format PDF" />
              </div>

              {uploading && (
                <div className="space-y-1.5" aria-live="polite">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      {progress < 100 ? 'Mengupload file…' : 'Menyimpan…'}
                    </span>
                    <span className="tabular-nums text-muted-foreground">{progress}%</span>
                  </div>
                  <Progress value={progress} className="h-2" />
                  <p className="text-xs text-muted-foreground">Jangan tutup halaman ini sampai selesai.</p>
                </div>
              )}

              {phase === 'error' && errorMsg && (
                <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm flex gap-2" role="alert">
                  <AlertCircle className="w-4 h-4 text-destructive mt-0.5 flex-shrink-0" />
                  <div>
                    <div className="font-medium text-destructive">Upload gagal</div>
                    <div className="text-xs text-muted-foreground mt-0.5">{errorMsg}</div>
                  </div>
                </div>
              )}
            </div>

            <DialogFooter className="gap-2 sm:gap-2">
              {uploading ? (
                <Button type="button" variant="outline" onClick={cancelUpload}>Batalkan upload</Button>
              ) : (
                <Button type="button" variant="outline" onClick={onClose}>Batal</Button>
              )}
              <Button type="button" onClick={submit} disabled={!file || uploading} className="min-w-[150px]">
                {uploading ? (
                  <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Mengupload…</>
                ) : phase === 'error' ? (
                  <><RefreshCw className="w-4 h-4 mr-2" />Coba lagi</>
                ) : (
                  <><Upload className="w-4 h-4 mr-2" />{existing ? 'Ganti file' : 'Kumpulkan'}</>
                )}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}