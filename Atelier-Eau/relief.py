# Reconstruct rounded shells and UVs from supplied side elevations
import cv2 as cv,numpy as np,json
from scipy.spatial import Delaunay
from pathlib import Path
root=Path(__file__).parent
for path in (root/'References').glob('*.png'):
 name=path.stem
 if name=='Manta':continue
 img=cv.imdecode(np.fromfile(path,dtype=np.uint8),1)
 H,W=img.shape[:2]
 for j,key in enumerate('ABC'):
  y0=round(j*H/3)+5
  tile=img[y0:round((j+1)*H/3)-5,:W//2 if name=='Dauphins' else W]
  mask=(tile.max(2)>62).astype('uint8')
  mask[:98,:82]=0
  mask[mask.sum(1)>tile.shape[1]*.94]=0;mask[:3]=0;mask[-3:]=0
  mask=cv.morphologyEx(mask,cv.MORPH_CLOSE,np.ones((7,7),np.uint8))
  n,l,stats,_=cv.connectedComponentsWithStats(mask)
  mask=(l==1+stats[1:,4].argmax()).astype('uint8')
  x,y,w,h,_=stats[1+stats[1:,4].argmax()]
  print(name,key,x,y,w,h)
  dist=cv.distanceTransform(mask,cv.DIST_L2,5)
  contours,_=cv.findContours(mask,cv.RETR_LIST,cv.CHAIN_APPROX_NONE)
  samples=[c[::4,0] for c in contours if len(c)>12]
  yy,xx=np.where(dist[::9,::9]>4)
  pts=np.unique(np.vstack(samples+[np.stack([xx,yy],1)*9]),axis=0)
  faces=Delaunay(pts).simplices
  tri=pts[faces];m=tri.mean(1).astype(int)
  faces=faces[(mask[m[:,1],m[:,0]]>0)&(np.ptp(tri,axis=1).max(1)<24)]
  a,b=pts.T
  rear,tip,grip,axis={'Requin':(.27,.66,.32,.49),'Espadon':(.36,.98,.28,.53),'Dauphins':(.13,.60,.21,.42),'Homard':(.33,.67,.36,.48),'Anguille':(.32,.61,.29 if j!=2 else .46,.47),'Hippocampe':(.33,.71,.34,.44)}[name]
  scale=tip/(w*(1-grip))
  thick=np.minimum(.105,(np.sqrt(dist[b,a])*9+1)*scale)*(.78 if name=='Dauphins' else 1)
  depth=np.where(dist[b,a]<=1.5,0.004,thick)
  data=np.stack([depth,(a-x-w*grip)*scale,(y+h*axis-b)*scale+.045,a/W,1-(b+y0)/H],1)
  (root/(name+'-'+key+'.json')).write_text(json.dumps([data.round(6).tolist(),faces.tolist()]))
