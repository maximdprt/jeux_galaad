"""Arsenal de GRAVIPOULPE : 21 armes animales (d'après atelier/arsenal/build.py, original intact) et 2 reliques.

    qa/verrou.sh python3 scripts/blender/arsenal.py [dossier] [Requin-A ...]     puis : node scripts/compress-models.mjs arsenal

Différences avec l'original : réservoir ouvert (verre et eau sont ajoutés par le jeu), queue et crosse dans une
pièce séparée que la vue FPS replie, soupape mobile, poignée avant, repères GripRear / GripFront / Muzzle /
Reservoir, une seule matière par arme et au plus 12 000 triangles.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
from outils import *
import outils
from reliques import resonance, eclipse

BUDGET = 11800          # triangles par arme
BUDGET_PISTOLET = 6000   # Dauphins : deux exemplaires à l'écran
colors=[
['124de5 f4faff 00cbff 7389ab','232441 131625 ff5705 848399','12b3bf 682bc8 bf46ff f5ffff'],
['028de0 e6ffff 10eaff aabdda','ff729d ffcbd5 ffbdea fdc56c','0a3171 fff4de 02bcff e9a53b'],
['082989 e2ffff 00eafa 9ac6ef','6115b2 c991ee ff07ed e2e1ff','dc173d f6eee9 ff4800 f5b648'],
['064ce5 e5faff 00bfff aecedf','54109a 120f39 ff16ff ffac32','008877 c7ffff 45ff28 ddfdff'],
['dc1026 74001e e514ff ffc144','1049d1 082757 d30aff ffc034','ff6522 ffe1d1 d113ff ffe8c0'],
['ffbf00 07399a 008cff ffca21','00afaa 092c46 29faff 65dfee','d0006d 130c24 ff00ba ff82df'],
['b50629 651033 ff0097 ffb32a','94dbef f3edff 009fff e8c9ff','00764b 102036 41ff08 ffa523'],
['f1e6cf 7d93b4 1fe4ff e0935a'],
['3a2c4a 1d1628 ff7a12 d98a4a']]
labels=['Requin','Dauphins','Manta','Espadon','Homard','Anguille','Hippocampe','Resonance','Eclipse']
# Réservoir : centre x, z, rayon, longueur totale (dômes compris)
CUVES=[(.055,.075,.082,.32),(.095,.022,.066,.37),(.04,.078,.082,.29),(.05,.072,.08,.31),(.035,.128,.078,.29),(.055,.072,.082,.32),(.055,.075,.082,.32),(.055,.072,.082,.32),(.045,.072,.082,.3)]
# Bouches de canon (x, y, z) par variante
BOUCHES=[[(.66,0,.045),(.65,0,.052),(.68,0,.043)],[(.576,0,.102),(.694,0,.102),(.588,0,.102)],[(.575,0,.046),(.612,0,.05),(.575,0,.06)],[(.987,0,.07)]*3,
 [(.676,0,.062),(.661,0,.064),(.676,0,.062)],[(.605,0,.051),(.67,0,.053),(.605,0,.051)],[(.712,0,.168)]*3,[(.79,0,.06)],[(.66,0,.06)]]
reperes={}
def poignee(x,z):
    """Poignée avant : le deuxième tentacule s'y enroule."""
    disk((x,0,z),Z,.046,.03,metal,1,20)
    strand([(x,0,z),(x-.004,0,z-.06),(x-.012,0,z-.122)],.036,rubber,2,12)
    for q in range(3):ring((x-.004-.003*q,0,z-.035-.03*q),Z,.036,.0045,black,2,14,5)
    disk((x-.012,0,z-.126),Z,.04,.016,base,1,18)
    reperes['GripFront']=((x-.005,0,z-.068),(.06,0,1),.038)
def socle(k,j):
    """Poignée arrière, détente, berceau et montures du réservoir."""
    cx,cz,r,l=CUVES[k]
    reperes['GripRear']=((-.02,0,-.115),(.27,0,1),.046)
    strand([(-.049,0,-.214),(-.02,0,-.121),(.006,0,-.01)],.046,rubber,2,14)
    for i in range(6):ring((-.046+.006*i,0,-.206+.024*i),(.24,0,1),.046,.005,metal if i==0 else black,1,18,5)
    disk((-.052,0,-.219),(.24,0,1),.05,.02,base,1,20)
    strand([(0,0,-.132),(.1,0,-.117),(.134,0,-.033)],.011,metal,1)
    strand([(.07,0,-.029),(.05,0,-.069),(.068,0,-.09)],.009,light,3)
    # Berceau sous le réservoir, puis noyau du canon
    oval(.08,cz-r*.92,.17,.034,.062,'28304a',1)  # sombre : visible sous l'eau quand le réservoir est vide
    oval(.05,cz-r*1.05,.12,.03,.05,base,0)
    avant=cx+l/2
    if k!=1:disk((avant+.075,0,.035),X,.064,.19,rubber,1,20)
    else:ball((avant-.01,0,cz),(.035,r*.8,r*.8),base)
    # Montures : bague avant, bague arrière, sangle centrale boulonnée
    disk((avant-.022,0,cz),X,r*1.07,.05,base,1,34)
    ring((avant-.05,0,cz),X,r*1.03,.007,metal,1,34)
    recul=cx-l/2+r*.82
    disk_ouvert((recul,0,cz),r*1.0,r*1.13,.04,base)
    ring((recul-.021,0,cz),X,r*1.06,.006,metal,1,34)
    ring((recul+.021,0,cz),X,r*1.04,.005,light,3,34)
    for i in range(8):
        a=tau*(i+.5)/8
        disk((recul,r*1.14*cos(a),cz+r*1.14*sin(a)),(0,cos(a),sin(a)),.008,.008,metal,1,6)
    # Rails longitudinaux, comme deux arceaux de protection
    for s in (-1,1):strand([(recul,s*r*.86,cz-r*.62),(cx,s*r*.88,cz-r*.62),(avant-.03,s*r*.86,cz-r*.62)],.0085,metal,1,8)
    # Durites d'eau
    for s in (-1,1):
        strand([(recul+.01,s*r*.95,cz-r*.5),(recul+.05,s*r*1.22,cz-r*.95),(cx+.04,s*r*1.2,cz-r*1.0),(avant+.01,s*r*1.0,cz-r*.45)],.012,light,0,10)
        for x,z in [(recul+.01,cz-r*.5),(avant+.01,cz-r*.45)]:disk((x,s*r*1.04,z),Y,.018,.02,metal,1,14)
        for x in (.01,.13):disk((x,s*.062,cz-r*.95),Y,.01,.008,metal,1,6)
    # Soupape sur le dessus, tournée et soulevée par le jeu à la recharge
    sx=recul+.036 if k!=1 else recul+.012
    reperes['Soupape']=(sx,0,cz+r*(.98 if k!=1 else 1.0))
    disk((sx,0,cz+r*.97),Z,.026,.02,base,1,20)
    piece('Soupape')
    z=cz+r*.98+.02
    disk((sx,0,z),Z,.023,.018,metal,1,18);ring((sx,0,z-.002),Z,.0235,.004,black,2,18);disk((sx,0,z+.01),Z,.013,.006,light,3,14)
    for i in range(6):
        a=tau*i/6;disk((sx+.023*cos(a),.023*sin(a),z),(cos(a),sin(a),0),.005,.006,metal,1,6)
    piece()
def disk_ouvert(o,ri,re,d,c):
    """Bague creuse : on voit l'eau à travers."""
    b=(re-ri)*.3
    lathe(o,X,[(ri,-d/2),(re-b,-d/2),(re,-d/2+b),(re,d/2-b),(re-b,d/2),(ri,d/2)],c,1,34,True)
def barrel(x,z,r,y=0,L=.14):
    for off,rk,dk,c,m in [(-L/2,1,L,dark,1),(-.045,1.08,.04,base,1),(-.014,1,.028,metal,1),(.001,.81,.005,black,2),(.004,.54,.004,light,3)]:
        disk((x+off,y,z),X,r*rk,dk,c,m,28)
    ring((x-.069,y,z),X,r,.005,light,3,28,7)
def fiole(x,z,r,l):
    """Tube lumineux opaque (canons du Homard) : le grand réservoir, lui, est vitré par le jeu."""
    disk((x,0,z),X,r,l,light,0,32)
    for s in (-1,1):
        for a,w in [(.56,.004),(.73,.0018)]:
            strand([(x+l*f,s*r*cos(a),z+r*sin(a)) for f in [-.42,0,.42]],w,ivory,4,6)
        for q in range(3):
            ball((x+l*(.05+.096*q),s*(r-.001),z-.014+.01*sin(q*2)),.006-.001*q,white,4,n=8,h=5)
    for s in [-1,1]:
        disk((x+s*l*.48,0,z),X,r*1.1,.032,metal,1,32)
        ring((x+s*l*.34,0,z),X,r,.005,white,4,16,5)
    for q in range(5):
        a=q*tau/5
        tube([(x+l*(i/16-.44),r*cos(a+i*.14),z+r*sin(a+i*.14)) for i in range(15)],.0016,white,4,5)
    for i in range(5):ball((x+(i-2)*.027,-r,z+.013*sin(i*3)),.004,ivory,4,n=7,h=5)
def gaze(x,z,w):
    for s in [-1,1]:
        for dx,dz,r,c,m,dy in [(0,0,.041,black,2,0),(.002,0,.032,light,4,.013),(.01,.003,.022,black,2,.022),(.016,.01,.007,white,3,.029)]:
            oval(x+dx,z+dz,r,r*.86,r*.38,c,m,s*(w+dy))
        oval(x+.009,z+.027,.068,.015,.022,base,1,s*(w+.014),-.42)
def build(k,j):
    global base,dark,light,metal
    base,dark,light,metal=colors[k][j].split()
    socle(k,j)
    if k==0:
        oval(.382,.064,.209,.121,.113,base)
        oval(.41,.005,.202,.078,.107,dark)
        fin([(.16,.131),(.235,.216),(.154,.297),(.323,.253),(.43,.149)],0,base,.043)
        for s in [-1,1]:
            for q in range(3):oval(.255+q*.029,.041,.008,.039,.008,light if j==1 else rubber,2,s*.102,.28)
            fin([(.237,.032),(.182,-.049),(.099,-.107),(.287,-.043),(.358,.04)],s*.077,base)
        piece('Queue')  # crosse : hors champ en vue FPS
        for s in (-1,1):
            strand([(-.05,s*.05,-.02),(-.13,s*.045,.045),(-.205,s*.04,.067),(-.248,s*.041,.037),(-.269,s*.041,-.078),(-.217,s*.04,-.079),(-.06,s*.045,-.035)],.017,base,1,10)
            strand([(-.12,s*.058,.052),(-.205,s*.056,.077),(-.252,s*.056,.038)],.006,metal,1,7)
        strand([(-.24,0,.065),(-.258,0,-.013),(-.27,0,-.078)],.031,rubber,2,12,1.6)
        piece()
        # Flank paint follows the ellipsoid to avoid a flat decal.
        for s in (-1,1):
            def hull(x,z):
                return V((x,s*(.114*sqrt(max(.001,1-((x-.382)/.209)**2-((z-.064)/.121)**2))+.0015),z))
            if j==0:
                for row in range(2):
                    for i in range(5):
                        if (row+i)%2:continue
                        x=.229+i*.022;z=.204+row*.021
                        # Inlaid enamel checkerboard on both sides of the dorsal fin.
                        put([V((x+u*.0106,s*.0435,z+v*.0106)) for u,v in [(-1,-1),(1,-1),(1,1),(-1,1)]],[(0,1,2,3) if s<0 else (3,2,1,0)],white,4)
                strand([hull(x,z) for x,z in [(.22,.072),(.325,.087),(.405,.11),(.492,.134)]],.006,ivory,4,7)
            if j==2:
                for row in range(3):
                    for i in range(9):
                        x=.254+.031*i;z=.074+row*.027+.012*sin(i*.64)
                        ball(hull(x,z),.006+(i%3)*.001,ivory,4,n=7,h=5)
            if j!=2:
                for i in range(2):
                    strand([(.21,s*.054,-.074-i*.04),(.24,s*.056,-.083-i*.04),(.287,s*.047,-.093-i*.04)],.005,base if j==0 else light,1,6)
        if j==0:
            for s in (-1,1):
                strand([(.31,s*.107,.023),(.391,s*.118,.077),(.476,s*.102,.083),(.579,s*.097,.087),(.657,s*.056,.086)],.014,ivory,4,10)
                for q in range(3):
                    x=.246+.036*q
                    strand([(x+.02,s*.103,.098),(x,s*.111,.063),(x+.006,s*.113,.029),(x+.02,s*.108,.015)],lambda t:.002+.008*sin(pi*t),black,2,7)
            oval(.523,.104,.15,.058,.103,base)
            oval(.529,-.014,.114,.025,.089,ivory)
            oval(.522,.045,.112,.056,.112,'520e24')
            for s in [-1,1]:
                for q in range(5):
                    for z,t in [(.09,-1),(.005,1)]:lathe((.476+.034*q,s*.099,z),Z*t,[(.018,0),(.001,.041 if q%2==0 else .03)],white,4,7)
            barrel(.655,.045,.037);gaze(.438,.124,.103)
        elif j==1:
            oval(.514,.079,.102,.077,.248,base);barrel(.644,.052,.054);gaze(.516,.075,.233)
        else:
            barrel(.675,.043,.083);gaze(.436,.114,.11)
            disk((.226,0,-.101),Y,.106,.157,dark)
            for s in [-1,1]:
                disk((.226,.083*s,-.101),Y,.082,.022,light,4)
                for q in range(11):ball((.264+q*.018,.082*s,.146+.012*sin(q*2)),.009,white,4,n=8,h=5)
        if j!=2:
            strand([(.229,0,-.018),(.25,0,-.185)],.055,rubber,2)
            for z in [-.151,-.178]:disk((.25,0,z),Z,.058,.014,base)
            reperes['GripFront']=((.243,0,-.095),(-.13,0,1),.055)
        else:poignee(.375,-.045)
    if k==1:
        oval(.215,.135,.255,.098,.097,base)
        oval(.29,.078,.2,.05,.09,dark)
        end=[.571,.689,.583][j]
        for z,c in [(.122,base),(.083,dark)]:oval((.365+end)/2,z,(end-.31)/2,.032,.051,c)
        barrel(end,.102,.039);gaze(.341,.146,.082)
        fin([(.07,.2),(.11,.275),(.075,.315),(.215,.275),(.266,.2)],0,base,.026)
        for s in [-1,1]:fin([(.205,.086),(.153,.013),(.181,-.039),(.274,.006),(.314,.083)],s*.082,base)
        for s in (-1,1):
            stripe=gold if j==2 else ('ffc6dc' if j==1 else 'a2f6ff')
            for n in range(2 if j==2 else 1):
                line=[]
                for l in range(17):
                    x=.016+.017*l
                    z=.142+.03*sin(l*.26)+.026*n
                    y=.0985*sqrt(max(.02,1-((x-.215)/.255)**2-((z-.135)/.098)**2))
                    line.append((x,s*y,z))
                tube(line,.006,stripe,1 if j==2 else 4,7)
            if j==1:
                for i in range(5):ball((.09+.037*i,s*.087,.15+.022*sin(i)),.012,ivory,4,n=9,h=6)
        if j==2:ring((.507,0,.103),X,.054,.009,gold)
    if k==2:
        oval(.291,.04,.268,.117,.164,base)
        oval(.315,-.005,.217,.078,.166,dark)
        for s in [-1,1]:
            # Loft an asymmetric foil, then place the spots on the actual camber.
            def foil(t,a):
                chord=.19*(1-t**1.8)**.72+.002
                bend=[.212,-.077,.127][j]
                return V((.27-.18*t-.14*t*t+chord*cos(a),s*(.084+.393*t),
                    .062+.065*sin(t*pi)+bend*t**3+(.082*(1-t)+.003)*sin(a)))
            vs=[foil(t/18,tau*i/20) for t in range(19) for i in range(20)]
            fs=grid(20,19)
            if s>0:fs=[tuple(reversed(f)) for f in fs]
            put(vs,fs,base)
            tube([foil(i/18,pi) for i in range(19)],.007,metal if j else light,4,7)
            for i in range(3,18,2):
                for a in [1.01,1.63,2.14]:
                    p=foil(i/18,a)
                    oval(p.x,p.z,.019*(1-i/25),.006,.011,ivory if j==2 else light,4,p.y)
        if j==1:
            for z in [0,.101]:barrel(.607,z,.051)
        else:
            for q in [-1,0,1]:barrel(.57,.046+(.062 if j==2 and q==0 else 0),.044,q*.09)
        gaze(.381,.115,.106)
        piece('Queue')
        strand([(-.05,0,-.03),(-.15,0,.03),(-.25,0,.1),(-.37,0,.05)],lambda f:.031-.024*f,base)
        piece();poignee(.335,-.055)

    if k==3:
        oval(.335,.061,.235,.082,.09,base)
        barrel(.982,.07,.023,L=.536)
        strand([(.348,0,.091),(.668,0,.102),(.973,0,.071)],.014,metal,1)
        for q in range(4):
            oval(.584+.09*q,.026,.045,.009,.014,light,3,0,.41)
        gaze(.406,.087,.07)
        disk((.122,0,.224),X,.05,.265,base,1)
        for x in [.032,.052,.194,.213]:ring((x,0,.224),X,.051,.006,metal,1,24,6)
        for x in [-.015,.255]:
            disk((x,0,.224),X,.066,.059,metal)
            disk((x,0,.224),X,.052,.065,light,4)
        for x in [.033,.192]:disk((x,0,.154),Z,.025,.096,base)
        poignee(.36,-.005)
        piece('Queue')  # voile et nageoire caudale
        for q in range(5):
            x=-.22+.052*q
            fin([(x,.06),(x-.032,.215-q*.012),(x-.087,.336-q*.03),(x+.035,.243-q*.022),(x+.078,.06)],0,base if j!=2 else light)
            edge=gold if j==1 else ('83fbff' if j==2 else '00bdf4')
            strand([(x-.087,0,.336-q*.03),(x+.035,0,.243-q*.022),(x+.078,0,.06)],.006,edge,4,7)
            for s in (-1,1):
                for i in range(3):oval(x-.014+i*.014,.237-q*.02-i*.036,.013,.007,.008,edge,4,s*.029,-.44)
        oval(-.17,.045,.13,.058,.045,base)
        for s in [-1,1]:fin([(-.226,.07),(-.39,.07+s*.158),(-.326,.056),(-.244,.031)],0,metal)
        piece()
        for x,h in [(.3,.05),(.35,.075),(.4,.06)]:
            fin([(x,.12),(x-.045,.13+h),(x-.075,.15+h),(x+.02,.14+h*.8),(x+.05,.12)],0,base if j!=2 else light,.012)
    if k==4:
        piece('Queue')
        for i in range(6):oval(-.02-i*.05,-.012+i*.009,.06,.074-i*.007,.084-i*.008,base,0,0,-.45)
        for i in [-1,0,1]:oval(-.335,.045+i*.046,.081,.035,.045,dark,0,0,-i*.45)
        piece();poignee(.235,-.03)
        oval(.253,.111,.159,.097,.104,base)
        gaze(.317,.134,.09)
        for s in [-1,1]:
            strand([(.267,s*.055,.179),(.15,s*.072,.284),(-.05,s*.093,.232)],lambda f:.014-.011*f,base)
            strand([(.279,0,.055),(.399,0,.063+s*.13),(.549,0,.07+s*(.185 if j!=1 else .141)),(.715,0,.07+s*.081)],lambda f:.092*(1-f**2)+.004,base if j==0 else metal,0,14)
            for i in range(4):ball((.458+.051*i,0,.068+s*(.106-i*.004)),.021,ivory,4,n=9,h=6)
            disk((.332,s*.089,.067),Y,.061,.027,metal,1,24)
            disk((.332,s*.108,.067),Y,.037,.016,rubber,2,16)
            disk((.332,s*.12,.067),Y,.024,.016,gold,1,6)
            for i in range(3):oval(.159+.027*i,.132,.007,.026,.008,light,4,s*.095,-.38)
        if j==1:
            for i in range(6):barrel(.656,.064+.064*cos(i*pi/3),.032,.064*sin(i*pi/3),.26)
        else:barrel(.671,.062,.079,L=.31);fiole(.478,.062,.08,.165)
    if k==5:
        barrel(.6,.051,.056,L=.36);poignee(.265,-.03)
        if j!=1:
            pts=[(.215+i*.0088,.094*sin(i*.26),.053+.091*cos(i*.26)) for i in range(35)]
            tube(pts,.039,base,0,16)
            for side in (-1,1):
                tube([(x+side*.007,y*1.4,z+(z-.053)*.4) for x,y,z in pts],.0055,light if j==2 else dark,4,6)
            fin([(.438,.151),(.452,.205),(.421,.249),(.52,.22),(.566,.175)],0,base,.018)
            oval(.524,.149,.111,.053,.064,base);gaze(.553,.159,.05)
            for q in range(4):ring((.399+q*.067,0,.059),X,.125-q*.011,.009,light if j==2 else metal,3)
        else:
            for s in [-1,1]:
                strand([(.163,0,.026),(.342,0,.05+s*.097),(.599,0,.053+s*.114)],.048,base)
                oval(.573,.055+s*.114,.088,.055,.062,base);gaze(.582,.055+s*.114,.055)
                for i in range(6):
                    for side in (-1,1):
                        ball((.329+i*.04,side*.046,.054+s*(.094+i*.004)),.0065,'a5ffce',4,n=8,h=5)
            strand([(.644,0,.156),(.602,0,.087),(.659,0,.031),(.633,0,-.06)],.008,aqua,3)
    if k==6:
        pts=[(-.244+(.177-i*.0038)*cos(i*.266+1.14),0,-.08+(.177-i*.0038)*sin(i*.266+1.14)) for i in range(36)]
        piece('Queue')
        tube([V((-.01,0,-.03)),V((-.085,0,.0)),V((-.14,0,.055))]+pts,lambda f:.061-.048*f,base)
        for i in range(1,34,3):ring(pts[i],V(pts[i+1])-V(pts[i-1]),.061-.048*(i+3)/39,.006,metal,1,14,5)
        piece();poignee(.215,-.03)
        oval(.323,.093,.092,.183,.092,base,0,0,.23)
        oval(.406,.186,.155,.074,.076,base)
        for i in range(4):
            x=.237+i*.044
            fin([(x,.125),(x-.081,.272),(x-.132,.316+i*.019),(x,.294),(x+.067,.209)],0,base if j!=1 else light)
            strand([(x-.132,0,.316+i*.019),(x,0,.294),(x+.067,0,.209)],.006,metal,1,7)
        for q in range(4):
            ring((.309+.009*q,0,.056+.036*q),(.22,0,1),.091,.006,metal,1,22,6)
        for s in (-1,1):
            strand([(.422,s*.061,.16),(.506,s*.059,.172),(.638,s*.05,.166)],.008,metal,1,7)
        gaze(.433,.198,.067)
        for q in ([-1,0,1] if j==1 else [0]):barrel(.707,.168,.03 if j==1 else .054,q*.057,.231)
        for s in [-1,1]:fin([(.205,.038),(.129,-.042),(.201,-.033),(.265,-.107),(.316,.047)],s*.069,metal)
    if k==7:resonance(sys.modules[__name__])
    if k==8:eclipse(sys.modules[__name__])

def exporter(nom,dossier):
    objets=[]
    pivots={'Soupape':reperes['Soupape'],'Queue':(-.05,0,.02),'Coeur':reperes.get('Coeur',(0,0,0))}
    for piece_,p in pieces.items():
        o=V(pivots.get(piece_,(0,0,0)))
        mesh=bpy.data.meshes.new(piece_)
        # canon +X -> +Y dans Blender -> -Z en glTF
        mesh.from_pydata([(-(v.y-o.y),v.x-o.x,v.z-o.z) for v in p['verts']],[],p['faces']);mesh.update()
        for f in mesh.polygons:f.use_smooth=True
        couleurs=mesh.color_attributes.new(name='Pigment',type='BYTE_COLOR',domain='POINT')
        couleurs.data.foreach_set('color',[q for c in p['cols'] for q in c]);mesh.color_attributes.active_color=couleurs
        uv=mesh.uv_layers.new(name='Matiere')
        for loop in mesh.loops:uv.data[loop.index].uv=((p['mats'][loop.vertex_index]+.5)/8,.5)
        mesh.materials.append(matiere)
        ob=bpy.data.objects.new(piece_,mesh);ob['pivot']=[-o.y,o.z,-o.x]  # la compression fusionne les translations : le jeu relit le pivot ici
        ob.location=(-o.y,o.x,o.z);objets.append(ob)
    def vide(n,p,**extras):
        e=bpy.data.objects.new(n,None);e.location=(-p[1],p[0],p[2])
        for k,v in extras.items():e[k]=v
        objets.append(e)
    for n in ('GripRear','GripFront'):
        if n in reperes:
            p,a,r=reperes[n];a=V(a).normalized();vide(n,p,axe=[-a.y,a.z,-a.x],rayon=r)
    vide('Muzzle',reperes['Muzzle'])
    cx,cz,r,l=reperes['Reservoir'];vide('Reservoir',(cx,0,cz),rayon=r,longueur=l,couleur=light)
    for o in objets:bpy.context.scene.collection.objects.link(o);o.select_set(True)
    bpy.context.view_layer.objects.active=objets[0]
    bpy.ops.export_scene.gltf(filepath=str(dossier/(nom+'.glb')),export_format='GLB',use_selection=True,export_animations=False,export_vertex_color='MATERIAL',export_extras=True)
    for o in objets:bpy.data.objects.remove(o)

if __name__=='__main__':
    dossier=Path(sys.argv[1] if len(sys.argv)>1 else Path(__file__).resolve().parent/'out');dossier.mkdir(parents=True,exist_ok=True)
    voulu=sys.argv[2:]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    matiere=bpy.data.materials.new('Arme');matiere.use_nodes=True
    noeuds=matiere.node_tree;pigment=noeuds.nodes.new('ShaderNodeVertexColor');pigment.layer_name='Pigment'
    noeuds.links.new(pigment.outputs[0],noeuds.nodes.get('Principled BSDF').inputs['Base Color'])
    for k,label in enumerate(labels):
        for j in range(len(colors[k])):
            nom=label+'-'+'ABC'[j]
            if voulu and nom not in voulu:continue
            facteur=1.15
            while True:  # on allège jusqu'à tenir le budget
                vider(facteur);reperes.clear()
                reperes['Reservoir']=CUVES[k];reperes['Muzzle']=BOUCHES[k][j]
                build(k,j)
                tri=sum(len(f)-2 for p in pieces.values() for f in p['faces'])
                if tri<=(BUDGET_PISTOLET if label=='Dauphins' else BUDGET):break
                facteur*=.95
            exporter(nom,dossier)
            print(nom,tri,'triangles, finesse %.2f'%facteur,{n:sum(len(f)-2 for f in p['faces']) for n,p in pieces.items()},flush=True)
