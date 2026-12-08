import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import process from 'node:process'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const endpoint = new URL(env.VITE_API_URL || 'http://127.0.0.1:5000')
  if (endpoint.username || endpoint.password || endpoint.pathname !== '/' || endpoint.search || endpoint.hash || (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && endpoint.hostname === '127.0.0.1'))) {
    throw new Error('VITE_API_URL must be an HTTPS origin, or http://127.0.0.1 for local development.')
  }
  const origin = endpoint.origin
  return {
    base: './',
    css: { postcss: { plugins: [] } },
    define: { __API_ORIGIN__: JSON.stringify(origin) },
    plugins: [react(), {
      name: 'extension-manifest',
      generateBundle() {
        const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8'))
        manifest.host_permissions = [`${endpoint.protocol}//${endpoint.hostname}/*`]
        this.emitFile({ type: 'asset', fileName: 'manifest.json', source: JSON.stringify(manifest, null, 2) })
      },
    }],
  }
})
