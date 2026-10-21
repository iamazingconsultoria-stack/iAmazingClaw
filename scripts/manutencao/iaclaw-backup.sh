#!/bin/sh
# Backup diário dos dados do IAClaw (casas, cofres, registro e configurações).
set -e
destino=/var/backups/iaclaw
arquivo="$destino/iaclaw-$(date +%F-%H%M).tar.gz"
umask 077
tar -czf "$arquivo" /var/lib/iaclaw /etc/iaclaw
find "$destino" -name 'iaclaw-*.tar.gz' -mtime +7 -delete
