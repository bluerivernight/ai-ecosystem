// Auto-updater: compares package.json version against GitHub raw package.json.
// Re-checks every 6 hours. Never downloads — only reports for UI banner.

import { readFileSync } from 'node:fs'
import path from 'node:path'

const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000
const UPDATE_URL = 'https://raw.githubusercontent.com/bluerivernight/ai-ecosystem/main/package.json'

export interface UpdateStatus {
  current: string
  latest: string | null
  updateAvailable: boolean
  checkedAt: string | null
  error: string | null
  url: string | null
}

function currentVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')) as { version?: string }
    return String(pkg.version ?? '0.0.0')
  } catch { return '0.0.0' }
}

function isNewer(latest: string, current: string): boolean {
  const l = latest.split('.').map(n => parseInt(n, 10) || 0)
  const c = current.split('.').map(n => parseInt(n, 10) || 0)
  for (let i = 0; i < 3; i++) {
    const lv = l[i] ?? 0
    const cv = c[i] ?? 0
    if (lv !== cv) return lv > cv
  }
  return false
}

export class Updater {
  private status: UpdateStatus
  private timer: ReturnType<typeof setInterval> | null = null

  constructor() {
    const current = currentVersion()
    this.status = { current, latest: null, updateAvailable: false, checkedAt: null, error: null, url: UPDATE_URL }
  }

  async check(): Promise<void> {
    try {
      const res = await fetch(UPDATE_URL, { signal: AbortSignal.timeout(15000) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const remote = (await res.json()) as { version?: string }
      const latest = String(remote.version ?? '0.0.0')
      this.status = {
        current: this.status.current,
        latest,
        updateAvailable: isNewer(latest, this.status.current),
        checkedAt: new Date().toISOString(),
        error: null,
        url: UPDATE_URL
      }
    } catch (e) {
      this.status.error = e instanceof Error ? e.message : String(e)
      this.status.checkedAt = new Date().toISOString()
    }
  }

  start(): void {
    void this.check()
    this.timer = setInterval(() => void this.check(), CHECK_INTERVAL_MS)
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  get(): UpdateStatus {
    return this.status
  }
}
