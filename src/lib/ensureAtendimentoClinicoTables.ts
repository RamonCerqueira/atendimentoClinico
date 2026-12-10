import { prisma } from '@/lib/prisma'

let ready = false
let readyPromise: Promise<void> | null = null

export async function ensureAtendimentoClinicoTables() {
  if (ready) return
  if (readyPromise) return readyPromise
  readyPromise = (async () => {
    await prisma.$executeRawUnsafe(`
      IF OBJECT_ID(N'AtendimentoClinicoVisita', N'U') IS NULL
      BEGIN
        CREATE TABLE AtendimentoClinicoVisita (
          VisitaId INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
          CodCli INT NOT NULL,
          EnfermeiraCodUsu INT NOT NULL,
          DataHora DATETIME2 NOT NULL,
          Status NVARCHAR(20) NOT NULL CONSTRAINT DF_AtClinVis_Status DEFAULT N'PENDENTE',
          CriadoEm DATETIME2 NOT NULL CONSTRAINT DF_AtClinVis_CriadoEm DEFAULT SYSUTCDATETIME(),
          IniciadoEm DATETIME2 NULL,
          FinalizadoEm DATETIME2 NULL,
          MotivoStatus NVARCHAR(300) NULL,
          TokenConfirmacao NVARCHAR(64) NULL,
          RespostaCliente NVARCHAR(30) NULL,
          RespostaClienteEm DATETIME2 NULL,
          ConviteWhatsAppEm DATETIME2 NULL,
          ExcluidoEm DATETIME2 NULL,
          ExcluidoPor INT NULL,
          MotivoExclusao NVARCHAR(300) NULL
        );
        CREATE INDEX IX_AtClinVis_DataHora ON AtendimentoClinicoVisita(DataHora, Status);
        CREATE INDEX IX_AtClinVis_CodCli ON AtendimentoClinicoVisita(CodCli, DataHora DESC);
        CREATE INDEX IX_AtClinVis_Enfermeira ON AtendimentoClinicoVisita(EnfermeiraCodUsu, DataHora, Status);
      END
      ELSE BEGIN
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'IniciadoEm' AND Object_ID=Object_ID(N'AtendimentoClinicoVisita')) ALTER TABLE AtendimentoClinicoVisita ADD IniciadoEm DATETIME2 NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'FinalizadoEm' AND Object_ID=Object_ID(N'AtendimentoClinicoVisita')) ALTER TABLE AtendimentoClinicoVisita ADD FinalizadoEm DATETIME2 NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'MotivoStatus' AND Object_ID=Object_ID(N'AtendimentoClinicoVisita')) ALTER TABLE AtendimentoClinicoVisita ADD MotivoStatus NVARCHAR(300) NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'TokenConfirmacao' AND Object_ID=Object_ID(N'AtendimentoClinicoVisita')) ALTER TABLE AtendimentoClinicoVisita ADD TokenConfirmacao NVARCHAR(64) NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'RespostaCliente' AND Object_ID=Object_ID(N'AtendimentoClinicoVisita')) ALTER TABLE AtendimentoClinicoVisita ADD RespostaCliente NVARCHAR(30) NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'RespostaClienteEm' AND Object_ID=Object_ID(N'AtendimentoClinicoVisita')) ALTER TABLE AtendimentoClinicoVisita ADD RespostaClienteEm DATETIME2 NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'ConviteWhatsAppEm' AND Object_ID=Object_ID(N'AtendimentoClinicoVisita')) ALTER TABLE AtendimentoClinicoVisita ADD ConviteWhatsAppEm DATETIME2 NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'ExcluidoEm' AND Object_ID=Object_ID(N'AtendimentoClinicoVisita')) ALTER TABLE AtendimentoClinicoVisita ADD ExcluidoEm DATETIME2 NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'ExcluidoPor' AND Object_ID=Object_ID(N'AtendimentoClinicoVisita')) ALTER TABLE AtendimentoClinicoVisita ADD ExcluidoPor INT NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'MotivoExclusao' AND Object_ID=Object_ID(N'AtendimentoClinicoVisita')) ALTER TABLE AtendimentoClinicoVisita ADD MotivoExclusao NVARCHAR(300) NULL;
      END
      IF OBJECT_ID(N'AtendimentoClinicoEvolucao', N'U') IS NULL
      BEGIN
        CREATE TABLE AtendimentoClinicoEvolucao (
          EvolucaoId INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
          CodCli INT NOT NULL, EnfermeiraCodUsu INT NOT NULL, VisitaId INT NULL,
          DataHora DATETIME2 NOT NULL CONSTRAINT DF_AtClinEvo_DataHora DEFAULT SYSUTCDATETIME(),
          PressaoArterial NVARCHAR(30) NULL, Spo2 NVARCHAR(20) NULL, FrequenciaCardiaca NVARCHAR(20) NULL,
          Temperatura NVARCHAR(20) NULL, FrequenciaRespiratoria NVARCHAR(20) NULL, Hgt NVARCHAR(20) NULL,
          Consciencia NVARCHAR(30) NULL, CondicaoGeral NVARCHAR(30) NULL, Pele NVARCHAR(500) NULL,
          Observacoes NVARCHAR(MAX) NULL, PossuiLpp NVARCHAR(10) NULL, LocalizacaoLpp NVARCHAR(300) NULL,
          GrauLpp NVARCHAR(50) NULL, Curativos NVARCHAR(300) NULL, Lesoes NVARCHAR(MAX) NULL, Satisfacao NVARCHAR(MAX) NULL,
          SatisfacaoMonitoramentoSemana TINYINT NULL, SatisfacaoMonitoramentoFimSemana TINYINT NULL,
          SatisfacaoEquipeManha TINYINT NULL, SatisfacaoEquipeTarde TINYINT NULL,
          SatisfacaoMonitoramentoComunicacao TINYINT NULL, SatisfacaoSuporteEnfermagem TINYINT NULL,
          SatisfacaoCuidadoresDia TINYINT NULL, SatisfacaoCuidadoresNoite TINYINT NULL,
          ExcluidoEm DATETIME2 NULL, ExcluidoPor INT NULL, MotivoExclusao NVARCHAR(300) NULL
        );
        CREATE INDEX IX_AtClinEvo_CodCli_DataHora ON AtendimentoClinicoEvolucao(CodCli, DataHora DESC);
      END
      ELSE BEGIN
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'SatisfacaoMonitoramentoSemana' AND Object_ID=Object_ID(N'AtendimentoClinicoEvolucao')) ALTER TABLE AtendimentoClinicoEvolucao ADD SatisfacaoMonitoramentoSemana TINYINT NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'SatisfacaoMonitoramentoFimSemana' AND Object_ID=Object_ID(N'AtendimentoClinicoEvolucao')) ALTER TABLE AtendimentoClinicoEvolucao ADD SatisfacaoMonitoramentoFimSemana TINYINT NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'SatisfacaoEquipeManha' AND Object_ID=Object_ID(N'AtendimentoClinicoEvolucao')) ALTER TABLE AtendimentoClinicoEvolucao ADD SatisfacaoEquipeManha TINYINT NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'SatisfacaoEquipeTarde' AND Object_ID=Object_ID(N'AtendimentoClinicoEvolucao')) ALTER TABLE AtendimentoClinicoEvolucao ADD SatisfacaoEquipeTarde TINYINT NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'SatisfacaoMonitoramentoComunicacao' AND Object_ID=Object_ID(N'AtendimentoClinicoEvolucao')) ALTER TABLE AtendimentoClinicoEvolucao ADD SatisfacaoMonitoramentoComunicacao TINYINT NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'SatisfacaoSuporteEnfermagem' AND Object_ID=Object_ID(N'AtendimentoClinicoEvolucao')) ALTER TABLE AtendimentoClinicoEvolucao ADD SatisfacaoSuporteEnfermagem TINYINT NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'SatisfacaoCuidadoresDia' AND Object_ID=Object_ID(N'AtendimentoClinicoEvolucao')) ALTER TABLE AtendimentoClinicoEvolucao ADD SatisfacaoCuidadoresDia TINYINT NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'SatisfacaoCuidadoresNoite' AND Object_ID=Object_ID(N'AtendimentoClinicoEvolucao')) ALTER TABLE AtendimentoClinicoEvolucao ADD SatisfacaoCuidadoresNoite TINYINT NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'ExcluidoEm' AND Object_ID=Object_ID(N'AtendimentoClinicoEvolucao')) ALTER TABLE AtendimentoClinicoEvolucao ADD ExcluidoEm DATETIME2 NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'ExcluidoPor' AND Object_ID=Object_ID(N'AtendimentoClinicoEvolucao')) ALTER TABLE AtendimentoClinicoEvolucao ADD ExcluidoPor INT NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'MotivoExclusao' AND Object_ID=Object_ID(N'AtendimentoClinicoEvolucao')) ALTER TABLE AtendimentoClinicoEvolucao ADD MotivoExclusao NVARCHAR(300) NULL;
      END
      IF OBJECT_ID(N'AtendimentoClinicoPlanoCuidado', N'U') IS NULL
      BEGIN
        CREATE TABLE AtendimentoClinicoPlanoCuidado (
          PlanoId INT IDENTITY(1,1) NOT NULL PRIMARY KEY, CodCli INT NOT NULL, EnfermeiraCodUsu INT NOT NULL,
          Objetivos NVARCHAR(MAX) NULL, Cuidados NVARCHAR(MAX) NULL, Riscos NVARCHAR(MAX) NULL, Contatos NVARCHAR(MAX) NULL,
          RotinaChecklist NVARCHAR(MAX) NULL,
          RevisarEm DATE NULL, CriadoEm DATETIME2 NOT NULL CONSTRAINT DF_AtClinPlano_CriadoEm DEFAULT SYSUTCDATETIME()
        );
        CREATE INDEX IX_AtClinPlano_CodCli_CriadoEm ON AtendimentoClinicoPlanoCuidado(CodCli, CriadoEm DESC);
      END
      ELSE BEGIN
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'RotinaChecklist' AND Object_ID=Object_ID(N'AtendimentoClinicoPlanoCuidado')) ALTER TABLE AtendimentoClinicoPlanoCuidado ADD RotinaChecklist NVARCHAR(MAX) NULL;
      END
      IF OBJECT_ID(N'AtendimentoClinicoAuditoria', N'U') IS NULL
      BEGIN
        CREATE TABLE AtendimentoClinicoAuditoria (
          AuditoriaId BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY, CodUsu INT NOT NULL, Acao NVARCHAR(60) NOT NULL,
          Entidade NVARCHAR(60) NOT NULL, EntidadeId NVARCHAR(80) NULL, CodCli INT NULL, Detalhes NVARCHAR(500) NULL,
          CriadoEm DATETIME2 NOT NULL CONSTRAINT DF_AtClinAud_CriadoEm DEFAULT SYSUTCDATETIME()
        );
        CREATE INDEX IX_AtClinAud_Paciente_CriadoEm ON AtendimentoClinicoAuditoria(CodCli, CriadoEm DESC);
        CREATE INDEX IX_AtClinAud_Usuario_CriadoEm ON AtendimentoClinicoAuditoria(CodUsu, CriadoEm DESC);
      END
      IF OBJECT_ID(N'AtendimentoClinicoRascunho', N'U') IS NULL
      BEGIN
        CREATE TABLE AtendimentoClinicoRascunho (
          RascunhoId INT IDENTITY(1,1) NOT NULL PRIMARY KEY, CodCli INT NOT NULL, EnfermeiraCodUsu INT NOT NULL,
          VisitaId INT NULL, Dados NVARCHAR(MAX) NOT NULL, AtualizadoEm DATETIME2 NOT NULL CONSTRAINT DF_AtClinRascunho_AtualizadoEm DEFAULT SYSUTCDATETIME()
        );
        CREATE INDEX IX_AtClinRascunho_Profissional ON AtendimentoClinicoRascunho(EnfermeiraCodUsu, AtualizadoEm DESC);
      END
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE Name=N'UX_AtClinRascunho_Visita' AND Object_ID=Object_ID(N'AtendimentoClinicoRascunho'))
        CREATE UNIQUE INDEX UX_AtClinRascunho_Visita ON AtendimentoClinicoRascunho(VisitaId, EnfermeiraCodUsu) WHERE VisitaId IS NOT NULL;
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE Name=N'UX_AtClinRascunho_Paciente' AND Object_ID=Object_ID(N'AtendimentoClinicoRascunho'))
        CREATE UNIQUE INDEX UX_AtClinRascunho_Paciente ON AtendimentoClinicoRascunho(CodCli, EnfermeiraCodUsu) WHERE VisitaId IS NULL;
      IF OBJECT_ID(N'AtendimentoClinicoIntercorrencia', N'U') IS NULL
      BEGIN
        CREATE TABLE AtendimentoClinicoIntercorrencia (
          IntercorrenciaId INT IDENTITY(1,1) NOT NULL PRIMARY KEY, CodCli INT NOT NULL, VisitaId INT NULL,
          EnfermeiraCodUsu INT NOT NULL, Categoria NVARCHAR(80) NOT NULL, Gravidade NVARCHAR(20) NOT NULL,
          Relato NVARCHAR(MAX) NOT NULL, Conduta NVARCHAR(MAX) NULL, Encaminhamento NVARCHAR(300) NULL,
          Comunicados NVARCHAR(300) NULL, Desfecho NVARCHAR(MAX) NULL,
          Status NVARCHAR(30) NOT NULL CONSTRAINT DF_AtClinInter_Status DEFAULT N'ABERTA',
          DataHora DATETIME2 NOT NULL CONSTRAINT DF_AtClinInter_DataHora DEFAULT SYSUTCDATETIME(),
          ResolvidaEm DATETIME2 NULL, ResolvidaPor INT NULL,
          ExcluidoEm DATETIME2 NULL, ExcluidoPor INT NULL, MotivoExclusao NVARCHAR(300) NULL
        );
        CREATE INDEX IX_AtClinInter_Paciente_DataHora ON AtendimentoClinicoIntercorrencia(CodCli, DataHora DESC);
        CREATE INDEX IX_AtClinInter_Status_DataHora ON AtendimentoClinicoIntercorrencia(Status, DataHora DESC);
      END
      ELSE BEGIN
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'ExcluidoEm' AND Object_ID=Object_ID(N'AtendimentoClinicoIntercorrencia')) ALTER TABLE AtendimentoClinicoIntercorrencia ADD ExcluidoEm DATETIME2 NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'ExcluidoPor' AND Object_ID=Object_ID(N'AtendimentoClinicoIntercorrencia')) ALTER TABLE AtendimentoClinicoIntercorrencia ADD ExcluidoPor INT NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'MotivoExclusao' AND Object_ID=Object_ID(N'AtendimentoClinicoIntercorrencia')) ALTER TABLE AtendimentoClinicoIntercorrencia ADD MotivoExclusao NVARCHAR(300) NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'Comunicados' AND Object_ID=Object_ID(N'AtendimentoClinicoIntercorrencia')) ALTER TABLE AtendimentoClinicoIntercorrencia ADD Comunicados NVARCHAR(300) NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'Desfecho' AND Object_ID=Object_ID(N'AtendimentoClinicoIntercorrencia')) ALTER TABLE AtendimentoClinicoIntercorrencia ADD Desfecho NVARCHAR(MAX) NULL;
      END
      IF OBJECT_ID(N'AtendimentoClinicoAcessoVinculo', N'U') IS NULL
      BEGIN
        CREATE TABLE AtendimentoClinicoAcessoVinculo (
          CodUsu INT NOT NULL PRIMARY KEY,
          CodCli INT NOT NULL CONSTRAINT DF_AtClinAcessoVinc_CodCli DEFAULT 0,
          NomeCompleto NVARCHAR(120) NULL,
          Coren NVARCHAR(40) NULL,
          CategoriaProfissional NVARCHAR(60) NULL,
          AtualizadoEm DATETIME2 NOT NULL CONSTRAINT DF_AtClinAcessoVinc_At DEFAULT SYSUTCDATETIME()
        );
        CREATE INDEX IX_AtClinAcessoVinc_CodCli ON AtendimentoClinicoAcessoVinculo(CodCli);
      END
      ELSE BEGIN
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'NomeCompleto' AND Object_ID=Object_ID(N'AtendimentoClinicoAcessoVinculo')) ALTER TABLE AtendimentoClinicoAcessoVinculo ADD NomeCompleto NVARCHAR(120) NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'Coren' AND Object_ID=Object_ID(N'AtendimentoClinicoAcessoVinculo')) ALTER TABLE AtendimentoClinicoAcessoVinculo ADD Coren NVARCHAR(40) NULL;
        IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'CategoriaProfissional' AND Object_ID=Object_ID(N'AtendimentoClinicoAcessoVinculo')) ALTER TABLE AtendimentoClinicoAcessoVinculo ADD CategoriaProfissional NVARCHAR(60) NULL;
      END
      IF OBJECT_ID(N'AtendimentoClinicoAnexo', N'U') IS NULL
      BEGIN
        CREATE TABLE AtendimentoClinicoAnexo (
          AnexoId INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
          CodCli INT NOT NULL,
          EvolucaoId INT NULL,
          IntercorrenciaId INT NULL,
          EnfermeiraCodUsu INT NOT NULL,
          Categoria NVARCHAR(40) NOT NULL,
          Titulo NVARCHAR(160) NULL,
          Observacao NVARCHAR(500) NULL,
          MimeType NVARCHAR(80) NOT NULL,
          TamanhoBytes INT NOT NULL,
          ConteudoBase64 NVARCHAR(MAX) NOT NULL,
          CriadoEm DATETIME2 NOT NULL CONSTRAINT DF_AtClinAnexo_CriadoEm DEFAULT SYSUTCDATETIME(),
          ExcluidoEm DATETIME2 NULL,
          ExcluidoPor INT NULL,
          MotivoExclusao NVARCHAR(300) NULL
        );
        CREATE INDEX IX_AtClinAnexo_CodCli_CriadoEm ON AtendimentoClinicoAnexo(CodCli, CriadoEm DESC);
      END
      IF OBJECT_ID(N'AtendimentoClinicoEscalaGeriatrica', N'U') IS NULL
      BEGIN
        CREATE TABLE AtendimentoClinicoEscalaGeriatrica (
          AvaliacaoId INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
          CodCli INT NOT NULL,
          EnfermeiraCodUsu INT NOT NULL,
          EvolucaoId INT NULL,
          Tipo NVARCHAR(30) NOT NULL,
          Pontuacao INT NOT NULL,
          Classificacao NVARCHAR(80) NOT NULL,
          NivelRisco NVARCHAR(20) NOT NULL,
          RespostasJson NVARCHAR(MAX) NOT NULL,
          Observacao NVARCHAR(500) NULL,
          DataHora DATETIME2 NOT NULL CONSTRAINT DF_AtClinEscGer_DataHora DEFAULT SYSUTCDATETIME(),
          ExcluidoEm DATETIME2 NULL,
          ExcluidoPor INT NULL
        );
        CREATE INDEX IX_AtClinEscGer_CodCli_DataHora ON AtendimentoClinicoEscalaGeriatrica(CodCli, DataHora DESC);
      END
      IF OBJECT_ID(N'AtendimentoClinicoMedicamento', N'U') IS NULL
      BEGIN
        CREATE TABLE AtendimentoClinicoMedicamento (
          MedicamentoClinicoId INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
          CodCli INT NOT NULL,
          EnfermeiraCodUsu INT NOT NULL,
          Nome NVARCHAR(160) NOT NULL,
          Dose NVARCHAR(80) NULL,
          Via NVARCHAR(40) NULL,
          Horarios NVARCHAR(160) NULL,
          Motivo NVARCHAR(240) NULL,
          Status NVARCHAR(20) NOT NULL CONSTRAINT DF_AtClinMed_Status DEFAULT N'ATIVO',
          Observacao NVARCHAR(400) NULL,
          CriadoEm DATETIME2 NOT NULL CONSTRAINT DF_AtClinMed_CriadoEm DEFAULT SYSUTCDATETIME(),
          AtualizadoEm DATETIME2 NOT NULL CONSTRAINT DF_AtClinMed_At DEFAULT SYSUTCDATETIME()
        );
        CREATE INDEX IX_AtClinMed_CodCli_Status ON AtendimentoClinicoMedicamento(CodCli, Status, AtualizadoEm DESC);
      END
      IF OBJECT_ID(N'AtendimentoClinicoConfiguracao', N'U') IS NULL
      BEGIN
        CREATE TABLE AtendimentoClinicoConfiguracao (
          Chave NVARCHAR(80) NOT NULL PRIMARY KEY,
          Valor NVARCHAR(MAX) NOT NULL,
          AtualizadoEm DATETIME2 NOT NULL CONSTRAINT DF_AtClinCfg_AtualizadoEm DEFAULT SYSUTCDATETIME(),
          AtualizadoPor INT NULL
        );
      END
    `)
    await prisma.$executeRawUnsafe(`
      IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'Equipe' AND Object_ID=Object_ID(N'Senha')) ALTER TABLE Senha ADD Equipe VARCHAR(100) NULL;
      IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'AtendimentoClinico' AND Object_ID=Object_ID(N'Senha')) ALTER TABLE Senha ADD AtendimentoClinico BIT NOT NULL CONSTRAINT DF_Senha_AtendimentoClinico DEFAULT 0;
      IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'AtendimentoClinicoExcluir' AND Object_ID=Object_ID(N'Senha')) ALTER TABLE Senha ADD AtendimentoClinicoExcluir BIT NOT NULL CONSTRAINT DF_Senha_AtendimentoClinicoExcluir DEFAULT 0;
      IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE Name=N'Supervisor' AND Object_ID=Object_ID(N'Senha')) ALTER TABLE Senha ADD Supervisor VARCHAR(1) NULL;
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE Name=N'UX_AtClinVis_TokenConfirmacao' AND Object_ID=Object_ID(N'AtendimentoClinicoVisita'))
        CREATE UNIQUE INDEX UX_AtClinVis_TokenConfirmacao ON AtendimentoClinicoVisita(TokenConfirmacao) WHERE TokenConfirmacao IS NOT NULL;
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE Name=N'IX_AtClinEvo_VisitaId' AND Object_ID=Object_ID(N'AtendimentoClinicoEvolucao'))
        CREATE INDEX IX_AtClinEvo_VisitaId ON AtendimentoClinicoEvolucao(VisitaId) WHERE VisitaId IS NOT NULL;
      IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE Name=N'IX_AtClinAud_CriadoEm' AND Object_ID=Object_ID(N'AtendimentoClinicoAuditoria'))
        CREATE INDEX IX_AtClinAud_CriadoEm ON AtendimentoClinicoAuditoria(CriadoEm DESC);
    `)
    ready = true
  })()
  try { await readyPromise } finally { readyPromise = null }
}
