#!/bin/sh
# Coleta diária para o agente Bug. Roda como root, às 3h30 (horário de Brasília) (timer iaclaw-vigia-coleta.timer).
# Só copia dados do sistema para uma pasta que o Bug lê em modo somente leitura.
# Não interpreta nada, não muda configuração e não grava segredo (senha, chave, token) em lugar nenhum.
set -u
base=/var/lib/iaclaw/vigia
dia=$(date +%F)
pasta="$base/$dia"
umask 022
mkdir -p "$pasta"

{
  echo "# estado em $(date -Is)"
  iaclaw status 2>&1
  echo; iaclaw agente listar 2>&1
  echo; systemctl is-active caddy iaclaw-web iaclaw-admin iaclaw-backup.timer iaclaw-dev-null-guarda.timer fail2ban ssh 2>&1
  echo; echo "unidades com falha:"; systemctl list-units --state=failed --no-legend 2>&1
  echo; echo "caixas dos agentes:"; podman ps --format '{{.Names}} {{.Status}}' 2>&1
  echo; df -h / 2>&1
  echo; free -m 2>&1
  echo; uptime
} > "$pasta/estado.txt"

ss -tlnp > "$pasta/portas-abertas.txt" 2>&1

{
  echo "# fail2ban"
  fail2ban-client status 2>&1
  echo; fail2ban-client status sshd 2>&1
} > "$pasta/fail2ban.txt"

journalctl --since "-24h" --no-pager -o short-iso -u ssh -u sshd -u fail2ban -n 3000 > "$pasta/acessos-ssh-24h.txt" 2>&1
journalctl --since "-24h" --no-pager -o short-iso -u iaclaw-web -u iaclaw-admin -u caddy -n 3000 > "$pasta/servicos-24h.txt" 2>&1

# Só o resumo do que foi recusado no painel. O texto de cada linha pode ter sido digitado por outra pessoa.
journalctl --since "-24h" --no-pager -o short-iso -u iaclaw-web -n 5000 2>/dev/null | grep -Ei 'recus|incorret|bloque|trancad|erro' > "$pasta/painel-recusas-24h.txt" 2>&1

{
  echo "# somas de conferência (sha256), sem o conteúdo"
  for f in /etc/ssh/sshd_config /etc/sudoers /etc/fstab /etc/crontab /etc/iaclaw/agentes.json /root/.ssh/authorized_keys; do
    [ -f "$f" ] && sha256sum "$f"
  done
  for f in /usr/local/sbin/iaclaw-*.sh /etc/systemd/system/iaclaw-*.service /etc/systemd/system/iaclaw-*.timer; do
    [ -f "$f" ] && sha256sum "$f"
  done
  echo; echo "chaves autorizadas para root: $(wc -l < /root/.ssh/authorized_keys 2>/dev/null || echo 0)"
} > "$pasta/integridade.txt" 2>&1

find /etc /usr/local /root -xdev -type f -mtime -1 -not -path '*/.cache/*' 2>/dev/null | head -500 > "$pasta/alterados-nas-24h.txt"

ps -eo user:12,pid,lstart,comm --sort=start_time 2>/dev/null | tail -150 > "$pasta/processos.txt"

ls -la /var/backups/iaclaw 2>&1 | tail -15 > "$pasta/backups.txt"
systemctl status iaclaw-backup.service --no-pager 2>&1 | tail -8 >> "$pasta/backups.txt"

ln -sfn "$pasta" "$base/ultimo"
chmod -R a+rX "$pasta"
chmod 755 "$base"
find "$base" -mindepth 1 -maxdepth 1 -type d -name '[0-9]*' -mtime +14 -exec rm -rf {} +
echo "coleta de $dia pronta em $pasta"
