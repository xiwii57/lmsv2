// src/lib/logger.ts
// Mencatat aktivitas ke tabel LogHistory TANPA menahan respons API.
import { after } from 'next/server'
import { db } from './db'

type Level = 'INFO' | 'WARN' | 'ERROR'

async function write(userId: string | null, action: string, detail: string, level: Level) {
  try {
    await db.logHistory.create({ data: { userId, action, detail, level } })
  } catch (e) {
    console.error('Failed to log action:', e)
  }
}

export async function logAction(
  userId: string | null,
  action: string,
  detail: string,
  level: Level = 'INFO',
) {
  try {
    // Dijalankan setelah respons terkirim ke browser.
    after(() => write(userId, action, detail, level))
  } catch {
    // Di luar request scope (misalnya script seed): tulis langsung.
    await write(userId, action, detail, level)
  }
}