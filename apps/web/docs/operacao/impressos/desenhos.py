"""Desenhos da direção CONVITE. Tudo em SVG, feito à mão, no mesmo traço.
Unidade: 10 = 1 mm no cartaz A5. Cada função devolve o desenho com a origem no canto de cima, à esquerda.
Traço firme em tinta escura e azul em poucas áreas chapadas: em preto e branco vira preto + cinza médio.
A cor é impressa um pouco deslocada do traço, como em cartaz antigo: a beirada branca faz a luz."""
import itertools

TINTA, AZUL, FORTE, CLARO, BRANCO = '#000', '#3e5ce5', '#2f4bd0', '#eef1fd', '#fff'
P = 10      # traço principal (1 mm no A5)
F = 6       # traço fino (0,6 mm no A5)
_n = itertools.count(1)


def linha(d, cor=TINTA, p=P, extra=''):
    return f'<path d="{d}" fill="none" stroke="{cor}" stroke-width="{p}" stroke-linecap="round" stroke-linejoin="round" {extra}/>'


def forma(d, cor=BRANCO, p=P, borda=TINTA, extra=''):
    return f'<path d="{d}" fill="{cor}" stroke="{borda}" stroke-width="{p}" stroke-linecap="round" stroke-linejoin="round" {extra}/>'


def cheia(d, cor=AZUL, p=P, dx=9, dy=9, regra='nonzero'):
    """Área de cor deslocada do traço, sem sair do contorno."""
    i = f'c{next(_n)}'
    return (f'<clipPath id="{i}"><path d="{d}" clip-rule="{regra}"/></clipPath><path d="{d}" fill="#fff" fill-rule="{regra}"/>'
            f'<g clip-path="url(#{i})"><path d="{d}" fill="{cor}" fill-rule="{regra}" transform="translate({dx} {dy})"/></g>'
            f'<path d="{d}" fill="none" stroke="{TINTA}" stroke-width="{p}" stroke-linejoin="round" stroke-linecap="round"/>')


def bola(x, y, r, cor=BRANCO, p=P, borda=TINTA):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{cor}" stroke="{borda}" stroke-width="{p}"/>'


def g(conteudo, x=0, y=0, e=1, giro=0, cx=0, cy=0):
    r = f' rotate({giro} {cx} {cy})' if giro else ''
    return f'<g transform="translate({x} {y}) scale({e}){r}">{conteudo}</g>'


def ferro(p=P, f=F, d=9):
    """Ferro de passar de lado, bico à esquerda. 460 x 297. O fio sai em (456, 120)."""
    corpo = ('M28 264C54 214 104 173 168 158C188 153 197 142 204 122C218 82 248 62 294 62H392C426 62 442 78 445 108L454 240Q455 264 432 264Z'
             'M240 148C245 122 264 107 294 107H378C395 107 401 114 402 130L404 148Q405 163 390 163H251Q237 163 240 148Z')
    return (
        forma('M286 64V50Q286 42 294 42H332Q340 42 340 50V64Z', BRANCO, p)
        + cheia(corpo, AZUL, p, d, d, 'evenodd')
        + forma('M2 292C6 278 16 268 30 264H455V274Q455 292 436 292Z', BRANCO, p)
        + bola(316, 214, 20, BRANCO, p) + linha('M316 214L326 204', TINTA, f)
        + linha('M368 202H414M368 226H416', BRANCO, f))


def balde(p=P, f=F, d=9):
    """Balde com espuma. 304 x 352. A borda fica entre y = 128 e y = 176."""
    s = cheia('M22 146L48 318Q51 336 70 340Q152 354 234 340Q253 336 256 318L282 146Z', AZUL, p, d, d)
    # espuma, atrás da borda
    s += forma('M14 140C-10 116 4 76 40 78C36 42 80 22 106 44C120 10 180 6 198 42C226 24 266 44 262 78C298 74 316 112 290 140Q152 172 14 140Z', BRANCO, p)
    s += linha('M74 96C76 80 92 74 106 82', TINTA, f) + linha('M156 64C170 50 192 56 196 74', TINTA, f) + linha('M222 112C230 100 248 101 254 114', TINTA, f)
    # borda
    s += forma('M12 134Q152 170 292 134Q298 133 298 139V152Q298 158 292 160Q152 196 12 160Q6 158 6 152V139Q6 133 12 134Z', BRANCO, p)
    # escorrido de espuma por cima da borda
    s += f'<path d="M58 118V146C58 178 62 204 80 204C96 204 94 186 106 186C117 186 116 222 133 222C151 222 149 184 150 152V118Z" fill="#fff"/>'
    s += linha('M58 144C58 178 62 204 80 204C96 204 94 186 106 186C117 186 116 222 133 222C151 222 149 184 150 152', TINTA, p)
    # alça
    s += linha('M24 178C30 214 60 262 152 266C244 262 274 214 280 178', TINTA, p * 2.2) + linha('M24 178C30 214 60 262 152 266C244 262 274 214 280 178', BRANCO, p * .7)
    s += forma('M116 252Q152 258 188 252Q195 251 195 258V272Q195 279 188 280Q152 286 116 280Q109 279 109 272V258Q109 251 116 252Z', BRANCO, p)
    return s


def bolha(x, y, r, p=P, f=F):
    k = r * .56
    return bola(x, y, r, BRANCO, p) + (linha(f'M{x-k:.1f} {y-k*.1:.1f}A{k:.1f} {k:.1f} 0 0 1 {x-k*.1:.1f} {y-k:.1f}', TINTA, f) if r > p * 2 else '')


def vassoura(p=P, f=F, cabo=420, d=8):
    """Vassoura em pé, cerdas embaixo. Largura 172, centro em x = 86. Altura = cabo + 190."""
    y = cabo; i = f'c{next(_n)}'
    cerdas = f'M38 {y+46}H134C142 {y+94} 152 {y+140} 167 {y+178}Q86 {y+200} 5 {y+178}C20 {y+140} 30 {y+94} 38 {y+46}Z'
    s = forma(f'M76 10Q76 0 86 0Q96 0 96 10V{y+6}H76Z', BRANCO, p)
    s += f'<clipPath id="{i}"><path d="{cerdas}"/></clipPath><path d="{cerdas}" fill="#fff"/><g clip-path="url(#{i})">' + linha(f'M10 {y+68}Q86 {y+86} 162 {y+68}', AZUL, p * 1.15) + '</g>'
    s += linha(f'M58 {y+102}C54 {y+126} 49 {y+148} 42 {y+168}M86 {y+102}V{y+174}M114 {y+102}C118 {y+126} 123 {y+148} 130 {y+168}', TINTA, f)
    s += linha(cerdas, TINTA, p)
    s += cheia(f'M62 {y}H110Q116 {y} 118 {y+8}L134 {y+48}H38L54 {y+8}Q56 {y} 62 {y}Z', AZUL, p, d, d)
    return s


def prendedor(p=P, f=F, cor=BRANCO):
    """Prendedor de roupa. 20 x 54, centro em x = 10."""
    return forma('M4 0H16Q20 0 20 4L18 50Q18 54 14 54H6Q2 54 2 50L0 4Q0 0 4 0Z', cor, f + 1) + linha('M1 22H19', TINTA, f)


def camisa(p=P, f=F, d=7):
    """Camisa passada, no cabide. 240 x 282. O gancho apoia em (128, 2)."""
    s = linha('M120 52V34C120 26 140 28 140 14C140 2 124 -2 117 8', TINTA, p)
    s += forma('M86 58L36 78Q20 85 15 102L2 154Q0 162 8 165L44 177Q52 179 54 171L62 142V262Q62 272 72 272H168Q178 272 178 262V142L186 171Q188 179 196 177L232 165Q240 162 238 154L225 102Q220 85 204 78L154 58Q120 74 86 58Z', BRANCO, p)
    s += linha('M120 92V270', TINTA, f)
    s += forma('M86 58L78 74L98 112L120 88L142 112L162 74L154 58Q120 40 86 58Z', AZUL, p) + linha('M92 62Q120 78 148 62', TINTA, f)
    s += forma('M138 146H164V172Q151 182 138 172Z', AZUL, f + 1)
    for y in (128, 166, 204, 242): s += f'<circle cx="109" cy="{y}" r="4.4" fill="{TINTA}"/>'
    return s


# ---------- ícones dos pontos: 100 x 100, traço 7 ----------
def ic_cadastro(p=7):
    """Ficha e lápis."""
    s = forma('M20 6H68Q77 6 77 15V85Q77 94 68 94H20Q11 94 11 85V15Q11 6 20 6Z', BRANCO, p)
    s += linha('M27 30H60M27 48H50', TINTA, p * .8)
    s += f'<g transform="translate(47 88) rotate(-45)">' + forma('M0 0L14 -9H52Q58 -9 58 -3V3Q58 9 52 9H14Z', AZUL, p) + '</g>'
    return s


def ic_preco_dias(p=7):
    """Folhinha com a moeda na frente."""
    s = forma('M15 16H77Q86 16 86 25V80Q86 89 77 89H15Q6 89 6 80V25Q6 16 15 16Z', BRANCO, p)
    s += forma('M15 16H77Q86 16 86 25V38H6V25Q6 16 15 16Z', AZUL, p) + linha('M27 7V22M65 7V22', TINTA, p)
    s += ''.join(f'<rect x="{x}" y="{y}" width="9" height="9" rx="2" fill="{TINTA}"/>' for x, y in ((19, 50), (36, 50), (19, 68)))
    s += bola(70, 70, 25, BRANCO, p) + linha('M78 61C75 57 63 56 62 63C61 71 79 68 78 77C77 84 64 83 61 79M70 53V87', TINTA, p * .75)
    return s


def ic_escolha(p=7):
    """Três pedidos, um escolhido."""
    s = forma('M14 6H86Q92 6 92 12V22Q92 28 86 28H14Q8 28 8 22V12Q8 6 14 6Z', BRANCO, p)
    s += forma('M14 72H86Q92 72 92 78V88Q92 94 86 94H14Q8 94 8 88V78Q8 72 14 72Z', BRANCO, p)
    s += forma('M12 37H88Q96 37 96 45V55Q96 63 88 63H12Q4 63 4 55V45Q4 37 12 37Z', AZUL, p)
    s += linha('M18 50L25 56L37 44M50 50H80', BRANCO, p * .85) + linha('M22 17H60M22 83H66', TINTA, p * .7)
    return s


def ic_documento(p=7):
    """Documento e lupa."""
    s = forma('M14 14H84Q93 14 93 23V70Q93 79 84 79H14Q5 79 5 70V23Q5 14 14 14Z', BRANCO, p)
    s += f'<rect x="19" y="29" width="22" height="28" rx="4" fill="{AZUL}"/>' + linha('M53 32H79M53 47H66', TINTA, p * .8)
    s += linha('M80 76L93 91', TINTA, p * 1.9) + bola(68, 62, 18, BRANCO, p)
    return s


def ic_preco(p=7):
    """Etiqueta de preço."""
    s = forma('M50 6H86Q94 6 94 14V50L52 92Q46 98 40 92L8 60Q2 54 8 48Z', BRANCO, p) + bola(77, 23, 6, TINTA, 0)
    s += linha('M54 47C50 42 36 42 35 51C34 61 55 58 54 68C53 77 37 77 33 71M44 36V82', AZUL, p)
    return s


def ic_celular(p=7):
    """Celular com mira de câmera. 62 x 104."""
    s = forma('M12 4H50Q58 4 58 12V92Q58 100 50 100H12Q4 100 4 92V12Q4 4 12 4Z', BRANCO, p)
    s += linha('M17 38V28H26M36 28H45V38M45 54V64H36M26 64H17V54', AZUL, p) + linha('M26 84H36', TINTA, p * .8)
    return s


# ---------- casa (cartaz para clientes) ----------
def telhado(larg, alt=150, n=13, fiadas=3, p=P, f=F):
    """Telhado de quatro águas visto de frente: cumeeira, fiadas de telha e beiral. A água cai para os lados."""
    w = larg / n; rec = 118; topo = 20; h = (alt - topo - w * .2) / fiadas
    i = f'c{next(_n)}'; s = ''
    s += f'<clipPath id="{i}"><path d="M{rec} {topo}H{larg-rec}L{larg} {alt-w*.36:.1f}V{alt+20}H0V{alt-w*.36:.1f}Z"/></clipPath><g clip-path="url(#{i})">'
    for k in range(fiadas - 1, -1, -1):
        y1 = topo + h * (k + 1); y0 = y1 - h - 14
        for j in range(-1, n + 1):
            x = j * w + (0 if (fiadas - 1 - k) % 2 == 0 else w / 2)
            s += cheia(f'M{x:.1f} {y0:.1f}V{y1-w*.16:.1f}C{x:.1f} {y1+w*.3:.1f} {x+w:.1f} {y1+w*.3:.1f} {x+w:.1f} {y1-w*.16:.1f}V{y0:.1f}Z', AZUL, f, 6, 0)
    s += '</g>' + linha(f'M{rec} {topo}L0 {alt-w*.36:.1f}M{larg-rec} {topo}L{larg} {alt-w*.36:.1f}', TINTA, p)
    d = ''.join(f'{"M" if j == 0 else ""}{j*w:.1f} {alt-w*.2-w*.16:.1f}C{j*w:.1f} {alt-w*.2+w*.3:.1f} {(j+1)*w:.1f} {alt-w*.2+w*.3:.1f} {(j+1)*w:.1f} {alt-w*.2-w*.16:.1f}' if j == 0 else f'C{j*w:.1f} {alt-w*.2+w*.3:.1f} {(j+1)*w:.1f} {alt-w*.2+w*.3:.1f} {(j+1)*w:.1f} {alt-w*.2-w*.16:.1f}' for j in range(n))
    s += linha(d, TINTA, p)
    s += forma(f'M{rec-14} 6H{larg-rec+14}Q{larg-rec+26} 6 {larg-rec+26} 18V24Q{larg-rec+26} 36 {larg-rec+14} 36H{rec-14}Q{rec-26} 36 {rec-26} 24V18Q{rec-26} 6 {rec-14} 6Z', BRANCO, p)
    return s


def folha_janela(xi, xo, y, h, d, p=P, f=F, n=9):
    """Folha de veneziana aberta: borda de dentro em xi, borda de fora em xo, d = quanto a borda de fora cresce."""
    pt = lambda u, v: (xi + (xo - xi) * u, y - d * u + v * (h + 2 * d * u))
    q = lambda us, vs: 'M' + 'L'.join(f'{a:.1f} {b:.1f}' for a, b in (pt(us[0], vs[0]), pt(us[1], vs[0]), pt(us[1], vs[1]), pt(us[0], vs[1]))) + 'Z'
    s = forma(q((0, 1), (0, 1)), BRANCO, p)
    for v0, v1 in ((.055, .475), (.525, .945)):
        passo = (v1 - v0) / (n + .38 - .62 + .62)
        for i in range(n): s += f'<path d="{q((.16, .84), (v0 + passo * (i + .38), v0 + passo * (i + 1)))}" fill="{AZUL}"/>'
        s += linha(q((.16, .84), (v0, v1)), TINTA, f)
    return s


def janela(x, y, lado, folha, d, p=P, f=F, n=9):
    """Janela aberta com o vão quadrado. x, y = canto do batente. O miolo fica vazado para o QR."""
    s = folha_janela(x, x - folha, y, lado, d, p, f, n) + folha_janela(x + lado, x + lado + folha, y, lado, d, p, f, n)
    s += linha(f'M{x} {y}H{x+lado}V{y+lado}H{x}Z', TINTA, p)
    return s


def halo(d, p):
    """Beirada branca que separa o objeto do fundo listrado."""
    return f'<path d="{d}" fill="#fff" stroke="#fff" stroke-width="{p}" stroke-linejoin="round" stroke-linecap="round"/>'


HALO_CAMISA = 'M120 40V34C120 26 140 28 140 14C140 2 124 -2 117 8M86 50L36 78Q20 85 15 102L2 154Q0 162 8 165L44 177L62 160V262Q62 272 72 272H168Q178 272 178 262V160L196 177L232 165Q240 162 238 154L225 102Q220 85 204 78L154 50Z'
