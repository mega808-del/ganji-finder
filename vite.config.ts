import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // GitHub Pages 처럼 하위 경로(/저장소이름/)에 배포해도 동작하도록 상대 경로 사용
  base: './',
  // 화면 아래에 표시하는 빌드 식별자 (한국 시간) — 기기에 옛 버전이 남아 있는지 바로 확인할 수 있다
  define: {
    __BUILD_ID__: JSON.stringify(
      new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 16).replace('T', ' '),
    ),
  },
  plugins: [
    react(),
    VitePWA({
      // 새 버전이 배포되면 자동으로 갱신
      registerType: 'autoUpdate',
      // Service Worker 등록은 src/main.tsx 에서 직접 수행
      injectRegister: false,
      // public/manifest.json 을 직접 관리하므로 자동 생성은 끈다
      manifest: false,
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,json,woff2}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        // 새 배포판이 오면 기다리지 않고 바로 활성화한다.
        // 이 두 옵션이 없으면 새 Service Worker 가 waiting 에 머물러
        // 기기에 옛 번들이 계속 서비스된다(새로고침해도 그대로).
        skipWaiting: true,
        clientsClaim: true,
      },
      devOptions: { enabled: false },
    }),
  ],
  server: { host: true },
});
