// Portable viewer only. No imports from the game, no writes to dist.
import {rolldown} from 'rolldown';
import {readFile,writeFile,readdir} from 'node:fs/promises';
const local=name=>new URL(name,import.meta.url);
const html=await readFile(local('index.html'),'utf8');
const models={};
for(const name of await readdir(local('./'))){
 if(name.endsWith('.glb'))models['./'+name]='data:model/gltf-binary;base64,'+(await readFile(local(name))).toString('base64');
}
const code=html.split('<script type="module">')[1].split('</script>')[0]
 .replace(' const a=document.createElement', ' const src=files[file]; const a=document.createElement')
 .replace('<a download href="\'+file+', '<a download="\'+file.slice(2)+\'" href="\'+src+')
 .replace('loadAsync(file)','loadAsync(src)');
const bundle=await rolldown({input:'atelier/index.html',plugins:[{name:'viewer',load(id){
 if(id.endsWith('/index.html')||id.endsWith('\\index.html'))return 'const files='+JSON.stringify(models)+';\n'+code;
}}]});
const result=await bundle.generate({format:'es',minify:true});
const license=await readFile('node_modules/three/LICENSE','utf8');
await writeFile(local('Visionneuse.html'),html.split('<script type="module">')[0]+'<!-- Three.js\n'+license+'-->\n<script type="module">'+result.output[0].code.replaceAll('</script','<\\/script')+'</script></html>');
await bundle.close();
