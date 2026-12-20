import bpy as b,json,math
from pathlib import Path
root=Path(__file__).parent
b.ops.wm.read_factory_settings(use_empty=True)
for idx,path in enumerate(sorted(root.glob('*.json'))):
 name=path.stem
 data,faces=json.loads(path.read_text())
 n=len(data)
 pts=[(s*x,y,z) for s in (-1,1) for x,y,z,u,v in data]
 edge=set()
 for a,c,d in faces:
  for i,j in [(a,c),(c,d),(d,a)]:
   if (j,i) in edge:edge.remove((j,i))
   else:edge.add((i,j))
 faces+= [(c+n,a+n,d+n) for a,c,d in faces[:]]
 faces.extend((j,i,i+n,j+n) for i,j in edge)
 mesh=b.data.meshes.new(name);mesh.from_pydata(pts,[],faces);mesh.update()
 uv=mesh.uv_layers.new()
 for loop in mesh.loops:uv.data[loop.index].uv=data[loop.vertex_index%n][3:]
 for f in mesh.polygons:f.use_smooth=True
 m=b.data.materials.new(name);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Roughness'].default_value=.31
 tex=m.node_tree.nodes.new('ShaderNodeTexImage')
 tex.image=b.data.images.load(str(root/'References'/(name[:-2]+'.png')),check_existing=True)
 m.node_tree.links.new(tex.outputs['Color'],p.inputs['Base Color'])
 mesh.materials.append(m)
 ob=b.data.objects.new(name,mesh);b.context.scene.collection.objects.link(ob)
 ob.select_set(True);b.context.view_layer.objects.active=ob
 tip=max(y for x,y,z in pts)
 z={'Hippocampe':.168,'Espadon':.07,'Dauphins':.102}.get(name[:-2],.046)
 parts=[ob]
 for i,(r,y,c) in enumerate([(.041,-.015,(.08,.14,.22,1)),(.036,.004,(.5,.72,.84,1)),(.029,.008,(.005,.014,.032,1))]):
  b.ops.mesh.primitive_cylinder_add(vertices=32,radius=r,depth=.04 if not i else .005,location=(0,tip+y,z),rotation=(math.pi/2,0,0))
  obj=b.context.object;parts.append(obj)
  mat=b.data.materials.new('Buse');mat.diffuse_color=c;obj.data.materials.append(mat)
 for obj in parts:obj.select_set(True)
 b.ops.export_scene.gltf(filepath=str(root/'Modeles'/(name+'.glb')),export_format='GLB',use_selection=True,export_image_format='JPEG',export_jpeg_quality=92)
 for obj in parts:obj.select_set(False);obj.location.y+=(idx%3-1)*1.7;obj.location.z+=(idx//3)*.95
for path in sorted((root/'Modeles').glob('Manta*.glb')):
 b.ops.import_scene.gltf(filepath=str(path))
 for o in b.context.selected_objects:
  if not o.parent:o.location.y+=('ABC'.index(path.stem[-1])-1)*1.7;o.location.z+=6
b.ops.file.pack_all()
b.ops.wm.save_as_mainfile(filepath=str(root/'Arsenal-Eau.blend'))
