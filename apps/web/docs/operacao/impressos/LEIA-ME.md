# Impressos do kit da Fase 1

Fonte dos cartazes, dos cartões e da imagem para WhatsApp. Quando usar e onde colar: [O36](../36-kit-fase-1.md), seções 4, 10 e 12.

**Quando refazer:** no 15º serviço da plataforma, porque a frase da taxa muda no 20º. Troque `taxa` e `miudo` em `textos.json` e confira a frase com os [termos](../../../content/legal/termos.md).

## Arquivos

| Arquivo | O que é |
|---|---|
| `textos.json` | Todos os textos impressos e os endereços dos QR. É o arquivo que se edita |
| `gerar.py` | Monta as peças. As letras `a` a `e` refazem só uma parte |
| `desenhos.py` | Ilustrações e ícones, em SVG |
| `base.py`, `imprimir.cjs` | Fontes, QR em vetor e a passagem para PDF ou PNG |
| `conferir.py` | Mede letra, margem, sobreposição, leitura dos QR, frases proibidas e marcador sem trocar |

`EMPRESA` não fica no repositório, que é público. Sem ela, o rodapé sai com um marcador e a peça não deve ser impressa.

## Gerar

Precisa de Python 3 com `qrcode`, `pymupdf`, `zxing-cpp` e `opencv-python-headless`, e de Node com `playwright` e o Chromium. O Playwright não é dependência do projeto: instale fora dele e aponte `NODE_PATH` para a pasta `node_modules` em que ele está. Rode desta pasta, com a empresa no lugar dos colchetes:

```bash
SAIDA=/tmp/impressos && mkdir -p "$SAIDA" && (cd "$SAIDA" && npm pack @fontsource/inter@6.0.2 && tar xzf fontsource-inter-*.tgz)
EMPRESA='[RAZÃO SOCIAL] · CNPJ [CNPJ]' python3 gerar.py "$SAIDA"
python3 conferir.py "$SAIDA/cartaz-predio-com-tirinhas.pdf" --min 7.4   # todo cartaz
python3 conferir.py "$SAIDA/cartoes-portaria.pdf" --min 5.9 --margem 8  # todo cartão
```

| Letra | Peça | Arquivo |
|---|---|---|
| a | Meia folha para prédio e para comércio, duas por A4 | `cartaz-predio-meia-folha.pdf`, `cartaz-comercio-meia-folha.pdf` |
| b | A4 para prédio, com sete tirinhas | `cartaz-predio-com-tirinhas.pdf` |
| c | Cartões de 90 x 50 mm, dez por folha, frente e verso | `cartoes-portaria.pdf`, `cartoes-indicacao.pdf` |
| d | Imagem para WhatsApp, sem QR: quem recebe já está no celular | `imagem-whatsapp.png` |
| e | Meia folha para clientes, só depois das 8 aprovadas | `cartaz-clientes.pdf` |

## Antes de imprimir

1. `conferir.py` termina com "SEM ERROS" nos seis PDF.
2. Olhe cada página: ele não vê desenho torto.
3. Imprima uma folha e leia com dois celulares o código grande e uma tirinha.

Texto maior que o atual pode não caber no cartão nem na tirinha. Corte palavras; não diminua a letra.
