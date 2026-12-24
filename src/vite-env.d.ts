/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

export interface AppBuildInfo {
  name: string;
  version: string;
  versionCode?: number;
  buildId: string;
  builtAt: string;
  channel: 'vercel' | 'local';
}

declare global {
  const __APP_BUILD_INFO__: AppBuildInfo;
}
