#!/bin/sh
# Recria a caixa de um agente com a pasta de vigia montada, só para leitura.
# Uso: iaclaw-vigia-recriar.sh <slug> <porta_runner> <porta_painel> <uid_base>
# A casa do agente (home, cofre, config, runner) continua a mesma; só o container é refeito.
slug="$1"; porta_runner="$2"; porta_painel="$3"; uid_base="$4"
c="iaclaw-$slug"
casa="/var/lib/iaclaw/agentes/$slug"
imagem="localhost/iaclaw-agente:latest"

criar() {
  podman create --name "$c" --hostname "$slug" \
    --uidmap "0:$uid_base:65536" --gidmap "0:$uid_base:65536" \
    --volume "$casa/home:/home/agente:rw" \
    --volume "$casa/runner:/etc/iaclaw-runner:ro" \
    --volume "$casa/segredos:/run/iaclaw/segredos:ro" \
    --volume "$casa/cofre:/run/iaclaw/cofre:ro" \
    --volume "$casa/config:/run/iaclaw/config:ro" \
    --volume "/var/lib/iaclaw/vigia:/home/agente/vigia:ro" \
    --network "iaclaw-$slug" \
    --publish "127.0.0.1:$porta_runner:4300" \
    --publish "127.0.0.1:$porta_painel:8300" \
    --memory 2g --cpus 1.0 --pids-limit 1024 --restart unless-stopped \
    --http-proxy=false --tmpfs /run --tmpfs /run/lock --systemd always \
    --env "IACLAW_SLUG=$slug" --env "TZ=America/Sao_Paulo" \
    "$imagem" >/dev/null 2>&1
}

voltar() {
  podman rm -f "$c" >/dev/null 2>&1
  podman rename "$c-antigo" "$c"
  podman start "$c" >/dev/null
}

podman stop "$c" >/dev/null || exit 1
podman rename "$c" "$c-antigo" || exit 1
if ! criar; then
  voltar
  echo "falhou ao criar a caixa nova; a antiga foi restaurada"
  exit 1
fi
podman start "$c" >/dev/null
i=0
until curl -fsS --max-time 3 "http://127.0.0.1:$porta_runner/api/saude" >/dev/null 2>&1; do
  i=$((i+1))
  if [ "$i" -ge 45 ]; then
    voltar
    echo "o runner nao respondeu; a caixa antiga foi restaurada"
    exit 1
  fi
  sleep 2
done
podman rm "$c-antigo" >/dev/null
echo "ok: $c recriado com a pasta de vigia"
