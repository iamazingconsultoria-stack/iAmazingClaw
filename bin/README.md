# bin/iaclaw: a linha de comando do IAClaw

`iaclaw` cria e cuida dos agentes (cada um numa maquina propria, em container), da
imagem deles, da senha do painel e responde "esta tudo de pe?". Quem chama: o Admin, o
IAClaw Web e a pessoa no terminal.

## Por que bash

E o mesmo idioma do instalador (`install.sh`) e das bibliotecas `lib/comum.sh` e
`lib/agentes.sh`, que os dois usam. Nao exige nada alem de `jq`, `podman` e systemd,
que o instalador ja coloca na maquina. Tudo o que a CLI faz e orquestrar esses tres
programas e escrever arquivos, e isso em bash fica curto e legivel. Quem precisar de
logica mais pesada chama um script Node do app (como a geracao do hash da senha).

## Subcomandos

| Comando | O que faz |
|---|---|
| `iaclaw agente criar <slug> --nome "<Nome>" [opcoes]` | cria um agente (faixa de uid, portas, casa, identidade, segredos, rede, container, firewall, rotinas, registro). Idempotente: rodar de novo continua de onde parou |
| `iaclaw agente listar [--json]` | agentes, estado do container e saude do runner |
| `iaclaw agente parar\|iniciar\|reiniciar <slug>` | `reiniciar` reinicia so o runner por dentro (e o que o cofre pede) |
| `iaclaw agente reparar <slug>` | refaz so a parte de dentro (rotinas, runner, painel, plugin do Telegram) |
| `iaclaw agente cofre <slug> guardar\|revogar\|listar\|aplicar [NOME] [opcoes]` | chaves de API do agente. O valor vem SEMPRE pelo STDIN. Sai 0 (deu certo), 1 (recusa, com o motivo) ou 2 (uso errado) |
| `iaclaw agente tela-senha <slug>` | troca a senha da Tela do agente (VNC); a nova senha vem pelo STDIN, de 6 a 8 caracteres ASCII. Quem grava o rfbauth e `panel/bin/tela-senha.js`; o x11vnc religa sozinho. O `agente criar` ja gera uma senha aleatoria por agente e a mostra uma vez no fim (ver `docs/TELA-DO-AGENTE.md`) |
| `iaclaw agente remover <slug> [--sim]` | tira do ar e MOVE a casa para `/var/lib/iaclaw/aposentados/`. Nunca apaga; a faixa de uid fica queimada |
| `iaclaw imagem status` | pronta, construindo ou falhou (com a cauda do log) |
| `iaclaw imagem construir [--agora]` | constroi a imagem em segundo plano, ou aqui com `--agora` |
| `iaclaw senha trocar` | nova senha do painel pelo STDIN (minimo 12 caracteres) |
| `iaclaw status` | tudo de pe? Sai com erro se algo essencial caiu |

`--ensaio` (antes ou depois do subcomando) mostra o que faria sem mudar nada.
`--ajuda` mostra exemplos de cada comando.

## Testes

```
bash tests/cli/rodar.sh
```

Usam `IACLAW_RAIZ=<pasta temporaria>` e programas de mentira em `tests/cli/stubs/`
(podman, systemctl, ss, curl, iptables; mais `tela-senha-falso`, o gravador de senha da Tela, ligado por `IACLAW_TELA_SENHA_CMD` so com raiz falsa). Nao tocam na maquina. Com `IACLAW_RAIZ`
definido a CLI nao aplica firewall nem roda o teste de isolamento, a menos que os
testes passem `IACLAW_FIREWALL_CMD` / `IACLAW_ISOLAMENTO_CMD`.
