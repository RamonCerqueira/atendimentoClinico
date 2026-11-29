# Plano geral de evolução do frontend — Cuida e Amor

Data: 27/11/2026. Aplicação em produção. Este documento complementa o plano funcional existente; não declara o upgrade concluído.

## Objetivo e limites

Remodelar o produto para visitas domiciliares em smartphones Android/iOS, tablets e desktop. Jornada principal: meu dia → deslocamento → atendimento → evolução → próxima visita. Identidade acolhedora com ameixa, superfícies quentes, texto grafite, hierarquia clara e linha do tempo do cuidado. Preservar regras clínicas, permissões, autenticação, contratos das APIs e integridade dos registros.

Entrega incremental por área. Cada incremento precisa ser reversível e validado antes de publicação. Não executar migrações, alterar dados de produção ou publicar automaticamente. Mudanças novas ficam sob configuração quando modificam a experiência principal. Comparar fluxos com configuração desligada e ligada.

## Diagnóstico confirmado e pendências

- Next.js App Router/React/TypeScript; página principal concentra muitos estados e operações. Extrair por domínio gradualmente, mantendo assinaturas dos handlers.
- Fontes Inter e Plus Jakarta Sans já são carregadas; auditorias anteriores devem ser conferidas antes de reaplicar recomendações.
- Agenda tem ações de confirmar, iniciar, registrar, remarcar e cancelar. Há links externos Google Maps/Waze e rota do dia. Mantê-los durante a transição.
- Nenhum arquivo de configuração ou dependência Capacitor encontrado neste checkout. Localizar o shell e identificar versão, origem do WebView, deep links, cookies, permissões, AndroidManifest e Info.plist antes de modificar integração nativa.
- Rascunho no servidor não equivale a suporte offline. O service worker atual mantém página de contingência e assets limitados, ignora APIs e não implementa fila de sincronização clínica. Projetar armazenamento antes de oferecer persistência local de registros clínicos.

## Etapas e critérios de aceite

| Etapa | Escopo e entrega | Critério de saída |
| --- | --- | --- |
| 0 — Base de segurança | Inventariar rotas, permissões, fluxos, shell Capacitor e comandos de validação; registrar baseline visual | Matriz abaixo executada com resultados e limitações explícitas |
| 1 — Percurso opcional | Componente isolado de paradas do dia, ordem cronológica, endereços incompletos, navegação individual e mapa Google sob demanda | Flag desligada mantém agenda atual; estados de erro/vazio/carga; nenhuma mutação ou reordenação de agendamentos |
| 2 — Meu dia e identidade | Tokens e componentes compartilhados; próxima ação e lista diária em destaque; calendário acessível; adaptação específica para tablets | Smartphone sem cortes, toque confortável, temas claro/escuro e teclado; comparação visual antes/depois |
| 3 — Integração móvel de mapas | Confirmar shell; mapa nativo ou web conforme compatibilidade; localização contextual; origem atual; coordenadas conferidas; serviço de rotas para estimativas próprias | Permissão negada/GPS indisponível não impedem agenda; retorno do Maps preserva contexto; chaves restritas; teste físico em ambas plataformas |
| 4 — Prontuário e atendimento | Contexto persistente, histórico sob demanda, evolução com revisão; diferenciar salvar plano e salvar evolução | Rascunhos e vínculo paciente/visita corretos; nenhum preenchimento perdido durante consulta e navegação |
| 5 — Conectividade | Estratégia de armazenamento protegido, expiração, logout, isolamento por usuário, sincronização idempotente e conflitos | Reinício, perda de rede, troca de usuário e reenvio sem duplicação; exibir diferença entre salvo no dispositivo e no servidor |
| 6 — Demais áreas | Pendências acionáveis, intercorrências, relatórios, login; rotas reais com compatibilidade para links existentes | Mesmas permissões e resultados; filtros preservados; voltar/avançar e links diretos testados |
| 7 — Liberação | Homologação, piloto, acompanhamento de erros e ampliação gradual | Aprovação sobre versão concreta, rollback ensaiado e evidências da matriz |

## Implementação atual do frontend

Status: remodelação implementada localmente, em validação automatizada e visual. Não publicado. A experiência móvel nativa depende da localização e homologação do shell Capacitor.

Validação: testes de renderização do percurso e de interpretação de URLs aprovados. TypeScript aprovado após instalação das dependências. A suíte Playwright cobre os fluxos com APIs simuladas e tamanhos de desktop, smartphone e tablet. Os resultados finais e limitações estão registrados em `ENTREGA_FRONTEND_MOBILE.md`.

- Sistema visual unificado em `workspace.css`, substituindo o antigo `premium.css`. Fontes empacotadas localmente.
- Agenda com modos Meu dia, Calendário e Percurso; filtros de bairro e de profissional para administração.
- Sidebar extraída; navegação por URL com suporte aos links antigos de paciente, histórico do navegador, data e filtros.
- Prontuário com ficha, atendimento e histórico; formulário mantido montado ao consultar outras áreas.
- Revisão antes de confirmar agendamento e evolução; diálogo de cancelamento com foco contido e retorno ao acionador.
- Pendências com busca e tipos; relatórios, intercorrências e login incorporados ao sistema visual.
- `src/app/day-journey.tsx` e CSS próprio; mapa na aba Percurso.
- Usa as visitas do dia já filtradas e autorizadas pela aplicação. Exclui realizadas/canceladas do novo percurso; ordena uma cópia por horário sem alterar a agenda.
- Lista todas as paradas; destinos sem endereço/cidade são sinalizados e excluídos do mapa. Não garante que um endereço seja geograficamente correto.
- Google Maps Embed API carregada somente ao clicar. Um destino usa marcador; dois ou mais desenham percurso entre as casas. Não inclui localização atual na visualização inicial; navegação individual delega a origem ao Google Maps.
- Limite de 20 pontos intermediários: acima de 22 endereços, informa limite e mantém navegação individual, sem truncar silenciosamente.
- Nenhuma API, banco, regra de visita, autenticação ou configuração nativa alterada.

### Configuração e reversão

Variáveis públicas são incorporadas durante o build; exigem novo build/deploy:

```dotenv
NEXT_PUBLIC_GOOGLE_MAPS_EMBED_API_KEY=
```

O percurso é acessível na aba Percurso, sem flag. Sem chave, lista e navegação individual funcionam e o mapa mostra orientação alternativa. Habilitar Maps Embed API e usar chave pública restrita à API e às origens autorizadas. Não inserir chave de servidor aqui. Conferir a origem/referrer do WebView Capacitor; iframe web não está homologado para o shell ainda. Nenhum nome, diagnóstico ou dado clínico é enviado ao mapa pelo componente; os endereços são enviados ao Google ao carregar o mapa ou abrir a navegação.

Para rollback de uma publicação, restaurar o artefato anterior. Para desativar o mapa externo, remover a chave e gerar novo build. Testar chave inválida/bloqueada; a lista e seus links permanecem independentes do iframe. Preservar as variáveis privadas e o compartilhamento de sessão com o sistema principal.

## Matriz mínima de regressão

Verificações locais: `npm ci --no-audit --no-fund`, `node node_modules/typescript/bin/tsc --noEmit --incremental false`, `node scripts/test-day-journey.cjs`, `npm run build` e `git diff --check`. O teste do componente usa apenas dados sintéticos e não consulta APIs ou banco. Homologação visual, mapa com chave real e aparelhos físicos são verificações adicionais obrigatórias.

Executar em homologação com contas de teste de enfermagem e administração, sem dados reais. Nenhum item abaixo deve ser considerado aprovado apenas pela compilação.

- Login, sessão persistente, expiração, logout, restrições de perfil e acesso indevido por URL.
- Agenda diária/mensal, troca de mês/dia, bairros, resultados vazios, erro e nova tentativa.
- Agendamento individual/lote; confirmação; início; evolução; conclusão; remarcação por formulário/arrastar; cancelamento.
- Busca de paciente, troca rápida entre pacientes, dados tardios de rede e vínculo correto do rascunho.
- Cinco etapas, campos condicionais, última evolução, plano versionado e falha ao salvar.
- Pendências, intercorrências e relatórios conforme permissões.
- Rota: 0/1/2/muitas paradas, horários, realizadas/canceladas, endereço incompleto, caracteres especiais, filtro por bairro, múltiplos profissionais no acesso administrativo.
- Mapa: sem chave, chave inválida, carregamento bloqueado, mudança de dia/filtro após carregar, mais de 22 destinos. Lista permanece utilizável.
- Android Chrome/WebView e iPhone Safari/WKWebView físicos; tablet retrato/paisagem; desktop; teclado; foco; leitores de tela; texto ampliado; temas; safe areas; teclado virtual e botão voltar.
- Abrir Maps/Waze e retornar; negar localização; rede lenta/interrompida; retomada do app sem perda de contexto. Verificar a memória do WebView após encerramento pelo sistema antes de prometer recuperação.

## Próximas decisões técnicas

Rota inicial respeita horários existentes. Otimização futura sugere alterações com duração das visitas e compromissos fixos; não reagenda automaticamente. Estimativas próprias requerem serviço de rotas, orçamento/limites e credenciais no servidor. Persistência de coordenadas e novos estados como “em deslocamento” só entram com análise explícita de backend e migrações. Não inventar métricas de trânsito, localização ou salvamento offline.

Documentação do mapa utilizado: https://developers.google.com/maps/documentation/embed/embedding-map
