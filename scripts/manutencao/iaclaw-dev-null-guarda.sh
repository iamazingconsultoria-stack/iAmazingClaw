#!/bin/sh
# Garante que /dev/null do servidor continue como root:root 666.
# Um container com systemd pode trocar o dono desse arquivo (ele é compartilhado com o host).
if [ "$(stat -c '%U:%G %a' /dev/null)" != "root:root 666" ]; then
  chown root:root /dev/null && chmod 666 /dev/null
  logger -t dgclaw-guarda "dev/null estava com permissao errada; restaurado para root:root 666"
fi
