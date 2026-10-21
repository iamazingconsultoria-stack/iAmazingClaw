# Ajustes feitos na máquina

Registro dos ajustes feitos no servidor da instalação original (21/10/2026), fora do código do painel.
Serve para quem instala ou mantém o IAClaw em outra máquina. Os caminhos abaixo estão com os nomes do
IAClaw. Na instalação original, as pastas se chamam `dgclaw` (por exemplo `/var/lib/dgclaw`).

## 1. Área de troca (swap) de 2 GB

- **Por quê:** o sistema encerrou à força processos dos agentes por falta de memória (três vezes no mesmo dia).
- **O que foi feito:** arquivo `/swapfile` de 2 GB, permissão 600, com entrada em `/etc/fstab` para voltar após reinício.
- **Para desfazer:** `swapoff /swapfile`, apagar a linha `/swapfile` do `/etc/fstab` e apagar o arquivo.

## 2. Backup diário dos dados dos agentes

- **Por quê:** não havia cópia dos dados dos agentes (casas, cofres, registro e configurações), só do sistema.
- **O que foi feito:**
  - `scripts/manutencao/iaclaw-backup.sh`, copiado para `/usr/local/sbin/`, permissão 700.
  - `scripts/manutencao/iaclaw-backup.service` e `iaclaw-backup.timer`, copiados para `/etc/systemd/system/`.
  - Timer ativado com `systemctl enable --now iaclaw-backup.timer`. Roda todo dia às 03:30.
  - O backup vai para `/var/backups/iaclaw` (pasta 700) e apaga arquivos com mais de 7 dias.
- **Limitação:** a cópia fica no mesmo servidor. Se o disco quebrar, ela vai junto. Falta uma cópia fora do servidor.
- **Para testar agora:** `systemctl start iaclaw-backup.service` e conferir `ls -lh /var/backups/iaclaw`.

## 3. fail2ban no acesso remoto (SSH)

- **Por quê:** bloqueia endereços que erram a senha do acesso remoto várias vezes.
- **O que foi feito:** pacote `fail2ban` instalado, serviço ativo e habilitado (jail `sshd` padrão).
- **Pendente:** desligar o login por senha do root. Isso só deve ser feito depois de cadastrar uma chave pública
  em `/root/.ssh/authorized_keys`, para não perder o acesso.

## 4. Sala de reunião dos agentes

- **Por quê:** permitir que os agentes conversem entre si, como uma equipe, sob o comando do dono.
- **O que foi feito:**
  - Pasta compartilhada `/var/lib/iaclaw/sala` (permissão 1777), com `LEIA-ME.txt`, `reuniao.md` (conversa, aberta para escrita)
    e `participantes/` (um arquivo por agente que está na sala, criado e apagado pelo painel do dono).
  - A pasta é montada em `/home/agente/sala` dentro da caixa de cada agente.
  - Para os agentes que já existiam, a caixa foi refeita uma vez com a nova montagem. A casa de cada um
    (`home`, cofre, configuração e runner) não mudou. O script usado está em
    `scripts/manutencao/iaclaw-sala-recriar.sh`. Ele é específico desta instalação (portas e uid fixos) e serve de exemplo.
  - Painel: chave "Sala de reunião" em cada agente no menu, e o espaço "Reunião" com a lista e a conversa.
- **Para agentes novos:** a criação precisa montar `/var/lib/iaclaw/sala` em `/home/agente/sala` (volume `rw`).
  Isso ainda não está no criador de agentes e fica como próximo passo.
- **Para desfazer:** apagar a pasta `/var/lib/iaclaw/sala` e recriar as caixas dos agentes sem a linha de montagem.

## Pendências

- Cópia do backup fora do servidor.
- Desligar o login por senha do SSH depois de cadastrar a chave.
- Criador de agentes montar a sala automaticamente.
