# python3 -I qa/planche.py dossier sortie.jpg colonnes largeur [motif]
import sys,glob,os
from PIL import Image,ImageDraw
d,o,c,w=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]);pat=sys.argv[5] if len(sys.argv)>5 else '*'
fs=sorted(glob.glob(os.path.join(d,pat+'.jpg')));h=int(w*9/16)
s=Image.new('RGB',(c*w,((len(fs)+c-1)//c)*h))
for i,f in enumerate(fs):
    im=Image.open(f).convert('RGB').resize((w,h));ImageDraw.Draw(im).text((6,4),os.path.basename(f)[:-4],fill=(255,255,0));s.paste(im,((i%c)*w,(i//c)*h))
s.save(o,quality=85);print(o,s.size,len(fs))
