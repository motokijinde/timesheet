import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // GitHub Pages では https://<user>.github.io/timesheet/ で配信される
  base: '/timesheet/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: '勤務報告ポチるだけ',
        short_name: '勤務報告',
        lang: 'ja',
        display: 'standalone',
        background_color: '#f8f9fa',
        theme_color: '#ffffff',
        icons: [{ src: 'icon.png', sizes: '512x512', type: 'image/png', purpose: 'any' }],
      },
    }),
  ],
});
