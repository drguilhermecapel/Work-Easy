"""Gera os cartazes, os cartões e a imagem de indicação do WorkEasy. Os textos vêm de textos.json; o passo a passo, de LEIA-ME.md.
Uso: python3 gerar.py SAIDA            refaz tudo em SAIDA, uma pasta fora do repositório
     python3 gerar.py SAIDA a c        refaz só as peças pedidas (a b c d e)"""
import html, re, sys
from base import *
import desenhos as D

NB = '\u00a0'
TINTA, AZUL, FORTE, CINZA, CLARO = '#000', '#3e5ce5', '#2f4bd0', '#000', '#eef1fd'


# ---------- texto ----------
CURTAS = re.compile(r'(?<![\w“])(a|o|e|é|as|os|à|ao|de|da|do|das|dos|em|no|na|com|ou|que|um|uma) ', re.I)


def tx(t, junto=(), forte=(), solta=False):
    """Texto do JSON, sem mudar nada. Só cuida da quebra de linha: `junto` não se separa, e palavra curta (e, de, com...)
    não fica solta no fim da linha, a menos que `solta`. `forte` engrossa os trechos citados."""
    esc = lambda s: html.escape(s, quote=False)
    fixo = lambda s: s.replace(' ', NB)
    t = esc(t)
    for j in junto: t = t.replace(esc(j), fixo(esc(j)))
    if not solta: t = CURTAS.sub(lambda m: m[1] + NB, t)
    t = re.sub(r'\(11\)[ \u00a0]99759-4545\.?', lambda m: f'<span style="white-space:nowrap">{m[0]}</span>', t)
    for f in sorted(forte, key=len, reverse=True):
        t = re.sub(re.escape(esc(f)).replace('\\ ', f'[ {NB}]'), lambda m: f'<b>{m[0]}</b>', t, count=1)
    return t


def duas(t, corte, junto=()):
    """Quebra o título ou a chamada em `corte`, se o trecho ainda existir no texto."""
    a, m, b = t.partition(corte)
    return f'{tx((a + m).rstrip(), junto)}<br>{tx(b.lstrip(), junto)}' if m and b else tx(t, junto)


def lh(pt, k):
    """Entrelinha em pixel inteiro. O Chromium arredonda a posição de cada linha; sem isto o miúdo sai com linhas desiguais."""
    return f'{round(pt * 96 / 72 * k)}px'


def svg(conteudo, larg, alt, lm, am, classe=''):
    return f'<svg class="{classe}" viewBox="0 0 {larg} {alt}" style="width:{lm};height:{am};display:block;overflow:visible" aria-hidden="true">{conteudo}</svg>'


BASE = f'''{FONTES}
*{{box-sizing:border-box;margin:0;padding:0}}
body{{font-family:Inter;color:{TINTA};font-weight:400;-webkit-print-color-adjust:exact;font-feature-settings:"calt" 0}}
b{{font-weight:700}}
.titulo{{font-weight:800;letter-spacing:-.03em;line-height:1;white-space:nowrap}}
.marca{{font-weight:700;color:{AZUL};letter-spacing:-.01em;line-height:1}}
.empresa,.sigla{{color:{CINZA};line-height:1;white-space:nowrap}}
'''


# ---------- cartaz para profissionais (A5 e A4) ----------
def cena(m):
    """Balde sobre "Diarista", ferro sobre "passadeira?", vassoura no meio. Medidas em 0,1 mm; c = (x, escala) de cada peça."""
    P, piso = m['traco'] * 10, m['piso'] * 10
    f = P * .62
    (bx, bk), (vx, vk, cabo, giro), (fx, fk) = m['balde'], m['vassoura'], m['ferro']
    s = D.g(D.vassoura(P / vk, f / vk, cabo=cabo), vx, piso - P / 2 - (cabo + 190) * vk, vk, giro, 86, cabo + 200)
    s += D.g(D.balde(P / bk, f / bk), bx, piso - P / 2 - 347 * bk, bk)
    fy = piso - P / 2 - 292 * fk
    s += D.g(D.ferro(P / fk, f / fk), fx, fy, fk)
    s += D.g(D.linha('M51 86C31 64 67 44 48 18M104 53C81 26 123 3 101 -28M165 20C143 -4 182 -25 162 -53', TINTA, P / fk), fx, fy, fk)
    s += ''.join(D.bolha(bx + x * bk, piso - P / 2 + y * bk, r * bk, P, f) for x, y, r in m['bolhas'])
    return s


def cartaz_prof(m, canal='portaria'):
    """m: medidas em mm e pt."""
    X = T['cartaz_profissional']
    ic = (D.ic_cadastro, D.ic_preco_dias, D.ic_escolha)
    pontos = ''.join(f'<li>{svg(ic[i % 3](), 100, 100, m["ic"], m["ic"])}<span>{tx(p, solta=True)}</span></li>' for i, p in enumerate(X['pontos']))
    # o fio sai do ferro, desce e vira a moldura do QR (10 = 1 mm)
    P, L, Q, r = m['traco'] * 10, m['L'] * 10, m['moldura'] * 10, m['raio'] * 10
    dx, esq, topo, base = L - P / 2, L - Q + P / 2, m['qr_y'] * 10 + P / 2, (m['qr_y'] + m['moldura']) * 10 - P / 2
    fk = m['ferro'][1]; x0, y0 = m['ferro'][0] + 456 * fk, m['piso'] * 10 - P / 2 - 170 * fk
    fio = f'M{x0:.0f} {y0:.0f}' + m['fio'](x0, y0, dx, topo) + (
        f'V{base-r:.0f}Q{dx:.0f} {base:.0f} {dx-r:.0f} {base:.0f}H{esq+r:.0f}Q{esq:.0f} {base:.0f} {esq:.0f} {base-r:.0f}'
        f'V{topo+r:.0f}Q{esq:.0f} {topo:.0f} {esq+r:.0f} {topo:.0f}H{dx-r:.0f}Q{dx:.0f} {topo:.0f} {dx:.0f} {topo+r:.0f}')
    desenho = cena(m) + D.linha(fio, TINTA, P) + D.linha(f'M{x0-4:.0f} {y0:.0f}l{16*fk:.0f} -1', TINTA, P * 2.1)
    return f'''<h1 class="titulo">{tx(X["titulo"])}</h1>
<div class="esq"><p class="chamada">{duas(X["chamada"], "clientes ")}</p><ul>{pontos}</ul><p class="digite">{tx(X["digite"], ("workeasy.ia.br", "“Quero trabalhar”."), ("workeasy.ia.br", "“Quero trabalhar”"))}</p></div>
<div class="acao">{svg(D.ic_celular(), 62, 104, m["cel"], f'calc({m["cel"]} * 104 / 62)')}<p>{duas(X["acao"], "câmera ")}</p></div>
<div class="qrc">{qr_svg(T["qr"][canal], m["qr"])}</div>
<svg class="cena" viewBox="0 0 {L:.0f} {m["A"]*10:.0f}">{desenho}</svg>
<div class="miudo"><div><p>{tx(X["separe"], ("RG ou a CNH", "o CPF"), ("Separe o RG ou a CNH, o CPF e a certidão de antecedentes.",))}</p><p>{tx(X["aviso"], ("não garantimos", "Não é vaga"))}</p></div>
<p>{tx(X["taxa"], ("20 serviços", "10% de"), ("sem taxa.", "10% de cada serviço concluído"))}</p></div>
<div class="pe"><div class="topo"><span class="marca">{T["marca"]}</span><b class="contato">{tx(T["contato"])}</b></div><div class="lin"><span class="empresa">{tx(T["empresa"])}</span><span class="sigla">{T["sigla"][canal]}</span></div></div>'''


def css_prof(m):
    return f'''.folha{{position:absolute;width:{m["L"]}mm;height:{m["A"]}mm}}
.cena{{position:absolute;left:0;top:0;width:{m["L"]}mm;height:{m["A"]}mm;overflow:visible}}
h1{{position:absolute;left:{m["t_x"]}mm;top:{m["t_y"]}mm;font-size:{m["t"]}pt}}
.esq{{position:absolute;left:0;top:{m["z_y"]}mm;width:{m["esq"]}mm;height:{m["qr_y"]+m["moldura"]-m["z_y"]}mm;display:flex;flex-direction:column;justify-content:space-between}}
.chamada{{font-size:{m["ch"]}pt;font-weight:700;letter-spacing:-.012em;line-height:{lh(m["ch"], 1.22)};margin-top:-.2em}}
ul{{list-style:none;display:grid;gap:{m["gap"]}mm}} li{{display:flex;align-items:center;gap:{m["gi"]}mm;font-size:{m["pt"]}pt;font-weight:600;letter-spacing:-.005em;line-height:{lh(m["pt"], 1.2)}}} li span{{text-wrap:balance}} li svg{{flex:none}}
.digite{{font-size:{m["dg"]}pt;font-weight:500;line-height:{lh(m["dg"], 1.32)};margin-bottom:-.3em;text-wrap:balance}} .digite b{{color:{FORTE}}}
.acao{{position:absolute;left:{m["L"]-m["moldura"]}mm;top:{m["z_y"]}mm;display:flex;align-items:center;gap:{m["gi"]}mm;height:{m["qr_y"]-m["z_y"]-m["ga"]}mm}} .acao p{{font-size:{m["ac"]}pt;font-weight:800;letter-spacing:-.02em;line-height:{lh(m["ac"], 1.12)};color:{FORTE}}}
.qrc{{position:absolute;left:{m["L"]-m["moldura"]}mm;top:{m["qr_y"]}mm;width:{m["moldura"]}mm;height:{m["moldura"]}mm;display:grid;place-items:center}}
.miudo{{position:absolute;left:0;top:{m["m_y"]}mm;width:{m["L"]}mm;display:grid;grid-template-columns:{m["me"]}mm {m["moldura"]}mm;justify-content:space-between;font-size:{m["mi"]}pt;line-height:{lh(m["mi"], m["mlh"])};color:{TINTA}}} .miudo p{{text-wrap:pretty}} .miudo p+p{{margin-top:{m["mg"]}mm}}
.pe{{position:absolute;left:0;right:0;bottom:0}} .topo{{display:flex;justify-content:space-between;align-items:baseline}} .contato{{font-size:{m["dg"]}pt;line-height:1}} .marca{{font-size:{m["ma"]}pt}} .lin{{display:flex;justify-content:space-between;align-items:baseline;margin-top:{m["pg"]}mm;font-size:{m["em"]}pt}}
'''


def _fio_a5(x, y, dx, topo):
    return (f'C{x+52:.0f} {y-6:.0f} {dx+4:.0f} {y+24:.0f} {dx-4:.0f} {y+100:.0f}C{dx-14:.0f} {y+190:.0f} {dx-78:.0f} {y+232:.0f} {dx-66:.0f} {y+318:.0f}'
            f'C{dx-56:.0f} {y+392:.0f} {dx:.0f} {y+400:.0f} {dx:.0f} {y+500:.0f}')


A5 = dict(L=130.5, A=192, traco=1.1, t=31, t_x=-.6, t_y=55, z_y=71.4, esq=61.5, qr_y=84, moldura=64, raio=4, qr='60mm', cel='7.4mm', ga=2.2,
          ch=13.2, pt=12.9, ic='11mm', gi=3, gap=4.6, dg=10.8, ac=14.6, m_y=153, me=63.2, mi=9, mlh=1.36, mg=1.4, ma=14, pg=1.5, em=7.5,
          piso=52.4, balde=(14, 1.2), vassoura=(354, 1.056, 286, 11), ferro=(580, 1.37), fio=_fio_a5,
          bolhas=((238, -396, 23), (298, -358, 12), (185, -420, 8.5)))


def peca_a():
    for canal, nome in (('portaria', 'predio'), ('comercio', 'comercio')): meia_folha(canal, nome)


def meia_folha(canal, nome):
    m = A5
    css = BASE + css_prof(m) + '@page{size:297mm 210mm;margin:0} body{width:297mm;height:210mm;position:relative;overflow:hidden} .corte{position:absolute;left:148.5mm;top:0;height:210mm;border-left:.3mm dashed #7b8494;margin-left:-.15mm}'
    um = cartaz_prof(m, canal)
    imprimir(f'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Cartaz WorkEasy, meia folha</title><style>{css}</style><body><div class="folha" style="left:9mm;top:9mm">{um}</div><div class="corte"></div><div class="folha" style="left:157.5mm;top:9mm">{um}</div></body></html>', SAIDA / f'cartaz-{nome}-meia-folha.pdf')


# ---------- A4 com tirinhas ----------
def _fio_a4(x, y, dx, topo):
    return (f'C{x+110:.0f} {y-14:.0f} {dx-6:.0f} {y+6:.0f} {dx-14:.0f} {y+120:.0f}C{dx-24:.0f} {y+240:.0f} {x+76:.0f} {y+246:.0f} {x+86:.0f} {y+350:.0f}'
            f'C{x+98:.0f} {y+462:.0f} {dx:.0f} {y+440:.0f} {dx:.0f} {y+620:.0f}')


A4 = dict(L=192, A=225, traco=1.45, t=43.5, t_x=-.8, t_y=69.4, z_y=90.6, esq=103, qr_y=105.6, moldura=78, raio=5, qr='72mm', cel='8.6mm', ga=2.9,
          ch=21, pt=18.4, ic='14.6mm', gi=4.2, gap=5, dg=13.8, ac=18, m_y=188.6, me=108, mi=10, mlh=1.36, mg=1.6, ma=16, pg=1.8, em=8.5,
          piso=66, balde=(20, 1.54), vassoura=(498, 1.34, 300, 11), ferro=(815, 1.76), fio=_fio_a4,
          bolhas=((236, -390, 22), (296, -352, 11.5), (184, -408, 8.5)))
N, PASSO, X0, YV = 7, 28, 7, 239.2     # tirinhas: quantas, largura, começo e altura do varal (mm)


def varal():
    """Varal com prendedores: cada tirinha é uma peça pendurada."""
    corda = lambda x: YV + 2.6 * (1 - ((x - 105) / 98) ** 2)
    s = D.linha(f'M90 {corda(9)*10:.1f}' + ''.join(f'L{x*10} {corda(x)*10:.1f}' for x in range(10, 202)), TINTA, 9)
    bordas = [X0 + PASSO * i for i in range(N + 1)]
    for a, b in zip(bordas, bordas[1:]):
        a, b = max(a, 9.8), min(b, 200.2); ya, yb = corda(a) + .9, corda(b) + .9
        s += D.linha(f'M{a*10:.0f} {ya*10:.0f}Q{(a+b)*5:.0f} {(ya+yb)*5+34:.0f} {b*10:.0f} {yb*10:.0f}', TINTA, 7)
    for x in bordas:
        x = min(max(x, 10.2), 199.8); s += D.g(D.prendedor(7, 4.5), x * 10 - 13.5, corda(x) * 10 - 38, 1.35)
    corte = ''.join(f'<path d="M{x*10} {corda(x)*10+36:.0f}V2970" stroke="#5b6575" stroke-width="3.5" stroke-dasharray="14 11" fill="none"/>' for x in bordas[1:-1])
    return corte + s


def peca_b():
    m = A4; X = T['tirinha']
    tira = f'<div class="tira"><p class="t1">{duas(X["linha1"], "Diarista ou ")}</p><p class="t3">{tx(X["linha2"])}</p><p class="t2">{tx(X["linha3"])}</p>{qr_svg(T["qr"]["portaria"], "24mm", "Q")}</div>'
    css = BASE + css_prof(m) + f'''@page{{size:210mm 297mm;margin:0}} body{{width:210mm;height:297mm;position:relative;overflow:hidden}}
.varal{{position:absolute;left:0;top:0;width:210mm;height:297mm}} .tiras{{position:absolute;left:{X0}mm;bottom:10.8mm;display:grid;grid-template-columns:repeat({N},{PASSO}mm)}}
.tira{{text-align:center;font-size:8.8pt;line-height:15px;font-weight:500}} .tira svg{{margin:0 auto}} .t1{{font-weight:700;letter-spacing:-.01em;font-size:9.6pt;line-height:15px;margin-bottom:.5mm}} .t3{{font-weight:700;color:{FORTE};font-size:9.1pt}} .t2{{font-weight:600;white-space:nowrap}}'''
    imprimir(f'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Cartaz A4 com tirinhas</title><style>{css}</style><body><div class="folha" style="left:9mm;top:9mm">{cartaz_prof(m)}</div>'
             f'<svg class="varal" viewBox="0 0 2100 2970">{varal()}</svg><div class="tiras">{tira * N}</div></body></html>', SAIDA / 'cartaz-predio-com-tirinhas.pdf')


# ---------- cartaz para clientes (A5) ----------
def peca_e():
    X = T['cartaz_clientes']
    ic = (D.ic_documento, D.ic_preco, D.ic_escolha)
    P, f, lado, folha = 11, 7, 652, 192
    jx, jy, piso = (1305 - lado) / 2, 582, 1414
    s = D.telhado(1305, 150, 13, 3, P, f) + D.janela(jx, jy, lado, folha, 32, P, f)
    x0, x1, y0 = 112, jx + lado + 150, jy + lado
    s += D.forma(f'M{x0} {y0}H{x1}Q{x1+10} {y0} {x1+10} {y0+10}V{y0+32}Q{x1+10} {y0+42} {x1} {y0+42}H{x0}Q{x0-10} {y0+42} {x0-10} {y0+32}V{y0+10}Q{x0-10} {y0} {x0} {y0}Z', D.BRANCO, P)
    # vassoura encostada, camisa passada na veneziana, balde no chão
    kv = .98; cabo = 612; vx = 14; vy = piso - P / 2 - (cabo + 190) * kv
    s += D.g(D.halo(f'M86 6V{cabo}M40 {cabo+40}L10 {cabo+180}Q86 {cabo+196} 162 {cabo+180}L132 {cabo+40}Z', 42) + D.vassoura(P / kv, f / kv, cabo=cabo), vx, vy, kv, 10.5, 86, cabo + 200)
    kc = 1.0; s += D.g(D.halo(D.HALO_CAMISA, 34) + D.camisa(P * .9, f), jx + lado + 14, jy + 40, kc)
    kb = .66; s += D.g(D.balde(P / kb, f / kb), 1305 - 304 * kb, piso - P / 2 - 347 * kb, kb)
    pontos = ''.join(f'<li>{svg(ic[i % 3](), 100, 100, "24px", "24px")}<span>{tx(p)}</span></li>' for i, p in enumerate(X['pontos']))
    um = f'''<h1 class="titulo">{duas(X["titulo"], "diarista ")}</h1><p class="chamada">{tx(X["chamada"], ("São Paulo",))}</p>
<div class="qrc" style="left:{jx/10}mm;top:{jy/10}mm;width:{lado/10}mm;height:{lado/10}mm">{qr_svg(T["qr"]["clientes"], "61.5mm")}</div>
<svg class="cena" viewBox="0 0 1305 1920">{s}</svg>
<div class="acao">{duas(X["acao"], "câmera ")}</div>
<p class="digite">{tx(X["digite"], ("workeasy.ia.br",), ("workeasy.ia.br",))}</p>
<ul>{pontos}</ul><p class="aviso">{tx(X["aviso"])}</p>
<div class="pe"><div class="topo"><span class="marca">{T["marca"]}</span><b class="contato">{tx(T["contato"])}</b></div><div class="lin"><span class="empresa">{tx(T["empresa"])}</span><span class="sigla">{T["sigla"]["clientes"]}</span></div></div>'''
    css = BASE + f'''@page{{size:297mm 210mm;margin:0}} body{{width:297mm;height:210mm;position:relative;overflow:hidden}}
.corte{{position:absolute;left:148.35mm;top:0;height:210mm;border-left:.3mm dashed #7b8494}} .folha{{position:absolute;top:9mm;width:130.5mm;height:192mm}} .cena{{position:absolute;left:0;top:0;width:130.5mm;height:192mm;overflow:visible}}
h1{{position:absolute;top:16.8mm;left:0;right:0;text-align:center;font-size:37pt;line-height:50px}} .chamada{{position:absolute;top:45.4mm;left:0;right:0;text-align:center;font-size:12.6pt;font-weight:600;letter-spacing:-.01em;white-space:nowrap}}
.qrc{{position:absolute;display:grid;place-items:center}}
.acao{{position:absolute;top:129.4mm;left:0;right:0;text-align:center;font-size:15pt;line-height:22px;font-weight:800;letter-spacing:-.02em;color:{FORTE}}}
.digite{{position:absolute;top:143.6mm;left:0;right:0;text-align:center;font-size:10.8pt;font-weight:500}} .digite b{{color:{FORTE}}}
ul{{position:absolute;top:151.6mm;left:0;list-style:none;display:grid;gap:4px}} li{{display:flex;gap:2.8mm;align-items:center;font-size:11.6pt;font-weight:600;line-height:1.2;letter-spacing:-.005em}} li svg{{flex:none}}
.aviso{{position:absolute;top:175mm;left:0;right:0;font-size:9pt}} .pe{{position:absolute;left:0;right:0;bottom:0}} .topo{{display:flex;justify-content:space-between;align-items:baseline}} .contato{{font-size:10.8pt;line-height:1}} .marca{{font-size:13pt}} .lin{{display:flex;justify-content:space-between;margin-top:1.6mm;font-size:7.5pt}}'''
    imprimir(f'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Cartaz para clientes</title><style>{css}</style><body><div class="folha" style="left:9mm">{um}</div><div class="corte"></div><div class="folha" style="left:157.5mm">{um}</div></body></html>', SAIDA / 'cartaz-clientes.pdf')


# ---------- cartões 90 x 50 mm, 10 por folha ----------
def peca_c():
    for canal in ('indicacao', 'portaria'): cartoes(canal)


def cartoes(canal):
    X, V = T['cartao_frente'], T['cartao_verso']
    # cena pequena: traço de 0,42 mm e menos detalhe
    P, f, piso = 4.2, 2.8, 146
    kb, kv, kf = .305, .27, .356
    s = D.g(D.vassoura(P / kv, f / kv, cabo=196), 158, piso - P / 2 - 386 * kv, kv, 11, 86, 396)
    s += D.g(D.balde(P / kb, f / kb), 44, piso - P / 2 - 347 * kb, kb)
    s += D.bolha(142, 50, 7.5, P, f) + D.bolha(158, 64, 4, P, f)
    s += D.g(D.ferro(P / kf, f / kf) + D.linha('M40 112C24 94 54 76 38 54M96 76C78 54 112 34 94 8', TINTA, P / kf), 300, piso - P / 2 - 292 * kf, kf)
    y = piso - P / 2 - 170 * kf; x = 300 + 456 * kf
    s += D.linha(f'M{x-1:.1f} {y:.1f}h6', TINTA, P * 2) + D.linha(f'M{x+4:.1f} {y:.1f}C{x+44:.1f} {y-6:.1f} {x+46:.1f} {y+34:.1f} {x+26:.1f} {y+44:.1f}S{x+30:.1f} {piso-P/2:.1f} {x+62:.1f} {piso-P/2:.1f}', TINTA, P)
    ic = (D.ic_cadastro, D.ic_preco_dias)
    pts = ''.join(f'<li>{svg(ic[i % 2](8), 100, 100, "3.7mm", "3.7mm")}{tx(p)}</li>' for i, p in enumerate(X['pontos']))
    frente = f'''<svg class="mini" viewBox="0 0 900 500">{s}</svg><h2 class="titulo">{tx(X["titulo"])}</h2><p class="chamada">{duas(X["chamada"], "clientes ")}</p><ul>{pts}</ul>
<div class="qc">{qr_svg(T["qr"][canal], "28.6mm", "Q")}</div><p class="ac">{tx(X["acao"])}</p><p class="dg">{tx(X["digite"])}</p>
<p class="miudo">{tx(X["miudo"], ("20 serviços", "10% de"), ("sem taxa", "10% de cada serviço concluído"))}</p><p class="empresa">{tx(T["empresa"])}</p><span class="sigla">{T["sigla"][canal]}</span>'''
    passos = ''.join(f'<li><i>{i}</i><span>{tx(p, ("RG ou CNH",), ("“Prestar serviços”",))}</span></li>' for i, p in enumerate(V['passos'], 1))
    # o recado "passe este cartão" é um cartão pendurado no varal
    varalzinho = svg(D.linha('M-70 7Q165 24 330 5', TINTA, 3.4) + D.forma('M9 17H321Q330 17 330 26V123Q330 132 321 132H9Q0 132 0 123V26Q0 17 9 17Z', '#fff', 3.4)
                     + D.g(D.prendedor(8, 6), 7, 1.5, .5) + D.g(D.prendedor(8, 6), 313, 1.5, .5), 330, 134, '32.8mm', '13.32mm', 'vz')
    verso = f'''<div class="va"><h2 class="titulo">{tx(V["titulo"])}</h2><ol>{passos}</ol><p class="digite">{tx(V["digite"], ("workeasy.ia.br", "“Quero trabalhar”."), ("workeasy.ia.br", "“Quero trabalhar”"))}</p></div>
<div class="vb"><div class="passe">{varalzinho}<p>{duas(V["passe"], "confiança? ", ("de confiança?",))}</p></div><p class="tx">{tx(V["taxa"], (), ("Avisamos antes de começar a cobrar.",))}</p><p class="duvida">{duas(V["duvida"], "WhatsApp ")}</p></div>'''
    # linhas de corte: na frente a grade inteira; no verso só as marcas de fora, para um pequeno desvio não aparecer
    xs, ys = [15 + 90 * i for i in range(3)], [23.5 + 50 * i for i in range(6)]
    lin = lambda d: f'<svg class="grade" viewBox="0 0 210 297"><path d="{d}" stroke="#8a93a3" stroke-width=".2" fill="none"/></svg>'
    cheia = lin(''.join(f'M{x} 17.5V279.5' for x in xs) + ''.join(f'M9 {y}H201' for y in ys))
    fora = lin(''.join(f'M{x} 17.5V22.5M{x} 274.5V279.5' for x in xs) + ''.join(f'M9 {y}H14M196 {y}H201' for y in ys))
    folha = lambda c, classe: f'<div class="gr">{"".join(f"<div class={classe}>{c}</div>" for _ in range(10))}</div>'
    css = BASE + f'''@page{{size:210mm 297mm;margin:0}} body{{width:210mm}} .pag{{position:relative;width:210mm;height:297mm;overflow:hidden;break-after:page}} .pag:last-child{{break-after:auto}}
.grade{{position:absolute;inset:0;width:210mm;height:297mm}} .gr{{position:absolute;left:15mm;top:23.5mm;display:grid;grid-template-columns:90mm 90mm;grid-auto-rows:50mm}}
.fr,.ve{{position:relative;width:90mm;height:50mm;overflow:hidden}} .fr>*{{position:absolute}}
.mini{{left:0;top:-.3mm;width:90mm;height:50mm}} .fr h2{{left:3.8mm;top:14.8mm;font-size:13.6pt}} .fr .chamada{{left:4mm;top:20.15mm;font-size:8pt;font-weight:700;letter-spacing:-.01em;line-height:13px;white-space:nowrap}}
.fr ul{{left:4mm;top:27.6mm;list-style:none;font-size:7.3pt;font-weight:600;letter-spacing:-.005em;display:grid;gap:.25mm;white-space:nowrap}} .fr li{{display:flex;align-items:center;gap:1.2mm;line-height:1.1}}
.qc{{right:1.35mm;top:1.6mm}} .ac,.dg{{right:4mm;width:23mm;text-align:center;line-height:1;white-space:nowrap}} .ac{{top:30mm;font-size:7.6pt;font-weight:800;color:{FORTE};letter-spacing:-.015em}} .dg{{top:32.9mm;font-size:8.4pt;font-weight:700;letter-spacing:-.01em}}
.fr .miudo{{left:4mm;top:36.3mm;width:82mm;font-size:6.5pt;line-height:10px;letter-spacing:-.004em;color:{TINTA}}} .fr .empresa{{left:4mm;top:44.75mm;font-size:6pt}} .fr .sigla{{right:4mm;top:41.9mm;font-size:6pt}}
.ve{{padding:4.2mm 4mm;display:grid;grid-template-columns:47.2mm 33mm;justify-content:space-between}} .va,.vb{{display:flex;flex-direction:column;justify-content:space-between;height:41.6mm}} .ve h2{{font-size:12pt;margin-top:-.4mm}} ol{{list-style:none;display:grid;gap:3px;font-size:7pt;line-height:11px;font-weight:500}} ol li{{display:flex;gap:1.5mm}} ol span{{text-wrap:pretty}} ol i{{flex:none;font-style:normal;font-weight:800;font-size:7pt;width:15px;height:15px;padding-top:1px;border-radius:50%;background:{AZUL};color:#fff;display:grid;place-items:center;line-height:1}}
.ve .digite{{font-size:7pt;line-height:11px;font-weight:500}} .passe{{position:relative;height:13.2mm;font-size:8.1pt;font-weight:800;letter-spacing:-.015em;line-height:12px;color:{FORTE}}} .passe p{{position:absolute;left:2.7mm;top:2.7mm;width:29mm}} .vz{{position:absolute;left:0;top:0}} .duvida{{font-size:7pt;font-weight:700;line-height:11px}} .tx{{font-size:6.8pt;line-height:11px;letter-spacing:-.005em;text-wrap:pretty}}'''
    imprimir(f'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Cartões</title><style>{css}</style><body><div class="pag">{cheia}{folha(frente, "fr")}</div><div class="pag">{fora}{folha(verso, "ve")}</div></body></html>', SAIDA / f'cartoes-{canal}.pdf')


# ---------- imagem para WhatsApp (1080 x 1350) ----------
def peca_d():
    X = T['imagem_whatsapp']; m = dict(A5)
    P = 11; fk = m['ferro'][1]; x, y = m['ferro'][0] + 456 * fk, m['piso'] * 10 - P / 2 - 170 * fk
    fio = (D.linha(f'M{x:.0f} {y:.0f}C{x+60:.0f} {y-6:.0f} {x+112:.0f} {y+22:.0f} {x+100:.0f} {y+88:.0f}C{x+90:.0f} {y+142:.0f} {x+42:.0f} {y+150:.0f} {x+52:.0f} {y+192:.0f}'
                   f'C{x+62:.0f} {y+232:.0f} {x+130:.0f} {y+222:.0f} {x+260:.0f} {y+222:.0f}', TINTA, P) + D.linha(f'M{x-4:.0f} {y:.0f}l{16*fk:.0f} -1', TINTA, P * 2.1))
    ic = (D.ic_cadastro, D.ic_preco_dias, D.ic_escolha)
    pts = ''.join(f'<li>{svg(ic[i % 3](), 100, 100, "54px", "54px")}{tx(p)}</li>' for i, p in enumerate(X['pontos']))
    seta = svg('<path d="M50 10V88M17 57L50 90L83 57" fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>', 100, 100, '78px', '78px')
    corpo = f'''<svg class="cena" viewBox="0 0 1305 620">{cena(m)}{fio}</svg><div class="marca">{T["marca"]}</div><h1 class="titulo">{tx(X["titulo"])}</h1><p class="chamada">{tx(X["chamada"], ("São Paulo",))}</p><ul>{pts}</ul>
<div class="miudo"><div><p>{tx(X["separe"], ("RG ou a CNH", "o CPF"), ("Separe o RG ou a CNH, o CPF e a certidão de antecedentes.",))}</p><p>{tx(X["aviso"], ("não garantimos", "Não é vaga de emprego."), solta=True)}</p></div><p>{tx(X["taxa"], ("20 serviços", "10% de cada", "sem taxa."), ("sem taxa.", "10% de cada serviço concluído"), solta=True)}</p></div>
<div class="faixa"><div class="ac">{seta}<p>{tx(X["acao"])}</p></div><p class="dg">{tx(X["digite"], ("workeasy.ia.br", "“Quero trabalhar”"), ("workeasy.ia.br", "“Quero trabalhar”"))}</p><p class="empresa">{tx(X["empresa"])}</p></div>'''
    css = BASE + f'''body{{width:1080px;height:1350px;position:relative;overflow:hidden;background:{CLARO}}} body>*{{position:absolute}}
.cena{{left:60px;top:36px;width:938px;height:445.6px;overflow:visible}} .marca{{right:60px;top:52px;font-size:42px}} h1{{left:55px;top:434px;font-size:88px}} .chamada{{left:60px;top:534px;font-size:39.4px;font-weight:700;letter-spacing:-.018em;white-space:nowrap}}
ul{{left:60px;top:606px;list-style:none;display:grid;gap:9px;font-size:38px;font-weight:600;letter-spacing:-.005em}} li{{display:flex;align-items:center;gap:20px;white-space:nowrap}}
.miudo{{left:60px;top:812px;width:966px;display:grid;grid-template-columns:480px 464px;justify-content:space-between;font-size:30px;letter-spacing:-.01em;line-height:37px}} .miudo p{{text-wrap:pretty}} .miudo p+p{{margin-top:10px}}
.faixa{{left:0;right:0;bottom:0;height:262px;background:{FORTE};color:#fff}} .faixa>*{{position:absolute}} .ac{{left:52px;top:30px;display:flex;align-items:center;gap:18px;font-size:66px;font-weight:800;letter-spacing:-.032em;line-height:80px;white-space:nowrap}}
.dg{{left:60px;top:130px;font-size:34px;line-height:42px;font-weight:500;white-space:nowrap}} .faixa .empresa{{left:60px;top:198px;font-size:28px;color:#dfe5ff}}'''
    foto(f'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><style>{css}</style><body>{corpo}</body></html>', SAIDA / 'imagem-whatsapp.png', 1080, 1350)


PECAS = dict(a=peca_a, b=peca_b, c=peca_c, d=peca_d, e=peca_e)
if __name__ == '__main__':
    for k in (sys.argv[2:] or PECAS): PECAS[k](); print('ok', k)
