#!/usr/bin/env bash
# lib/versao.sh: a versao e o commit que estao INSTALADOS, lidos do iaclaw.env (o install.sh
# grava IACLAW_VERSAO a partir do arquivo VERSION e IACLAW_COMMIT do clone).
#
# Carregado com `source` pelo bin/iaclaw, nunca executado. Quem chama ja rodou carregar_env_iaclaw.

# versao_texto: "1.0.0 (commit abc123def456)"; sai com 1 e nao imprime nada se a versao nao foi registrada.
versao_texto() {
    local v="${IACLAW_VERSAO:-}" c="${IACLAW_COMMIT:-}"
    [ -n "$v" ] || return 1
    if [ -n "$c" ]; then printf '%s (commit %s)' "$v" "${c:0:12}"; else printf '%s' "$v"; fi
}

# versao_linha: a primeira linha do `iaclaw status`.
versao_linha() {
    local t
    if t="$(versao_texto)"; then printf 'IAClaw %s\n' "$t"
    else printf 'IAClaw: versao nao registrada: rode sudo iaclaw atualizar ou ./install.sh de novo\n'; fi
}

# versao_main: `iaclaw versao`, so a versao e o commit.
versao_main() {
    [ $# -eq 0 ] || falha "'versao' nao tem opcoes (recebi: $*)." "use: iaclaw versao"
    carregar_env_iaclaw
    local t
    t="$(versao_texto)" || falha "o IAClaw nao registrou a versao instalada (falta IACLAW_VERSAO em $DG_ETC/iaclaw.env)." \
        "rode sudo iaclaw atualizar ou ./install.sh de novo dentro do clone; o instalador anota a versao."
    printf '%s\n' "$t"
}
