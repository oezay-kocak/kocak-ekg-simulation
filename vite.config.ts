import { defineConfig } from 'vite';
export default defineConfig({ base:'./', server:{host:'127.0.0.1'}, build:{target:'es2022',rollupOptions:{output:{manualChunks(id){if(id.endsWith('/assets/ptb-xl-reference.json'))return 'ptb-xl-reference';if(id.includes('/src/model/af-model'))return 'af-model';if(id.includes('/src/model/'))return 'rhythm-model';}}}} });
