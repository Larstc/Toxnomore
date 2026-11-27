#!/usr/bin/env python3
"""Henter eksterne kildedata og bygger data/*.json til appen.

- EU CosIng, bilag II (forbudte) og III (begrænsede) kosmetikstoffer
- Open Food Facts' taxonomy over tilsætningsstoffer med EFSA-vurdering af risiko for overeksponering

Hvis en kilde fejler, beholdes den eksisterende fil, så appen stadig virker.
Brug: python scripts/build_data.py [--cosing-dir DIR] [--additives-file FIL]  (lokale filer til test)
"""
import argparse
import csv
import io
import json
import os
import re
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
UA = 'Toxnomore/0.1 (test; github.com/Larstc/toxnomore)'
COSING_URL = 'https://api.tech.ec.europa.eu/cosing20/1.0/api/annexes/{annex}/export-csv'
ADDITIVES_URL = 'https://static.openfoodfacts.org/data/taxonomies/additives.json'
OBF_INGR_URL = 'https://static.openbeautyfacts.org/data/taxonomies/ingredients.json'

NAME_HINTS = ('chemical name', 'inn', 'glossary', 'identified', 'inci', 'name of common')
COND_HINTS = ('product type', 'maximum concentration', 'other', 'wording of conditions')


def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def decode(raw):
    for enc in ('utf-8-sig', 'utf-16', 'cp1252', 'latin-1'):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode('utf-8', 'replace')


def norm_name(s):
    s = re.sub(r'\(.*?\)', ' ', s)
    s = re.sub(r'\s+', ' ', s).strip().strip('.;,').upper()
    return s


CHILD_RE = re.compile(r'(child|infant|nappy|bab(y|ies)|toddler)', re.I)


STRONG_CHILD = re.compile(r"(not to be used|nappy|under (three|\d+)|below \d+|between \d+ months|aged \d+|years and younger|frequent use by children|intended (to be used )?for children|baby wipes|contra-indicated for children|do not use on)", re.I)


def child_rules(cond):
    """Udtrækker EU's egne sætninger om børn (fx 'Not to be used in products for children under 3 years of age').
    Den generelle advarsel 'Keep out of reach of children' tages ikke med – den siger intet om brug på børn."""
    out = []
    for seg in re.split(r'\s*\|\s*|(?<=[.;])\s+|\s(?=\([a-z]\)\s)', cond):
        seg = seg.strip()
        if ':' in seg[:60]:
            seg = re.sub(r'^[^:]{3,60}:\s*', '', seg)
        seg = re.sub(r'keep out of reach of children', '', seg, flags=re.I)
        seg = re.sub(r'\s+', ' ', seg).strip(' .')
        if CHILD_RE.search(seg) and STRONG_CHILD.search(seg) and 8 < len(seg) < 300 and seg not in out:
            out.append(seg)
    return out[:4]


def parse_cosing_csv(text, annex):
    rows = list(csv.reader(io.StringIO(text)))
    # Find headerrækken (eksporten kan have indledende linjer)
    hi = None
    for i, row in enumerate(rows[:40]):
        low = [c.strip().lower() for c in row]
        if any('cas' in c for c in low) and any(h in c for c in low for h in NAME_HINTS):
            hi = i
            break
    if hi is None:
        raise ValueError('Kunne ikke finde header i bilag %s' % annex)
    header = [c.strip() for c in rows[hi]]
    low = [h.lower() for h in header]
    name_cols = [i for i, h in enumerate(low) if any(k in h for k in NAME_HINTS)]
    cond_cols = [i for i, h in enumerate(low) if any(h.startswith(k) or k in h for k in COND_HINTS) and i not in name_cols]
    ref_col = next((i for i, h in enumerate(low) if 'reference' in h or h in ('ref', 'ref.', 'ref #')), 0)
    entries = []
    for row in rows[hi + 1:]:
        if not any(c.strip() for c in row):
            continue
        row = row + [''] * (len(header) - len(row))
        names = set()
        for ci in name_cols:
            # INCI-kolonnerne kan have flere navne adskilt af komma ("BUTYLPARABEN,PROPYLPARABEN");
            # kemiske navne må ikke deles ved komma (fx "2,4-..." eller "..., THEIR SALTS").
            inci_col = any(k in low[ci] for k in ('glossary', 'identified', 'inci'))
            splitter = r'[\n;]|\s{2,}|\s/\s|,(?![\d\s]*\d)' if inci_col else r'[\n;]|\s{2,}|\s/\s'
            for part in re.split(splitter, row[ci]):
                n = norm_name(part)
                if 2 < len(n) < 120 and not n.startswith('HTTP'):
                    names.add(n)
        if not names:
            continue
        cond = ' | '.join('%s: %s' % (header[ci], re.sub(r'\s+', ' ', row[ci]).strip()) for ci in cond_cols if row[ci].strip())
        entries.append({'annex': annex, 'ref': row[ref_col].strip(), 'names': sorted(names), 'conditions': cond[:600], 'child': child_rules(cond)})
    return entries


def annex_raw(annex, local_dir):
    if local_dir:
        with open(os.path.join(local_dir, 'annex_%s.csv' % annex), 'rb') as f:
            return f.read()
    return fetch(COSING_URL.format(annex=annex))


def build_dictionary(local_dir=None, obf_file=None):
    """Ordbog over kendte INCI-navne til at rette fejllæsninger. Kilder: CosIng bilag II-VI + Open Beauty Facts' ingredienstaxonomy."""
    names = set()
    for annex in ('II', 'III', 'IV', 'V', 'VI'):
        try:
            for e in parse_cosing_csv(decode(annex_raw(annex, local_dir)), annex):
                names.update(e['names'])
        except Exception as ex:
            print('Ordbog: bilag %s sprunget over: %s' % (annex, ex), file=sys.stderr)
    n_cosing = len(names)
    try:
        if obf_file:
            with open(obf_file, 'rb') as f:
                tax = json.loads(f.read())
        else:
            tax = json.loads(fetch(OBF_INGR_URL))
        for tag, props in tax.items():
            nm = (props.get('name') or {}) if isinstance(props, dict) else {}
            for v in ([nm['en']] if nm.get('en') else ([tag.split(':', 1)[-1].replace('-', ' ')] if tag.startswith('en:') else [])):
                if v:
                    n = norm_name(v)
                    if 2 < len(n) < 60 and re.fullmatch(r"[A-Z0-9 ,.'\-/()+&]+", n):
                        names.add(n)
    except Exception as ex:
        print('Ordbog: Open Beauty Facts sprunget over: %s' % ex, file=sys.stderr)
    out = sorted(n for n in names if len(n) <= 60)
    print('Ordbog: %d navne (%d fra CosIng)' % (len(out), n_cosing))
    if len(out) < 100:
        raise ValueError('For lille ordbog')
    return {'source': 'EU CosIng bilag II-VI + Open Beauty Facts ingredienstaxonomy', 'names': out}


def build_cosing(local_dir=None):
    entries = []
    for annex in ('II', 'III', 'V'):
        raw = annex_raw(annex, local_dir)
        part = parse_cosing_csv(decode(raw), annex)
        print('CosIng bilag %s: %d poster' % (annex, len(part)))
        if len(part) < (10 if annex != 'V' else 20):
            raise ValueError('For få poster i bilag %s' % annex)
        entries.extend(part)
    index = {}
    for i, e in enumerate(entries):
        for n in e.pop('names'):
            index.setdefault(n, []).append(i)
    for e in entries:
        if not e['child']:
            e.pop('child')
    return {'source': 'EU CosIng (bilag II, III og V)', 'entries': entries, 'index': index}


def build_additives(local_file=None):
    if local_file:
        with open(local_file, 'rb') as f:
            tax = json.loads(f.read())
    else:
        tax = json.loads(fetch(ADDITIVES_URL))
    out = {}
    for tag, props in tax.items():
        if not isinstance(props, dict):
            continue
        risk = None
        for k, v in props.items():
            if 'overexposure_risk' in k and isinstance(v, dict):
                val = v.get('en') or next(iter(v.values()), '')
                m = re.search(r'(high|moderate|no)', str(val))
                risk = m.group(1) if m else None
        if not risk:
            continue
        name = props.get('name', {})
        nm = name.get('da') or name.get('en') or tag
        url = None
        for k, v in props.items():
            if 'efsa_evaluation_url' in k and isinstance(v, dict):
                url = v.get('en') or next(iter(v.values()), None)
        out[tag] = {'name': nm, 'risk': risk, **({'url': url} if url else {})}
    print('Tilsætningsstoffer med EFSA-risikovurdering: %d' % len(out))
    if len(out) < 10:
        raise ValueError('For få tilsætningsstoffer')
    return out


def write(name, obj):
    os.makedirs(DATA, exist_ok=True)
    with open(os.path.join(DATA, name), 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cosing-dir')
    ap.add_argument('--additives-file')
    ap.add_argument('--obf-file')
    ap.add_argument('--only', help='kommasepareret: cosing,additives,dictionary')
    a = ap.parse_args()
    ok = True
    jobs = (('cosing', 'cosing.json', lambda: build_cosing(a.cosing_dir)),
            ('additives', 'additives.json', lambda: build_additives(a.additives_file)),
            ('dictionary', 'inci_dict.json', lambda: build_dictionary(a.cosing_dir, a.obf_file)))
    only = set((a.only or 'cosing,additives,dictionary').split(','))
    for key, fname, fn in jobs:
        if key not in only:
            continue
        try:
            write(fname, fn())
        except Exception as e:  # behold eksisterende fil
            ok = False
            print('ADVARSEL: %s blev ikke opdateret: %s' % (fname, e), file=sys.stderr)
    return 0 if ok else 0  # fejl i en kilde må ikke stoppe udrulningen


if __name__ == '__main__':
    sys.exit(main())
