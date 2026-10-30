# Changelog

Todas as mudanças importantes do IAClaw ficam neste arquivo.

O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o projeto adota o
[Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [Não lançado]

### Adicionado

- A aba Sessões do painel agora funciona sozinha em cada agente (modo local): cada card é uma sessão
  paralela do runner do próprio agente. Dá para ver o que cada uma faz, ler a conversa, aprovar ou negar
  pedidos de permissão (só com login; chave de API não decide), mandar recado, anexar arquivo, arquivar,
  apagar, retomar na mesma conversa ou numa conversa nova, renomear, dar estrela e fazer handoff. Os cards
  que o agente abre com o `iaclaw-card` aparecem ali também, e tudo tem rota de API com chave. Sem
  `IACLAW_PANEL_SESSOES_URL` o painel usa o modo local; com ela, continua usando o DG Telegram.
- O limite de cards abertos ao mesmo tempo sobe de 3 para 8 nas instalações novas
  (`RUNNER_MAX_SESSOES_EXTRAS` na unidade do runner).

### Corrigido

- **O primeiro pedido de um card ficava parado na caixa de entrada.** A sessão do card nasce em modo
  `auto`, e na primeira vez o Claude Code mostrava um aviso sobre esse modo na frente da caixa. O texto
  do pedido ficava escrito ali, sem ninguém processar, até alguém dar Enter à mão. Agora o aviso já vem
  marcado como visto. Se ele aparecer mesmo assim, o agente não digita o pedido e o log diz o que fazer.
- **Reiniciar o Admin levava 90 segundos e derrubava o vigia do container do agente.** O container
  criado pelo Admin ficava pendurado no serviço dele, e cada reinício esperava 90 segundos e encerrava
  à força o processo que cuida do container. Agora cada container sobe separado do serviço de quem o ligou.
- **Erros vermelhos falsos no log logo depois de instalar.** O painel subia antes de existir a lista de
  agentes e registrava três erros, que sumiam sozinhos. Agora ele só liga depois que a lista existe.
- **Avisos que não eram problema.** "Digitei 3 Enters e nenhum abriu turno" aparecia no `/compact`
  automático; "não achei o registro da sessão" aparecia para conversa recém-criada; e "agente fora do
  ar" se repetia a cada 30 segundos enquanto o agente só esperava o login. Os três agora só aparecem
  quando há algo de errado de verdade, e uma vez por estado.

### Como atualizar (seu agente sempre livre para conversar)

Nesta versão os agentes ganham uma regra nova: trabalho demorado (montar uma apresentação, um site,
um relatório, uma pesquisa grande) vai para um card na aba Sessões, e o agente avisa você na conversa
quando terminar. Tarefa de poucos minutos ele passa para um ajudante em segundo plano. Assim ele
continua respondendo você enquanto trabalha.

1. **Peça ao Admin, no chat: "atualiza o IAClaw".** A atualização recria os agentes, e é nesse passo
   que a regra entra nas instruções de cada um, inclusive dos que você já tem. Nada do que você
   personalizou (`AGENT.md`, `CLAUDE.md`, memória) é tocado.
2. **Agente que estava desligado** só recebe a regra quando for ligado de novo. Peça ao Admin para
   aplicar a identidade nova nesse agente.

## [1.0.0] - 2026-10-17

A v1 troca o plugin do Claude Code por uma plataforma completa: um instalador, um painel web com
chat e agentes que rodam isolados em containers.

### Adicionado

- Primeiro acesso por link: o instalador não pede mais senha. No fim mostra o link do painel e um link
  de primeiro acesso, de uso único e válido por 30 minutos, onde a pessoa cadastra a senha no navegador
  e já entra no chat do Admin. A senha nunca aparece no terminal. `--senha-stdin` e a pergunta
  interativa continuam funcionando, `sudo iaclaw primeiro-acesso` gera um link novo e
  `sudo iaclaw senha` troca a senha.
- Instalador `install.sh`, que mostra cada etapa em português, pode ser executado de novo sem
  estragar nada e tem o modo `--ensaio`, que lista o que faria sem mudar a máquina.
- Endereço HTTPS automático pelo Caddy: o nome do servidor na Hostinger (`hstgr.cloud`) quando ele
  aponta para a máquina, ou um endereço `sslip.io` baseado no IP. Domínio próprio entra com
  `--dominio`.
- O Admin, um agente de sistema que cuida da máquina e cria os outros agentes por conversa.
- Agentes de trabalho em containers com podman, cada um com a própria casa de arquivos, o próprio
  cofre e sem acesso aos vizinhos nem ao servidor. A imagem traz Claude Code, Codex, Node 22, Bun,
  ffmpeg e Python.
- Comando `iaclaw` (`agente criar|listar|parar|iniciar|reiniciar|reparar|remover`, `imagem`,
  `senha`, `status`). O `remover` move a casa do agente para uma pasta de aposentados, sem apagar.
- IAClaw Web: painel com login, chat com os agentes e seletor de agentes.
- Runner próprio, que mantém a sessão do agente viva, agora dentro deste repositório e com
  autenticação por Bearer (`RUNNER_TOKEN_FILE`) nas chamadas HTTP e no WebSocket.
- Chaves de API do painel, guardadas só como hash, para operar o painel sem tela.
- Cofre de chaves por agente, também operável por API, com reinício do agente quando o cofre pede.
- Codex como provedor, ao lado do Claude, com catálogo de provedores e o cartão "Modelo e
  autenticação" no Status, com login assistido.
- Skills `criar-agente` (para o Admin) e `canais` (ligar o Telegram pelo chat).
- `scripts/teste-isolamento.sh`, que prova que o container do agente não alcança o host nem redes
  privadas.
- `docs/SEGURANCA.md`, com o modelo de ameaça, e `docs/RISCO-DE-BLOQUEIO-DE-CONTA.md`.

### Alterado

- O login do painel usa hash scrypt, sessão que vence, limite de tentativas e proteção contra CSRF.
- O token do Telegram não passa mais pelos argumentos do `curl`; vai pela entrada padrão.
- O Gmail do agente nasce só com leitura e rascunho; o envio é liberado a pedido do dono, com aviso.
- Compartilhar arquivos nasce sem comando de publicar; sem configuração, o erro diz o que configurar.
- O README e o INSTALL.md passam a descrever a instalação em servidor com o instalador.

### Segurança

- Só o Caddy fica aberto para a internet (portas 80 e 443); painel, runner e serviços internos
  escutam em `127.0.0.1`.
- Os containers dos agentes não alcançam o servidor.

## [0.2.1] - 2026-08-04

Última versão do IAClaw como plugin do Claude Code, com o assistente `/iaclaw:setup`, em modo
local (no computador da pessoa) ou servidor (numa VPS Linux). A v1 substitui esse formato pelo
instalador, e o plugin não faz parte desta publicação.

[1.0.0]: https://github.com/DGatoM/DG-Claw/releases/tag/v1.0.0
