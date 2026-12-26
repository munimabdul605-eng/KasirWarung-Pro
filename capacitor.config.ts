import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'id.tera.app',
  appName: 'Tera',
  webDir: 'dist',
  android: {
    backgroundColor: '#0A0A0A',
    allowMixedContent: false,
  },
  plugins: {
    SystemBars: {
      initialViewportFitValueHint: 'cover',
    },
  },
};

export default config;
