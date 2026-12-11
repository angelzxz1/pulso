import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.angelzxz1.pulso',
  appName: 'Pulso',
  webDir: 'dist',
  backgroundColor: '#0E0F11',
  android: { backgroundColor: '#0E0F11' },
  ios: { backgroundColor: '#0E0F11', contentInset: 'never' },
  plugins: {
    // Barras del sistema con íconos claros sobre fondo oscuro.
    SystemBars: { style: 'DARK' },
  },
};

export default config;
