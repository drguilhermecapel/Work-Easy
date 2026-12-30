"""Confere um PDF ou PNG. Uso: python3 conferir.py arquivo [--min PT] [--margem MM]
Mede: tamanho da página, menor letra, texto perto da borda, linhas sobrepostas, fontes embutidas, leitura de cada QR
(dois leitores, 300 dpi, e a versão em cinza e desfocada), frases proibidas e marcador sem trocar."""
import sys, re, unicodedata, argparse
import pymupdf as fitz, zxingcpp, cv2, numpy as np
a = argparse.ArgumentParser(); a.add_argument('arq'); a.add_argument('--min', type=float, default=6.0); a.add_argument('--margem', type=float, default=5.0); o = a.parse_args()
PROIBIDO = [('verificada/verificado', r'(?<!nao )verificad[oa]s?\b'), ('pagamento seguro', r'liberado apos o servico|pagamento seguro'), ('prazo de aprovação', r'em ate \d+ horas'),
 ('imediatamente', r'imediatamente'), ('grátis e seguro', r'gratis e seguro'), ('garantia', r'(?<!nao )\bgarantimos\b|garantid[oa]'), ('vaga sem negação', r'(?<!nao e )\bvagas? de emprego'),
 ('sem taxa para sempre', r'nunca (vamos )?cobr|sempre (vai ser )?(de )?gra'), ('só no bairro', r'do bairro|vila mariana|moema'), ('plano Pro', r'plano pro\b|r\$ ?49'), ('marcador sem trocar', r'\[[^\]]*\]')]
norm = lambda s: unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode().lower()
erros, notas = [], []
def ler(img, onde):
    r = zxingcpp.read_barcodes(img); zx = [x.text for x in r]
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY); b = cv2.GaussianBlur(g, (0, 0), 3)
    zb = [x.text for x in zxingcpp.read_barcodes(b)]
    cv = []
    for x in r:
        p = x.position; xs = [p.top_left.x, p.top_right.x, p.bottom_left.x, p.bottom_right.x]; ys = [p.top_left.y, p.top_right.y, p.bottom_left.y, p.bottom_right.y]
        m = int((max(xs) - min(xs)) * .16); c = img[max(0, min(ys) - m):max(ys) + m, max(0, min(xs) - m):max(xs) + m]
        cv.append(cv2.QRCodeDetector().detectAndDecode(c)[0]); lado = (max(xs) - min(xs))
        notas.append(f'{onde}: QR {x.text} · desenho {lado/300*25.4:.1f} mm a 300 dpi')
    if not r: erros.append(f'{onde}: nenhum QR lido')
    if sorted(zb) != sorted(zx): erros.append(f'{onde}: desfocado leu {len(zb)} de {len(zx)}')
    if any(c != t for c, t in zip(cv, zx)): erros.append(f'{onde}: o segundo leitor (OpenCV) falhou em {sum(c != t for c, t in zip(cv, zx))} de {len(zx)}')
    return zx
def texto(t, onde):
    n = norm(re.sub(r'\s+', ' ', t))
    for nome, p in PROIBIDO:
        for m in re.finditer(p, n): erros.append(f'{onde}: frase proibida ({nome}): "…{n[max(0, m.start()-25):m.end()+20]}…"')
if o.arq.endswith('.pdf'):
    d = fitz.open(o.arq)
    for i, p in enumerate(d, 1):
        W, H = p.rect.width, p.rect.height; mm = 25.4 / 72; onde = f'pág. {i}'
        linhas = []
        for b in p.get_text('dict')['blocks']:
            for l in b.get('lines', []):
                s = ''.join(x['text'] for x in l['spans']).strip()
                if s: linhas.append((fitz.Rect(l['bbox']), s, min(x['size'] for x in l['spans'] if x['text'].strip())))
        menor = min((l[2] for l in linhas), default=0); borda = min((min(r.x0, r.y0, W - r.x1, H - r.y1) * mm for r, _, _ in linhas), default=0)
        notas.append(f'{onde}: {W*mm:.0f} x {H*mm:.0f} mm · menor letra {menor:.1f} pt · texto a {borda:.1f} mm da borda · {len(linhas)} linhas')
        for r, s, z in linhas:
            if z < o.min - .05: erros.append(f'{onde}: letra de {z:.1f} pt em "{s[:40]}"')
        if borda < o.margem: erros.append(f'{onde}: texto a {borda:.1f} mm da borda (mínimo {o.margem})')
        for x in range(len(linhas)):
            for y in range(x + 1, len(linhas)):
                k = linhas[x][0] & linhas[y][0]
                if not k.is_empty and k.width > 2 and k.height > .45 * min(linhas[x][0].height, linhas[y][0].height): erros.append(f'{onde}: linhas sobrepostas "{linhas[x][1][:28]}" e "{linhas[y][1][:28]}"')
        texto(p.get_text(), onde)
        px = p.get_pixmap(dpi=300); im = np.frombuffer(px.samples, np.uint8).reshape(px.h, px.w, px.n)[:, :, :3][:, :, ::-1].copy()
        if '--sem-qr' not in sys.argv and 'verso' not in o.arq and im.size: r = ler(im, onde) if (len(zxingcpp.read_barcodes(im)) or 'Como funciona' not in p.get_text()) else notas.append(f'{onde}: verso, sem QR')
    fontes = {f[3] for p in d for f in p.get_fonts(full=True)}; notas.append('fontes: ' + ', '.join(sorted(fontes)))
else:
    im = cv2.imread(o.arq); notas.append(f'{im.shape[1]} x {im.shape[0]} px'); ler(im, 'imagem')
print('\n'.join(notas)); print('\n'.join(['\nERROS:', *erros] if erros else ['\nSEM ERROS'])); sys.exit(1 if erros else 0)
