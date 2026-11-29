"""Compare manually exported JSONs from paired live runs. No accounts, network or uploads.
Usage: python3 tools/quizzy-run-compare.py baseline/ candidate/
One non-empty JSON per observation. Use the same basename for the same lecture/size/repeat.
Timing CSVs from release 73 may be adapted locally to the same schema (ms). Missing is not zero.
"""
import sys, json, math, statistics, pathlib
def get(d):
    fs=sorted(pathlib.Path(d).glob('*.json'))
    if not fs: raise ValueError('no JSON: '+d)
    out={}
    for f in fs:
        z=json.loads(f.read_text(encoding='utf-8'))
        required=[z.get('requested'),z.get('delivered')]
        if not all(isinstance(v,int) and not isinstance(v,bool) for v in required) or not 0<=required[1]<=required[0] or not required[0]:raise ValueError('bad counts: '+f.name)
        t=z.get('timing_ms') or {}; wall=t.get('total'); hidden=t.get('hidden')
        active=wall-hidden if all(type(x) in (int,float) and math.isfinite(x) and x>=0 for x in (wall,hidden)) and wall>=hidden else None
        out[f.name]=(required[0],required[1],active, bool(z.get('quota')),z.get('stop'))
    return out
def quant(values,p):
    v=sorted(values);return round(v[math.ceil(p*len(v))-1]/1000,2) if v else None
def summary(a,b):
    if set(a)!=set(b): raise ValueError('paired filenames differ: '+str(sorted(set(a)^set(b))))
    if any(x[0]!=b[k][0] for k,x in a.items()): raise ValueError('requested count differs within a pair')
    out=[]
    for n in sorted({x[0] for x in a.values()}):
        matched=[k for k,x in a.items() if x[0]==n]
        eligible=[k for k in matched if all(d[k][1]==n and d[k][2] is not None for d in (a,b))]
        row={'requested':n,'runs_per_version':len(matched),'paired_completed_with_timing':len(eligible)}
        for d,label in ((a,'before'),(b,'after')):
            times=[d[k][2] for k in eligible];row[label]={'completed':sum(d[k][1]==n for k in matched),'quota_hits':sum(d[k][3] for k in matched),'p50_active_seconds_paired':quant(times,.5),'p95_active_seconds_paired':quant(times,.95),'median_delivered':statistics.median(d[k][1] for k in matched)}
        row['note']='exploratory; fewer than 20 matched completed runs' if len(eligible)<20 else 'still requires manual answer and leak audit'
        out.append(row)
    return out
if __name__=='__main__':
    try:
        if len(sys.argv)!=3:raise ValueError(__doc__)
        print(json.dumps(summary(get(sys.argv[1]),get(sys.argv[2])),ensure_ascii=False,indent=2))
    except (ValueError,OSError) as e:sys.exit(str(e))
