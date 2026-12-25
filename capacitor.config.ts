import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'id.kasirwarung.pro',
  appName: 'KasirWarung Pro',
  webDir: 'dist',
  android: {
    backgroundColor: '#09090B',
    allowMixedContent: false,
  },
  plugins: {
    SystemBars: {
      initialViewportFitValueHint: 'cover',
    },
  },
};

export default config;
