// Contraste des couleurs d'équipe : texte ≥ 4,5:1 sur l'aplat et sur la vague des résultats, pour tous les couples TEAM_COLORS. Sans navigateur.
import {TEAM_COLORS} from '../../src/world/maps.js';
import {teamPalette,contrast} from '../../src/ui/couleurs.js';
let bugs=0;
for(const pair of TEAM_COLORS)for(const c of pair){
  const p=teamPalette(c),a=contrast(p.fill,p.ink),w=contrast(p.wave,p.ink),ok=a>=4.5&&w>=4.5;
  console.log(c,'->',p.fill,p.ink,a.toFixed(2),'vague',w.toFixed(2),ok?'ok':'ÉCHEC');if(!ok)bugs++;
}
console.log(bugs?'ÉCHEC ui-contraste':'RÉUSSI ui-contraste');process.exit(bugs?1:0);
