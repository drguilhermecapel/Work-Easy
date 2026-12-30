"""Base dos impressos: textos, fontes, QR em vetor e a passagem de HTML para PDF ou PNG pelo Chromium."""
import json, os, pathlib, subprocess, sys
import qrcode
from qrcode import constants as C
KIT = pathlib.Path(__file__).resolve().parent
if len(sys.argv) < 2: sys.exit('Diga a pasta de saída: python3 gerar.py /caminho/da/saida')
SAIDA = pathlib.Path(sys.argv[1]).resolve(); SAIDA.mkdir(parents=True, exist_ok=True)
FONTE = pathlib.Path(os.environ.get('INTER', SAIDA / 'package/files')).resolve()
if not (FONTE / 'inter-latin-400-normal.woff2').exists(): sys.exit(f'Falta a fonte Inter em {FONTE}. Veja LEIA-ME.md.')
EMPRESA = os.environ.get('EMPRESA')
if not EMPRESA or '[' in EMPRESA: print('AVISO: sem EMPRESA, o rodapé sai com um marcador. Não imprima.', file=sys.stderr)
T = json.loads((KIT / 'textos.json').read_text(encoding='utf-8').replace('[EMPRESA]', EMPRESA or '[RAZÃO SOCIAL · CNPJ]'))
_NIVEL = {'L': C.ERROR_CORRECT_L, 'M': C.ERROR_CORRECT_M, 'Q': C.ERROR_CORRECT_Q, 'H': C.ERROR_CORRECT_H}

# Inter, a fonte do site, em arquivos estáticos: sai como fonte de verdade no PDF. Pesos 400 a 900.
FONTES = ''.join(f"@font-face{{font-family:Inter;font-weight:{w};src:url('file://{FONTE}/inter-latin-{w}-normal.woff2') format('woff2')}}" for w in (400, 500, 600, 700, 800, 900))

def qr_svg(url, lado, nivel='M', margem=4, cor='#000'):
    """QR em vetor. `lado` é o tamanho CSS com a margem branca incluída, por exemplo '62mm' ou '300px'."""
    q = qrcode.QRCode(error_correction=_NIVEL[nivel], border=margem, box_size=1)
    q.add_data(url); q.make(fit=True)
    m = q.get_matrix(); n = len(m); d = []
    for y, linha in enumerate(m):
        x = 0
        while x < n:
            if linha[x]:
                i = x
                while x < n and linha[x]: x += 1
                d.append(f'M{i} {y}h{x-i+.02}v1.02h-{x-i+.02}z')
            else: x += 1
    return (f'<svg class="qr" viewBox="0 0 {n} {n}" style="width:{lado};height:{lado};display:block" shape-rendering="crispEdges">'
            f'<rect width="{n}" height="{n}" fill="#fff"/><path d="{"".join(d)}" fill="{cor}"/></svg>')

def imprimir(html, pdf):
    """HTML (com @page e tamanho em mm) -> PDF pelo Chromium."""
    h = pathlib.Path(pdf).with_suffix('.html'); h.write_text(html, encoding='utf-8')
    subprocess.run(['node', str(KIT / 'imprimir.cjs'), 'pdf', str(h), str(pdf)], check=True, timeout=60)

def foto(html, png, largura, altura):
    """HTML -> PNG no tamanho pedido, em pixels."""
    h = pathlib.Path(png).with_suffix('.html'); h.write_text(html, encoding='utf-8')
    subprocess.run(['node', str(KIT / 'imprimir.cjs'), 'png', str(h), str(png), str(largura), str(altura)], check=True, timeout=60)
