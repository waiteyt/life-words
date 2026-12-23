#!/usr/bin/env python3
"""把人工校正套用到現有的 data/words.json，不用重新下載辭典資料。

  data/zhuyin-overrides.tsv   注音
  data/taigi-overrides.tsv    台語（錄音編號查 data/sutian-ids.json）

用法：python3 tools/apply_overrides.py
"""
import json, re, unicodedata
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / 'data'

def read_tsv(name):
    rows = {}
    for line in (DATA / name).read_text(encoding='utf-8').splitlines():
        if line.strip() and not line.startswith('#'):
            k, *v = line.split('\t')
            rows[k] = v
    return rows

def apply_zhuyin(words):
    fix, n = read_tsv('zhuyin-overrides.tsv'), 0
    for w in words:
        if w['zh'] in fix and w['zhuyin'] != fix[w['zh']][0]:
            w['zhuyin'] = fix[w['zh']][0]; n += 1
    return n

def apply_taigi(words):
    fix, n = read_tsv('taigi-overrides.tsv'), 0
    ids = json.loads((DATA / 'sutian-ids.json').read_text(encoding='utf-8'))
    norm = lambda x: re.sub(r'[\s\-]', '', unicodedata.normalize('NFC', x or '').lower())
    for w in words:
        if w['zh'] not in fix:
            continue
        han, lo = (fix[w['zh']] + [''])[:2]
        old = w.get('tw')
        if han == '-':
            if old: w['tw'] = None; n += 1
            continue
        if old and old['han'] == han and (not lo or norm(old['lo']) == norm(lo) or old.get('sid')):
            continue
        hit = next((c for c in ids.get(han, []) if c.get('audio') and (not lo or norm(c['lo']) == norm(lo))), None)
        w['tw'] = {'han': han, 'lo': lo or (hit['lo'] if hit else ''), 'src': 'override', **({'sid': hit['id']} if hit else {})}
        n += 1
    return n

if __name__ == '__main__':
    p = DATA / 'words.json'
    d = json.loads(p.read_text(encoding='utf-8'))
    z, t = apply_zhuyin(d['words']), apply_taigi(d['words'])
    order = ['id', 'zh', 'zhuyin', 'en', 'tw', 'cat', 'level', 'emoji', 'wiki']
    d['words'] = [{k: w[k] for k in order if w.get(k) is not None} for w in d['words']]
    p.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'注音改了 {z} 個，台語改了 {t} 個')
