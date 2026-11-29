# Remodelação do frontend — Cuida e Amor

Implementação local de 27/11/2026. Nenhuma publicação, migração ou alteração de dados de produção executada.

## O que foi implementado

- **Identidade visual:** ameixa, superfícies quentes, grafite, tipografia Inter/Plus Jakarta Sans hospedada com a aplicação, espaçamento e componentes consistentes. `workspace.css` substitui `premium.css`; temas claro/escuro e redução de movimento.
- **Navegação:** sidebar própria em desktop, trilho em tablet, navegação inferior em smartphone; saída da conta acessível; link para pular ao conteúdo. URLs guardam área, paciente, visita, dia e filtros. Links antigos `?paciente=...` continuam aceitos.
- **Meu dia:** sequência cronológica de visitas, ações por status, resumo do dia, filtros por bairro/profissional, próxima visita de hoje respeitando o recorte. Modo Calendário acessível em smartphone sem obrigar arrastar para remarcar.
- **Percurso:** paradas pendentes/confirmadas/em atendimento, avisos de endereço incompleto, links de navegação e Google Maps incorporado sob demanda quando a chave está configurada. Não muda a ordem dos compromissos.
- **Agendamento:** painel lateral em desktop e tela em smartphone; pesquisa e lote preservados; revisão explícita antes de confirmar; prevenção de duplo envio pelo formulário; foco contido, restauração de foco e bloqueio de scroll do fundo.
- **Visitas:** componente de linha do tempo isolado; confirmar, iniciar, registrar, remarcar, cancelar e consultar prontuário usam os handlers e contratos existentes. Cancelamento exige diálogo com identificação da visita.
- **Prontuário:** ficha, atendimento e histórico com contexto do paciente; consulta ao plano vigente; navegação ao endereço. O formulário permanece montado ao mudar de área, preservando valores e etapa durante a mesma sessão.
- **Evolução:** cinco etapas preservadas, revisão dos registros antes do envio, estado de rascunho visível, salvamento do plano independente, consulta à última evolução com contenção de foco e Escape.
- **Pendências:** busca com normalização de acentos, filtro por tipo, resumo por categorias e mensagem correta quando os filtros não encontram itens.
- **Intercorrências, relatórios e auditoria:** integração ao sistema visual, estados e tabelas com rolagem interna. Filtros dos relatórios permanecem na memória ao mudar de área e consultas periódicas são suspensas fora da área.
- **Login:** composição própria, formulário legível no celular e fontes locais. Fluxo de autenticação preservado.

## Arquitetura e compatibilidade

Sidebar e linha do tempo extraídas da página principal. Interpretação de URL isolada em `src/lib/workspaceLocation.ts`; foco de diálogos em hook compartilhado. Regras clínicas e permissões do servidor não foram modificadas. As URLs usam parâmetros na rota existente para preservar o endereço de produção e os links anteriores; não foram criadas rotas de servidor incompatíveis com o shell.

Responsividade prevista para smartphones, tablet em retrato/paisagem e desktop. Áreas de toque ampliadas, fontes dos inputs móveis de 16px, safe areas, viewport com `viewport-fit=cover`, unidades dinâmicas com fallback nos painéis principais e alternativa ao arrastar.

## Configurar o mapa

Definir `NEXT_PUBLIC_GOOGLE_MAPS_EMBED_API_KEY` com chave pública restrita à Maps Embed API e origens autorizadas. Gerar novo build. Não colocar credencial de servidor nessa variável. Sem chave, a aba Percurso e a navegação individual continuam utilizáveis.

O mapa mostra trajeto entre os endereços, não rastreia a profissional. Um endereço usa marcador; dois ou mais usam direções, com limite de 20 pontos intermediários. Destinos excedentes não são omitidos silenciosamente. Endereços incompletos são sinalizados; endereço preenchido não garante geocodificação correta. A navegação individual delega origem/localização ao aplicativo de mapas. Endereços são enviados ao Google ao abrir navegação ou carregar o mapa; dados clínicos e nomes não compõem a URL do mapa.

## Verificação

```text
npm ci
npm run typecheck
npm run test:frontend
# Em um terminal: node scripts/run.mjs next dev -p 3012
# Em outro: npm run test:ui
npm run build
```

A suíte usa Microsoft Edge headless nos tamanhos desktop, smartphone e tablet, mais WebKit com viewport de iPhone. Para preparar o WebKit: `npx playwright install webkit`. As APIs são interceptadas com dados sintéticos; não usa credenciais de teste reais nem grava registros em banco. Asserções cobrem navegação/histórico, filtros, percurso, preservação de preenchimento, confirmação de remarcação, login, administração e ausência de overflow horizontal. Testes adicionais conferem o envio confirmado da evolução com vínculo da visita e o cancelamento explícito. Capturas ficam em `.artifacts/ui/`; falhas e traces ficam em `test-results/`, ambos ignorados pelo Git.

Resultados finais serão registrados após encerrar a execução. Compilação e simulação não substituem a homologação clínica/nativa.

## Dependências externas à entrega de layout

- Localizar o projeto Capacitor e conferir a origem do WebView, abertura de links externos, cookies e permissões. Nenhum shell Android/iOS foi encontrado neste checkout; não houve modificação nativa.
- Homologar em Android e iPhone físicos, com teclado, retomada do app, texto ampliado, saída ao Maps/Waze e retorno. Teste de viewport não comprova compatibilidade de hardware nem do shell.
- Validar chave real, permissões e disponibilidade dos endereços no Google Maps. Não foi inventada estimativa de trânsito ou posição atual.
- Não foi implementada persistência clínica offline: o service worker existente oferece contingência, não fila segura de sincronização. Rascunho salvo no servidor exige conexão. Troca de usuário, criptografia, expiração e resolução de conflitos precisam de uma entrega própria antes de prometer offline.

## Liberação e rollback

Gerar artefato em homologação, executar os fluxos com perfis de enfermagem/administração e testar em aparelhos físicos. Conferir os mesmos dados e ações da versão anterior. Publicar apenas após homologação sobre esse artefato. Para rollback, restaurar o artefato anterior preservando banco e variáveis privadas. Sem migrações neste upgrade, o rollback visual não requer reversão de schema.
