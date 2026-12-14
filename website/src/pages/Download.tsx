import { useState, useCallback } from 'react'
import { DOWNLOAD_WIN_INSTALLER, DOWNLOAD_WIN_PORTABLE, DOWNLOAD_LINUX_APPIMAGE, DOWNLOAD_LINUX_DEB, DOWNLOAD_MAC_ZIP, REPO } from '../constants'

const API_BASE = 'http://localhost:3001'

type MediaFormat = {
  format_id: string
  ext: string
  quality: string
  height: number | null
  filesize: number | null
  filesize_str: string
  vcodec: string
  acodec: string
}

type VideoInfo = {
  title: string
  thumbnail: string
  author: string
  duration: number
  formats: MediaFormat[]
  best_format: MediaFormat | null
  error?: string
}

type DownloadStatus = {
  status: 'idle' | 'analyzing' | 'downloading' | 'completed' | 'error'
  progress: number
  speed: string
  downloaded: string
  total: string
  message: string
}

function formatFilesize(bytes: number | null): string {
  if (!bytes) return '-'
  const gb = bytes / (1024 * 1024 * 1024)
  if (gb >= 1) return `${gb.toFixed(2)} GB`
  const mb = bytes / (1024 * 1024)
  return `${mb.toFixed(1)} MB`
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
  return `${m}:${s.toString().padStart(2, '0')}`
}

export function DownloadPage() {
  const [url, setUrl] = useState('')
  const [videoInfo, setVideoInfo] = useState<VideoInfo | null>(null)
  const [status, setStatus] = useState<DownloadStatus>({
    status: 'idle',
    progress: 0,
    speed: '',
    downloaded: '',
    total: '',
    message: ''
  })
  const [selectedFormat, setSelectedFormat] = useState<MediaFormat | null>(null)

  const isValidUrl = (input: string): boolean => {
    try {
      const url = new URL(input.trim())
      const validHosts = ['youtube.com', 'youtu.be', 'vimeo.com', 'instagram.com', 'facebook.com', 'twitter.com', 'tiktok.com', 'reddit.com', 'linkedin.com', 'twitch.tv']
      return validHosts.some(host => url.hostname.includes(host))
    } catch {
      return false
    }
  }

  const analyzeVideo = useCallback(async (videoUrl: string) => {
    setStatus({
      status: 'analyzing',
      progress: 0,
      speed: '',
      downloaded: '',
      total: '',
      message: 'Fetching video information...'
    })

    try {
      const response = await fetch(`${API_BASE}/api/v1/info`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({ url: videoUrl })
      })

      const contentType = response.headers.get('content-type')
      const responseText = await response.text()

      if (!response.ok) {
        try {
          const errorData = JSON.parse(responseText)
          throw new Error(errorData.error || `HTTP ${response.status}`)
        } catch {
          throw new Error(`Server error: ${response.status} - ${responseText.slice(0, 200)}`)
        }
      }

      let data
      try {
        data = JSON.parse(responseText)
      } catch (e) {
        throw new Error(`Invalid JSON response: ${responseText.slice(0, 200)}`)
      }

      if (data.error) {
        setStatus({
          status: 'error',
          progress: 0,
          speed: '',
          downloaded: '',
          total: '',
          message: data.error
        })
        return
      }

      setVideoInfo({
        title: data.title,
        thumbnail: data.thumbnail,
        author: data.author,
        duration: formatDuration(data.duration),
        formats: data.formats || [],
        best_format: data.formats?.[0] || null
      })
      setStatus({
        status: 'idle',
        progress: 0,
        speed: '',
        downloaded: '',
        total: '',
        message: ''
      })
    } catch (error) {
      setStatus({
        status: 'error',
        progress: 0,
        speed: '',
        downloaded: '',
        total: '',
        message: error instanceof Error ? error.message : 'Failed to analyze video.'
      })
    }
  }, [])

  const downloadVideo = useCallback(async (formatId: string) => {
    if (!videoInfo) return

    setStatus({
      status: 'downloading',
      progress: 0,
      speed: '',
      downloaded: '0 MB / 0 MB',
      total: '',
      message: 'Starting download...'
    })

    try {
      const response = await fetch(`${API_BASE}/api/v1/download`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({
          url: url,
          format_id: formatId
        })
      })

      if (!response.ok) {
        const errorText = await response.text()
        try {
          const errorData = JSON.parse(errorText)
          throw new Error(errorData.error || 'Download failed')
        } catch {
          throw new Error(`Download failed: ${errorText.slice(0, 100)}`)
        }
      }

      const reader = response.body?.getReader()
      const decoder = new TextDecoder()

      if (reader) {
        let totalBytes = 0

        while (true) {
          const { done, value } = await reader.read()
          if (done) break

          const chunk = decoder.decode(value)
          const lines = chunk.split('\n')

          for (const line of lines) {
            if (line.trim().startsWith('data:')) {
              try {
                const jsonPart = line.trim().slice(5)
                if (!jsonPart) continue

                const data = JSON.parse(jsonPart)

                if (data.completed) {
                  totalBytes = data.downloaded || data.total
                  setStatus({
                    status: 'completed',
                    progress: 100,
                    speed: 'Complete',
                    downloaded: data.downloadedStr || formatFilesize(totalBytes),
                    total: data.totalStr || formatFilesize(totalBytes),
                    message: 'Download completed successfully!'
                  })
                } else if (data.progress !== undefined) {
                  setStatus({
                    status: 'downloading',
                    progress: Math.min(data.progress, 100),
                    speed: data.speedStr || '0 KB/s',
                    downloaded: data.downloadedStr || '0 MB',
                    total: data.totalStr || '0 MB',
                    message: `Downloading... ${Math.round(data.progress)}%`
                  })
                }
              } catch (e) {
                // Ignore parse errors for streaming data
              }
            }
          }
        }
      }
    } catch (error) {
      setStatus({
        status: 'error',
        progress: 0,
        speed: '',
        downloaded: '',
        total: '',
        message: error instanceof Error ? error.message : 'Download failed'
      })
    }
  }, [videoInfo, url])

  const clearVideoInfo = () => {
    setVideoInfo(null)
    setSelectedFormat(null)
    setUrl('')
    setStatus({
      status: 'idle',
      progress: 0,
      speed: '',
      downloaded: '',
      total: '',
      message: ''
    })
  }

  return (
    <section id="download">
      <div className="wrap">
        <h2>Download Videos</h2>
        <p className="lede">Enter any supported URL to download videos and audio. No account required.</p>

        <div className="download-ui">
          <div className="input-section">
            <input
              type="text"
              placeholder="https://www.youtube.com/watch?v=..."
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="url-input"
            />
            <button
              className="btn btn-primary"
              onClick={() => videoInfo ? clearVideoInfo() : analyzeVideo(url)}
              disabled={!isValidUrl(url) && status.status !== 'idle'}
            >
              {videoInfo ? 'Analyze Another' : 'Analyze Video'}
            </button>
          </div>

          {status.status === 'analyzing' && (
            <div className="analyzing-status">
              <div className="spinner" />
              <p>Analyzing video link...</p>
            </div>
          )}

          {videoInfo && !videoInfo.error && (
            <div className="video-info">
              <div className="video-header">
                <img src={videoInfo.thumbnail} alt={videoInfo.title} className="video-thumbnail" />
                <div className="video-details">
                  <h3 className="video-title">{videoInfo.title}</h3>
                  <p className="video-author">by {videoInfo.author}</p>
                  <p className="video-duration">Duration: {videoInfo.duration}</p>
                </div>
              </div>

              <div className="format-selection">
                <h4>Select Format</h4>
                <p className="lede-small">Choose quality and format for download</p>

                <div className="format-grid">
                  {videoInfo.formats.map(format => (
                    <label key={format.format_id} className="format-option">
                      <input
                        type="radio"
                        name="format"
                        checked={selectedFormat?.format_id === format.format_id}
                        onChange={() => setSelectedFormat(format)}
                      />
                      <span className="format-label">
                        {format.height ? `${format.height}p` : 'audio only'} • {format.ext.toUpperCase()}
                        {format.filesize && ` — ${format.filesize_str}`}
                      </span>
                    </label>
                  ))}
                </div>

                <div className="download-buttons">
                  <button
                    className="btn btn-primary"
                    onClick={() => downloadVideo(selectedFormat?.format_id || videoInfo.formats[0].format_id)}
                    disabled={status.status === 'downloading'}
                  >
                    {status.status === 'downloading' ? 'Downloading...' : 'Download Video'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {status.status === 'downloading' && (
            <div className="download-progress">
              <div className="progress-header">
                <span>{status.message}</span>
                <span>{status.speed}</span>
              </div>
              <div className="progress-bar">
                <div
                  className="progress-fill"
                  style={{ width: `${status.progress}%` }}
                />
              </div>
              <div className="progress-stats">
                <span>{status.downloaded} / {status.total}</span>
              </div>
            </div>
          )}

          {status.status === 'completed' && (
            <div className="download-success">
              <div className="success-icon">✓</div>
              <h4>{status.message}</h4>
              <p>Your file is ready to use.</p>
            </div>
          )}

          {status.status === 'error' && (
            <div className="download-error">
              <div className="error-icon">✗</div>
              <h4>Download Error</h4>
              <p>{status.message}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}