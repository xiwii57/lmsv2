// src/lib/utils.ts
import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Kode error Prisma, atau undefined kalau bukan error Prisma.
 * P2002 = data unik sudah ada, P2003 = relasi (foreign key) tidak ditemukan,
 * P2025 = data yang diubah/dihapus tidak ada.
 */
export function prismaErrorCode(e: unknown): string | undefined {
  return typeof e === 'object' && e !== null && 'code' in e
    ? String((e as { code: unknown }).code)
    : undefined
}