// Capture robuste : la capture de page de Playwright attend une image du compositeur et bloque
// quand la boucle du jeu est arrêtée (tests image par image). On retombe alors sur le canvas.
import { writeFileSync } from 'node:fs';
export async function shot(page, path, opts = {}) {
  try {
    await page.screenshot({ path, timeout: 8000, ...opts });
  } catch {
    const data = await page.evaluate(() => {
      const g = window.__game;
      try { g?._frame?.(g.last + 16); } catch { /* ignore */ }
      return (g?.renderer?.domElement || document.querySelector('canvas'))?.toDataURL('image/jpeg', 0.8) || null;
    });
    if (data) writeFileSync(path, Buffer.from(data.split(',')[1], 'base64'));
  }
}
