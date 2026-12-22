// Repli quand un pilote graphique refuse un de nos shaders : la partie continue avec un rendu plus simple.
const fallbacks = new Map();

/** `tag` doit apparaître dans la source du fragment shader (commentaire `//@tag`). */
export function onShaderFailure(tag, apply) {
  fallbacks.set(tag, apply);
}

export function watchShaders(renderer) {
  renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
    const source = gl.getShaderSource(fragment) || '';
    const tag = source.match(/\/\/@([\w-]+)/)?.[1];
    const log = [gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment), gl.getProgramInfoLog(program)].filter(Boolean).join('\n');
    console.warn(`Shader refusé (${tag || 'three'}) : ${log.slice(0, 600)}`);
    const apply = fallbacks.get(tag);
    // Après le rendu en cours : on ne change pas un matériau pendant que three l'utilise.
    if (apply) queueMicrotask(apply);
  };
}
