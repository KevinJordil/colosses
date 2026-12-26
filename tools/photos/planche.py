# python3 planche.py <sortie.jpg> <colonnes> <image> [image…]      Une planche contact, avec le nom de chaque scène.
import os, sys
from PIL import Image, ImageDraw
out, cols, files = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
W = 1920 // cols; H = W * 9 // 16
sheet = Image.new('RGB', (W * cols, H * -(-len(files) // cols)))
for i, f in enumerate(files):
    im = Image.open(f).convert('RGB').resize((W, H), Image.LANCZOS)
    ImageDraw.Draw(im).text((6, 4), "/".join(os.path.abspath(f)[:-4].split("/")[-2:]), fill='white', stroke_width=2, stroke_fill='black')
    sheet.paste(im, (i % cols * W, i // cols * H))
sheet.save(out, quality=90)
