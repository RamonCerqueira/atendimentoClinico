import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import nextEnv from '@next/env'
import { CLINICAL_TABLES } from '../src/lib/clinicalSchemaSql.mjs'

const { loadEnvConfig } = nextEnv
const appRoot = resolve(fileURLToPath(new URL('..', import.meta.url)))
loadEnvConfig(appRoot, false)

const includeBinary = process.argv.includes('--include-anexos')
const outDir = resolve(appRoot, 'backups')
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const outPath = resolve(outDir, `atendimento-clinico-${stamp}${includeBinary ? '-completo' : ''}.json.gz`)

const { PrismaClient } = await import('../src/generated/client/index.js')
const prisma = new PrismaClient()

try {
  await mkdir(outDir, { recursive: true })
  const tables = {}
  const summary = {}

  for (const table of CLINICAL_TABLES) {
    const exists = await prisma.$queryRawUnsafe(`SELECT OBJECT_ID(N'${table}', N'U') AS Id`)
    if (!exists?.[0]?.Id) {
      tables[table] = []
      summary[table] = 0
      continue
    }
    let rows
    if (table === 'AtendimentoClinicoAnexo' && !includeBinary) {
      rows = await prisma.$queryRawUnsafe(`
        SELECT AnexoId, CodCli, EvolucaoId, IntercorrenciaId, EnfermeiraCodUsu,
               Categoria, Titulo, Observacao, MimeType, TamanhoBytes, CriadoEm,
               ExcluidoEm, ExcluidoPor, MotivoExclusao
        FROM AtendimentoClinicoAnexo
      `)
    } else {
      rows = await prisma.$queryRawUnsafe(`SELECT * FROM ${table}`)
    }
    tables[table] = rows
    summary[table] = rows.length
  }

  const payload = {
    app: 'Cuida e Amor · Atendimento Clínico',
    generatedAt: new Date().toISOString(),
    includeBinaryAttachments: includeBinary,
    summary,
    tables,
  }
  const serialized = JSON.stringify(payload, (_, value) => typeof value === 'bigint' ? value.toString() : value)
  const compressed = gzipSync(Buffer.from(serialized, 'utf-8'), { level: 9 })
  await writeFile(outPath, compressed)

  console.log(`[db:backup] Backup salvo em: ${outPath} (${(compressed.length / 1024).toFixed(1)} KB)`)
  for (const [table, count] of Object.entries(summary)) {
    console.log(`  • ${table}: ${count} registros`)
  }
} finally {
  await prisma.$disconnect()
}
