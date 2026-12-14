FROM node:20-alpine

WORKDIR /app

# Install yt-dlp
RUN apk add --no-cache yt-dlp

# Install dependencies
COPY package*.json ./
RUN npm ci --only=production

# Create downloads directory
RUN mkdir -p /app/downloads

# Copy server code
COPY src/ ./src/

# Environment variables
ENV PORT=3001
ENV DOWNLOAD_DIR=/app/downloads
ENV NODE_ENV=production

# Expose port
EXPOSE 3001

# Run server
CMD ["node", "src/server.js"]