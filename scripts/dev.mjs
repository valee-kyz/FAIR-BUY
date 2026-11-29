import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('../', import.meta.url)))
const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const children = ['backend', 'frontend'].map((project) =>
  spawn(npmCommand, ['run', 'dev'], {
    cwd: resolve(root, project),
    stdio: 'inherit',
    shell: process.platform === 'win32',
  }),
)

let stopping = false
function stop(code) {
  if (stopping) return
  stopping = true
  process.exitCode = code
  for (const child of children) {
    if (child.exitCode === null) child.kill()
  }
}

for (const child of children) {
  child.on('error', (error) => {
    console.error('Could not start a GST development server:', error)
    stop(1)
  })
  child.on('exit', (code) => {
    if (!stopping) stop(code ?? 1)
  })
}

process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
