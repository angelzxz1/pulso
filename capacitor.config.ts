import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.mtgtable',
  appName: 'MTG Table',
  webDir: 'dist',
  backgroundColor: '#0E0F11',
  android: { backgroundColor: '#0E0F11' },
  ios: { backgroundColor: '#0E0F11', contentInset: 'never' },
};

export default config;
