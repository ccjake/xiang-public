import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const viteBase =
  (globalThis as { process?: { env?: { VITE_BASE?: string } } }).process?.env?.VITE_BASE ?? '/';

export default defineConfig({
  base: viteBase,
  plugins: [react(), tailwindcss()],
});
