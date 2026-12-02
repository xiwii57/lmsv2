// /src/lib/tugas-submit.ts
// Pengecekan bersama untuk pengumpulan tugas: dipakai oleh /tugas/upload-url
// dan /tugas/submit supaya aturannya tidak berbeda. 1 query saja.
import { db } from '@/lib/db'

export async function getSubmittableTugas(tugasId: string, mahasiswaId: string) {
  const tugas = await db.tugas.findFirst({
    where: {
      id: tugasId,
      dosenAjar: { kelas: { mahasiswaKelas: { some: { mahasiswaId } } } },
    },
    select: {
      id: true,
      title: true,
      deadline: true,
      submissions: { where: { mahasiswaId }, select: { filePath: true, nilai: true } },
    },
  })
  if (!tugas) {
    return { error: 'Tugas tidak ditemukan atau Anda tidak terdaftar di kelas ini.', status: 404 as const }
  }
  if (new Date(tugas.deadline) < new Date()) {
    return { error: 'Deadline sudah lewat, tugas tidak bisa dikumpulkan lagi.', status: 400 as const }
  }
  if (tugas.submissions[0]?.nilai != null) {
    return { error: 'Tugas sudah dinilai dosen, file tidak bisa diganti lagi.', status: 400 as const }
  }
  return { tugas }
}