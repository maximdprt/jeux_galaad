import { defineConfig } from 'vite';

// Build web (Vercel) : pas de fichier unique, assets séparés et hachés (cache long),
// modèles GLB compressés chargés en parallèle. Le build hors ligne reste `npm run build` (vite.config.js).
export default defineConfig({
  base: '/',
  build: {
    target: 'es2020',
    outDir: 'dist-web',
    emptyOutDir: true,
    assetsInlineLimit: 4096,
    chunkSizeWarningLimit: 3000,
    sourcemap: false,
    rollupOptions: { input: { index: 'index.html', atelier: 'atelier-vfx.html' } }, // le jeu et la galerie des effets à valider
  },
});
