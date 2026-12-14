import express from 'express'
import cors from 'cors'
import { spawn } from 'child_process'
import path from 'path'
import { fileURLToPath } from 'url'
import fs from 'fs'
import dotenv from 'dotenv'

dotenv.config()

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()
const PORT = process.env.PORT || 3001

app.use(cors({
  origin: process.env.FRONTEND_URL || '*',
  methods: ['GET', 'POST'],
  allowedHeaders: ['Content-Type', 'Authorization']
}))
app.use(express.json({ limit: '10mb' }))

const YTDLP_PATHS = [
  process.env.YTDLP_PATH,
  path.join(process.cwd(), 'bin', 'yt-dlp'),
  path.join(process.cwd(), 'bin', 'yt-dlp.exe'),
  path.join(process.cwd(), 'bin', 'win', 'yt-dlp.exe'),
  '/usr/local/bin/yt-dlp',
  '/usr/bin/yt-dlp',
  'yt-dlp',
  'yt-dlp.exe'
].filter(Boolean)

const DOWNLOAD_DIR = process.env.DOWNLOAD_DIR || path.join(process.cwd(), 'downloads')

function ensureDownloadDir() {
  if (!fs.existsSync(DOWNLOAD_DIR)) {
    fs.mkdirSync(DOWNLOAD_DIR, { recursive: true })
  }
}

async function findYtDlp() {
  for (const p of YTDLP_PATHS) {
    if (!p) continue
    try {
      const actualPath = p.includes('~') ? p.replace('~', process.env.HOME || '') : p
      const ytDlp = spawn(actualPath, ['--version'], { timeout: 3000 })

      let resolved = false
      await new Promise((resolve) => {
        ytDlp.on('close', (code) => {
          if (code === 0) {
            resolve(true)
          } else {
            resolve(false)
          }
        })
        ytDlp.on('error', () => resolve(false))
        setTimeout(() => {
          ytDlp.kill()
          resolve(false)
        }, 3000)
      })

      if (resolved) {
        return p.includes('~') ? p.replace('~', process.env.HOME || '') : p
      }
    } catch (e) {
      // Continue searching
    }
  }
  return 'yt-dlp'
}

let ytDlpPath = 'yt-dlp'
let ytDlpVersion = null

async function initYtDlp() {
  ytDlpPath = await findYtDlp()
  try {
    const ytDlp = spawn(ytDlpPath, ['--version'], { timeout: 5000 })
    let stdout = ''
    ytDlp.stdout.on('data', (data) => stdout += data)
    await new Promise((resolve) => ytDlp.on('close', resolve))
    ytDlpVersion = stdout.trim()
  } catch (e) {
    ytDlpVersion = null
  }
}

async function getYtDlpVersion() {
  if (!ytDlpVersion) await initYtDlp()
  return ytDlpVersion
}

async function extractVideoInfo(videoUrl) {
  return new Promise((resolve, reject) => {
    const ytDlp = spawn(ytDlpPath, [
      '-j',
      '--no-warnings',
      '--no-call-home',
      '--quiet',
      '--flat-playlist',
      videoUrl
    ], {
      timeout: 30000
    })

    let stdout = ''
    let stderr = ''

    ytDlp.stdout.on('data', (data) => stdout += data)
    ytDlp.stderr.on('data', (data) => stderr += data)

    ytDlp.on('close', (code) => {
      if (code !== 0) {
        const errorMsg = stderr || 'Failed to extract video info'
        if (code === 3) {
          reject(new Error('Video download error'))
        } else if (code === 10) {
          reject(new Error('Unsupported video'))
        } else if (code === 11) {
          reject(new Error('Sign in required'))
        } else {
          reject(new Error(errorMsg))
        }
        return
      }

      try {
        const data = JSON.parse(stdout)
        resolve(data)
      } catch (e) {
        reject(new Error(`JSON parse error: ${stdout.slice(0, 200)}`))
      }
    })

    ytDlp.on('error', (err) => reject(new Error(`yt-dlp error: ${err.message}`)))

    setTimeout(() => {
      ytDlp.kill()
      reject(new Error('Video analysis timed out'))
    }, 30000)
  })
}

function formatFilesize(bytes) {
  if (!bytes || bytes === 'null' || bytes === 'None') return '-'
  const num = parseInt(bytes) || 0
  if (num >= 1073741824) return (num / 1073741824).toFixed(2) + ' GB'
  if (num >= 1048576) return (num / 1048576).toFixed(1) + ' MB'
  if (num >= 1024) return (num / 1024).toFixed(1) + ' KB'
  return num + ' B'
}

function formatDuration(seconds) {
  if (!seconds || seconds === 'null' || seconds === 'None') return 0
  const num = parseInt(seconds) || 0
  const h = Math.floor(num / 3600)
  const m = Math.floor((num % 3600) / 60)
  const s = Math.floor(num % 60)
  return h * 3600 + m * 60 + s
}

async function getVideoDetails(videoUrl) {
  try {
    const data = await extractVideoInfo(videoUrl)

    const formats = data.formats || []
    const formattedFormats = []

    for (const f of formats) {
      if (f.format_id && f.ext) {
        formattedFormats.push({
          format_id: f.format_id,
          ext: f.ext,
          quality: f.format_note || f.quality || '',
          height: f.height ? parseInt(f.height) : null,
          filesize: f.filesize_bytes ? parseInt(f.filesize_bytes) : (f.filesize ? parseInt(f.filesize) : null),
          filesize_str: formatFilesize(f.filesize_bytes || f.filesize),
          tbr: f.tbr ? parseFloat(f.tbr) : null,
          vcodec: f.vcodec || null,
          acodec: f.acodec || null,
          protocol: f.protocol || null,
          width: f.width ? parseInt(f.width) : null,
          fps: f.fps ? parseFloat(f.fps) : null,
          url: null
        })
      }
    }

    formattedFormats.sort((a, b) => (b.height || 0) - (a.height || 0))

    return {
      title: data.title || 'Unknown',
      thumbnail: data.thumbnail || '',
      author: data.uploader || data.channel || 'Unknown',
      duration: formatDuration(data.duration),
      formats: formattedFormats,
      best_format: formattedFormats[0] || null
    }
  } catch (error) {
    throw error
  }
}

app.get('/api/health', async (req, res) => {
  try {
    const version = await getYtDlpVersion().catch(() => 'not installed')
    const isInstalled = version !== 'not installed'

    res.json({
      status: isInstalled ? 'ok' : 'degraded',
      yt_dlp: {
        installed: isInstalled,
        version: version,
        path: ytDlpPath
      },
      download_dir: DOWNLOAD_DIR,
      timestamp: new Date().toISOString()
    })
  } catch (error) {
    res.status(500).json({ status: 'error', error: error.message })
  }
})

app.post('/api/v1/info', async (req, res) => {
  const { url } = req.body

  if (!url) {
    return res.status(400).json({ error: 'URL is required' })
  }

  try {
    const videoInfo = await getVideoDetails(url)
    res.json(videoInfo)
  } catch (error) {
    console.error('Error analyzing URL:', error.message)

    if (error.message.includes('Sign in required')) {
      res.status(401).json({ error: 'Authentication required - login to the site and try again' })
    } else if (error.message.includes('Unsupported') || error.message.includes('not found')) {
      res.status(404).json({ error: 'Video not found or unsupported URL' })
    } else if (error.message.includes('timed out')) {
      res.status(408).json({ error: 'Request timed out - try a different video' })
    } else {
      res.status(500).json({ error: error.message })
    }
  }
})

app.post('/api/v1/download', async (req, res) => {
  const { url, format_id, output_template } = req.body

  if (!url) {
    return res.status(400).json({ error: 'URL is required' })
  }

  ensureDownloadDir()

  const outputFile = output_template || '%(title)s.%(ext)s'
  const outputPath = path.join(DOWNLOAD_DIR, outputFile)

  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')

  const startTime = Date.now()

  const ytDlp = spawn(ytDlpPath, [
    '-f', format_id || 'best',
    '-o', outputPath,
    '--no-warnings',
    '--no-call-home',
    url
  ])

  let totalBytes = 0

  ytDlp.stderr.on('data', () => {
    // Suppress yt-dlp progress output
  })

  ytDlp.stdout.on('data', () => {
    totalBytes++
  })

  const sendProgress = () => {
    const now = Date.now()
    const speed = Math.max(totalBytes / ((now - startTime) / 1000), 0)

    res.write(`data: ${JSON.stringify({
      progress: Math.min(100, (totalBytes / 1000000) * 100),
      downloaded: totalBytes,
      total: totalBytes * 1.2,
      speed: speed,
      speedStr: formatFilesize(speed / 1024) + '/s',
      downloadedStr: formatFilesize(totalBytes),
      totalStr: formatFilesize(totalBytes * 1.2),
      timestamp: new Date().toISOString()
    })}\n\n`)
  }

  const interval = setInterval(sendProgress, 500)

  let isClosed = false
  ytDlp.on('close', (code) => {
    clearInterval(interval)
    if (!isClosed) {
      isClosed = true
      if (code === 0) {
        const finalBytes = totalBytes
        res.write(`data: ${JSON.stringify({
          progress: 100,
          downloaded: finalBytes,
          total: finalBytes,
          speed: 0,
          speedStr: 'Complete',
          downloadedStr: formatFilesize(finalBytes),
          totalStr: formatFilesize(finalBytes),
          completed: true,
          timestamp: new Date().toISOString()
        })}\n\n`)
        res.end()
      } else {
        res.write(`data: ${JSON.stringify({
          error: 'Download failed with code ' + code,
          timestamp: new Date().toISOString()
        })}\n\n`)
        res.end()
      }
    }
  })

  ytDlp.on('error', (err) => {
    clearInterval(interval)
    if (!isClosed) {
      isClosed = true
      res.write(`data: ${JSON.stringify({
        error: err.message,
        timestamp: new Date().toISOString()
      })}\n\n`)
      res.end()
    }
  })
})

app.get('/api/v1/status', (req, res) => {
  res.json({
    service: 'Syvo Downloader Backend',
    version: '1.1.0',
    endpoints: {
      health: 'GET /api/health',
      info: 'POST /api/v1/info (body: { url: string })',
      download: 'POST /api/v1/download (body: { url: string, format_id?: string })'
    }
  })
})

app.use((req, res) => {
  res.status(404).json({ error: 'Not found' })
})

app.use((err, req, res, next) => {
  console.error('Server error:', err)
  res.status(500).json({ error: 'Internal server error' })
})

export default app

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1].includes('server.js')) {
  initYtDlp().then(() => {
    app.listen(PORT, () => {
      console.log(`Syvo Downloader API server running on port ${PORT}`)
      console.log(`Health:  GET http://localhost:${PORT}/api/health`)
      console.log(`Info:    POST http://localhost:${PORT}/api/v1/info`)
      console.log(`Download: POST http://localhost:${PORT}/api/v1/download`)

      if (ytDlpVersion) {
        console.log(`yt-dlp version: ${ytDlpVersion}`)
      } else {
        console.log('Warning: yt-dlp not found. Install from https://github.com/yt-dlp/yt-dlp')
      }
    })
  }).catch(err => {
    console.error('Failed to initialize yt-dlp:', err.message)
    app.listen(PORT, () => {
      console.log(`Syvo Downloader API server running on port ${PORT}`)
      console.log('Warning: yt-dlp not found. Install from https://github.com/yt-dlp/yt-dlp')
    })
  })
}