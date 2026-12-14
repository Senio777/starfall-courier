import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        // Keep the unchanged engine URL stable when only game code or art changes.
        // Phaser's prebuilt ESM bundle is kept intact for renderer compatibility.
        manualChunks: { phaser: ['phaser'] }
      }
    }
  }
});
