import 'dotenv/config'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import cors from 'cors'
import express from 'express'
import multer from 'multer'
import api from './api.js'
import { runSeed } from './db/seed.js'

const app = express()
const port = Number(process.env.PORT ?? 4000)
const allowedOrigins = new Set(
  (process.env.FRONTEND_ORIGIN ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean),
)
mkdirSync(resolve(process.cwd(), process.env.UPLOAD_DIR ?? './uploads'), {
  recursive: true,
})

app.disable('x-powered-by')
app.use(cors({
  origin: (origin, callback) => {
    callback(null, !origin || allowedOrigins.has(origin.replace(/\/+$/, '')))
  },
  methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type', 'apikey'],
  optionsSuccessStatus: 204,
}))
app.use(express.json({ limit: '1mb' }))
app.use('/api', api)

app.get('/api/health', (_req: express.Request, res: express.Response) => res.json({ status: 'ok' }))

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (error instanceof multer.MulterError) {
    res.status(400).json({
      error: error.code === 'LIMIT_FILE_SIZE'
        ? 'Uploaded images must be 5 MB or smaller.'
        : 'Image upload could not be processed.',
    })
    return
  }
  if (
    error instanceof Error &&
    (error.message.startsWith('Receipt must be') ||
      error.message.startsWith('Catalog image must be'))
  ) {
    res.status(400).json({ error: error.message })
    return
  }
  console.error(error)
  res.status(500).json({ error: 'An unexpected server error occurred.' })
})

async function start() {
  await runSeed()
  app.listen(port, () => {
    console.info(`Fair Buy API listening on http://localhost:${port}`)
  })
}

start().catch((err) => {
  console.error('Failed to start server:', err)
  process.exit(1)
})
