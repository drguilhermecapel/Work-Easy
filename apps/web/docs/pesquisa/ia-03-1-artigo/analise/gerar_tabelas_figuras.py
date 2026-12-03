#!/usr/bin/env python3
"""Gera as tabelas e figuras do artigo IA-03.1 a partir das saídas brutas versionadas.

Entrada: artefatos/saidas-brutas/<conjunto>.json, produzidos por
  node --experimental-transform-types scripts/diagnose-occupation-search.ts <conjunto>
(executado em apps/web). Nenhuma regra ou conjunto novo é avaliado aqui: o script só
reorganiza contagens já produzidas e calcula intervalos de Wilson.

Uso (a partir desta pasta):  python3 -I analise/gerar_tabelas_figuras.py
Dependência opcional: matplotlib (figuras). Sem ela, só as tabelas são geradas.
"""
from __future__ import annotations

import csv
import hashlib
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "artefatos" / "saidas-brutas"
TAB = ROOT / "tabelas"
FIG = ROOT / "figuras"
SUP = ROOT / "suplemento"

# Ordem cronológica de criação (commit em main). Fonte: git log, ver 01-protocolo-reconciliado.md.
SETS = [
    ("initial", "S1 Inicial", "2026-12-01 12:06", "ddfc0b4"),
    ("qa", "S2 QA", "2026-12-01 12:06", "ddfc0b4"),
    ("validation", "S3 Validação", "2026-12-02 18:22", "4115ef5"),
    ("intent", "S4 Intenção", "2026-12-02 23:04", "b2860b5"),
    ("context", "S5 Contexto", "2026-12-03 10:57", "04e58be"),
    ("lessons", "S6 Aulas", "2026-12-03 12:07", "0eef1de"),
]
SET_INDEX = {key: i for i, (key, *_rest) in enumerate(SETS)}

# Cada regra: chave no JSON, rótulo, conjunto mais recente que existia quando a regra foi congelada
# (inclusive o conjunto criado no mesmo commit). Conjuntos posteriores contam como "posteriores".
RULES = [
    ("web", "A0 Busca web publicada", "qa"),
    ("server_candidates", "A1 Candidatos do servidor (até 20)", "qa"),
    ("web_with_lexical_fallback", "A2 A0 + A1 quando vazia", "qa"),
    ("web_with_limited_lexical_fallback", "A3 A2 com >=2 termos distintos", "qa"),
    ("web_with_catalog_phrase_fallback", "A4 A0 + expressão contígua", "qa"),
    ("web_with_catalog_phrase_terms_fallback", "A5 A0 + expressão em qualquer ordem", "qa"),
    ("web_with_supported_phrase_fallback", "H1 A0 + expressão com suporte e abstenção", "validation"),
    ("web_with_supported_phrase_and_intent_guard", "H2 H1 + guarda de intenção", "intent"),
    ("web_with_focused_lexical_fallback", "H3 Contexto e termos curtos", "context"),
    ("web_with_lesson_topic_fallback", "H4 H3 + tema de aulas", "lessons"),
]


def wilson(k: int, n: int, z: float = 1.959963984540054) -> tuple[float, float]:
    if n == 0:
        return (float("nan"), float("nan"))
    p = k / n
    den = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / den
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / den
    return (max(0.0, centre - half), min(1.0, centre + half))


def fmt(k: int, n: int) -> str:
    if n == 0:
        return "—"
    lo, hi = wilson(k, n)
    return f"{k}/{n} ({100*k/n:.0f}%; IC95% {100*lo:.0f}–{100*hi:.0f})"


def load() -> dict:
    data = {}
    for key, *_ in SETS:
        path = RAW / f"{key}.json"
        data[key] = json.loads(path.read_text(encoding="utf-8"))
    return data


def md_table(header: list[str], rows: list[list[str]]) -> str:
    out = ["| " + " | ".join(header) + " |", "|" + "|".join("---" for _ in header) + "|"]
    out += ["| " + " | ".join(r) + " |" for r in rows]
    return "\n".join(out) + "\n"


def write_csv(path: Path, header: list[str], rows: list[list]) -> None:
    with path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(header)
        w.writerows(rows)


def pooled(data: dict, rule: str, keys: list[str]) -> dict:
    agg = dict(clear=0, top1=0, top3=0, anyk=0, empty=0, amb=0, exposed=0)
    for k in keys:
        e = data[k][rule]
        agg["clear"] += e["determinate"]
        agg["top1"] += e["matched_first"]
        agg["top3"] += e["matched_first_three"]
        agg["anyk"] += e["matched_any"]
        agg["empty"] += e["determinate_empty"]
        agg["amb"] += e["ambiguous"]
        agg["exposed"] += e["ambiguous_with_results"]
    return agg


def main() -> None:
    for d in (TAB, FIG, SUP):
        d.mkdir(exist_ok=True)
    data = load()

    # Integridade: catálogo único e sha256 das saídas.
    sizes = {data[k]["catalog_size"] for k in data}
    assert sizes == {1710}, sizes
    manifest = [[f"{k}.json", hashlib.sha256((RAW / f"{k}.json").read_bytes()).hexdigest()] for k, *_ in SETS]
    write_csv(SUP / "S0_sha256_saidas_brutas.csv", ["arquivo", "sha256"], manifest)

    # Tabela 1: inventário dos conjuntos e grupos.
    rows, csv_rows = [], []
    for key, label, created, commit in SETS:
        cases = data[key]["cases"]
        clear = sum(1 for c in cases if c["expected"])
        groups: dict[str, int] = {}
        for c in cases:
            groups[c["group"]] = groups.get(c["group"], 0) + 1
        multi = sum(1 for c in cases if len(c["expected"]) > 1)
        gtxt = "; ".join(f"{g} {n}" for g, n in groups.items())
        rows.append([label, created, f"`{commit}`", str(len(cases)), str(clear), str(len(cases) - clear), str(multi), gtxt])
        csv_rows.append([label, created, commit, len(cases), clear, len(cases) - clear, multi, gtxt])
    tot = sum(len(data[k]["cases"]) for k in data)
    totc = sum(1 for k in data for c in data[k]["cases"] if c["expected"])
    rows.append(["Total", "", "", str(tot), str(totc), str(tot - totc), "", ""])
    hdr = ["Conjunto", "Criado (BRT)", "Commit", "Consultas", "Intenção única", "Sem intenção única", "Rótulos com >1 ocupação aceita", "Grupos"]
    (TAB / "tabela1_conjuntos.md").write_text(md_table(hdr, rows), encoding="utf-8")
    write_csv(TAB / "tabela1_conjuntos.csv", hdr, csv_rows)

    # Tabela 2: todas as regras x todos os conjuntos (desfechos pré-especificados em O20).
    hdr2 = ["Regra", "Conjunto", "Papel", "Acerto top-1", "Acerto top-3", "Acerto em toda a lista", "Intenção única sem resultado", "Sem intenção única com sugestão"]
    rows2, csv2 = [], []
    for rkey, rlabel, frozen in RULES:
        for skey, slabel, *_ in SETS:
            e = data[skey][rkey]
            role = "desenvolvimento" if SET_INDEX[skey] <= SET_INDEX[frozen] else "posterior"
            n, a = e["determinate"], e["ambiguous"]
            rows2.append([rlabel, slabel, role, f"{e['matched_first']}/{n}", f"{e['matched_first_three']}/{n}", f"{e['matched_any']}/{n}", f"{e['determinate_empty']}/{n}", f"{e['ambiguous_with_results']}/{a}"])
            csv2.append([rlabel, slabel, role, e["matched_first"], e["matched_first_three"], e["matched_any"], n, e["determinate_empty"], e["ambiguous_with_results"], a])
    (TAB / "tabela2_regras_por_conjunto.md").write_text(md_table(hdr2, rows2), encoding="utf-8")
    write_csv(TAB / "tabela2_regras_por_conjunto.csv",
              ["regra", "conjunto", "papel", "top1", "top3", "toda_lista", "n_intencao_unica", "vazia", "exposicao", "n_sem_intencao_unica"], csv2)

    # Tabela 3: desenvolvimento vs posterior (organização post hoc, descritiva).
    hdr3 = ["Regra", "Conjuntos de desenvolvimento", "Top-3 (desenvolvimento)", "Exposição (desenvolvimento)", "Top-3 (posteriores)", "Exposição (posteriores)"]
    rows3, csv3, fig_rows = [], [], []
    for rkey, rlabel, frozen in RULES:
        dev = [k for k, *_ in SETS if SET_INDEX[k] <= SET_INDEX[frozen]]
        later = [k for k, *_ in SETS if SET_INDEX[k] > SET_INDEX[frozen]]
        d, l = pooled(data, rkey, dev), pooled(data, rkey, later)
        rows3.append([rlabel, ", ".join(f"S{SET_INDEX[k]+1}" for k in dev), fmt(d["top3"], d["clear"]), fmt(d["exposed"], d["amb"]),
                      fmt(l["top3"], l["clear"]), fmt(l["exposed"], l["amb"])])
        csv3.append([rlabel, "|".join(dev), d["top3"], d["clear"], d["exposed"], d["amb"], l["top3"], l["clear"], l["exposed"], l["amb"]])
        fig_rows.append((rlabel.split(" ")[0], d, l))
    (TAB / "tabela3_desenvolvimento_vs_posteriores.md").write_text(md_table(hdr3, rows3), encoding="utf-8")
    write_csv(TAB / "tabela3_desenvolvimento_vs_posteriores.csv",
              ["regra", "conjuntos_desenvolvimento", "top3_dev", "n_dev", "exp_dev", "amb_dev", "top3_post", "n_post", "exp_post", "amb_post"], csv3)

    # Tabela 5: comparação pareada com A0 nas mesmas consultas (desenvolvimento vs posteriores).
    case_key = {"web": "web", "server_candidates": "candidates",
                "web_with_supported_phrase_fallback": "supportedPhraseFallback",
                "web_with_supported_phrase_and_intent_guard": "intentGuardedFallback",
                "web_with_focused_lexical_fallback": "focusedFallback",
                "web_with_lesson_topic_fallback": "lessonAwareFallback"}
    hdr5 = ["Regra", "Recorte", "Intenção única: só a regra acerta top-3", "Só A0 acerta", "Ambas", "Nenhuma",
            "Sem intenção única: regra sugere", "A0 sugere"]
    rows5 = []
    for rkey, rlabel, frozen in RULES:
        if rkey not in case_key or rkey == "web":
            continue
        for part, keys in (("desenvolvimento", [k for k, *_ in SETS if SET_INDEX[k] <= SET_INDEX[frozen]]),
                           ("posteriores", [k for k, *_ in SETS if SET_INDEX[k] > SET_INDEX[frozen]])):
            if not keys:
                continue
            only_r = only_a = both = none = exp_r = exp_a = amb = 0
            for k in keys:
                for c in data[k]["cases"]:
                    r, a = c[case_key[rkey]], c["web"]
                    if c["expected"]:
                        hr = any(s in r[:3] for s in c["expected"])
                        ha = any(s in a[:3] for s in c["expected"])
                        only_r += hr and not ha
                        only_a += ha and not hr
                        both += hr and ha
                        none += not hr and not ha
                    else:
                        amb += 1
                        exp_r += bool(r)
                        exp_a += bool(a)
            rows5.append([rlabel, f"{part} ({', '.join(f'S{SET_INDEX[k]+1}' for k in keys)})", str(only_r), str(only_a), str(both), str(none),
                          f"{exp_r}/{amb}", f"{exp_a}/{amb}"])
    (TAB / "tabela5_pareada_vs_A0.md").write_text(md_table(hdr5, rows5), encoding="utf-8")

    # Tabela 4: todas as 122 consultas agrupadas (A0, A1, H4) — desempenho agregado.
    allk = [k for k, *_ in SETS]
    hdr4 = ["Regra", "Top-1", "Top-3", "Toda a lista", "Intenção única sem resultado", "Sem intenção única com sugestão"]
    rows4 = []
    for rkey, rlabel, _ in RULES:
        p = pooled(data, rkey, allk)
        rows4.append([rlabel, fmt(p["top1"], p["clear"]), fmt(p["top3"], p["clear"]), fmt(p["anyk"], p["clear"]), fmt(p["empty"], p["clear"]), fmt(p["exposed"], p["amb"])])
    (TAB / "tabela4_agregado_122_consultas.md").write_text(md_table(hdr4, rows4), encoding="utf-8")

    # Suplemento S1: resultado por consulta (A0, A1, H1–H4), com rótulo.
    sup_rows = []
    for skey, slabel, *_ in SETS:
        for c in data[skey]["cases"]:
            def hit(lst: list[str]) -> str:
                if not c["expected"]:
                    return "exposição" if lst else "abstenção"
                return "acerto top-3" if any(s in lst[:3] for s in c["expected"]) else ("vazia" if not lst else "erro")
            sup_rows.append([slabel, c["id"], c["group"], c["text"], "|".join(c["expected"]) or "(nenhuma)",
                             "|".join(c["web"][:3]), "|".join(c["candidates"][:3]),
                             hit(c["web"]), hit(c["candidates"]), hit(c["supportedPhraseFallback"]),
                             hit(c["intentGuardedFallback"]), hit(c["focusedFallback"]), hit(c["lessonAwareFallback"])])
    write_csv(SUP / "S1_resultados_por_consulta.csv",
              ["conjunto", "id", "grupo", "texto_sintetico", "rotulo_aceito", "A0_top3", "A1_top3", "A0", "A1", "H1", "H2", "H3", "H4"], sup_rows)

    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
    except ImportError:
        print("matplotlib ausente: figuras não geradas")
        return

    # Figura 1: desenvolvimento vs posteriores, top-3 e exposição, com IC de Wilson.
    plt.rcParams.update({"font.size": 9, "font.family": "DejaVu Sans"})
    fig, axes = plt.subplots(1, 2, figsize=(9.2, 3.6), sharey=True)
    names = [r[0] for r in fig_rows]
    ypos = list(range(len(names)))[::-1]
    colors = {"dev": "#4C6A92", "post": "#C8553D"}
    for ax, metric, num, den, title in (
        (axes[0], "top3", "top3", "clear", "Acerto entre as 3 primeiras\n(consultas com intenção única)"),
        (axes[1], "exp", "exposed", "amb", "Sugestão exibida\n(consultas sem intenção única)"),
    ):
        for (name, d, l), y in zip(fig_rows, ypos):
            for stats, off, key in ((d, 0.17, "dev"), (l, -0.17, "post")):
                n = stats[den]
                if n == 0:
                    continue
                p = stats[num] / n
                lo, hi = wilson(stats[num], n)
                ax.errorbar(p, y + off, xerr=[[max(0.0, p - lo)], [max(0.0, hi - p)]], fmt="o", color=colors[key], ms=4, capsize=2, lw=1)
                ax.text(1.02, y + off, f"{stats[num]}/{n}", va="center", fontsize=7, color=colors[key], transform=ax.get_yaxis_transform())
        ax.set_xlim(0, 1)
        ax.set_title(title, fontsize=9)
        ax.grid(axis="x", color="#ddd", lw=0.6)
        ax.set_xlabel("Proporção (IC95% de Wilson)")
    axes[0].set_yticks(ypos, names)
    axes[0].plot([], [], "o", color=colors["dev"], label="Conjuntos de desenvolvimento")
    axes[0].plot([], [], "o", color=colors["post"], label="Conjuntos criados após congelar a regra")
    fig.legend(loc="lower center", ncol=2, frameon=False, fontsize=8)
    fig.tight_layout(rect=(0, 0.08, 0.95, 1))
    fig.savefig(FIG / "figura1_desenvolvimento_vs_posteriores.png", dpi=200)
    fig.savefig(FIG / "figura1_desenvolvimento_vs_posteriores.pdf")
    plt.close(fig)

    # Figura 2: compromisso cobertura x exposição nas 122 consultas.
    fig, ax = plt.subplots(figsize=(5.2, 4.0))
    for rkey, rlabel, _ in RULES:
        p = pooled(data, rkey, allk)
        x, y = p["exposed"] / p["amb"], p["top3"] / p["clear"]
        ax.plot(x, y, "o", color="#4C6A92" if rlabel.startswith("A") else "#C8553D", ms=5)
        ax.annotate(rlabel.split(" ")[0], (x, y), textcoords="offset points", xytext=(5, 3), fontsize=8)
    ax.set_xlabel(f"Sugestão exibida sem intenção única (n={pooled(data, 'web', allk)['amb']})")
    ax.set_ylabel(f"Acerto top-3 com intenção única (n={pooled(data, 'web', allk)['clear']})")
    ax.set_xlim(-0.03, 1.03)
    ax.set_ylim(0, 1)
    ax.grid(color="#eee", lw=0.6)
    ax.set_title("Todas as 122 consultas sintéticas (inclui dados de desenvolvimento)", fontsize=8.5)
    fig.tight_layout()
    fig.savefig(FIG / "figura2_cobertura_vs_exposicao.png", dpi=200)
    fig.savefig(FIG / "figura2_cobertura_vs_exposicao.pdf")
    plt.close(fig)
    print("ok")


if __name__ == "__main__":
    main()
