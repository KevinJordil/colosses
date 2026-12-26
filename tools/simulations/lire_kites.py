# Le harceleur : qui gagne quand un Bolide reste loin. python lire_kites.py lot.jsonl
import json,sys,math
from collections import defaultdict as D
R=[json.loads(l) for f in sys.argv[1:] for l in open(f,encoding='utf8')]; R=[r for r in R if r['job'].get('kite') and not r.get('crash')]
med=lambda a:sorted(a)[len(a)//2] if a else 0
T=D(lambda:[0,0,0,[],[],[],[],[],[],[],[]])
for r in R:
    foe=next(i for i,s in enumerate(r['job']['seats']) if s['path']!=r['job']['by']); k=r['kiter']
    t=T[r['job'].get('version','-'),r['job']['id'].split('@')[0].rsplit('-',1)[0].split('-',1)[1]]; t[0]+=1
    lost=(r['downs'] or [dict(who=None)])[0]['who']
    if lost==k: t[1]+=1
    elif lost is None: t[2]+=1
    hull={m['id']:m['hull'] for m in r['men']}; t[3].append(hull[foe]); t[4].append(hull[k]); t[5].append(r['n'].get('dos',0)/max(1,r['end'])); t[6].append(r['n'].get('recul',0)/max(1,r['end'])); t[7].append(r['n'].get('feu',0)/max(1,r['end']))
    if r['knees'] and r['knees'][0][1]!=k: t[8].append(r['knees'][0][0])
    t[9].append(r['taken'].get(str(foe),0)*60/max(1,r['end'])); t[10].append(r['taken'].get(str(k),0)*60/max(1,r['end']))
for k in sorted(T,key=lambda k:(k[1],k[0])):
    n,w,d,a,b,s,g,h,q,u,v=T[k]; print(f"{k[1]:20} {k[0]:8} n={n:3} harceleur battu {100*w/n:3.0f} % | personne {100*d/n:3.0f} % | harceleur gagne {100*(n-w-d)/n:3.0f} % | coque perdue par minute : poursuivi {100*sum(u)/n:.0f} %, harceleur {100*sum(v)/n:.0f} % | dans le dos {100*sum(s)/n:.0f} % du temps, écart {sum(g)/n:.0f} m, à portée {100*sum(h)/n:.0f} %, à genoux en {med(q):.0f} s ({len(q)})")
