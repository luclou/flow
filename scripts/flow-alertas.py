#!/usr/bin/env python3
"""Avisa por email quando o Flow cai ou quando as cópias para o Pi param.

Corre por cron, de 5 em 5 minutos, nas DUAS máquinas, porque nenhuma consegue
avisar da sua própria falha:

  flow-alertas pi    no Pi:  o site responde? a cópia local é recente?
  flow-alertas vps   no VPS: o Pi tem vindo buscar as cópias?
  flow-alertas <pi|vps> --teste    manda um email de teste

Manda um email quando o problema se confirma e outro quando passa, e não um a
cada verificação. Usa o SMTP do .env do Flow; o destino é o ADMIN_EMAIL.
Com ALERTAS_SEM_EMAIL=1 escreve o email no ecrã em vez de o mandar.
"""
import json
import os
import smtplib
import ssl
import subprocess
import sys
import time
import urllib.request
from email.message import EmailMessage

PAPEL = sys.argv[1] if len(sys.argv) > 1 else ""
if PAPEL not in ("pi", "vps"):
    sys.exit(__doc__)
FLOW = "/home/luclou/flow" if PAPEL == "pi" else "/srv/flow"
ESTADO = os.environ.get("ALERTAS_ESTADO", "/var/lib/flow-alertas/estado.json")
SITE = os.environ.get("ALERTAS_SITE", "https://flow.luclou.com/api/health")
COPIA = os.environ.get("ALERTAS_COPIA", f"{FLOW}/standby/latest.sqlite")
EXPORTACAO = os.environ.get("ALERTAS_EXPORTACAO", f"{FLOW}/.ultima-exportacao")
# Três falhas seguidas são uns 10 minutos: um deploy ou uma mudança de DNS
# (2 minutos de 502) não dão email.
FALHAS = 3
# Quatro cópias falhadas. Menos do que isto apanhava qualquer soluço da rede.
MINUTOS_SEM_COPIA = 60


def responde(url):
    try:
        pedido = urllib.request.Request(url, headers={"User-Agent": "flow-alertas"})
        with urllib.request.urlopen(pedido, timeout=15) as r:
            return r.status == 200
    except Exception:
        return False


def idade(caminho):
    """Minutos desde a última escrita, ou None se o ficheiro não existe."""
    try:
        return int((time.time() - os.stat(caminho).st_mtime) / 60)
    except FileNotFoundError:
        return None


def app_a_correr():
    r = subprocess.run(
        ["docker", "inspect", "-f", "{{.State.Running}}", "flow-app"],
        capture_output=True, text=True)
    return r.stdout.strip() == "true"


def verificar():
    """Devolve {nome: (há problema, falhas precisas, assunto, texto)}."""
    if PAPEL == "vps":
        # Com a app parada aqui, a produção está no Pi e é normal não copiar.
        if not app_a_correr():
            return {}
        i = idade(EXPORTACAO)
        return {"exportacao": (
            i is None or i > MINUTOS_SEM_COPIA, 1,
            "O Pi deixou de ir buscar as cópias",
            f"A última cópia pedida pelo Pi foi há {i} minutos.\n\n"
            "O site continua no VPS. Se o VPS se perder agora, o Pi arranca com "
            "dados antigos.\nVer se o Pi está ligado e com internet:\n\n"
            "  ssh flow-pi 'sudo flow-standby estado; tail /var/log/flow-standby.log'\n")}

    # Sem internet no Pi não se sabe se o site caiu, nem havia como avisar.
    if not any(responde(u) for u in ("https://www.google.com/generate_200",
                                     "https://one.one.one.one/")):
        print(time.strftime("%FT%T"), "sem internet: nao verifico")
        return {}
    r = {"site": (
        not responde(SITE), FALHAS,
        "O Flow não está a responder",
        f"{SITE} falhou {FALHAS} verificações seguidas.\n\n"
        "Se o VPS se perdeu mesmo, põe o Pi a servir o site:\n\n"
        "  ssh flow-pi-lan        (flow-pi, fora de casa)\n"
        "  sudo flow-standby activar\n\n"
        "Se o VPS ainda estiver vivo, arranja-se lá primeiro: duas bases a "
        "receber escritas não se juntam.\n")}
    if not os.path.exists(f"{FLOW}/standby/ACTIVO"):
        i = idade(COPIA)
        r["copia"] = (
            i is None or i > MINUTOS_SEM_COPIA, 1,
            "As cópias do Flow para o Pi pararam",
            f"A cópia mais recente no Pi tem {i} minutos.\n\n"
            "Ver porquê:\n\n  ssh flow-pi 'tail /var/log/flow-standby.log'\n")
    return r


def ler_env():
    env = {}
    with open(f"{FLOW}/.env") as f:
        for linha in f:
            linha = linha.strip()
            if linha and not linha.startswith("#") and "=" in linha:
                k, v = linha.split("=", 1)
                v = v.strip()
                if len(v) > 1 and v[0] == v[-1] and v[0] in "'\"":
                    v = v[1:-1]
                env[k.strip()] = v
    return env


def mandar(assunto, texto):
    if os.environ.get("ALERTAS_SEM_EMAIL"):
        print(f"[email] {assunto}")
        return
    e = ler_env()
    m = EmailMessage()
    m["Subject"] = f"[Flow] {assunto}"
    m["From"] = e.get("SMTP_FROM") or e["SMTP_USER"]
    m["To"] = e["ADMIN_EMAIL"]
    m.set_content(f"{texto}\nEnviado pelo {'Pi' if PAPEL == 'pi' else 'VPS'}, "
                  f"{time.strftime('%d/%m/%Y %H:%M %Z')}.\n")
    porta = int(e.get("SMTP_PORT") or 587)
    tls = ssl.create_default_context()
    if porta == 465:
        s = smtplib.SMTP_SSL(e["SMTP_HOST"], porta, timeout=30, context=tls)
    else:
        s = smtplib.SMTP(e["SMTP_HOST"], porta, timeout=30)
        s.starttls(context=tls)
    with s:
        s.login(e["SMTP_USER"], e["SMTP_PASS"])
        s.send_message(m)


def main():
    if "--teste" in sys.argv:
        mandar("Teste dos alertas", "Se estás a ler isto, os alertas chegam.\n")
        print("teste enviado")
        return
    try:
        with open(ESTADO) as f:
            estado = json.load(f)
    except (FileNotFoundError, ValueError):
        estado = {}
    erro = None
    for nome, (mau, precisas, assunto, texto) in verificar().items():
        e = estado.setdefault(nome, {"falhas": 0, "avisado": False})
        e["falhas"] = e["falhas"] + 1 if mau else 0
        try:
            # "avisado" só muda depois de o email sair: se falhar, a próxima
            # verificação volta a tentar.
            if mau and e["falhas"] >= precisas and not e["avisado"]:
                mandar(assunto, texto)
                e["avisado"] = True
                print(time.strftime("%FT%T"), "ALERTA:", assunto)
            elif not mau and e["avisado"]:
                mandar(f"Resolvido: {assunto}", "Voltou ao normal.\n")
                e["avisado"] = False
                print(time.strftime("%FT%T"), "resolvido:", assunto)
        except Exception as x:
            erro = f"{time.strftime('%FT%T')} email NAO saiu: {type(x).__name__}"
    os.makedirs(os.path.dirname(ESTADO), exist_ok=True)
    with open(ESTADO + ".tmp", "w") as f:
        json.dump(estado, f)
    os.replace(ESTADO + ".tmp", ESTADO)
    if erro:
        sys.exit(erro)


main()
