from pathlib import Path
import hashlib,base64,json
p=Path('docs/sw.js')
s=p.read_text().split('const hashes = ')[0]
files=json.loads(s.split('const FILES = ')[1].split(';')[0])

# Derive offline library order from actual additions, before hashing the assets.
# A code-only release must never make an older passage appear new.
def record_additions():
    sections = p.parent / 'sections.js'
    src = sections.read_text(encoding='utf-8')
    marker = 'const CATALOG_ADDITIONS = '
    start = src.index(marker) + len(marker)
    rows, size = json.JSONDecoder().raw_decode(src[start:])
    version = int(s.split('const CACHE = "sutra-v')[1].split('"')[0])
    ends = {}
    last_version = 0
    for book_id, release, first, last in rows:
        if first != ends.get(book_id, 0) + 1 or first > last or release < last_version:
            raise ValueError(f'Invalid addition history for {book_id}')
        ends[book_id] = last
        last_version = release
    catalog = json.loads((p.parent / 'data/sutras.json').read_text(encoding='utf-8'))
    if ends.keys() - {b['id'] for b in catalog}:
        raise ValueError('Missing books in catalog')
    new = []
    for book in catalog:
        key = book['id']
        old = ends.get(key, 0)
        count = len(book['paragraphs'])
        if count < old:
            raise ValueError(f'Shortened book: {key}')
        if count > old:
            if version <= last_version:
                raise ValueError('Bump the release before recording additions')
            new.append([key, version, old + 1, count])
    if new:
        encoded = '[\n  ' + ',\n  '.join(json.dumps(row) for row in rows + new) + '\n]'
        sections.write_text(src[:start] + encoded + src[start+size:], encoding='utf-8')

record_additions()

def digest(path):
 return base64.b64encode(hashlib.sha256((p.parent/('index.html' if path=='./' else path)).read_bytes()).digest()).decode()
p.write_text(s+'const hashes = '+json.dumps({k:digest(k) for k in (x.split('?')[0] for x in files)},indent=2)+';\n')
