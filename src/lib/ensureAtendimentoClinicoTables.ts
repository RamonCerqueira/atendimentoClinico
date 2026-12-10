import { prisma } from '@/lib/prisma'
import { CLINICAL_SCHEMA_DDL_BATCH_1, CLINICAL_SCHEMA_DDL_BATCH_2 } from '@/lib/clinicalSchemaSql.mjs'

let ready = false
let readyPromise: Promise<void> | null = null

export async function ensureAtendimentoClinicoTables() {
  if (ready) return
  if (String(process.env.CLINICAL_SKIP_RUNTIME_DDL || '').toLowerCase() === 'true') {
    ready = true
    return
  }
  if (readyPromise) return readyPromise
  readyPromise = (async () => {
    await prisma.$executeRawUnsafe(CLINICAL_SCHEMA_DDL_BATCH_1)
    await prisma.$executeRawUnsafe(CLINICAL_SCHEMA_DDL_BATCH_2)
    ready = true
  })()
  try { await readyPromise } finally { readyPromise = null }
}
