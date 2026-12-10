import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import nextEnv from '@next/env'
import {
  CLINICAL_SCHEMA_DDL_BATCH_1,
  CLINICAL_SCHEMA_DDL_BATCH_2,
  CLINICAL_TABLES,
} from '../src/lib/clinicalSchemaSql.mjs'

const { loadEnvConfig } = nextEnv
const appRoot = resolve(fileURLToPath(new URL('..', import.meta.url)))
loadEnvConfig(appRoot, false)

const { PrismaClient } = await import('../src/generated/client/index.js')
const prisma = new PrismaClient()

try {
  console.log('[db:migrate] Aplicando DDL idempotente das tabelas AtendimentoClinico* no SQL Server...')
  await prisma.$executeRawUnsafe(CLINICAL_SCHEMA_DDL_BATCH_1)
  await prisma.$executeRawUnsafe(CLINICAL_SCHEMA_DDL_BATCH_2)

  for (const table of CLINICAL_TABLES) {
    const rows = await prisma.$queryRawUnsafe(`SELECT COUNT(*) AS Total FROM ${table}`)
    console.log(`  ✓ ${table}: ${rows?.[0]?.Total ?? 0} registros`)
  }
  console.log('[db:migrate] Migração clínica concluída com sucesso.')
} finally {
  await prisma.$disconnect()
}
