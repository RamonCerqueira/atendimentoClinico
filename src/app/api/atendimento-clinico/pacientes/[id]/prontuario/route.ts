import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { ensureAtendimentoClinicoTables } from '@/lib/ensureAtendimentoClinicoTables'
import { requireActiveClinicalAccess } from '@/lib/profileAccess'
import { getEffectiveVisitStatus, getVisitStatusLabel, visitBrazilDateKey } from '@/lib/visitScheduleRules'
import { loadScaleCaregiversMap } from '@/lib/scaleCaregivers'
import { pickBestVisitPhone } from '@/lib/whatsappInvite'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireActiveClinicalAccess(request)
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
      anexosRaw,
      geriatricScalesRaw,
      clinicalMedsRaw,
    ] = await Promise.all([
      prisma.$queryRaw<Array<Record<string, any>>>`
        SELECT TOP 150 e.*, s.Usuario AS Enfermeira,
          av.NomeCompleto AS EnfermeiraNomeCompleto,
          av.Coren AS EnfermeiraCoren,
          av.CategoriaProfissional AS EnfermeiraCategoria,
          COALESCE(NULLIF(LTRIM(RTRIM(avEdit.NomeCompleto)), ''), sEdit.Usuario) AS AtualizadoPorNome
        FROM AtendimentoClinicoEvolucao e
        LEFT JOIN Senha s ON s.CodUsu = e.EnfermeiraCodUsu
        LEFT JOIN AtendimentoClinicoAcessoVinculo av ON av.CodUsu = e.EnfermeiraCodUsu
        LEFT JOIN Senha sEdit ON sEdit.CodUsu = e.AtualizadoPor
        LEFT JOIN AtendimentoClinicoAcessoVinculo avEdit ON avEdit.CodUsu = e.AtualizadoPor
        WHERE e.CodCli = ${codCli} AND e.ExcluidoEm IS NULL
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
        SELECT TOP 15 p.*, COALESCE(NULLIF(LTRIM(RTRIM(av.NomeCompleto)), ''), s.Usuario) AS Enfermeira,
          av.Coren AS EnfermeiraCoren
        FROM AtendimentoClinicoPlanoCuidado p
        LEFT JOIN Senha s ON s.CodUsu = p.EnfermeiraCodUsu
        LEFT JOIN AtendimentoClinicoAcessoVinculo av ON av.CodUsu = p.EnfermeiraCodUsu
        WHERE p.CodCli = ${codCli}
        ORDER BY p.CriadoEm DESC, p.PlanoId DESC
      `,
      prisma.$queryRaw<Array<Record<string, any>>>`
        SELECT TOP 100 i.*, COALESCE(NULLIF(LTRIM(RTRIM(av.NomeCompleto)), ''), s.Usuario) AS Enfermeira
        FROM AtendimentoClinicoIntercorrencia i
        LEFT JOIN Senha s ON s.CodUsu = i.EnfermeiraCodUsu
        LEFT JOIN AtendimentoClinicoAcessoVinculo av ON av.CodUsu = i.EnfermeiraCodUsu
        WHERE i.CodCli = ${codCli} AND i.ExcluidoEm IS NULL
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
          WHERE e.VisitaId = v.VisitaId AND e.ExcluidoEm IS NULL
          ORDER BY e.DataHora DESC
        ) ev
        WHERE v.CodCli = ${codCli} AND v.ExcluidoEm IS NULL
        ORDER BY v.DataHora DESC, v.VisitaId DESC
      `,
      prisma.$queryRaw<Array<Record<string, any>>>`
        SELECT TOP 1 sv.Pedido, sv.DataInicio, sv.DataSaida, sv.Status, sv.Responsavel,
          COALESCE(NULLIF(LTRIM(RTRIM(respEscala.Cliente)), ''), respEscala.Razao, NULLIF(LTRIM(RTRIM(sv.Cliente1)), '')) AS Contratante
        FROM Servico sv
        LEFT JOIN CLIENTEs respEscala ON respEscala.CodCli = COALESCE(sv.CodCli1, ${respId || null})
        WHERE sv.CodCli = ${codCli} OR (${respId > 0 ? 1 : 0} = 1 AND (sv.CodCli = ${respId} OR sv.CodCli1 = ${respId}))
        ORDER BY
          CASE WHEN (sv.Status IS NULL OR LTRIM(RTRIM(sv.Status)) IN (N'', N'ATIVO', N'ATIVA'))
            AND (sv.DataSaida IS NULL OR sv.DataSaida >= CAST(SYSUTCDATETIME() AS date)) THEN 0 ELSE 1 END,
          CASE WHEN sv.CodCli = ${codCli} THEN 0 WHEN sv.CodCli = ${respId} THEN 1 ELSE 2 END,
          sv.DataInicio DESC, sv.Pedido DESC
      `,
      prisma.$queryRaw<Array<Record<string, any>>>`
        SELECT TOP 60 a.AnexoId, a.CodCli, a.EvolucaoId, a.IntercorrenciaId, a.EnfermeiraCodUsu,
          COALESCE(NULLIF(LTRIM(RTRIM(av.NomeCompleto)), ''), s.Usuario) AS Enfermeira,
          av.Coren AS EnfermeiraCoren,
          a.Categoria, a.Titulo, a.Observacao, a.MimeType, a.TamanhoBytes, a.ConteudoBase64, a.CriadoEm
        FROM AtendimentoClinicoAnexo a
        LEFT JOIN Senha s ON s.CodUsu = a.EnfermeiraCodUsu
        LEFT JOIN AtendimentoClinicoAcessoVinculo av ON av.CodUsu = a.EnfermeiraCodUsu
        WHERE a.CodCli = ${codCli} AND a.ExcluidoEm IS NULL
        ORDER BY a.CriadoEm DESC, a.AnexoId DESC
      `,
      prisma.$queryRaw<Array<Record<string, any>>>`
        SELECT TOP 80 g.AvaliacaoId, g.CodCli, g.EnfermeiraCodUsu, g.EvolucaoId, g.Tipo,
          g.Pontuacao, g.Classificacao, g.NivelRisco, g.RespostasJson, g.Observacao, g.DataHora,
          COALESCE(NULLIF(LTRIM(RTRIM(av.NomeCompleto)), ''), s.Usuario) AS Enfermeira,
          av.Coren AS EnfermeiraCoren
        FROM AtendimentoClinicoEscalaGeriatrica g
        LEFT JOIN Senha s ON s.CodUsu = g.EnfermeiraCodUsu
        LEFT JOIN AtendimentoClinicoAcessoVinculo av ON av.CodUsu = g.EnfermeiraCodUsu
        WHERE g.CodCli = ${codCli} AND g.ExcluidoEm IS NULL
        ORDER BY g.DataHora DESC, g.AvaliacaoId DESC
      `,
      prisma.$queryRaw<Array<Record<string, any>>>`
        SELECT TOP 100 m.*, COALESCE(NULLIF(LTRIM(RTRIM(av.NomeCompleto)), ''), s.Usuario) AS Enfermeira
        FROM AtendimentoClinicoMedicamento m
        LEFT JOIN Senha s ON s.CodUsu = m.EnfermeiraCodUsu
        LEFT JOIN AtendimentoClinicoAcessoVinculo av ON av.CodUsu = m.EnfermeiraCodUsu
        WHERE m.CodCli = ${codCli}
        ORDER BY CASE WHEN m.Status = N'SUSPENSO' THEN 1 ELSE 0 END, m.AtualizadoEm DESC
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
      const caregiversMap = await loadScaleCaregiversMap([pedido])
      const todayKey = visitBrazilDateKey(new Date())
      const endKey = sc.DataSaida ? new Date(sc.DataSaida).toISOString().slice(0, 10) : null
      const statusStr = String(sc.Status || '').trim().toUpperCase()
      const ativa = (!statusStr || ['ATIVO', 'ATIVA'].includes(statusStr)) && (!endKey || endKey >= todayKey)
      escala = {
        id: pedido,
        ativa,
        status: ativa ? 'ATIVA' : (statusStr || 'ENCERRADA'),
        contratante: sc.Contratante || null,
        responsavel: sc.Responsavel || null,
        dataInicio: sc.DataInicio ? new Date(sc.DataInicio).toISOString().slice(0, 10) : null,
        dataFim: endKey,
        cuidadores: caregiversMap.get(pedido) || [],
      }
    }

    const bestPhone = pickBestVisitPhone({
      codCli,
      cliTel: patientRow.telefone,
      cliTel2: patientRow.celular,
      respCodCli: respId || null,
      respTel: patientRow.responsavel_telefone,
      respTel2: patientRow.responsavel_celular,
    })

    const now = new Date()
    const visitas = visitsRaw.map(v => {
      const inicioMs = v.IniciadoEm ? new Date(v.IniciadoEm).getTime() : Number.NaN
      const fimMs = v.FinalizadoEm ? new Date(v.FinalizadoEm).getTime() : Number.NaN
      const duracaoMinutos = Number.isFinite(inicioMs) && Number.isFinite(fimMs) && fimMs >= inicioMs
        ? Math.max(1, Math.round((fimMs - inicioMs) / 60_000))
        : null
      return {
        ...v,
        VisitaId: Number(v.VisitaId),
        CodCli: Number(v.CodCli),
        EvolucaoId: v.EvolucaoId ? Number(v.EvolucaoId) : null,
        DuracaoMinutos: duracaoMinutos,
        StatusEfetivo: getEffectiveVisitStatus(String(v.Status), v.DataHora, now),
        StatusLabel: getVisitStatusLabel(String(v.Status), v.DataHora, now),
      }
    })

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
        whatsapp_telefone: bestPhone?.phoneWa || null,
        whatsapp_exibicao: bestPhone?.phoneDisplay || null,
      },
      escala,
      anamnese,
      evolucoes: evolutionsRaw,
      planoAtual: planRows[0] || null,
      planosVersoes: planRows,
      intercorrencias: incidentsRaw,
      visitas,
      anexos: anexosRaw,
      escalasGeriatricas: geriatricScalesRaw,
      medicamentosClinicos: clinicalMedsRaw,
    }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
  } catch (error) {
    console.error('Falha ao carregar prontuário clínico completo', error)
    return NextResponse.json({ sucesso: false, mensagem: 'Não foi possível carregar o prontuário deste paciente.' }, { status: 500 })
  }
}
