from pathlib import Path
import hashlib,base64,json
p=Path('docs/sw.js')
s=p.read_text().split('const hashes = ')[0]
files=json.loads(s.split('const FILES = ')[1].split(';')[0])
def digest(path):
 return base64.b64encode(hashlib.sha256((p.parent/('index.html' if path=='./' else path)).read_bytes()).digest()).decode()
p.write_text(s+'const hashes = '+json.dumps({k:digest(k) for k in (x.split('?')[0] for x in files)},indent=2)+';\n')
