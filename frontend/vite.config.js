import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const { VITE_API_URL: apiUrl } = loadEnv(mode, process.cwd(), '')

  if (mode === 'production' && apiUrl !== '/api') {
    if (!apiUrl?.trim()) {
      throw new Error(
        'VITE_API_URL is required for production builds. Set it in frontend/.env or the deployment environment.'
      )
    }

    let parsedApiUrl
    try {
      parsedApiUrl = new URL(apiUrl)
    } catch {
      throw new Error('VITE_API_URL must be /api or an absolute HTTP or HTTPS URL.')
    }

    if (!['http:', 'https:'].includes(parsedApiUrl.protocol)) {
      throw new Error('VITE_API_URL must be /api or an absolute HTTP or HTTPS URL.')
    }
  }

  const proxyTarget = process.env.VITE_DEV_PROXY_TARGET || ''

  return {
    plugins: [react(), tailwindcss()],
    server: proxyTarget
      ? {
          proxy: {
            '/api': {
              target: proxyTarget,
              changeOrigin: true,
            },
          },
        }
      : undefined,
  }
})
