import itertools, json, random, re, sys
U='../../src/'
src=open(U+'pieces.ts',encoding='utf8').read(); ks=open(U+'shapes/kinds.ts',encoding='utf8').read()
P={m[1]:dict(r=m[2],path=m[3],zone=m[4],needs=m[5]) for m in re.finditer(r"^  (\w+): \{ name: .*?rarity: '(\w+)', path: '(\w+)'.*?zone: '(\w+)'.*?(?:needs: '(\w+)'.*)?\},?$",src,re.M)}
S={m[1]:dict(region=m[2],path=m[3]) for m in re.finditer(r"^  (\w+): \{ name: .*?region: '(\w+)', path: '(\w+)'",ks,re.M)}
PATHS=['rempart','bolide','arsenal','ville','ogre']; BASES=['chenilles','roues','pattes']; KINDS=['tireur','abordeur','mecano','pillard']
NAMES=['Nénette','Gros Zinc','Tante Cambouis','La Brocante','Le Cric','Mémé Boulon']
def kit(path,size,rng):
    own=[p for p in P if P[p]['path']==path and p!='mitrailleuse']; rng.shuffle(own); own.sort(key=lambda p:P[p]['r']=='legendaire')
    n=[1,3,6][size-1]; got=own[:n]; got=list(dict.fromkeys(sum([[P[p]['needs']] if P[p]['needs'] else [] for p in got],[])+got))
    rest=[p for p in P if p not in got and p!='mitrailleuse' and P[p]['r']!='legendaire' and not P[p]['needs']]; got+=rng.sample(rest,[1,2,3][size-1])
    sh=[x for x in S if S[x]['path']==path]; rng.shuffle(sh)
    shapes=[[x,size] for x in sh[:max(0,size-1)]]
    seen=set(); shapes=[s for s in shapes if not (S[s[0]]['region'] in seen or seen.add(S[s[0]]['region']))]
    return dict(forms=[rng.choice('AB') for _ in range(size-1)],pieces=[['mitrailleuse',1]]+[[p,1] for p in got],shapes=shapes,crew=[KINDS[i%4] for i in range([1,3,5][size-1]+(2 if path=='ville' else 0))])
def make(seed,duels,mode):
    rng=random.Random(seed); jobs=[]
    if duels:
        pairs=[(a,b) for a in PATHS for b in PATHS if a<b]
        i=0
        for _ in range(duels):
            for size in (2,3):
                for a,b in pairs:
                    seats=[]
                    for q,p in enumerate(rng.sample([a,b],2)): seats.append(dict(name=NAMES[q],base=rng.choice(BASES),level=2,path=p,**kit(p,size,rng)))
                    jobs.append(dict(id=f'{seed}-d{i}',kind='duel',size=size,seed=rng.randrange(10**9),seats=seats)); i+=1
    tables={n:[c if n<=5 else c+(PATHS[k%5],) for k,c in enumerate(itertools.combinations(PATHS,min(n,5)))] for n in range(2,7)}
    for n,count,minutes,kind in mode:
        # v : voies imposées. l : libres. m : voies imposées, et quelqu'un au hasard est détruit et dévoré à 40 % de la partie.
        forced=kind!='l'
        for i in range(count):
            # Toutes les rencontres possibles à leur tour, et pas seulement les voies voisines dans la liste.
            if i%len(tables[n])==0: rng.shuffle(tables[n])
            paths=list(tables[n][i%len(tables[n])]); rng.shuffle(paths); bases=[BASES[(i+j)%3] for j in range(n)]; rng.shuffle(bases)
            seats=[dict(name=NAMES[j],base=bases[j],level=1 if forced else rng.choice([0,1,1,2]),**(dict(path=paths[j]) if forced else {})) for j in range(n)]
            jobs.append(dict(id=f'{seed}-p{n}-{minutes}-{kind}{i}',kind='party',n=n,minutes=minutes,random=False,**(dict(fell=dict(t=minutes*24,who=i%n)) if kind=='m' else {}),seed=rng.randrange(10**9),seats=seats))
    rng.shuffle(jobs); return jobs
def kites(seed,count,by='bolide',far=50):
    # Un joueur qui harcèle de loin, dans le dos : contre chaque voie, à armes égales puis une taille en dessous.
    rng=random.Random(seed); jobs=[]
    for i in range(count):
        for foe in PATHS:
            if foe==by: continue
            for size,less in ((2,0),(3,0),(3,1)):
                seats=[dict(name=NAMES[q],base=rng.choice(BASES),level=2,path=p,**kit(p,s,rng)) for q,(p,s) in enumerate(((foe,size),(by,size-less)))]
                jobs.append(dict(id=f'{seed}-k{far}-{foe}-{size}{size-less}-{i}',kind='duel',size=size,kite=far,by=by,seed=rng.randrange(10**9),seats=seats))
    rng.shuffle(jobs); return jobs
def tuned(jobs,**versions):
    # Les mêmes parties, avec les mêmes graines, dans plusieurs réglages : tuned(jobs, avant={…}, apres={…})
    return [dict(j,id=f"{j['id']}@{v}",version=v,tune=t) for j in jobs for v,t in versions.items()]
if __name__=='__main__':
    out,seed,duels,*mode=sys.argv[1:]
    j=make(int(seed),int(duels),[(int(a),int(b),int(c),d) for a,b,c,d in (m.split('x') for m in mode)])
    json.dump(j,open(out,'w',encoding='utf8'),ensure_ascii=False); json.dump({**{p:P[p]['path'] for p in P},**{s:S[s]['path'] for s in S}},open('tables.json','w')); print(len(j),'parties',len(P),'pieces',len(S),'formes')
