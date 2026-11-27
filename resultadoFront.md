# Auditoria de Frontend & Plano de Transformação UI/UX — Cuida & Amor Clínico

> **URL de produção:** https://clinico.cuidaeamor.com.br/  
> **Stack:** Next.js 14.2.35 (App Router) · React 18 · TypeScript · Tailwind CSS + CSS modular (`styles.css`, `patient-details.css`, `reports.css`, `premium.css`) · Lucide Icons  
> **Regra inegociável:** Zero alteração em APIs, banco de dados, autenticação ou regras de negócio.

---

## 1. Inventário de Telas e Componentes

| Área / Fluxo | Arquivos | Papel Operacional |
|---|---|---|
| **Shell Global & Login** | `src/app/layout.tsx`, `src/app/page.tsx` | Autenticação, Sidebar (desktop) / Bottom Bar (mobile), Topbar, Notificações, Modais de Agendamento e Resumo |
| **Agenda Clínica (Dashboard)** | `src/app/page.tsx`, `src/app/visit-calendar.tsx` | Visão diária e mensal, próxima visita, indicadores do dia, ações de visita (confirmar, iniciar, remarcar, cancelar) |
| **Pacientes & Prontuário** | `src/app/patient-workspace.tsx`, `src/app/care-plan-workspace.tsx` | Busca de pacientes, ficha colapsável, gráfico de tendência de sinais vitais, plano de cuidado versionado |
| **Evolução Clínica** | `src/app/clinical-evolution-form.tsx` | Formulário em 5 etapas (Sinais vitais, Avaliação geral, Pele/curativos, Plano de cuidado, Satisfação) + auto-save de rascunho + consulta rápida da última evolução |
| **Pendências** | `src/app/pending-workspace.tsx` | Central de alertas operacionais e pendências clínicas |
| **Intercorrências** | `src/app/intercurrence-workspace.tsx` | Registro e acompanhamento de intercorrências clínicas |
| **Relatórios & Auditoria** | `src/app/reports-workspace.tsx`, `src/app/audit-workspace.tsx` | Indicadores de aderência, satisfação do contratante, exportação CSV e trilha de auditoria |

---

## 2. Problemas Identificados (Visão de Usuário + Senior UI/UX)

### 2.1 Tipografia & Legibilidade
- **Fontes não carregadas:** `premium.css` declara `Inter` e `styles.css`/`reports.css` declaram `Manrope` e `DM Sans`, mas `layout.tsx` não carrega nenhuma fonte via `next/font/google`. O navegador cai no fallback genérico (`Segoe UI`/`Roboto`), derrubando imediatamente a percepção de produto premium.
- **Números sem alinhamento tabular:** horários da agenda, sinais vitais (PA, SpO₂, FC, Temp, HGT) e métricas dos relatórios não usam `font-variant-numeric: tabular-nums`, causando desalinhamento visual em listas e tabelas.

### 2.2 Direção de Arte & Paleta
- **Conflito de temperatura de cor:** a cor de identidade da marca (`#a65376`, rosé/ameixa madura) é acolhedora e distinta, mas o fundo `--paper: #f3f7f8` é frio/azulado, criando um contraste visual genérico.
- **Sombras e bordas:** bordas um pouco pesadas e sombras simples dão aparência de template padrão em vez de acabamento tátil estilo Apple/Linear.

### 2.3 Hierarquia Operacional & Densidade
- **Login:** boa estrutura split-screen, mas pode ganhar acabamento editorial mais refinado (tipografia de display, superfície do card com borda sutil e foco limpo).
- **Agenda (Dashboard):** os 4 cards de estatísticas competem visualmente com o card de **Próxima visita** e com a lista de visitas do dia. A próxima visita deve ter destaque imediato como protagonista operacional.
- **Evolução Clínica:** o fluxo em 5 etapas já é excelente estruturalmente, mas os cards de sinais vitais e o stepper podem ter maior clareza visual, hierarquia tipográfica e feedback tátil.

### 2.4 Responsividade & Acessibilidade
- **Mobile (`<= 760px`):** a barra inferior e o cabeçalho compacto funcionam bem, e agora o logout está acessível na topbar. Podemos refinar áreas de toque (`>= 44px`), evitar qualquer overflow horizontal e melhorar o contraste de textos secundários (WCAG 2.1 AA).

---

## 3. Plano de Transformação em Fases

1. **Fase 2 — Design System Centralizado:**
   - Carregar **Plus Jakarta Sans** (`--font-display`) e **Inter** (`--font-sans`) via `next/font/google` em `layout.tsx`.
   - Harmonizar paleta em `premium.css`: off-white quente (`#f7f5f6`), superfícies brancas puras (`#ffffff`), grafite clínico (`#18242e`), teal de saúde (`#1f7a68`) e rosé maduro da marca (`#9e486c`), com tema escuro profundo (`#111820`) e equilibrado.
   - Padronizar `tabular-nums` em horários, KPIs, sinais vitais e tabelas; sombras em duas camadas; transições suaves e micro-interações.
2. **Fase 3 — Estrutura Global (Sidebar, Topbar, Login):**
   - Refinar o acabamento da sidebar, topbar translúcida (`backdrop-filter`), breadcrumbs, botões e tela de login editorial.
3. **Fase 4 — Telas Principais (Agenda, Prontuário, Evolução):**
   - Destacar o card de Próxima Visita, refinar os cards de Sinais Vitais, polir tabelas/estados vazios e garantir consistência total entre todas as telas.
4. **Fase 5 & 6 — Validação em Produção:**
   - Build limpo (`npm run build`), deploy na VPS, verificação de HTTP 200 e documentação final em `resultadoGeral.md`.
