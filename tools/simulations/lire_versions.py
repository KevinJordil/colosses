# avant/après par version : duels voie contre voie, part de victoires de chaque voie en partie
import json,sys,math
from collections import defaultdict as D
R=[json.loads(l) for f in sys.argv[1:] for l in open(f)]; R=[r for r in R if not r.get('crash')]
def w(a,n):   # intervalle de Wilson à 95 %
    if not n: return '-'
    p=a/n; z=1.96; c=(p+z*z/2/n)/(1+z*z/n); h=z*math.sqrt(p*(1-p)/n+z*z/4/n/n)/(1+z*z/n)
    return f'{100*p:.0f} % [{100*(c-h):.0f}-{100*(c+h):.0f}] n={n}'
P=['rempart','bolide','arsenal','ville','ogre']
V=sorted({r['job'].get('version','') for r in R},reverse=True)
def loser(r):
    if r['downs']: return r['downs'][0]['who']
    if r['knees']: return r['knees'][0][1]
for v in V:
    for size in (2,3,0):
        W=D(lambda:[0,0]); T=D(lambda:[0,0]); none=0
        for r in R:
            j=r['job']
            if j['kind']!='duel' or j.get('version','')!=v or size and j['size']!=size: continue
            l=loser(r)
            if l is None:
                none+=1; b=[x for x in r['bouts']]
                if not b: continue
                l=b[-1]['who'] if b[-1]['won'] else b[-1]['by']
            p=[s['path'] for s in j['seats']]
            for i in (0,1): W[p[i],p[1-i]][1]+=1; W[p[i],p[1-i]][0]+=i!=l; T[p[i]][1]+=1; T[p[i]][0]+=i!=l
        print('\nDUELS',v,'taille',size or '2+3','(sans destruction ni genou, jugés au dernier abordage :',none,')')
        for a in P: print(f'{a:8}',' '.join(f"{W[a,b][0]}/{W[a,b][1]}".rjust(6) for b in P),'  total',w(*T[a]))
print()
for v in V:
    for n in (2,3,4):
        g=[r for r in R if r['job']['kind']=='party' and r['job']['n']==n and r['job'].get('version','')==v and r.get('rank') and r.get('felled')]
        won=sum(r['rank'][0]==r['felled']['who'] for r in g); share=[]
        for r in g:
            m={x['id']:x['weight'] for x in r['men']}; o=[y for k,y in m.items() if k!=r['felled']['who']]; share.append(m[r['felled']['who']]/max(1,sum(o)/len(o)))
        ag=sum(any(d['who']==r['felled']['who'] and d['t']>r['felled']['t']+1 for d in r['downs']) for r in g)
        last=sum(r['rank'][-1]==r['felled']['who'] for r in g)
        share.sort()
        print(v,n,'joueurs | gagne',w(won,len(g)),'| dernier',w(last,len(g)),'| poids',round(share[len(share)//2],2) if share else '-','| redétruit',w(ag,len(g)))
