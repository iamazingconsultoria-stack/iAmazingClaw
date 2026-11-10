# Aba Compras

A tela onde o **dono do agente** registra em que sites o agente pode comprar e até quanto. Quem
decide cada compra é o porteiro `scripts/compras.py` (skill `compras`); esta aba edita a política
que ele lê.

## O que a tela faz

| Bloco | O que é |
| --- | --- |
| Compras (ligadas ou desligadas) | O interruptor geral e o gasto concluído no mês. Nasce desligado |
| Sites autorizados | Os domínios em que o agente pode comprar. `loja.com.br` vale também para `www.loja.com.br`, nunca para um endereço parecido |
| Limites e aprovação | Limite por compra (com frete), limite por mês e a regra: aprovação **sempre** (padrão) ou só acima de um valor |
| O pagamento fica com você | O aviso de que a tela não guarda cartão e de que o teto do cartão é a proteção que não depende do agente |
| Compras recentes | As últimas 20 do livro-razão, com o estado de cada uma |

## De onde vem o dado

- Política: `<agentDir>/.iaclaw/compras.json` (modo 600, gravação atômica).
- Histórico e gasto: `<agentDir>/.iaclaw/logs/compras.log`, uma linha JSON por evento, escrita pelo
  porteiro. Só compra `concluida` conta no limite do mês (UTC).
- Cada mudança de política vai para `.iaclaw/logs/permissoes.log`, com o nome de quem mudou.

## Rotas

- `GET /api/compras` devolve política, gasto do mês e compras recentes.
- `PUT /api/compras` grava a política. **Fechada para chave de API** (403): um assistente com token
  não afrouxa o limite do próprio agente.

## As decisões que não são óbvias

- **A régua de validação é a do porteiro.** O porteiro bloqueia política inválida, e gravar uma aqui
  deixaria o agente sem poder comprar, em silêncio. Por isso `lib/compras.js` recusa antes, com o
  motivo escrito. `test-compras.mjs` confere que o arquivo gravado pela tela é aceito pelo porteiro.
- **Não há dado de pagamento aqui.** Login, 2FA e cartão ficam com o dono, pela aba Tela.
- **Vale sem reiniciar.** O porteiro lê o arquivo a cada consulta.
- **O limite honesto.** A política mora na casa do agente: segura engano e texto malicioso, não um
  agente decidido a contorná-la. Cartão virtual com teto é a trava de verdade.
