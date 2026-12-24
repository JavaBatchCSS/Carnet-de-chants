#!/usr/bin/env python3
"""Compare le texte affiché par l'application au PDF du carnet (la référence), page par page.
Usage : python3 tools/verifier-pdf.py [--detail PAGE]   (page imprimée = page du PDF - 2)"""
import json, re, sys, html, unicodedata, collections, pathlib
import pdfplumber
root = pathlib.Path(__file__).resolve().parent.parent
pdf = next(root.glob('Carnet*.pdf'))
data = json.loads((root / 'data/carnet-data.js').read_text().split('window.CARNET=', 1)[1].rstrip().rstrip(';'))

def words(t):
    t = unicodedata.normalize('NFD', re.sub(r"[’'`´]", ' ', t.lower().replace('œ', 'oe'))).encode('ascii', 'ignore').decode()
    # « bis », « ter », « refrain » et les numéros de couplet sont des repères, pas des paroles.
    return [w for w in re.findall(r'[a-z]+', t) if w not in ('bis', 'ter', 'refrain')]

pages = collections.defaultdict(list)
for s in data['songs']:
    if not s.get('annexe'):
        pages[s['page']].append(s)
detail = int(sys.argv[2]) if len(sys.argv) > 2 and sys.argv[1] == '--detail' else None
ecarts = []
with pdfplumber.open(pdf) as doc:
    for p, songs in sorted(pages.items()):
        ref = collections.Counter(words(doc.pages[p + 1].extract_text() or ''))
        app = collections.Counter(words(' '.join(s['title'] + '\n' + s['text'] for s in songs)))
        manque, plus = ref - app, app - ref
        n = sum(manque.values()) + sum(plus.values())
        if n:
            ecarts.append((n, p, songs[0]['title'], dict(manque), dict(plus)))
        if detail == p:
            print(doc.pages[p + 1].extract_text())
for n, p, t, m, pl in sorted(ecarts, reverse=True):
    if detail in (None, p):
        print(f'p.{p} {t} : {n} mots d’écart | seulement PDF {dict(list(m.items())[:8])} | seulement appli {dict(list(pl.items())[:8])}')
print(f'{len(pages) - len(ecarts)}/{len(pages)} pages identiques au PDF (mots), {len(ecarts)} avec écart.')
