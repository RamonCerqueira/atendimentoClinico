import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@/generated/client'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { requireClinicalAccess } from '@/lib/profileAccess'
import { getEffectiveVisitStatus, getVisitStatusLabel } from '@/lib/visitScheduleRules'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = requireClinicalAccess(request)
  if (denied) return denied

  try {
    await ensureAtendimentoClinicoTables()
    const codCli = Number(params.id)
    const userId = Number(request.headers.get('x-user-id'))
    if (!Number.isInteger(codCli) || codCli < 1) {
      return NextResponse.json({ sucesso: false, mensagem: 'Paciente inválido.' }, { status: 400 })
    }

    const patientRows = await prisma.$queryRaw<Array<Record<string, any>>>`
      SELECT TOP 1
        c.CodCli AS id, c.CodCli1 AS responsavel_id,
        COALESCE(NULLIF(LTRIM(RTRIM(c.Cliente)), ''), c.Razao) AS nome,
        c.Razao AS razao, COALESCE(c.CPF, c.CGC) AS cpf_cnpj,
        c.Sexo AS sexo, c.Tel AS telefone, c.Tel2 AS celular, c.EMail AS email,
        c.Endereco AS endereco, c.Complemento AS complemento, c.Numero AS numero,
        c.Bairro AS bairro, c.Cidade AS cidade, c.Estado AS estado, c.Cep AS cep,
        c.Situacao AS situacao, c.InativoDesde AS inativo_desde,
        TRY_CONVERT(date, CONCAT(c.Ano_Nasc, '-', RIGHT('0' + CAST(c.Mes_Nasc AS varchar(2)), 2), '-', RIGHT('0' + CAST(c.Dia_Nasc AS varchar(2)), 2)), 23) AS data_nascimento,
        COALESCE(NULLIF(LTRIM(RTRIM(resp.Cliente)), ''), resp.Razao) AS responsavel_nome,
        resp.Tel AS responsavel_telefone, resp.Tel2 AS responsavel_celular,
        seg.Segmento AS segmento
      FROM CLIENTEs c
      LEFT JOIN CLIENTEs resp ON resp.CodCli = c.CodCli1
      LEFT JOIN Segmento seg ON seg.CodSeg = c.CodSeg
      WHERE c.CodCli = ${codCli}
    `
    const patientRow = patientRows[0]
    if (!patientRow) {
      return NextResponse.json({ sucesso: false, mensagem: 'Paciente não encontrado.' }, { status: 404 })
    }

    const respId = patientRow.responsavel_id ? Number(patientRow.responsavel_id) : 0

    const [
      evolutionsRaw,
      anamnesisRows,
      planRows,
      incidentsRaw,
      visitsRaw,
      scaleRows,
    ] = await Promise.all([
      prisma.$queryRaw<Array<Record<string, any>>>`
        SELECT e.*, s.Usuario AS Enfermeira
        FROM AtendimentoClinicoEvolucao e
        LEFT JOIN Senha s ON s.CodUsu = e.EnfermeiraCodUsu
        WHERE e.CodCli = ${codCli}
        ORDER BY e.DataHora DESC, e.EvolucaoId DESC
      `,
      prisma.$queryRaw<Array<Record<string, any>>>`
        SELECT TOP 1 AnamneseId, CodCli, MotivoConsulta, Patologias, OutrosPatologias,
          HistoricoFamiliar, AtividadeFisica, AtividadeFisica_Frequencia, Tabagismo,
          Tabagismo_Frequencia, Etilismo, Etilismo_Frequencia, FuncionamentoIntestinal,
          Consistencia, Observacoes, DataCriacao, DataAlteracao
        FROM FichaAnamnese
        WHERE CodCli = ${codCli}
        ORDER BY DataAlteracao DESC, AnamneseId DESC
      `,
      prisma.$queryRaw<Array<Record<string, any>>>`
        SELECT TOP 15 p.*, s.Usuario AS Enfermeira
        FROM AtendimentoClinicoPlanoCuidado p
        LEFT JOIN Senha s ON s.CodUsu = p.EnfermeiraCodUsu
        WHERE p.CodCli = ${codCli}
        ORDER BY p.CriadoEm DESC, p.PlanoId DESC
      `,
      prisma.$queryRaw<Array<Record<string, any>>>`
        SELECT TOP 100 i.*, s.Usuario AS Enfermeira
        FROM AtendimentoClinicoIntercorrencia i
        LEFT JOIN Senha s ON s.CodUsu = i.EnfermeiraCodUsu
        WHERE i.CodCli = ${codCli}
        ORDER BY CASE WHEN i.Status = N'RESOLVIDA' THEN 1 ELSE 0 END, i.DataHora DESC
      `,
      prisma.$queryRaw<Array<Record<string, any>>>`
        SELECT TOP 80 v.VisitaId, v.CodCli, v.EnfermeiraCodUsu, s.Usuario AS Enfermeira,
          v.DataHora, v.Status, v.IniciadoEm, v.FinalizadoEm, v.MotivoStatus,
          v.RespostaCliente, v.RespostaClienteEm,
          ev.EvolucaoId
        FROM AtendimentoClinicoVisita v
        LEFT JOIN Senha s ON s.CodUsu = v.EnfermeiraCodUsu
        OUTER APPLY (
          SELECT TOP 1 e.EvolucaoId
          FROM AtendimentoClinicoEvolucao e
          WHERE e.VisitaId = v.VisitaId
          ORDER BY e.DataHora DESC
        ) ev
        WHERE v.CodCli = ${codCli}
        ORDER BY v.DataHora DESC, v.VisitaId DESC
      `,
      prisma.$queryRaw<Array<Record<string, any>>>`
        SELECT TOP 1 sv.Pedido, sv.DataInicio, sv.DataSaida, sv.Status, sv.Responsavel,
          COALESCE(NULLIF(LTRIM(RTRIM(respEscala.Cliente)), ''), respEscala.Razao, NULLIF(LTRIM(RTRIM(sv.Cliente1)), '')) AS Contratante
        FROM Servico sv
        LEFT JOIN CLIENTEs respEscala ON respEscala.CodCli = COALESCE(sv.CodCli1, ${respId || null})
        WHERE sv.CodCli = ${codCli} OR (${respId > 0 ? 1 : 0} = 1 AND sv.CodCli = ${respId})
        ORDER BY
          CASE WHEN (sv.Status IS NULL OR LTRIM(RTRIM(sv.Status)) IN (N'', N'ATIVO', N'ATIVA'))
            AND (sv.DataSaida IS NULL OR sv.DataSaida >= CAST(SYSUTCDATETIME() AS date)) THEN 0 ELSE 1 END,
          sv.DataInicio DESC, sv.Pedido DESC
      `,
    ])

    let anamnese: Record<string, any> | null = anamnesisRows[0] || null
    if (anamnese) {
      const meds = await prisma.$queryRaw<Array<Record<string, any>>>`
        SELECT MedicamentoId, AnamneseId, Nome, Dose, Horarios, Motivo
        FROM FichaAnamnese_Medicamento
        WHERE AnamneseId = ${Number(anamnese.AnamneseId)}
        ORDER BY MedicamentoId
      `
      anamnese = { ...anamnese, FichaAnamnese_Medicamento: meds }
    }

    let escala: Record<string, any> | null = null
    if (scaleRows[0]) {
      const sc = scaleRows[0]
      const pedido = Number(sc.Pedido)
      const assignments = await prisma.$queryRaw<Array<{ CodInd: number }>>`
        SELECT CodInd FROM Servico WHERE Pedido = ${pedido} AND COALESCE(CodInd, 0) > 0
        UNION
        SELECT CodInd2 AS CodInd FROM Servico WHERE Pedido = ${pedido} AND COALESCE(CodInd2, 0) > 0
        UNION
        SELECT CodInd3 AS CodInd FROM Servico WHERE Pedido = ${pedido} AND COALESCE(CodInd3, 0) > 0
        UNION
        SELECT CodInd FROM Servico1 WHERE Pedido = ${pedido} AND COALESCE(CodInd, 0) > 0 AND (Deletar IS NULL OR Deletar <> N'S')
        UNION
        SELECT CodInd2 AS CodInd FROM Servico1 WHERE Pedido = ${pedido} AND COALESCE(CodInd2, 0) > 0 AND (Deletar IS NULL OR Deletar <> N'S')
        UNION
        SELECT CodInd3 AS CodInd FROM Servico1 WHERE Pedido = ${pedido} AND COALESCE(CodInd3, 0) > 0 AND (Deletar IS NULL OR Deletar <> N'S')
      `
      const staffIds = Array.from(new Set(assignments.map(r => Number(r.CodInd)).filter(n => Number.isInteger(n) && n > 0)))
      const staff = staffIds.length ? await prisma.$queryRaw<Array<{ id: number; nome: string | null }>>(Prisma.sql`
        SELECT CodCli AS id, COALESCE(NULLIF(LTRIM(RTRIM(Cliente)), ''), Razao) AS nome FROM CLIENTEs WHERE CodCli IN (${Prisma.join(staffIds)})
        UNION
        SELECT CodUsu AS id, Usuario AS nome FROM Senha WHERE CodUsu IN (${Prisma.join(staffIds)})
      `) : []
      const nowDate = new Date()
      const endDate = sc.DataSaida ? new Date(sc.DataSaida) : null
      const statusStr = String(sc.Status || '').trim().toUpperCase()
      const ativa = (!statusStr || ['ATIVO', 'ATIVA'].includes(statusStr)) && (!endDate || endDate.getTime() >= new Date(nowDate.toDateString()).getTime())
      escala = {
        id: pedido,
        ativa,
        status: ativa ? 'ATIVA' : (statusStr || 'ENCERRADA'),
        contratante: sc.Contratante || null,
        responsavel: sc.Responsavel || null,
        dataInicio: sc.DataInicio ? new Date(sc.DataInicio).toISOString().slice(0, 10) : null,
        dataFim: sc.DataSaida ? new Date(sc.DataSaida).toISOString().slice(0, 10) : null,
        cuidadores: staff.map(item => ({ id: Number(item.id), nome: item.nome || `Profissional #${item.id}` })),
      }
    }

    const now = new Date()
    const visitas = visitsRaw.map(v => ({
      ...v,
      VisitaId: Number(v.VisitaId),
      CodCli: Number(v.CodCli),
      EvolucaoId: v.EvolucaoId ? Number(v.EvolucaoId) : null,
      StatusEfetivo: getEffectiveVisitStatus(String(v.Status), v.DataHora, now),
      StatusLabel: getVisitStatusLabel(String(v.Status), v.DataHora, now),
    }))

    await prisma.$executeRaw`
      INSERT INTO AtendimentoClinicoAuditoria (CodUsu, Acao, Entidade, EntidadeId, CodCli, Detalhes)
      VALUES (${userId}, N'PRONTUARIO_CONSULTADO', N'PRONTUARIO', ${String(codCli)}, ${codCli}, N'Prontuário clínico 360° aberto')
    `

    return NextResponse.json({
      sucesso: true,
      paciente: {
        id: Number(patientRow.id),
        responsavel_id: patientRow.responsavel_id ? Number(patientRow.responsavel_id) : null,
        nome: patientRow.nome || patientRow.razao || `Paciente #${codCli}`,
        razao: patientRow.razao || null,
        data_nascimento: patientRow.data_nascimento ? new Date(patientRow.data_nascimento).toISOString().slice(0, 10) : null,
        sexo: patientRow.sexo || null,
        telefone: patientRow.telefone || null,
        celular: patientRow.celular || null,
        email: patientRow.email || null,
        endereco: [patientRow.endereco, patientRow.numero, patientRow.complemento].filter(Boolean).join(', ') || null,
        bairro: patientRow.bairro || null,
        cidade: patientRow.cidade || null,
        estado: patientRow.estado || null,
        segmento: patientRow.segmento || 'Idoso',
        responsavel_nome: patientRow.responsavel_nome || null,
        responsavel_contato: patientRow.responsavel_celular || patientRow.responsavel_telefone || null,
      },
      escala,
      anamnese,
      evolucoes: evolutionsRaw,
      planoAtual: planRows[0] || null,
      planosVersoes: planRows,
      intercorrencias: incidentsRaw,
      visitas,
    }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
  } catch (error) {
    console.error('Falha ao carregar prontuário clínico completo', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível carregar o prontuário deste paciente.' }, { status: 500 })
  }
}
