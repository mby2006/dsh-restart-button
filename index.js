/**
 * Host half of the restart button.
 *
 * Serves two same-origin endpoints for the sidebar button and performs the
 * relaunch itself:
 *
 * - `GET  /__dsh_restart/state`   → `{ pid, scheduled, mode }`
 * - `POST /__dsh_restart/restart` → schedule a relaunch, then answer
 *
 * In a Desktop host the child process is killed together with the Electron
 * main process and the application binary is started again, so the whole app
 * comes back. In a standalone `dsh web` host the current process shuts down
 * through the launcher's bounded exit and a detached copy of the same command
 * line starts once the old process is gone.
 */

import { spawn } from 'node:child_process'

export const inject = ['webServer']

/** Shared prefix of the two routes this plugin owns. */
const BASE = '/__dsh_restart'

/** Request header the browser must send; a custom header keeps a cross-origin page out. */
const HEADER = 'x-dsh-restart'

/** Whether this process already asked for a relaunch. */
let scheduled = false

/**
 * Detached helper: waits for the old process, relaunches, then exits.
 *
 * Receives `kind`, the pid whose lifetime gates the restart, the executable,
 * the working directory, and a JSON argument list. A Desktop relaunch kills
 * the Electron main process first; a standalone relaunch waits for the
 * graceful exit the host requested.
 */
const HELPER = String.raw`
const { spawn } = require('node:child_process')

const kind = process.argv[1]
const pid = Number(process.argv[2])
const executable = process.argv[3]
const cwd = process.argv[4]
const args = process.argv[5] === '' ? [] : JSON.parse(process.argv[5])
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const alive = (target) => {
  try { process.kill(target, 0); return true } catch { return false }
}
const run = (file, argv) => new Promise((resolve) => {
  try {
    const child = spawn(file, argv, { stdio: 'ignore', windowsHide: true })
    child.once('error', () => resolve(false))
    child.once('exit', (code) => resolve(code === 0))
  } catch { resolve(false) }
})
const start = () => {
  // The helper runs in Node mode behind ELECTRON_RUN_AS_NODE; the application
  // must not inherit it or it would come back as a headless Node process.
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const child = spawn(executable, args, { cwd, detached: true, stdio: 'ignore', windowsHide: false, env })
  child.once('error', () => {})
  child.unref()
}

;(async () => {
  await sleep(400)
  if (kind === 'desktop') {
    if (process.platform === 'win32') await run('taskkill', ['/PID', String(pid), '/F'])
    else { try { process.kill(pid, 'SIGTERM') } catch {} }
    for (let i = 0; i < 100 && alive(pid); i += 1) await sleep(100)
    await sleep(600)
  } else {
    for (let i = 0; i < 300 && alive(pid); i += 1) await sleep(100)
    await sleep(200)
  }
  start()
})()
`

/**
 * Whether this Host runs inside the Desktop shell, which owns the process tree
 * and therefore has to restart the whole application.
 *
 * The Desktop main process forks this host with an IPC channel and points it at
 * `dsh-desktop-host`, so those two facts identify the shell. They are the
 * markers used here: the inherited environment carries no profile name, and a
 * standalone `dsh web` has no IPC channel at all.
 * @returns true for the packaged Desktop host.
 */
function isDesktopHost() {
  if (process.connected !== true || typeof process.send !== 'function') return false
  return (process.argv[1] ?? '').includes('dsh-desktop-host')
    || process.env.DSH_DESKTOP_NODE_EXECUTABLE !== undefined
    || process.execPath.toLowerCase().endsWith('deepseek harness.exe')
}

/**
 * Start the detached relaunch helper.
 * @param kind - `desktop` restarts the app, `process` restarts this host.
 * @param pid - Process whose exit gates the new instance.
 * @param executable - Program to start.
 * @param args - Arguments for that program.
 * @param cwd - Working directory for the new instance.
 */
function spawnHelper(kind, pid, executable, args, cwd) {
  const child = spawn(
    process.execPath,
    ['-e', HELPER, kind, String(pid), executable, cwd, JSON.stringify(args)],
    {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    },
  )
  child.once('error', (error) => { console.error('[dsh-restart-button] relaunch helper failed:', error) })
  child.unref()
}

/**
 * Answer with JSON and a no-store cache policy.
 * @param res - Node response.
 * @param status - HTTP status code.
 * @param body - JSON-serializable payload.
 */
function reply(res, status, body) {
  const data = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(data),
  })
  res.end(data)
}

/**
 * Reject a request another origin could have forged: the caller must be the
 * page this server rendered (custom header plus a matching Origin or Fetch
 * Metadata), not an arbitrary site posting to the loopback port.
 * @param req - Node request.
 * @returns true when the request may restart the Host.
 */
function trustedRequest(req) {
  if (req.headers[HEADER] !== '1') return false
  const host = req.headers.host
  const origin = req.headers.origin
  if (typeof origin === 'string' && origin !== '' && origin !== 'null') {
    try {
      return host !== undefined && new URL(origin).host === host
    } catch {
      return false
    }
  }
  const site = req.headers['sec-fetch-site']
  return site === undefined || site === 'same-origin'
}

/**
 * Register the two routes for the life of the plugin.
 * @param ctx - Host context carrying the web server.
 */
export function apply(ctx) {
  const webServer = ctx.webServer

  ctx.effect(() => webServer.register({
    kind: 'exact',
    path: `${BASE}/state`,
    handler: (req, res) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { allow: 'GET, HEAD' })
        res.end()
        return
      }
      reply(res, 200, {
        pid: process.pid,
        scheduled,
        mode: isDesktopHost() ? 'desktop-app' : 'process',
      })
    },
  }))

  ctx.effect(() => webServer.register({
    kind: 'exact',
    path: `${BASE}/restart`,
    handler: (req, res) => {
      if (req.method !== 'POST') {
        res.writeHead(405, { allow: 'POST' })
        res.end()
        return
      }
      if (!trustedRequest(req)) {
        reply(res, 403, { ok: false, error: 'forbidden' })
        return
      }
      if (scheduled) {
        reply(res, 202, {
          ok: true,
          already: true,
          pid: process.pid,
          mode: isDesktopHost() ? 'desktop-app' : 'process',
        })
        return
      }

      const desktop = isDesktopHost()
      try {
        if (desktop) {
          spawnHelper('desktop', process.ppid, process.execPath, [], process.cwd())
        } else {
          spawnHelper('process', process.pid, process.execPath, process.argv.slice(1), process.cwd())
        }
      } catch (error) {
        console.error('[dsh-restart-button] could not schedule the restart:', error)
        reply(res, 500, { ok: false, error: 'relaunch-failed' })
        return
      }

      scheduled = true
      reply(res, 200, { ok: true, pid: process.pid, mode: desktop ? 'desktop-app' : 'process' })

      if (desktop) return
      // Let the response reach the page before the listener closes.
      setTimeout(() => {
        const exit = ctx.get('appExit')
        if (typeof exit === 'function') exit(0)
        else process.exit(0)
      }, 250)
    },
  }))
}
