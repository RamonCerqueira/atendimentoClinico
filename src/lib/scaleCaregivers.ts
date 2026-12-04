import { prisma } from '@/lib/prisma'
import { Prisma } from '@/generated/client'

const CHUNK_SIZE = 250

function chunkIds(ids: number[], size = CHUNK_SIZE): number[][] {
  const out: number[][] = []
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size))
  return out
}

/**
 * Carrega os cuidadores vinculados a uma lista de escalas (Servico / Servico1)
 * em lotes seguros (evita estourar o limite de 2.100 parâmetros do SQL Server)
 * e prioriza CLIENTEs sobre Senha para evitar colisão de IDs.
 */
export async function loadScaleCaregiversMap(scaleIds: number[]): Promise<Map<number, Array<{ id: number; nome: string }>>> {
  const uniqueScaleIds = Array.from(new Set(scaleIds.filter(id => Number.isInteger(id) && id > 0)))
  if (!uniqueScaleIds.length) return new Map()

  const assignmentRows: Array<{ Pedido: number; CodInd: number }> = []
  for (const batch of chunkIds(uniqueScaleIds)) {
    const [svcRows, svc1Rows] = await Promise.all([
      prisma.$queryRaw<Array<{ Pedido: number; CodInd: number }>>(Prisma.sql`
        SELECT DISTINCT s.Pedido, v.CodInd
        FROM Servico s
        CROSS APPLY (VALUES (s.CodInd), (s.CodInd2), (s.CodInd3)) v(CodInd)
        WHERE s.Pedido IN (${Prisma.join(batch)}) AND COALESCE(v.CodInd, 0) > 0
      `),
      prisma.$queryRaw<Array<{ Pedido: number; CodInd: number }>>(Prisma.sql`
        SELECT DISTINCT s1.Pedido, v.CodInd
        FROM Servico1 s1
        CROSS APPLY (VALUES (s1.CodInd), (s1.CodInd2), (s1.CodInd3)) v(CodInd)
        WHERE s1.Pedido IN (${Prisma.join(batch)})
          AND (s1.Deletar IS NULL OR s1.Deletar <> N'S')
          AND COALESCE(v.CodInd, 0) > 0
      `),
    ])
    for (const row of svcRows) assignmentRows.push({ Pedido: Number(row.Pedido), CodInd: Number(row.CodInd) })
    for (const row of svc1Rows) assignmentRows.push({ Pedido: Number(row.Pedido), CodInd: Number(row.CodInd) })
  }

  const staffIds = Array.from(new Set(assignmentRows.map(r => r.CodInd).filter(id => Number.isInteger(id) && id > 0)))
  const clientNameById = new Map<number, string>()
  const userNameById = new Map<number, string>()

  for (const batch of chunkIds(staffIds)) {
    const [clientRows, userRows] = await Promise.all([
      prisma.$queryRaw<Array<{ id: number; nome: string | null }>>(Prisma.sql`
        SELECT CodCli AS id, COALESCE(NULLIF(LTRIM(RTRIM(Cliente)), ''), Razao) AS nome
        FROM CLIENTEs WHERE CodCli IN (${Prisma.join(batch)})
      `),
      prisma.$queryRaw<Array<{ id: number; nome: string | null }>>(Prisma.sql`
        SELECT CodUsu AS id, Usuario AS nome
        FROM Senha WHERE CodUsu IN (${Prisma.join(batch)})
      `),
    ])
    for (const row of clientRows) {
      if (row.nome && row.nome.trim()) clientNameById.set(Number(row.id), row.nome.trim())
    }
    for (const row of userRows) {
      if (row.nome && row.nome.trim()) userNameById.set(Number(row.id), row.nome.trim())
    }
  }

  const staffByScale = new Map<number, Array<{ id: number; nome: string }>>()
  for (const row of assignmentRows) {
    const list = staffByScale.get(row.Pedido) || []
    if (!list.some(item => item.id === row.CodInd)) {
      const nome = clientNameById.get(row.CodInd) || userNameById.get(row.CodInd) || `Profissional #${row.CodInd}`
      list.push({ id: row.CodInd, nome })
      staffByScale.set(row.Pedido, list)
    }
  }
  return staffByScale
}
