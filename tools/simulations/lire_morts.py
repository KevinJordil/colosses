# Ce que coûte une mort, et ce qu'on peut encore en faire. python lire_morts.py lot.jsonl [lot.jsonl…]
import json, sys, math
from collections import defaultdict as D
sys.stdout.reconfigure(encoding='utf8')
R=[json.loads(l) for f in sys.argv[1:] for l in open(f,encoding='utf8')]
R=[r for r in R if r['job']['kind']=='party' and not r.get('crash') and r.get('rank')]
med=lambda a:sorted(a)[len(a)//2] if a else 0
def ci(w,n): return f'{100*w/n:.0f}±{196*math.sqrt(max(.01,(w/n)*(1-w/n))/n):.0f} % ({n})' if n else '-'
kind=lambda r:(r['job']['n'],r['job']['minutes'],bool(r['job'].get('fell')),r['job'].get('version',''))
for key in sorted({kind(r) for r in R}):
    n,m,fell,version=key; g=[r for r in R if kind(r)==key]
    print(f"\n-- {version} {n} joueurs, {m} min{', une mort au hasard' if fell else ''} : {len(g)} parties (gagner au hasard : {100//n} %)")
    if fell:
        h=[r for r in g if r.get('felled')]
        won=lambda k:sum(r['rank'][0]==r['felled'][k] for r in h)
        print('  détruit au hasard, gagne',ci(won('who'),len(h)),'| celui qui l’a dévoré gagne',ci(won('by'),len(h)))
        share=[]
        for r in h:
            w={x['id']:x['weight'] for x in r['men']}; o=[v for k,v in w.items() if k!=r['felled']['who']]; share.append(w[r['felled']['who']]/max(1,sum(o)/len(o)))
        print('  son poids à la fin, face à la moyenne des autres',round(med(share),2))
        lead=lambda r:max(range(n),key=lambda i:r['felled']['before'][i][0])==r['felled']['who']
        print('  … s’il menait',ci(sum(r['rank'][0]==r['felled']['who'] for r in h if lead(r)),sum(map(lead,h))),'| s’il était derrière',ci(sum(r['rank'][0]==r['felled']['who'] for r in h if not lead(r)),sum(not lead(r) for r in h)))
        again=sum(any(d['who']==r['felled']['who'] and d['t']>r['felled']['t']+1 for d in r['downs']) for r in h); print('  détruit une 2e fois',ci(again,len(h)),'| détruit quelqu’un ensuite',ci(sum(any(d['by']==r['felled']['who'] and d['t']>r['felled']['t']+1 for d in r['downs']) for r in h),len(h)))
    downs=[(r,d) for r in g for d in r['downs']]
    f=[r for r in g if r['downs']]
    if not fell: print('  premier détruit, gagne quand même',ci(sum(r['rank'][0]==r['downs'][0]['who'] for r in f),len(f)),'| morts par partie',round(len(downs)/len(g),1))
    same=[(a['who']==b['who']) for r in g for a,b in zip(r['downs'],r['downs'][1:])]
    streak=[]
    for r in g:
        run=D(int); worst=0
        for d in r['downs']:
            run[d['who']]+=1; worst=max(worst,run[d['who']])
            if d['by']>=0: run[d['by']]=0
        streak.append(worst)
    print('  la mort suivante est pour le même',ci(sum(same),len(same)),'| morts de suite sans rendre la pareille, 3 ou plus',ci(sum(s>=3 for s in streak),len(streak)),'| au pire',max(streak,default=0))
    # Pour regrandir : minutes entre la mort et la taille retrouvée (une mesure par minute).
    for s in (2,3):
        t=[]; seen=0
        for r,d in downs:
            if d['sw']<s: continue
            k=math.ceil(d['t']/60)+0; seen+=1
            back=next((i-d['t']/60 for i in range(k,len(r['line'])) if r['line'][i][d['who']][1]>=s and i*60>d['t']+8 and not any(e['who']==d['who'] and d['t']<e['t']<=i*60 for e in r['downs'])),None)
            if back is not None: t.append(back)
        if seen: print(f'  retrouve la taille {s} :',ci(len(t),seen),f'en {med(t):.1f} min',end=' ;')
    print()
    gap=[]
    for r in g:
        w=sorted((x['weight'] for x in r['men']),reverse=True); gap.append(w[0]/max(1,w[-1]))
    print('  premier / dernier à la fin',f'{med(gap):.1f}x','| changements de meneur',round(sum(max(0,len(r['leads'])-1) for r in g)/len(g),1))
