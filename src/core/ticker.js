/**
 * Minuteurs tenus par un Web Worker. Dans un onglet en arrière-plan, le navigateur coupe
 * requestAnimationFrame et ralentit setTimeout à une fois par seconde (parfois par minute) ;
 * les messages d'un worker continuent d'arriver à l'heure. Sans worker, on retombe sur la page.
 */
const SOURCE = `const live=new Map();
onmessage=({data:[op,id,ms]})=>{
  if(op==='clear'){clearInterval(live.get(id));clearTimeout(live.get(id));live.delete(id);}
  else if(op==='every')live.set(id,setInterval(()=>postMessage(id),ms));
  else live.set(id,setTimeout(()=>{live.delete(id);postMessage(id);},ms));
};`;

let worker;
let nextId = 1;
const jobs = new Map(); // id -> { fn, once, native }

function start() {
  if (worker !== undefined) return worker;
  try {
    const url = URL.createObjectURL(new Blob([SOURCE], { type: 'text/javascript' }));
    worker = new Worker(url);
    worker.onmessage = ({ data: id }) => {
      const job = jobs.get(id);
      if (!job) return;
      if (job.once) jobs.delete(id);
      job.fn();
    };
    // worker refusé par la page : on rebranche tout sur les minuteurs ordinaires
    worker.onerror = () => {
      worker = null;
      for (const [id, job] of jobs) native(id, job);
    };
  } catch {
    worker = null;
  }
  return worker;
}

function native(id, job) {
  job.native = job.once
    ? setTimeout(() => { jobs.delete(id); job.fn(); }, job.ms)
    : setInterval(job.fn, job.ms);
}

function add(fn, ms, once) {
  const id = nextId++, job = { fn, ms: Math.max(0, ms), once, native: 0 };
  jobs.set(id, job);
  const w = start();
  if (w) w.postMessage([once ? 'once' : 'every', id, job.ms]);
  else native(id, job);
  return id;
}

export const every = (fn, ms) => add(fn, ms, false);
export const after = (fn, ms) => add(fn, ms, true);
export function cancel(id) {
  const job = jobs.get(id);
  if (!job) return;
  jobs.delete(id);
  if (job.native) { clearInterval(job.native); clearTimeout(job.native); }
  worker?.postMessage(['clear', id]);
}
