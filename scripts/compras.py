#!/usr/bin/env python3
"""compras.py: porteiro determinista das compras do agente (skill `compras`).

Le a politica do dono em <workspace>/.iaclaw/compras.json e o livro-razao em
<workspace>/.iaclaw/logs/compras.log (uma linha JSON por evento). Nao compra nada: so diz se a
compra pode seguir, quanto ja foi gasto no mes e registra o que aconteceu.

Uso (o workspace vem de IACLAW_WORKSPACE, ou de --ws):
  compras.py estado
  compras.py checar   --site <url-ou-dominio> --valor <total>
  compras.py registrar --status <proposta|aprovada|concluida|cancelada|falhou|bloqueada>
                       --site <url-ou-dominio> --item "<descricao>" --valor <total> [--ref <pedido>]
  compras.py politica-modelo      # imprime um compras.json de exemplo (desligado)

Saida: sempre um JSON. `checar` sai com 0 quando pode seguir (com ou sem aprovacao), 1 quando
bloqueada e 2 quando o uso esta errado.
"""
import argparse
import json
import math
import os
import sys
from datetime import datetime, timezone
from urllib.parse import urlparse

STATUS = ("proposta", "aprovada", "concluida", "cancelada", "falhou", "bloqueada")

MODELO = {
    "habilitado": False,
    "moeda": "BRL",
    "sites_permitidos": [],
    "limite_por_compra": 0,
    "limite_mensal": 0,
    "aprovacao": "sempre",
    "aprovar_acima_de": 0,
}


def sair(obj, codigo=0):
    print(json.dumps(obj, ensure_ascii=False, indent=2))
    sys.exit(codigo)


def caminhos(ws):
    ws = ws or os.environ.get("IACLAW_WORKSPACE") or os.getcwd()
    return (os.path.join(ws, ".iaclaw", "compras.json"),
            os.path.join(ws, ".iaclaw", "logs", "compras.log"))


def dominio(site):
    s = site.strip().lower()
    host = urlparse(s if "://" in s else "//" + s).hostname or ""
    return host.rstrip(".")


def site_permitido(host, lista):
    for item in lista:
        base = dominio(str(item))
        if base and (host == base or host.endswith("." + base)):
            return True
    return False


def ler_politica(caminho):
    try:
        with open(caminho, encoding="utf-8") as f:
            pol = json.load(f)
    except FileNotFoundError:
        return None, "sem politica de compras (.iaclaw/compras.json nao existe)"
    except Exception as e:
        return None, f"politica ilegivel ({e}). Nao comprar ate o dono corrigir"
    if not isinstance(pol, dict):
        return None, "politica invalida (nao e um objeto JSON)"
    return pol, None


def numero(pol, chave):
    v = pol.get(chave, 0)
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or v < 0:
        return None
    return float(v)


def eventos(log):
    try:
        with open(log, encoding="utf-8") as f:
            for linha in f:
                try:
                    yield json.loads(linha)
                except ValueError:
                    continue
    except FileNotFoundError:
        return


def gasto_do_mes(log):
    mes = datetime.now(timezone.utc).strftime("%Y-%m")
    return sum(float(e.get("valor") or 0) for e in eventos(log)
               if e.get("status") == "concluida" and str(e.get("quando", "")).startswith(mes))


def checar(pol, log, site, valor):
    motivos = []
    if pol.get("habilitado") is not True:
        motivos.append("politica desligada (habilitado != true)")
    host = dominio(site)
    if not host:
        motivos.append("site invalido")
    elif not site_permitido(host, pol.get("sites_permitidos") or []):
        motivos.append(f"site fora da lista permitida: {host}")
    lim_compra, lim_mes = numero(pol, "limite_por_compra"), numero(pol, "limite_mensal")
    acima, modo = numero(pol, "aprovar_acima_de"), pol.get("aprovacao", "sempre")
    if lim_compra is None or lim_mes is None or acima is None or modo not in ("sempre", "acima_de"):
        motivos.append("politica com limites ou regra de aprovacao invalidos")
    else:
        gasto = gasto_do_mes(log)
        if not math.isfinite(valor) or valor <= 0:
            motivos.append("valor invalido")
        if valor > lim_compra:
            motivos.append(f"valor {valor:.2f} acima do limite por compra ({lim_compra:.2f})")
        if gasto + valor > lim_mes:
            motivos.append(f"estouraria o limite mensal ({gasto:.2f} gastos + {valor:.2f} > {lim_mes:.2f})")
    if motivos:
        return {"decisao": "bloqueada", "motivos": motivos}, 1
    precisa = modo == "sempre" or valor > acima
    return {"decisao": "precisa_aprovacao" if precisa else "pode_prosseguir",
            "site": host, "valor": valor, "moeda": pol.get("moeda", "BRL"),
            "gasto_no_mes": gasto_do_mes(log),
            "limite_mensal": lim_mes}, 0


def main():
    p = argparse.ArgumentParser(add_help=True)
    p.add_argument("acao", choices=("estado", "checar", "registrar", "politica-modelo"))
    p.add_argument("--ws")
    p.add_argument("--site")
    p.add_argument("--valor", type=float)
    p.add_argument("--item", default="")
    p.add_argument("--ref", default="")
    p.add_argument("--status", choices=STATUS)
    a = p.parse_args()

    if a.acao == "politica-modelo":
        sair(MODELO)
    pol_path, log = caminhos(a.ws)

    if a.acao == "estado":
        pol, erro = ler_politica(pol_path)
        sair({"politica": pol, "erro": erro, "gasto_no_mes": gasto_do_mes(log), "log": log})

    if a.acao == "checar":
        if not a.site or a.valor is None:
            sair({"erro": "checar exige --site e --valor"}, 2)
        pol, erro = ler_politica(pol_path)
        if erro:
            sair({"decisao": "bloqueada", "motivos": [erro]}, 1)
        res, codigo = checar(pol, log, a.site, a.valor)
        sair(res, codigo)

    if not a.status or not a.site or a.valor is None:
        sair({"erro": "registrar exige --status, --site e --valor"}, 2)
    os.makedirs(os.path.dirname(log), exist_ok=True)
    evento = {"quando": datetime.now(timezone.utc).isoformat(timespec="seconds"),
              "status": a.status, "site": dominio(a.site), "item": a.item,
              "valor": a.valor, "ref": a.ref}
    with open(log, "a", encoding="utf-8") as f:
        f.write(json.dumps(evento, ensure_ascii=False) + "\n")
    sair({"registrado": evento})


if __name__ == "__main__":
    main()
