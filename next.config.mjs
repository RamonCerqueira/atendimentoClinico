import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

/** @type {import('next').NextConfig} */
const projectRoot = path.dirname(fileURLToPath(import.meta.url))
const homeFilesGlob = `${os.homedir().replaceAll('\\', '/')}/**/*`
const isWindows = process.platform === 'win32'
const nextConfig = {
  poweredByHeader: false,
  experimental: {
    outputFileTracingRoot: projectRoot,
    ...(isWindows
      ? { outputFileTracingIgnores: [homeFilesGlob] }
      : { outputFileTracingExcludes: { '*': [homeFilesGlob] } }),
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(self)' },
        ],
      },
    ]
  },
}
export default nextConfig
