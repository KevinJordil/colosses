import json, sys, math
from collections import defaultdict as D, Counter
sys.stdout.reconfigure(encoding='utf8')
R=[json.loads(l) for f in sys.argv[1:] for l in open(f,encoding='utf8')]
T=json.load(open('tables.json'))
bad=[r for r in R if r.get('crash') or r['errors']]
print('parties',len(R),'| plantages',len(bad),[(r['job']['id'],r.get('crash'),r['errors'][:1]) for r in bad][:4],'| NaN',sum(r['n'].get('NaN',0) for r in R),'| abordages coincés',sum(r.get('stuck',0) for r in R),'| fautes',Counter(str(f)[:90] for r in R for f in r.get('faults',[])).most_common(3))
R=[r for r in R if not r.get('crash')]
med=lambda a:sorted(a)[len(a)//2] if a else 0
q=lambda a,p:sorted(a)[min(len(a)-1,int(p*len(a)))] if a else 0
pct=lambda w,n:f'{100*w/n:.0f}%' if n else '-'
def ci(w,n): return f'{100*w/n:.0f}±{196*math.sqrt(max(.01,(w/n)*(1-w/n))/n):.0f}({n})' if n else '-'
PA=['rempart','bolide','arsenal','ville','ogre']
def sorts(g):
    c=Counter(s[2] for r in g for s in r.get('sorts',[])); n=sum(c.values()); return {k:pct(v,n) for k,v in c.most_common()},n
def bouts(g):
    b=[(x,r) for r in g for x in r['bouts']]
    if not b: return
    print('  abordages',len(b),'| gagnés par l’attaquant',ci(sum(x['won'] for x,_ in b),len(b)),'| durée',med([x['dur'] for x,_ in b]),f"({q([x['dur'] for x,_ in b],.1)}-{q([x['dur'] for x,_ in b],.9)})",'| pourquoi',dict(Counter(x['why'] for x,_ in b)))
    print('  équipage att−déf → gagné:',{k:ci(sum(x['won'] for x,_ in b if f(x)),sum(1 for x,_ in b if f(x))) for k,f in (('moins',lambda x:x['crew'][0]<x['crew'][1]),('égal',lambda x:x['crew'][0]==x['crew'][1]),('plus',lambda x:x['crew'][0]>x['crew'][1]))},'| près',ci(sum(x['won'] for x,_ in b if not x['far']),sum(1 for x,_ in b if not x['far'])))
du=[r for r in R if r['job']['kind']=='duel']
if du:
    print('\n== DUELS'); 
    for s in (2,3):
        g=[r for r in du if r['job']['size']==s]; kn=[r['knees'][0][0]-r['first'] for r in g if r['knees']]; de=[r['end']-r['first'] for r in g if r['downs']]
        print('taille',s,'n',len(g),'| sans vainqueur',sum(not r['downs'] for r in g),'| 1er coup→genoux',round(med(kn)),f'({round(q(kn,.1))}-{round(q(kn,.9))}) | →mort',round(med(de)),'| dernière cause',dict(Counter(r['downs'][0]['cause'] for r in g if r['downs'])))
    bouts(du); print('  sorts',sorts(du))
    W=D(lambda:[0,0]); B=D(lambda:[0,0]); PC=D(lambda:[0,0]); V=D(lambda:[0,0])
    for r in du:
        if r['downs']: lose=r['downs'][0]['who']
        elif r['knees']: lose=r['knees'][0][1]
        else: continue
        S=r['job']['seats']
        for i,s in enumerate(S):
            w=int(i!=lose); o=S[1-i]
            W[s['path'],r['job']['size']][0]+=w; W[s['path'],r['job']['size']][1]+=1; V[s['path'],o['path']][0]+=w; V[s['path'],o['path']][1]+=1
            if s['base']!=o['base']: B[s['base']][0]+=w; B[s['base']][1]+=1
            for p,_ in s['pieces']+s['shapes']:
                if p!='mitrailleuse': PC[p][0]+=w; PC[p][1]+=1
    for s in (2,3): print('  voies t',s,{p:ci(*W[p,s]) for p in PA})
    print('  face à face (ligne gagne):'); [print('   ',p.ljust(8),' '.join(f'{o[:4]} {pct(*V[p,o]) if o!=p else "--":>4}' for o in PA)) for p in PA]
    print('  bases',{k:ci(*v) for k,v in B.items()}); print('  pièces',', '.join(f'{k} {100*w/n:.0f}({n})' for k,(w,n) in sorted(PC.items(),key=lambda x:-x[1][0]/x[1][1]) if n>=8))
P=[r for r in R if r['job']['kind']=='party']
print('\n== PARTIES')
def dom(x): t=x['tally']; m=max(t.values()); return max(t,key=t.get) if m>=2 else 'aucune'
for key in sorted({(r['job']['n'],r['job']['minutes'],bool(r['job']['seats'][0].get('path'))) for r in P}):
    n,m,v=key; g=[r for r in P if (r['job']['n'],r['job']['minutes'],bool(r['job']['seats'][0].get('path')))==key]; men=[x for r in g for x in r['men']]
    top=[sorted((x['weight'] for x in r['men']),reverse=True) for r in g]
    print(f"\n-- {n} joueurs {m} min {'voies' if v else 'libres'} : {len(g)} | poids med {med([x['weight'] for x in men])} max {max(x['weight'] for x in men)} | 1er/2e {med([t[0]/max(1,t[1]) for t in top]):.1f}x (90% {q([t[0]/max(1,t[1]) for t in top],.9):.0f}x) | meneurs {sum(len(r['leads']) for r in g)/len(g):.1f} | tailles {dict(Counter(x['size'] for x in men))}")
    print('  morts/machine',f"{sum(len(r['downs']) for r in g)/len(men):.2f}",dict(Counter(d['cause'] for r in g for d in r['downs']).most_common()),'| genoux/machine',f"{sum(len(r['knees']) for r in g)/len(men):.2f}",'s de combat avant',med([k[3] for r in g for k in r['knees']]),'| jamais mortes',pct(sum(all(d['who']!=x['id'] for d in r['downs']) for r in g for x in r['men']),len(men)))
    print('  combats/machine',f"{sum(x['quiet']['fights'] for x in men)/len(men):.1f}",'| sans combat',pct(sum(x['quiet']['fights']==0 for x in men),len(men)),'| 1er coup',round(med([r['first'] for r in g])),'s | plus long calme',med([x['quiet']['worst'] for x in men]),'s | km/h',med([round(x['move']['far']/max(1,x['move']['t'])*3.6) for x in men]),'pleine vapeur',pct(sum(x['move']['steam'] for x in men),sum(x['move']['t'] for x in men)),'| immobile max',sorted((x['move']['worst'] for x in men),reverse=True)[:5])
    for a in (m//3,2*m//3): ok=[r for r in g if len(r['line'])>a]; print(f'  meneur à {a} min gagne',ci(sum(max(range(n),key=lambda i:r['line'][a][i][0])==r['rank'][0] for r in ok),len(ok)),end=' ;')
    for s in (2,3): ts=[next((k for k,l in enumerate(r['line']) if l[i][1]>=s),None) for r in g for i in range(n)]; ok=[t for t in ts if t is not None]; print(f' taille {s}: {pct(len(ok),len(ts))} à {med(ok)} min',end=' ;')
    print(); bouts(g); print('  sorts',sorts(g)); 
    if v:
        c=D(lambda:[0,0]); w=D(list)
        for r in g:
            tot=sum(x['weight'] for x in r['men'])
            for x in r['men']: c[x['path']][0]+=x['id']==r['rank'][0]; c[x['path']][1]+=1; w[x['path']].append(x['weight']/tot*n)
        print(f'  victoires par voie (juste = {100//n}%):',{p:ci(*c[p]) for p in PA},'| part du poids',{p:round(sum(w[p])/max(1,len(w[p])),2) for p in PA},'| poids med',{p:med([x['weight'] for x in men if x['path']==p]) for p in PA})
        print('  pièces de sa voie',{p:med([x['tally'][p] for x in men if x['path']==p]) for p in PA})
    else: print('  voie dominante',dict(Counter(dom(x) for x in men)),'| victoires',{k:f'{(w/(e/n) if e else 0):.1f}x({e})' for k,(w,e) in ((k,(sum(x['id']==r['rank'][0] for r in g for x in r['men'] if dom(x)==k),sum(dom(x)==k for x in men))) for k in PA+['aucune'])})
    c=D(lambda:[0,0]); 
    for r in g:
        for x in r['men']: c[x['base']][0]+=x['id']==r['rank'][0]; c[x['base']][1]+=1
    print('  bases',{k:ci(*z) for k,z in c.items()})
    # suite d'un sort : poids gagné et victoire de qui a choisi
    c=D(lambda:[0,0])
    for r in g:
        for s in r.get('sorts',[]): c[s[2],s[3]][0]+=r['rank'][0]==s[1]; c[s[2],s[3]][1]+=1
    print('  après un sort, il gagne la partie',{f'{a}/{b}':ci(*z) for (a,b),z in sorted(c.items()) if z[1]>3})
    from_=Counter(); [from_.update(r['from']) for r in g]; t=sum(from_.values()) or 1; print('  ferraille',{k:pct(v,t) for k,v in from_.most_common(7)})
    e=Counter(); [e.update(r['n']) for r in g]; print('  évènements/partie',{k:round(v/len(g),1) for k,v in e.most_common(24)})
