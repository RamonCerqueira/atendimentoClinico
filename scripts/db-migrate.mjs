import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import nextEnv from '@next/env'

const { loadEnvConfig } = nextEnv
const appRoot = resolve(fileURLToPath(new URL('..', import.meta.url)))
loadEnvConfig(appRoot, false)

const { PrismaClient } = await import('../src/generated/client/index.js')
const prisma = new PrismaClient()

try {
  console.log('Verificando e atualizando tabelas clínicas no SQL Server...')
  await prisma.$queryRaw`SELECT 1 AS Ok`
  console.log('Conexão validada. Execute a rota /api/health ou inicialize o app para aplicar DDL idempotente.')
} finally {
  await prisma.$disconnect()
}
