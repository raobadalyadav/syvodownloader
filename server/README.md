# Syvo Downloader Backend API Service

This is the backend API service for the Syvo Downloader website. It provides a web interface for video downloading capabilities.

## 📦 Deployment Options

### Option 1: Docker (Recommended)

The easiest way to run the service is using Docker:

```bash
# Build and run
docker build -t syvo-downloader-api .
docker run -d -p 3001:3001 --name syvo-api syvo-downloader-api

# Or with docker-compose
docker-compose up -d
```

Create `docker-compose.yml`:
```yaml
version: '3.8'
services:
  api:
    build: .
    ports:
      - "3001:3001"
    volumes:
      - ./downloads:/app/downloads
    environment:
      - PORT=3001
      - DOWNLOAD_DIR=/app/downloads
```

### Option 2: Direct Installation

**Prerequisites:**
1. **Node.js** (v18 or higher)
2. **yt-dlp** - Install from: https://github.com/yt-dlp/yt-dlp

**Installing yt-dlp:**

**Windows (PowerShell):**
```powershell
# Download yt-dlp.exe
curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe -o %LOCALAPPDATA%\yt-dlp.exe
```

**Linux/macOS:**
```bash
# Option 1: Via pip
pip install -U yt-dlp

# Option 2: Download binary
curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o ~/.local/bin/yt-dlp
chmod a+rx ~/.local/bin/yt-dlp
```

**Running the Server:**
```bash
cd server
npm install
npm start
```

To specify yt-dlp path:
```bash
YTDLP_PATH=/path/to/yt-dlp npm start
```

## 🔧 Configuration

Environment variables:
```bash
PORT=3001                    # Server port (default: 3001)
YTDLP_PATH=/path/to/yt-dlp   # Path to yt-dlp executable
FRONTEND_URL=http://localhost:5173  # Frontend URL for CORS
DOWNLOAD_DIR=./downloads       # Directory for downloads
NODE_ENV=production            # Environment
```

Copy `.env.example` to `.env` and customize:
```bash
cp .env.example .env
```

## 📡 API Endpoints

### Health Check
```
GET /api/health
```
Returns service status and yt-dlp version.

### Get Video Info
```
POST /api/v1/info
Body: { "url": "https://youtube.com/watch?v=..." }
```
Returns video metadata, thumbnails, and available formats.

### Download Video
```
POST /api/v1/download
Body: { "url": "...", "format_id": "best", "output_template": "%(title)s.%(ext)s" }
```
Starts video download with progress streaming via Server-Sent Events (SSE).

### Service Status
```
GET /api/v1/status
```
Returns API version and available endpoints.

## 🌐 Integration with Website

Configure the API URL in `website/src/components/VideoDownloader.tsx`:

```javascript
const API_BASE = 'http://your-domain.com:3001'  // Production
// or
const API_BASE = 'http://localhost:3001'        // Local development
```

## 🎯 Supported Sites

This service uses yt-dlp which supports **1,800+ sites** including:
- YouTube, Vimeo, Dailymotion
- Instagram, Facebook, Twitter/X
- TikTok, Twitch, Reddit
- And many more...

## 🔒 Security Notes

- This service does not store any video content
- Downloads are served directly from source platforms
- Each request is processed independently
- No authentication required for public use
- Files are stored temporarily during download only

## 🚀 Deploying to Production

### Vercel / Railway / Render

1. Deploy the `website/` directory as a static site
2. Deploy this `server/` directory as a Node.js service
3. Update `API_BASE` in the website to point to your deployed API

### Cloud VM (AWS, DigitalOcean, etc.)

1. Set up a Linux VM
2. Install Docker
3. Run the Docker container
4. Configure a reverse proxy (nginx/Caddy) if needed

### Example nginx Configuration

```nginx
server {
    listen 80;
    server_name api.syvodownloader.com;

    location / {
        proxy_pass http://localhost:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
    }
}
```

## 🛠️ Troubleshooting

### yt-dlp not found
- Ensure yt-dlp is installed and accessible
- Set `YTDLP_PATH` environment variable to the full path
- In Docker, this is auto-installed via apk

### CORS errors
- Check `FRONTEND_URL` matches your website domain
- Ensure the correct port is used
- In production, set the actual domain URL

### Download timeouts
- Videos may take time to download depending on size
- Check yt-dlp is updated: `yt-dlp -U`
- Try a different format for faster downloads

### Permission denied on downloads directory
- Ensure the server has write permissions
- In Docker, the volume mount handles this

## 📄 License

This is part of Syvo Downloader - a local-first video downloader.