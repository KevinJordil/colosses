# Les plaques de l'interface : un cadre de métal aux coins mordus, une fonte noire dedans, quatre rivets. Découpées en neuf par border-image.
# Firefox les reçoit en images de 288 px sans perte (src/assets/ui/*.webp), à refaire si un cadre change.
import sys
def notch(e, s=96, r=11):  # coins creusés, comme une plaque de constructeur
    a, b = e, s - e
    return f'M{a+r} {a}H{b-r}A{r} {r} 0 0 0 {b} {a+r}V{b-r}A{r} {r} 0 0 0 {b-r} {b}H{a+r}A{r} {r} 0 0 0 {a} {b-r}V{a+r}A{r} {r} 0 0 0 {a+r} {a}Z'
def plate(metal, top, low, rivet, wide=3.2, glow=''):
    hi, mid, lo = metal
    riv = ''.join(f'<circle cx="{x}" cy="{y}" r="2.7" fill="#0009"/><circle cx="{x}" cy="{y-.5}" r="2.1" fill="{rivet}"/><circle cx="{x-.6}" cy="{y-1.1}" r=".8" fill="#fff" opacity=".45"/>' for x in (18, 78) for y in (18, 78)) if rivet else ''
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96"><defs><linearGradient id="m" x2="0" y2="1"><stop stop-color="{hi}"/><stop offset=".22" stop-color="{mid}"/><stop offset=".5" stop-color="{hi}"/><stop offset=".78" stop-color="{mid}"/><stop offset="1" stop-color="{lo}"/></linearGradient><linearGradient id="f" x2="0" y2="1"><stop stop-color="{top}"/><stop offset="1" stop-color="{low}"/></linearGradient></defs><path d="{notch(.5)}" fill="#070504"/><path d="{notch(1.6)}" fill="url(#m)"/><path d="{notch(1.6+wide)}" fill="#070504"/><path d="{notch(2.8+wide)}" fill="url(#f)"/><path d="{notch(5.4+wide)}" fill="none" stroke="{mid}" stroke-opacity=".38" stroke-width=".9"/>{riv}</svg>'''
IRON = ('#2b2622f5', '#171411f7')
out = {
    'fonte': plate(('#6e655a', '#3d3731', '#26211d'), *IRON, '#7d7266', 2),
    'laiton': plate(('#dcbc7c', '#8a6936', '#4e3817'), *IRON, '#c9a566'),
    # Le gros bouton : du laiton plein, usé au milieu.
    'bouton': plate(('#5a4220', '#3a2911', '#241808'), '#d8b673', '#94713a', '#5a4220', 1.6),
    'danger': plate(('#e0b06a', '#8a5a2c', '#4a2a12'), '#9c2414', '#5e1108', '#d8a860', 2),
    # L'acier change de couleur quand on le chauffe : gris, bleu, violet, puis l'or.
    'commun': plate(('#d4cfc6', '#7d7770', '#4a453f'), *IRON, '#a8a298'),
    'rare': plate(('#8fc2f0', '#2f6cae', '#16375e'), '#212833f7', '#12161df8', '#5d9ad6'),
    'epique': plate(('#d3a2f2', '#8343b4', '#401a5e'), '#2b2133f7', '#17111cf8', '#a869d8'),
    'legendaire': plate(('#ffe09a', '#e08a22', '#7e3c08'), '#3a2614f7', '#1d1109f8', '#ffc45c', 4),
}
for n, s in out.items(): open(f'{sys.argv[1]}/{n}.svg', 'w', encoding='utf8').write(s)
print({n: len(s) for n, s in out.items()})
