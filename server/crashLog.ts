// Simple crash reporter: captures uncaught exceptions and unhandled rejections
// to data/logs/crash-<timestamp>.json, plus a rolling server.log.

import { mkdirSync, appendFileSync, writeFileSync, existsSync, statSync, renameSync, readdirSync } from 'node:fs'
import path from 'node:path'

const DATA_DIR = path.join(process.cwd(), 'data')
const LOGS_DIR = path.join(DATA_DIR, 'logs')
const SERVER_LOG = path.join(LOGS_DIR, 'server.log')
const MAX_LOG_BYTES = 1_000_000

function ensureDir(dir: string): void {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
}

function stamp(): string {
  return new Date().toISOString()
}

export function logLine(level: string, ...args: unknown[]): void {
  const parts = args.map(a => {
    if (a instanceof Error) return a.stack ?? a.message
    if (typeof a === 'string') return a
    try { return JSON.stringify(a) } catch { return String(a) }
  })
  const line = `${stamp()} [${level}] ${parts.join(' ')}`
  try {
    ensureDir(LOGS_DIR)
    if (existsSync(SERVER_LOG) && statSync(SERVER_LOG).size > MAX_LOG_BYTES) {
      renameSync(SERVER_LOG, `${SERVER_LOG}.1`)
    }
    appendFileSync(SERVER_LOG, line + '\n')
  } catch { /* ignore log write failure */ }
}

export function writeCrash(kind: string, err: unknown): string | null {
  ensureDir(LOGS_DIR)
  const ts = Date.now()
  const file = path.join(LOGS_DIR, `crash-${ts}.json`)
  const payload = {
    kind,
    message: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack : undefined,
    ts,
    node: process.version,
    platform: `${process.platform} ${process.arch}`
  }
  try {
    writeFileSync(file, JSON.stringify(payload, null, 2))
    return file
  } catch {
    return null
  }
}

export function crashFiles(): string[] {
  try {
    ensureDir(LOGS_DIR)
    return readdirSync(LOGS_DIR)
      .filter(f => f.startsWith('crash-') && f.endsWith('.json'))
      .sort()
      .reverse()
      .slice(0, 20)
  } catch { return [] }
}

export function recentLogLines(n = 80): string[] {
  try {
    if (!existsSync(SERVER_LOG)) return []
    const text = readFileSync(SERVER_LOG, 'utf8')
    return text.split('\n').filter(Boolean).slice(-n)
  } catch { return [] }
}

import { readFileSync } from 'node:fs'
