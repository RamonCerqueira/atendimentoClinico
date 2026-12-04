export type GeriatricScaleType = 'BRADEN' | 'MORSE' | 'KATZ' | 'DOR_EVA'
export type RiskLevel = 'baixo' | 'moderado' | 'alto' | 'critico'

export type ScaleQuestion = {
  id: string
  label: string
  options: Array<{ label: string; score: number }>
}

export type ScaleDefinition = {
  type: GeriatricScaleType
  title: string
  subtitle: string
  minScore: number
  maxScore: number
  questions: ScaleQuestion[]
  classify: (score: number) => { label: string; risk: RiskLevel; guidance: string }
}

export const GERIATRIC_SCALES: Record<GeriatricScaleType, ScaleDefinition> = {
  BRADEN: {
    type: 'BRADEN',
    title: 'Escala de Braden',
    subtitle: 'Risco de Lesão por Pressão (LPP)',
    minScore: 6,
    maxScore: 23,
    questions: [
      {
        id: 'percepcao',
        label: 'Percepção sensorial',
        options: [
          { label: '1 · Totalmente limitada', score: 1 },
          { label: '2 · Muito limitada', score: 2 },
          { label: '3 · Levemente limitada', score: 3 },
          { label: '4 · Nenhuma limitação', score: 4 },
        ],
      },
      {
        id: 'umidade',
        label: 'Umidade',
        options: [
          { label: '1 · Completamente molhada', score: 1 },
          { label: '2 · Muito molhada', score: 2 },
          { label: '3 · Ocasionalmente molhada', score: 3 },
          { label: '4 · Raramente molhada', score: 4 },
        ],
      },
      {
        id: 'atividade',
        label: 'Atividade',
        options: [
          { label: '1 · Acamado', score: 1 },
          { label: '2 · Confinado à cadeira', score: 2 },
          { label: '3 · Anda ocasionalmente', score: 3 },
          { label: '4 · Anda frequentemente', score: 4 },
        ],
      },
      {
        id: 'mobilidade',
        label: 'Mobilidade',
        options: [
          { label: '1 · Totalmente imóvel', score: 1 },
          { label: '2 · Bastante limitada', score: 2 },
          { label: '3 · Levemente limitada', score: 3 },
          { label: '4 · Não apresenta limitações', score: 4 },
        ],
      },
      {
        id: 'nutricao',
        label: 'Nutrição',
        options: [
          { label: '1 · Muito pobre', score: 1 },
          { label: '2 · Provavelmente inadequada', score: 2 },
          { label: '3 · Adequada', score: 3 },
          { label: '4 · Excelente', score: 4 },
        ],
      },
      {
        id: 'friccao',
        label: 'Fricção e cisalhamento',
        options: [
          { label: '1 · Problema', score: 1 },
          { label: '2 · Problema em potencial', score: 2 },
          { label: '3 · Nenhum problema', score: 3 },
        ],
      },
    ],
    classify(score) {
      if (score <= 9) return { label: 'Risco muito alto de LPP', risk: 'critico', guidance: 'Mudança de decúbito 2/2h, colchão pneumático, proteção de proeminências e inspeção diária rigorosa.' }
      if (score <= 12) return { label: 'Risco alto de LPP', risk: 'alto', guidance: 'Intensificar mudança de decúbito, hidratação da pele e controle de umidade.' }
      if (score <= 14) return { label: 'Risco moderado de LPP', risk: 'moderado', guidance: 'Manter rotina preventiva de reposicionamento e monitoramento da pele.' }
      if (score <= 18) return { label: 'Risco leve de LPP', risk: 'baixo', guidance: 'Orientar cuidadores sobre hidratação, nutrição e mobilização regular.' }
      return { label: 'Sem risco elevado', risk: 'baixo', guidance: 'Manter cuidados habituais e reavaliar em mudanças do quadro clínico.' }
    },
  },
  MORSE: {
    type: 'MORSE',
    title: 'Escala de Morse',
    subtitle: 'Risco de Quedas',
    minScore: 0,
    maxScore: 125,
    questions: [
      {
        id: 'historico',
        label: 'Histórico de quedas (últimos 3 meses)',
        options: [
          { label: 'Não (0)', score: 0 },
          { label: 'Sim (25)', score: 25 },
        ],
      },
      {
        id: 'diagnostico',
        label: 'Diagnóstico secundário (≥ 2 patologias)',
        options: [
          { label: 'Não (0)', score: 0 },
          { label: 'Sim (15)', score: 15 },
        ],
      },
      {
        id: 'auxilio',
        label: 'Auxílio na deambulação',
        options: [
          { label: 'Nenhum / acamado / cadeira (0)', score: 0 },
          { label: 'Muletas / bengala / andador (15)', score: 15 },
          { label: 'Apoia-se em móveis/paredes (30)', score: 30 },
        ],
      },
      {
        id: 'terapia',
        label: 'Terapia endovenosa / dispositivo contínuo',
        options: [
          { label: 'Não (0)', score: 0 },
          { label: 'Sim (20)', score: 20 },
        ],
      },
      {
        id: 'marcha',
        label: 'Marcha',
        options: [
          { label: 'Normal / sem deambulação (0)', score: 0 },
          { label: 'Fraca (10)', score: 10 },
          { label: 'Comprometida / cambaleante (20)', score: 20 },
        ],
      },
      {
        id: 'mental',
        label: 'Estado mental (noção de limitações)',
        options: [
          { label: 'Orientado / reconhece limitações (0)', score: 0 },
          { label: 'Superestima ou esquece limitações (15)', score: 15 },
        ],
      },
    ],
    classify(score) {
      if (score >= 45) return { label: 'Risco alto de quedas', risk: 'critico', guidance: 'Supervisão contínua na deambulação, barras de apoio, calçado antiderrapante e iluminação noturna.' }
      if (score >= 25) return { label: 'Risco moderado de quedas', risk: 'moderado', guidance: 'Aplicar medidas preventivas ambientais e revisar medicamentos sedativos/anti-hipertensivos.' }
      return { label: 'Risco baixo de quedas', risk: 'baixo', guidance: 'Manter ambiente seguro e livre de tapetes/obstáculos.' }
    },
  },
  KATZ: {
    type: 'KATZ',
    title: 'Índice de Katz',
    subtitle: 'Independência nas Atividades de Vida Diária (AVDs)',
    minScore: 0,
    maxScore: 6,
    questions: [
      { id: 'banho', label: 'Banho', options: [{ label: 'Independente (1)', score: 1 }, { label: 'Dependente (0)', score: 0 }] },
      { id: 'vestir', label: 'Vestir-se', options: [{ label: 'Independente (1)', score: 1 }, { label: 'Dependente (0)', score: 0 }] },
      { id: 'higiene', label: 'Higiene pessoal / uso do vaso', options: [{ label: 'Independente (1)', score: 1 }, { label: 'Dependente (0)', score: 0 }] },
      { id: 'transferencia', label: 'Transferência (cama/cadeira)', options: [{ label: 'Independente (1)', score: 1 }, { label: 'Dependente (0)', score: 0 }] },
      { id: 'continencia', label: 'Continência', options: [{ label: 'Independente (1)', score: 1 }, { label: 'Dependente (0)', score: 0 }] },
      { id: 'alimentacao', label: 'Alimentação', options: [{ label: 'Independente (1)', score: 1 }, { label: 'Dependente (0)', score: 0 }] },
    ],
    classify(score) {
      if (score <= 2) return { label: 'Dependência importante (AVDs)', risk: 'alto', guidance: 'Necessita auxílio integral dos cuidadores nas atividades básicas e prevenção de complicações.' }
      if (score <= 4) return { label: 'Dependência moderada', risk: 'moderado', guidance: 'Estimular autonomia preservada com suporte seguro nas atividades dependentes.' }
      return { label: 'Independente / dependência leve', risk: 'baixo', guidance: 'Incentivar manutenção funcional e atividade física supervisionada.' }
    },
  },
  DOR_EVA: {
    type: 'DOR_EVA',
    title: 'Escala de Dor (EVA)',
    subtitle: 'Intensidade álgica percebida / observada (0 a 10)',
    minScore: 0,
    maxScore: 10,
    questions: [
      {
        id: 'intensidade',
        label: 'Intensidade da dor',
        options: [
          { label: '0 · Sem dor', score: 0 },
          { label: '1 · Muito leve', score: 1 },
          { label: '2 · Leve', score: 2 },
          { label: '3 · Leve/incômoda', score: 3 },
          { label: '4 · Moderada', score: 4 },
          { label: '5 · Moderada persistente', score: 5 },
          { label: '6 · Moderada forte', score: 6 },
          { label: '7 · Intensa', score: 7 },
          { label: '8 · Muito intensa', score: 8 },
          { label: '9 · Quase insuportável', score: 9 },
          { label: '10 · Pior dor possível', score: 10 },
        ],
      },
    ],
    classify(score) {
      if (score >= 7) return { label: 'Dor intensa', risk: 'critico', guidance: 'Avaliar analgesia prescrita, comunicar médico assistente e reavaliar em curto intervalo.' }
      if (score >= 4) return { label: 'Dor moderada', risk: 'moderado', guidance: 'Aplicar medidas de conforto, verificar horário de analgésicos e monitorar evolução.' }
      if (score >= 1) return { label: 'Dor leve', risk: 'baixo', guidance: 'Acompanhar evolução e medidas não farmacológicas de conforto.' }
      return { label: 'Ausência de dor', risk: 'baixo', guidance: 'Paciente confortável sem queixa álgica no momento.' }
    },
  },
}

export function evaluateGeriatricScale(type: GeriatricScaleType, answers: Record<string, number>) {
  const def = GERIATRIC_SCALES[type]
  let total = 0
  for (const q of def.questions) {
    const raw = Number(answers[q.id])
    const allowed = q.options.some(opt => opt.score === raw)
    if (!allowed) return null
    total += raw
  }
  const result = def.classify(total)
  return {
    pontuacao: total,
    classificacao: result.label,
    nivelRisco: result.risk,
    orientacao: result.guidance,
  }
}
