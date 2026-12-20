"""GRAVIPOULPE | Blender 5.2 | run with --background --factory-startup --python-exit-code 1 --python equipage.py"""
import bpy as b, sys, random, math
from math import sin,cos,pi,sqrt
from mathutils import Vector as V, Euler, Matrix
from pathlib import Path
out=Path(__file__).resolve().parent
b.ops.wm.read_factory_settings(use_empty=True)
low='--light' in sys.argv
if low:
    out=out/'Jeu'
    out.mkdir(exist_ok=True)
sc=b.context.scene
sc.render.fps=24
sc.frame_start=1
sc.frame_end=73
tau=pi*2
Z=V((0,0,1)); X=V((1,0,0)); Y=V((0,1,0))
names=['Volt','Perle','Atlas','Nimbus','Raja']
skins=['ff7810','24ef9c','1553ff','bc42fb','ff1165']
spots=['d93904','009869','0a22ac','7216ce','910035']
gold='ffbd46'; brass='ae5213'; ivory='fff6de'; white='ffffff'; rubber='121429'; black='09071a'; aqua='00edf9'; teal='00d5cb'; ruby='ff0055'
def rgb(h):
    return tuple(((int(h[k:k+2],16)/255+.055)/1.055)**2.4 for k in (0,2,4))+(1.,)
mats=[]
for name,rough,metal,coat,emit in [('Peau humide',.215,0,.55,0),('Métal poli',.21,.52,.28,0),('Tissu et gomme',.55,0,0,0),('Bioluminescence',.19,.12,.25,1.9),('Porcelaine',.22,.13,.55,0)]:
    m=b.data.materials.new(name);m.use_nodes=True
    nd=m.node_tree; p=nd.nodes.get('Principled BSDF')
    v=nd.nodes.new('ShaderNodeVertexColor');v.layer_name='Pigment';v.location=(-450,140)
    nd.links.new(v.outputs[0],p.inputs['Base Color'])
    for k,val in [('Roughness',rough),('Metallic',metal),('Coat Weight',coat),('Coat Roughness',.15)]:p.inputs[k].default_value=val
    if emit:
        p.inputs['Emission Color'].default_value=(.24,.39,.39,1);p.inputs['Emission Strength'].default_value=.55
    mats.append(m)
def put(pts,faces,c,mat=0,w=None):
    n=len(verts);verts.extend(pts);cols.extend([rgb(c)]*len(pts))
    polys.extend(tuple(n+i for i in f) for f in faces);ids.extend([mat]*len(faces))
    weights.extend(w if w is not None else [bind]*len(pts))
def grid(n,r,loop=False):
    return [(j*n+i,j*n+(i+1)%n,((j+1)%r)*n+(i+1)%n,((j+1)%r)*n+i) for j in range(r if loop else r-1) for i in range(n)]
def ball(o,r,c,m=0,rot=(0,0,0),n=20,h=12):
    if low:n,h=max(7,round(n*.61)),max(5,round(h*.61))
    a,d,e=(r,r,r) if isinstance(r,(int,float)) else r
    M=Euler(rot).to_matrix() if isinstance(rot,tuple) else rot
    def p(x,y,z):return V(o)+M@V((x*a,y*d,z*e))
    pts=[p(cos(t)*cos(u),sin(t)*cos(u),sin(u)) for j in range(1,h) for u in [(j/h-.5)*pi] for i in range(n) for t in [tau*i/n]]
    k=len(pts);pts.extend([p(0,0,-1),p(0,0,1)])
    faces=grid(n,h-1)+[(k,(i+1)%n,i) for i in range(n)]+[(k+1,k-n+i,k-n+(i+1)%n) for i in range(n)]
    put(pts,faces,c,m)
def basis(axis):
    a=V(axis).normalized();u=a.cross(Z if abs(a.z)<.92 else X).normalized()
    return u,a.cross(u),a
def lathe(o,axis,profile,c,m=1,n=32,loop=False):
    if low:n=max(7,round(n*.6))
    u,v,a=basis(axis)
    pts=[V(o)+a*z+(u*cos(t)+v*sin(t))*r for r,z in profile for i in range(n) for t in [tau*i/n]]
    faces=grid(n,len(profile),loop)
    if not loop:faces+=[tuple(reversed(range(n))),tuple(range(len(pts)-n,len(pts)))]
    put(pts,faces,c,m)
def ring(o,axis,r,d,c,m=1,n=36,k=8):
    lathe(o,axis,[(r+d*cos(tau*j/k),d*sin(tau*j/k)) for j in range(k)],c,m,n,True)
def disk(o,axis,r,d,c,m=1,n=32):
    bevel=min(d*.27,r*.12)
    lathe(o,axis,[(r-bevel,-d/2),(r,-d/2+bevel),(r,d/2-bevel),(r-bevel,d/2)],c,m,n)
def spline(points,count=4):
    p=list(map(V,points));p=[p[0]]+p+[p[-1]]
    return [((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3)*.5 for a,b,c,d in zip(p,p[1:],p[2:],p[3:]) for i in range(count) for t in [i/count]]+[p[-1]]
def tube(path,rad,col,m=0,n=10,skinweights=None,ell=1):
    if low:n=max(6,round(n*.66))
    p=list(map(V,path));pts=[];w=[];dirs=[]
    for j,o in enumerate(p):
        t=(p[min(len(p)-1,j+1)]-p[max(0,j-1)]).normalized()
        if j==0:u=basis(t)[0]
        u=(u-t*u.dot(t)).normalized();v=t.cross(u);dirs.append(t)
        f=j/(len(p)-1);r=rad(f) if callable(rad) else rad
        for i in range(n):
            a=tau*i/n;pts.append(o+(u*cos(a)+v*(sin(a)*ell))*r)
            w.append(skinweights(f) if skinweights else bind)
    put(pts,grid(n,len(p))+[tuple(reversed(range(n))),tuple(range(len(pts)-n,len(pts)))],col,m,w)
    return dirs
def strand(p,r,c,m=0,n=9,ell=1):tube(spline(p),r,c,m,n,ell=ell)
def bone(name,a,b,parent):
    bones.append((name,V(a),V(b),parent))
def arms():
    global bind
    for s in (-1,1):
        for j,path in enumerate([
          [(.41,.19,1.06),(.96,.39,1.18),(1.39,.53,1.74),(1.93,.48,1.88),(2.21,.31,1.64),(2.14,.18,1.38),(1.95,.11,1.39),(1.92,.1,1.51)],
          [(.39,-.07,1),(.98,-.02,.92),(1.65,-.04,1.1),(2.17,-.18,.98),(2.38,-.35,.67),(2.21,-.51,.44),(1.98,-.55,.52),(2.03,-.57,.66)],
          [(.28,.39,.99),(.64,.81,.68),(1.14,1.06,.53),(1.59,1.06,.32),(1.6,.89,.16),(1.37,.68,.14),(1.28,.6,.27),(1.35,.56,.34)],
          [(.26,-.23,.99),(.52,-.73,.81),(.91,-1.03,.62),(1.11,-1.27,.33),(.92,-1.44,.15),(.63,-1.53,.22),(.58,-1.55,.42),(.72,-1.55,.47)]]):
            p=spline([(x*s,y,z+.045*sin(hero+j+x*2)+(.21 if j==0 else .085 if j==1 else 0)*min(1,x-.35)+s*.09*sin(j*2+x)) for x,y,z in path],4)
            names_=['Bras.%s%d.%d'%('L' if s>0 else 'R',j,i) for i in range(5)]
            for i,k in enumerate(names_):bone(k,p[round(i*5.6)],p[round((i+1)*5.6)],names_[i-1] if i else 'Corps')
            def influence(f):
                x=min(4,max(0,f*5-.5));k=int(x)
                return {names_[k]:1-(x-k),names_[k+1]:x-k} if k<4 else {names_[4]:1}
            def radius(f):return .314*(1-f)**.84+.014
            start=len(verts)
            tang=tube(p,radius,skin,0,18,influence)
            # Pale underside with warm reflected light, pigmented mantle on top.
            n=(len(verts)-start)//len(p)
            under=rgb(['ffb690','ffc1c3','ffb693','ffd3b4','ffc1ae'][hero])
            for idx in range(start,len(verts)):
                center=p[(idx-start)//n]
                grad=max(0,min(1,(-(verts[idx]-center).normalized().z-.16)*1.3))
                cols[idx]=tuple(a+(b-a)*grad*.84 for a,b in zip(cols[idx],under))
            for i in ([6,10,14,18,22,25] if low else [6,9,12,15,18,21,24,26]):
                f=i/28;r=radius(f);bind=influence(f)
                normal=V((0,-1,-.66 if i<17 else -.1))
                normal=(normal-tang[i]*normal.dot(tang[i])).normalized()
                o=p[i]+normal*(r*.94)
                lathe(o,normal,[(r*a,r*d) for a,d in [(.41,-.09),(.51,.1),(.45,.24),(.29,.27),(.19,.16),(.15,.06)]],'ffc3a0' if hero!=1 else 'ff97ac',0,14)
                disk(o+normal*r*.09,normal,r*.174,r*.025,'bc5c52',2,9)
            if hero in [2,4] and j in [0,3]:
                bind=influence(.31)
                disk(p[9],tang[9],radius(.32)+.03,.16,gold)
                for off in [-.065,.065]:ring(p[9]+tang[9]*off,tang[9],radius(.32)+.028,.018,brass)
    bind={'Corps':1}

def face():
    global bind
    start=len(verts)
    ball((0,0,1.63),(1,.93,1.09),skin,0,n=64,h=40)
    for idx in range(start,len(verts)):
        x,y,z=verts[idx]
        glow=max(0,-y)*max(0,1-abs(z-1.42))*.24
        cols[idx]=tuple(a+(b-a)*glow for a,b in zip(cols[idx],rgb(['ffbd25','c4ffab','358aff','fe86ff','ff5782'][hero])))
    rng=random.Random(44+hero)
    for i in range(14 if low else 44):
        a=rng.uniform(-pi,pi);v=rng.uniform(.49,1.22)
        p=V((cos(v)*cos(a),.93*cos(v)*sin(a),1.63+1.09*sin(v)))
        norm=V((p.x,p.y/.93**2,(p.z-1.63)/1.09**2)).normalized()
        r=rng.uniform(.02,.095)
        ball(p-norm*.008,(r,r*.76,.015),spots[hero],0,Z.rotation_difference(norm).to_matrix(),10,6)
    for s in (-1,1):
        for x,z,r in [(.65,1.36,.039),(.74,1.42,.022),(.71,1.3,.018),(.61,1.28,.018)]:
            y=-.93*sqrt(1-x*x-((z-1.63)/1.09)**2)
            ball((x*s,y,z),r,spots[hero],0,n=10,h=6)
        k='Regard.'+('L' if s>0 else 'R')
        bone(k,(.36*s,-.79,1.65),(.36*s,-.79,1.94),'Corps')
        bind={k:1}
        ball((.363*s,-.804,1.639),(.353,.224,.343),black,2,(0,0,s*.26),32,18)
        ball((.36*s,-.826,1.64),(.343,.234,.33),'fff9f9',4,(0,0,s*.26),32,20)
        x=.287*s
        ball((x,-1.041,1.626),(.193,.044,.207),['ff8008','00994c','ff9700','038fe9','d62b0e'][hero],4,n=24)
        ball((x,-1.073,1.641),(.125,.035,.15),'080519',2,n=24)
        for i in range(11):
            a=pi*(1.15+.07*i)
            ball((x+.153*cos(a),-1.071,1.626+.168*sin(a)),(.009,.006,.016),['ffbc22','51ffbc','ffdd53','64f4ff','ff6764'][hero],4,(0,-a+pi/2,0),8,5)
        ball((x-.055,-1.106,1.722),.039,white,3,n=12,h=8)
        ball((x+.056,-1.106,1.6),.015,white,3,n=8,h=6)
        bind={'Corps':1}
        strand([(s*.048,-1.045,1.718),(s*.157,-1.087,1.745),(s*.42,-1.056,1.968),(s*.655,-.96,2.067),(s*.741,-.862,2.048)],lambda f:.014+.084*sin(pi*f)**.65,black,2,12)
    def lip(x,z):return -.93*sqrt(max(.02,1-x*x-((z-1.63)/1.09)**2))-.018
    # Smile inlays conform to the mantle.
    def patch(x0,x1,top,bottom,c,off):
        pts=[]
        for row in (0,1):
            for i in range(25):
                f=i/24;x=x0+f*(x1-x0);z=(top if row else bottom)(f)
                pts.append(V((x,lip(x,z)-off,z)))
        put(pts,[(i,i+1,i+26,i+25) for i in range(24)],c,2)
    top=lambda f:1.291-.058*sin(pi*f)+(.06 if hero==4 else .025)*f
    bottomLip=lambda f:1.289-(.178 if hero==2 else .294)*sin(pi*f)**.72+.025*f
    patch(-.265,.265,top,bottomLip,'3c071d',0)
    if hero==2:
        patch(-.244,.244,lambda f:top(.04+.92*f)-.009,lambda f:bottomLip(.04+.92*f)+.018,ivory,.009)
    else:
        patch(-.136,.135,lambda f:1.055+.065*sin(pi*f)+.02*f,lambda f:bottomLip(.245+.51*f)+.009,'ef4468',.008)
        patch(-.174,.174,lambda f:top(.175+.65*f)-.004,lambda f:top(.175+.65*f)-.028*sin(pi*f)-.008,ivory,.009)
    if hero==4:
        for s in (-1,1):patch(.156*s-.035,.156*s+.035,lambda f:1.268,lambda f:1.266-.084*sin(pi*f),ivory,.021)
def hat(h):
    if h==0:
        ball((-.895,.32,2.326),(.178,.159,.144),black,2)
        for s in (-1,1):
            ring((1.218*s,-.022,1.785),X,.164,.012,'86fff9',4)
            for i in range(5):
                disk((1.224*s,-.022+.046*(i-2),1.785),Z,.012,.046+.092*(1-abs(i-2)/2),aqua,3,10)
        lathe((0,0,2.164),Z,[(.914,-.096),(.929,-.073),(.843,.098),(.803,.11)],black,2,56)
        for s in (-1,1):
            strand([(-.63,.32,2.22),(-1.07,.42,2.4),(-1.48,.46,2.55+s*.19),(-1.85,.54,2.63+s*.29)],lambda u:.013+.12*sin(pi*u),black,2,10,.4)
        for r,y,d,c,m in [(1.072,.03,.095,black,2),(1.095,-.025,.066,teal,1)]:
            tube([(r*cos(i*pi/32),y,1.757+r*sin(i*pi/32)) for i in range(33)],d,c,m,12)
        for s in (-1,1):
            for x,r,d,c,m in [(.956,.412,.194,black,2),(1.075,.389,.137,teal,1),(1.153,.304,.075,'00566b',1),(1.196,.181,.045,teal,1)]:
                disk((x*s,-.022,1.785),X,r,d,c,m)
            ring((1.163*s,-.022,1.785),X,.338,.013,'b2fcf2',4,40)
            ring((1.195*s,-.022,1.785),X,.271,.029,aqua,3)
            strand([(s*1.092,-.008,2.034),(s*1.02,-.018,2.275),(s*.89,-.026,2.409)],.082,ivory,4)
    if h==1:
        for s in (-1,1):
            for i in range(5):
                ball((s*(.55+i*.067),-.64+i*.053,2.24+i*.041),.078-i*.006,'ff8dae',4,n=12,h=8)
        for i in range(-4,5):
            ball((i*.127,-.48,2.495-.012*i*i),(.158,.126,.461),['ffdedb',ivory][i%2],4,(0,i*.155,0))
        for i in range(-6,7):
            ball((.139*i,-.824+.009*i*i,2.209+.048*cos(i*.49)),.082,ivory,4,n=14,h=8)
        ball((0,-.741,2.531),(.257,.112,.257),ivory,4)
        for a in [0,pi/2]:ball((0,-.858,2.539),(.19,.035,.057),'00b565',4,(0,a,0))
        for s in (-1,1):
            for j in range(3):ball((s*(1+.045*j),.045,1.928+.146*j),(.155,.1,.347),'ff90bd',4,(0,s*(1.55-j*.39),0))
            ball((s*.919,-.214,1.935),.175,ivory,4)
    if h==2:
        for i in range(8):
            a=tau*i/8
            tube([(1.07*cos(t)*cos(a),.042+1.07*cos(t)*sin(a),1.72+1.17*sin(t)) for t in [.36+.073*j for j in range(15)]],.016,brass,1,7)
        lathe((0,.042,1.72),Z,[(1.06*cos(a),1.16*sin(a)) for a in [.335+i*1.223/16 for i in range(17)]],gold,1,48)
        ring((0,.04,2.104),Z,1.005,.047,brass)
        ring((0,0,1.022),Z,.854,.109,rubber,2)
        ring((0,0,1.06),Z,.908,.05,gold)
        for i in range(18):
            t=tau*i/18;ball((1.008*cos(t),.042+1.008*sin(t),2.167),.038,ivory,1,n=10,h=6)
        for s in (-1,1):
            disk((s*.944,0,1.789),X,.4,.32,gold)
            disk((s*1.119,0,1.789),X,.299,.049,rubber,2)
            for i in [-1,0,1]:strand([(s*1.145,i*.137,1.557),(s*1.16,i*.137,2.02)],.022,gold,1)
        disk((0,-.851,2.526),Y,.297,.298,brass)
        ring((0,-1.021,2.526),Y,.259,.049,gold)
        ball((0,-1.027,2.526),(.235,.083,.231),'ffda70',3)
        for D in [Z,X]:tube([V((0,-1.064,2.526))+D*.248,V((0,-1.13,2.526)),V((0,-1.064,2.526))-D*.248],.015,gold,1)
    if h==3:
        ring((0,0,3.051),Z,.606,.013,ivory,4,48)
        ring((0,0,3.051),Z,.641,.034,'ffbc16',3,56)
        ring((0,.04,2.224),Z,.834,.092,ivory,4)
        for s in (-1,1):
            for j in range(4):
                o=(s*(1.076+.067*j),.08,1.886+.189*j)
                for dy,w,c,m in [(.04,.175,gold,1),(-.035,.151,ivory,4)]:
                    ball((o[0],dy,o[2]),(w,.093,.379+j*.033),c,m,(0,s*(1.47-.213*j),0))
            disk((s*.967,-.06,1.823),X,.301,.188,gold)
            disk((s*1.076,-.06,1.823),X,.19,.075,aqua,3)
            ball((s*.342,-.746,2.38),(.315,.161,.273),'068dd2',4,(0,0,s*.22))
            ring((s*.342,-.786,2.38),(s*.27,-1,.29),.294,.047,gold)
            ball((s*.395,-.906,2.47),(.074,.015,.029),white,3,(0,-.34,0))
    if h==4:
        ring((0,.04,2.333),Z,.804,.062,gold)
        ring((0,.04,2.47),Z,.814,.037,gold)
        for j in range(8):
            a=tau*j/8
            def crown(f,z,r=.817):return V((sin(a+f*pi/4)*r,.04-cos(a+f*pi/4)*r,z))
            pts=[]
            for i in range(11):
                f=i*.1;z=2.915-.382*sin(f*pi)**.65
                pts.extend([crown(f,2.333),crown(f,z,.812+(z-2.53)*.21)])
            put(pts,[(i,i+2,i+3,i+1) for i in range(0,20,2)],rubber,2)
            tube(pts[1::2],.038,gold,1)
            ball(pts[1],.078,gold,1,n=14,h=8)
        for s in (-1,1):
            for i in range(3):
                ball((s*(.286+.149*i),-.748+.08*i,2.4),.072,ruby,4,n=12,h=8)
        for y,r,c,m in [(-.844,.225,gold,1),(-.918,.176,ruby,4)]:
            lathe((0,y,2.639),Z,[(.004,-r*1.38),(r,0),(.004,r*1.38)],c,m,4)
        for s in [-1,1]:
            strand([(s*.44,-.64,2.241),(s*.309,-.753,2.19),(s*.16,-.845,2.06)],lambda f:.003+.045*sin(f*pi),spots[h])

def model():
    data=b.data.armatures.new(name+' • squelette')
    rig=b.data.objects.new(name,data);collection.objects.link(rig)
    b.context.view_layer.objects.active=rig;rig.select_set(True)
    b.ops.object.mode_set(mode='EDIT')
    for key,a,d,parent in bones:
        bone=data.edit_bones.new(key);bone.head=a;bone.tail=d
        if parent:bone.parent=data.edit_bones[parent]
    b.ops.object.mode_set(mode='OBJECT')
    data.display_type='STICK'
    mesh=b.data.meshes.new(name+' • maillage')
    mesh.from_pydata(verts,[],polys);mesh.update()
    obj=b.data.objects.new(name+' • corps et équipement',mesh);collection.objects.link(obj)
    for m in mats:mesh.materials.append(m)
    for f,m in zip(mesh.polygons,ids):f.use_smooth=True;f.material_index=m
    attr=mesh.color_attributes.new(name='Pigment',type='BYTE_COLOR',domain='POINT')
    attr.data.foreach_set('color',[q for color in cols for q in color])
    mesh.color_attributes.active_color=attr
    for k,a,d,parent in bones:obj.vertex_groups.new(name=k)
    groups={}
    for i,w in enumerate(weights):
        for k,v in w.items():
            if v>.00001:groups.setdefault((k,round(v,5)),[]).append(i)
    for (k,v),indices in groups.items():obj.vertex_groups[k].add(indices,v,'REPLACE')
    obj.parent=rig;obj.modifiers.new('Souplesse','ARMATURE').object=rig
    for k,idx in sections:
        if idx[1]>idx[0]:obj.vertex_groups.new(name=k).add(list(range(*idx)),1,'REPLACE')
    for fr in sorted(set(range(1,74,6))|{38,40,42}):
        a=(fr-1)*tau/72
        for p in rig.pose.bones:
            p.rotation_mode='XYZ'
            if p.name=='Corps':
                p.location.y=.071*sin(a+hero)+.016*sin(2*a+hero)
                p.rotation_euler.x=.038*cos(a+hero)
                p.rotation_euler.z=.043*sin(a+hero*.8)
                p.keyframe_insert('location',frame=fr)
            elif p.name.startswith('Regard'):
                p.scale.z=1;p.scale.y=.035 if fr==40 else 1
                p.keyframe_insert('scale',frame=fr)
                continue
            else:
                j=int(p.name[-1]);s=1 if '.L' in p.name else -1
                phase=a+.27*sin(a+hero)+s*.61+int(p.name[-3])*1.17-j*.68
                p.rotation_euler.x=.092*cos(phase)
                p.rotation_euler.z=.101*sin(phase)
            p.keyframe_insert('rotation_euler',frame=fr)
    rig.animation_data.action.name=name+' • Nage sur place'
    sc.frame_set(1)
    obj.select_set(True)
    mesh.calc_loop_triangles()
    print(name,len(verts),len(mesh.loop_triangles),'tris',flush=True)
    b.ops.export_scene.gltf(filepath=str(out/(name+'.glb')),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIVE_ACTIONS',export_force_sampling=True,export_frame_range=True,export_vertex_color='MATERIAL',export_yup=True,export_def_bones=True)
    b.ops.object.select_all(action='DESELECT')
    return rig
rigs=[]
for hero,name in enumerate(names):
    collection=b.data.collections.new('%02d • %s'%(hero+1,name));sc.collection.children.link(collection)
    verts=[];polys=[];ids=[];cols=[];weights=[];bones=[];sections=[]
    skin=skins[hero];bind={'Corps':1}
    bone('Corps',(0,0,.7),(0,0,1.97),None)
    for title,fn in [('Tentacules',arms),('Visage',face),('Accessoires',lambda:hat(hero))]:
        start=len(verts);fn();sections.append((title,(start,len(verts))))
    rigs.append(model())
if low:sys.exit(0)
for i,rig in enumerate(rigs):rig.location.x=(i-2)*5.3
studio=b.data.collections.new('Studio • éclairage et caméras');sc.collection.children.link(studio)
def light(label,pos,power,size,col,target):
    data=b.data.lights.new(label,'AREA');data.energy=power;data.shape='DISK';data.size=size;data.color=col
    o=b.data.objects.new(label,data);studio.objects.link(o);o.location=pos;o.rotation_euler=(V(target)-V(pos)).to_track_quat('-Z','Y').to_euler()
for i,rig in enumerate(rigs):
    x=rig.location.x
    light('Reflet • '+names[i],(x-2,-4,6),410,3.2,(1,.87,.79),(x,0,1.4))
    light('Liseré • '+names[i],(x+1,2.1,4.6),640,2.5,(.45,.86,1),(x,0,1.45))
    light('Yeux • '+names[i],(x+2,-3,1.2),100,1.7,(.79,.88,1),(x,0,1.4))
sc.world=b.data.worlds.new('Lagon');sc.world.use_nodes=True
sc.world.node_tree.nodes.get('Background').inputs[0].default_value=(.105,.18,.33,1)
sc.world.node_tree.nodes.get('Background').inputs[1].default_value=.6
sc.render.engine='CYCLES';sc.cycles.samples=22;sc.cycles.max_bounces=4;sc.cycles.use_denoising=True
try:
    prefs=b.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX'
    devs=prefs.get_devices_for_type('OPTIX')
    for d in devs:d.use=d.type=='OPTIX'
    if any(d.use for d in devs):sc.cycles.device='GPU'
except Exception as e:print(e)
sc.view_settings.exposure=-.52;sc.view_settings.view_transform='AgX';sc.view_settings.look='AgX - Medium High Contrast'
sc.render.image_settings.file_format='PNG';sc.render.resolution_percentage=100
def camera(label,x,width,angle):
    data=b.data.cameras.new(label);data.type='ORTHO';data.ortho_scale=width
    cam=b.data.objects.new(label,data);studio.objects.link(cam);cam.location=(x+angle,-11,3.3)
    cam.rotation_euler=(V((x,0,1.49))-cam.location).to_track_quat('-Z','Y').to_euler()
    return cam
group=camera('Équipage',0,26.65,0)
cams=[camera('Portrait • '+names[i],rig.location.x,5.65,2.85 if i%2==0 else -2.85) for i,rig in enumerate(rigs)]
sc.camera=group
sc.render.resolution_x=3600;sc.render.resolution_y=546
sc.frame_set(1)
for area in b.context.screen.areas:
    if area.type=='VIEW_3D':
        space=area.spaces.active;space.overlay.show_overlays=False
        space.shading.color_type='VERTEX';space.shading.light='STUDIO';space.shading.show_cavity=True
        space.region_3d.view_perspective='CAMERA';space.region_3d.view_camera_zoom=8
b.context.preferences.filepaths.save_version=0
b.ops.wm.save_as_mainfile(filepath=str(out/'Gravipoulpe.blend'))
if '--models-only' in sys.argv:sys.exit(0)
sc.render.resolution_x=1440;sc.render.resolution_y=1080
for i,cam in enumerate(cams):
    for j,r in enumerate(rigs):r.children[0].hide_render=i!=j
    sc.camera=cam;sc.render.filepath=str(out/(names[i]+'.png'))
    b.ops.render.render(write_still=True)

