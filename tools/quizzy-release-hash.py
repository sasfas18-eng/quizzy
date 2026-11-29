"""Fingerprint two *local* export files. Does not contact a host or deploy anything.
record OLD_A OLD_B > prev.json   |   check prev.json CURRENT_A CURRENT_B
The order is the two stable publication channels, not a glob.
"""
from pathlib import Path
import hashlib,json,sys
def hashes(paths):
    result=[]
    for f in paths:
        p=Path(f)
        if not p.is_file() or not p.stat().st_size:raise ValueError('missing or empty export: '+str(p))
        with p.open('rb') as b:result.append(hashlib.file_digest(b,'sha256').hexdigest())
    return result
def main(args):
    if args[:1]==['record'] and len(args)==3:print(json.dumps({'schema':1,'channels':hashes(args[1:])},indent=2));return
    if args[:1]==['check'] and len(args)==4:
        prev=json.loads(Path(args[1]).read_text());got=hashes(args[2:])
        if prev.get('schema')!=1 or got!=prev.get('channels'):raise ValueError('STOP: one or both channel exports differ from the recorded state')
        print('Both local exports match.');return
    raise ValueError(__doc__)
if __name__=='__main__':
    try:main(sys.argv[1:])
    except (ValueError,OSError) as e:sys.exit(str(e))
