from pathlib import Path
here=Path(__file__).resolve().parent
exec((here.parent/'blender/equipage.py').read_text(encoding='utf-8-sig').split('def arms():')[0])
out=here
colors=[
['124de5 f4faff 00cbff 7389ab','232441 131625 ff5705 848399','12b3bf 682bc8 bf46ff f5ffff'],
['028de0 e6ffff 10eaff aabdda','ff729d ffcbd5 ffbdea fdc56c','0a3171 fff4de 02bcff e9a53b'],
['082989 e2ffff 00eafa 9ac6ef','6115b2 c991ee ff07ed e2e1ff','dc173d f6eee9 ff4800 f5b648'],
['064ce5 e5faff 00bfff aecedf','54109a 120f39 ff16ff ffac32','008877 c7ffff 45ff28 ddfdff'],
['dc1026 74001e e514ff ffc144','1049d1 082757 d30aff ffc034','ff6522 ffe1d1 d113ff ffe8c0'],
['ffbf00 07399a 008cff ffca21','00afaa 092c46 29faff 65dfee','d0006d 130c24 ff00ba ff82df'],
['b50629 651033 ff0097 ffb32a','94dbef f3edff 009fff e8c9ff','00764b 102036 41ff08 ffa523']]
types=[5,0,1,2,6,8,10]
labels=['Requin','Dauphins','Manta','Espadon','Homard','Anguille','Hippocampe']
def oval(x,z,a,h,w,c,m=0,y=0,tilt=0):
    ball((x,y,z),(a,w,h),c,m,(0,-tilt,0),24 if a>.04 else 14,16 if a>.04 else 9)
def fin(coords,y,c,width=.032):
    # Curved blade with smoothly inflated sides
    p=spline([(x,y,z) for x,z in coords],3)
    line=p+list(reversed(spline([(coords[0][0],y,coords[0][1]),(coords[-1][0],y,coords[-1][1])],4)[1:-1]))
    mid=sum(line,V())/len(line)
    count=len(line);vs=[];faces=[]
    for side in (-1,1):
        for f in [.06,.78,1]:
            for v in line:vs.append(mid+(v-mid)*f+Y*(side*width*sqrt(1-f*f)))
    for a,d in [(0,1),(1,2),(2,5),(5,4),(4,3)]:
        for i in range(count):
            j=(i+1)%count;faces.append((a*count+i,a*count+j,d*count+j,d*count+i))
    faces.extend([tuple(reversed(range(count))),tuple(range(count*3,count*4))])
    put(vs,faces,c,0)
def barrel(x,z,r,y=0,L=.14):
    for off,rk,dk,c,m in [(-L/2,1,L,dark,1),(-.045,1.08,.04,base,1),(-.014,1,.028,metal,1),(.001,.81,.005,black,2),(.004,.54,.004,light,3)]:
        disk((x+off,y,z),X,r*rk,dk,c,m,28)
    ring((x-.069,y,z),X,r,.005,light,3,28,7)
def tank(x,z,r,l):
    # Polished reservoir, with a bright internal seam and two specular rails.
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
    # Twin coolant lines, lock rings and graduated rear aperture.
    for s in (-1,1):
        strand([(-.091,s*.048,.028),(-.058,s*.084,-.009),(.006,s*.092,-.041),(.101,s*.084,-.007),(.188,s*.082,.011)],.012,light,0,10)
        for x in [-.058,.188]:
            disk((x,s*.089,.009),Y,.017,.014,metal,1,16)
            disk((x,s*.098,.009),Y,.009,.006,black,2,6)
    ring((-.119,0,.029),X,.046,.0035,light,3,32,6)
    for i in range(10):
        a=tau*i/10
        disk((-.115,.056*cos(a),.029+.056*sin(a)),X,.006,.014,metal,1,6)
    # Grip, trigger, knurled collar and illuminated breech
    strand([(-.049,0,-.214),(-.02,0,-.121),(.006,0,-.01)],.046,rubber,2,12)
    for i in range(6):ring((-.046+.006*i,0,-.206+.024*i),(.24,0,1),.046,.005,metal if i==0 else black,1,16,5)
    strand([(0,0,-.132),(.1,0,-.117),(.134,0,-.033)],.011,metal,1)
    strand([(.07,0,-.029),(.05,0,-.069),(.068,0,-.09)],.009,light)
    oval(.144,0,.28,.074,.071,dark,1)
    disk((.156,0,.023),X,.067,.482,rubber,1,16)
    tank(.085,.061,.073,.245)
    for x in [-.063,.206]:
        ring((x,0,.061),X,.073,.008,metal,1,28,6)
    if k in [1,3]:
        tank(.175,-.033,.052,.223)
    disk((-.085,0,.029),X,.076,.044,base,1,32)
    ring((-.108,0,.029),X,.053,.008,metal,1,24)
    disk((-.11,0,.029),X,.036,.01,black,2)
    # Recessed pressure dial visible from the first-person camera
    ring((-.111,0,.029),X,.041,.0035,rubber,2,32,6)
    for i in range(13):
        t=(i-6)*.32
        oval(-.113,.029+.065*cos(t),.003,.0035,.0035,light if i<=8 else dark,1,.065*sin(t))
    for s in (-1,1):
        for x,z in [(-.058,.01),(.052,-.026),(.16,-.021)]:
            disk((x,s*.077,z),Y,.012,.008,dark,2,12)
            disk((x,s*.082,z),Y,.007,.004,metal,1,6)
        for i in range(3):
            oval(.01+i*.024,.074,.006,.029,.005,dark,2,s*.071,-.26)
    for i in [-1,0,1]:oval(-.116,.029,.004,.018,.004,light,3,i*.014)
    for s in [-1,1]:
        strand([(-.068,s*.055,.007),(.033,s*.079,-.028),(.197,s*.07,-.016),(.25,s*.07,.038)],.009,metal,1)
    if k==0:
        oval(.382,.064,.209,.121,.113,base)
        oval(.41,.005,.202,.078,.107,dark)
        fin([(.16,.131),(.235,.216),(.154,.297),(.323,.253),(.43,.149)],0,base,.043)
        for s in [-1,1]:
            for q in range(3):oval(.255+q*.029,.041,.008,.039,.008,light if j==1 else rubber,2,s*.102,.28)
            fin([(.237,.032),(.182,-.049),(.099,-.107),(.287,-.043),(.358,.04)],s*.077,base)
        # Twin rails and a cushioned stock beneath the pressure dial.
        for s in (-1,1):
            strand([(-.058,s*.04,.06),(-.205,s*.04,.067),(-.248,s*.041,.037),(-.269,s*.041,-.078),(-.217,s*.04,-.079),(-.091,s*.04,.018)],.017,base,1,10)
            strand([(-.085,s*.056,.071),(-.205,s*.056,.077),(-.252,s*.056,.038)],.006,metal,1,7)
        strand([(-.24,0,.065),(-.258,0,-.013),(-.27,0,-.078)],.031,rubber,2,12,1.6)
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
        strand([(-.055,-.05,.057),(-.149,-.093,.012),(-.155,-.074,-.102),(-.033,-.027,-.139)],.018,base,1)
    if k==1:
        oval(.191,.116,.273,.116,.099,base)
        oval(.246,.066,.235,.061,.094,dark)
        end=[.571,.689,.583][j]
        for z,c in [(.122,base),(.083,dark)]:oval((.365+end)/2,z,(end-.31)/2,.032,.051,c)
        barrel(end,.102,.039);gaze(.341,.146,.082)
        fin([(.033,.193),(.087,.3),(.039,.345),(.204,.289),(.256,.185)],0,base)
        for s in [-1,1]:fin([(.205,.086),(.153,.013),(.181,-.039),(.274,.006),(.314,.083)],s*.082,base)
        for s in (-1,1):
            stripe=gold if j==2 else ('ffc6dc' if j==1 else 'a2f6ff')
            for n in range(2 if j==2 else 1):
                line=[]
                for l in range(17):
                    x=.016+.017*l
                    z=.125+.035*sin(l*.26)+.028*n
                    y=.1*sqrt(max(.02,1-((x-.191)/.273)**2-((z-.116)/.116)**2))
                    line.append((x,s*y,z))
                tube(line,.006,stripe,1 if j==2 else 4,7)
            if j==1:
                for i in range(5):ball((.09+.037*i,s*.091,.136+.029*sin(i)),.012,ivory,4,n=9,h=6)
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
        strand([(-.073,0,.057),(-.232,0,.121),(-.361,0,.057)],lambda f:.031-.024*f,base)

    if k==3:
        oval(.287,.061,.274,.079,.084,base)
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
        for q in range(5):
            x=-.22+.052*q
            fin([(x,.06),(x-.032,.215-q*.012),(x-.087,.336-q*.03),(x+.035,.243-q*.022),(x+.078,.06)],0,base if j!=2 else light)
            edge=gold if j==1 else ('83fbff' if j==2 else '00bdf4')
            strand([(x-.087,0,.336-q*.03),(x+.035,0,.243-q*.022),(x+.078,0,.06)],.006,edge,4,7)
            for s in (-1,1):
                for i in range(3):oval(x-.014+i*.014,.237-q*.02-i*.036,.013,.007,.008,edge,4,s*.029,-.44)
        oval(-.128,.058,.157,.058,.047,base)
        for s in [-1,1]:fin([(-.226,.07),(-.39,.07+s*.158),(-.326,.056),(-.244,.031)],0,metal)
    if k==4:
        for i in range(5):oval(-.031-i*.048,.02+i*.01,.062,.1-i*.011,.098-i*.008,base,0,0,-.45)
        for i in [-1,0,1]:oval(-.291,.067+i*.046,.081,.035,.045,dark,0,0,-i*.45)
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
        else:barrel(.671,.062,.079,L=.31);tank(.478,.062,.08,.165)
    if k==5:
        barrel(.557,.051,.056,L=.31)
        if j!=1:
            pts=[(.012+i*.014,.094*sin(i*.36),.053+.091*cos(i*.36)) for i in range(35)]
            tube(pts,.039,base,0,16)
            for side in (-1,1):
                tube([(x,y*1.354,z+(z-.053)*.354+side*.009) for x,y,z in pts],.0045,light if j==2 else dark,4,6)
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
        tube([V((.02,0,.044))]+pts,lambda f:.061-.048*f,base)
        for i in range(1,34,3):ring(pts[i],V(pts[i+1])-V(pts[i-1]),.061-.048*i/36,.006,metal,1,14,5)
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
        if j==2:strand([(.288,0,.012),(.38,0,-.088),(.312,0,-.195)],.039,metal,1)
b.context.preferences.filepaths.save_version=0
for k,name in enumerate(labels):
    for j in range(3):
        verts=[];polys=[];ids=[];cols=[];weights=[];bind={}
        build(k,j)
        key=name+'-'+'ABC'[j]
        mesh=b.data.meshes.new(key)
        # +X barrel -> +Y in Blender -> -Z in glTF
        mesh.from_pydata([(-p.y,p.x,p.z) for p in verts],[],polys);mesh.update()
        for m in mats:mesh.materials.append(m)
        for f,m in zip(mesh.polygons,ids):f.use_smooth=True;f.material_index=m
        attr=mesh.color_attributes.new(name='Pigment',type='BYTE_COLOR',domain='POINT')
        attr.data.foreach_set('color',[q for color in cols for q in color]);mesh.color_attributes.active_color=attr
        ob=b.data.objects.new(key,mesh);sc.collection.objects.link(ob)
        ob.select_set(True);b.context.view_layer.objects.active=ob
        b.ops.export_scene.gltf(filepath=str(out/(key+'.glb')),export_format='GLB',use_selection=True,export_animations=False,export_vertex_color='MATERIAL')
        ob.select_set(False);ob.location=(0,(j-1)*1.64,(3-k)*.74)
for area in b.context.screen.areas:
    if area.type=='VIEW_3D':
        sp=area.spaces.active;sp.overlay.show_overlays=False;sp.shading.color_type='VERTEX';sp.shading.show_cavity=True
        sp.region_3d.view_rotation=V((-1,0,-.14)).to_track_quat('-Z','Y')
        sp.region_3d.view_distance=9
b.ops.wm.save_as_mainfile(filepath=str(out/'Arsenal.blend'))
