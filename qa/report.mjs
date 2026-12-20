import {readFile,writeFile} from 'node:fs/promises';
const load=async file=>JSON.parse(await readFile('atelier/'+file+'.json','utf8'));
const d=await load('Matchs-RTX');
const names=['Quai Azur','Docks Corail','Prisme Abyssal'];
const rows=[],start=[],pc=[];
for(const m of d.matches){
 const n=names[m.index],h=d.hardware.filter(t=>t.map===m.index);
 const avg=k=>Math.round(h.reduce((a,t)=>a+t[k],0)/h.length);
 const max=k=>Math.max(...h.map(t=>t[k]));
 rows.push([n,m.seconds,m.score.join(' – '),m.shots.join(' + '),m.all.fps,m.combat?.fps,m.all.p99,m.all.max,m.all.over33]);
 start.push([n,m.launch,m.countdown.max,m.opening.fps,m.opening.max,m.buffer.join(' × '),m.scaleMin]);
 pc.push([n,h.length,avg('cpu'),avg('gpu'),max('gpu'),max('vram'),max('temp')]);
}
function table(labels,data){
 const line=row=>'| '+row.join(' | ')+' |';
 return [line(labels),line(labels.map(()=>'---')),...data.map(line)].join('\n');
}
await writeFile('atelier/Matchs-RTX.md',`# Gravipoulpe • trois matchs complets en plein écran

Chrome en mode kiosque, option --disable-features=SkiaGraphite demandée pour l’interface, profil de test temporaire, ${d.cpu}, NVIDIA ${d.screen[5]} via Direct3D 11. Écran 2 560 × 1 600 à 240 Hz. Démarrage en ${d.boot} ms jusqu'au jeu initialisé. Les trois matchs s'enchaînent dans le même onglet. Seul le premier démarre avec un profil vierge.

## Survie 5 contre 5

${table(['Carte','Durée (s)','Vies restantes','Tirs joueur + bots','FPS moyens','FPS combat','P99 (ms)','Max (ms)','Pauses > 33,4 ms'],rows)}

Le joueur local automatisé utilise Volt et Requin, avec visée assistée par le test. Neuf bots jouent en difficulté normale. Aucun changement de dégâts, de vies ou de vitesse. Mesure entre le départ et le résultat. La colonne combat inclut les 400 ms suivant chaque tir, toutes équipes confondues. Les FPS correspondent aux intervalles entre rappels requestAnimationFrame de Chrome. Ils ne mesurent pas la latence de la souris ni le nombre exact d’images distinctes affichées par la dalle. Son coupé pendant le test. Les combats varient selon le déroulement du match.

## Démarrage et définition

${table(['Carte','Lancement avec décompte (ms)','Max avant départ (ms)','FPS sur 600 premières images','Max sur 600 images (ms)','Tampon 3D','Échelle min.'],start)}

Le maximum avant le départ inclut la construction de la carte et la préparation graphique. L’échelle 1 correspond au plafond de pixels du jeu, inférieur à la définition native de la dalle. À 240 FPS, le budget par image est de 4,17 ms. Le P99 indique le temps sous lequel se situent 99 % des intervalles.

## Charge de la machine

${table(['Carte','Échantillons','CPU moyen (%)','GPU moyen (%)','Pic GPU (%)','Pic VRAM (Mio)','Pic GPU (°C)'],pc)}

Relevés du système entier toutes les deux secondes, chargement de carte compris. Le CPU provient des compteurs de Node et le GPU de nvidia-smi. Les pics entre deux mesures peuvent passer inaperçus.

[Mesures brutes](Matchs-RTX.json) · [Premier passage avant le préchargement étendu](Matchs-initial.json) · [Avant la préparation de l’interface](Matchs-avant-HUD.json) · [Modèles du jeu](Modeles-RTX.jpg)

Pour reproduire sur cette machine, lancer \`npm run bench:matches\` puis \`node qa/report.mjs\`. Garder la fenêtre au premier plan.
`);
