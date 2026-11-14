#!/bin/bash
# detect-iaclaw.sh — Acha assistentes IAClaw instalados nesta maquina.
#
# Uso:
#   bash detect-iaclaw.sh            # lista todos (uma linha por agente: slug|workspace|config)
#   bash detect-iaclaw.sh <slug>     # imprime o config.sh path daquele slug (rc!=0 se nao achar)
#
# Cobre os dois layouts de instalacao do IAClaw:
#   - sandbox/root:    /root/iaclaw/<slug>/.iaclaw/config.sh   (roda como root)
#   - usuario dedicado: /home/iaclaw-<slug>/.iaclaw/config.sh
# E confirma cruzando com o state-dir do Telegram em ~/.claude/iaclaw-channels/<slug>/.

set -uo pipefail

WANT="${1:-}"

# Junta candidatos dos dois layouts conhecidos, sem duplicar. O ls falha quando o padrao
# nao casa com nada (layout que esta maquina nao usa); isso e esperado, entao o erro some.
mapfile -t CONFIGS < <(
  { ls -1 /root/iaclaw/*/.iaclaw/config.sh 2>/dev/null
    ls -1 /home/iaclaw-*/.iaclaw/config.sh 2>/dev/null
    ls -1 /home/*/iaclaw/*/.iaclaw/config.sh 2>/dev/null
  } | sort -u
)

found=0
for cfg in "${CONFIGS[@]}"; do
  [ -f "$cfg" ] || continue
  # Le slug/workspace sem dar source (evita efeitos colaterais de env).
  slug=$(grep -E '^export IACLAW_SLUG=' "$cfg" | head -1 | sed -E 's/.*="?([^"]*)"?.*/\1/')
  ws=$(grep -E '^export IACLAW_WORKSPACE=' "$cfg" | head -1 | sed -E 's/.*="?([^"]*)"?.*/\1/')
  [ -n "$slug" ] || continue

  if [ -n "$WANT" ]; then
    if [ "$slug" = "$WANT" ]; then
      echo "$cfg"
      exit 0
    fi
    continue
  fi

  # lista as extensoes instaladas neste agente (o DG Alive e uma delas)
  exts=""
  if [ -d "$ws/.iaclaw/ext" ]; then
    for e in "$ws"/.iaclaw/ext/*/; do
      [ -f "${e}ext.json" ] || continue
      exts="${exts}${exts:+,}$(basename "$e")"
    done
  fi
  [ -n "$exts" ] || exts="-"
  # marca se o service existe
  svc="no"
  systemctl list-unit-files "iaclaw-${slug}.service" >/dev/null 2>&1 && \
    systemctl cat "iaclaw-${slug}.service" >/dev/null 2>&1 && svc="yes"

  echo "${slug}|${ws}|${cfg}|ext=${exts}|service=${svc}"
  found=1
done

if [ -n "$WANT" ]; then
  echo "detect-iaclaw: slug '$WANT' nao encontrado" >&2
  exit 1
fi

[ "$found" = "1" ] || { echo "detect-iaclaw: nenhum IAClaw encontrado nesta maquina" >&2; exit 2; }
exit 0
