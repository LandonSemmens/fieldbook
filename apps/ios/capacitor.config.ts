import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.fieldbook.app',
  appName: 'Fieldbook',
  webDir: 'dist',
  backgroundColor: '#F7F5F0',
  ios: {
    // Content runs under the status bar; the CSS pads with env(safe-area-inset-*).
    contentInset: 'never',
    scheme: 'Fieldbook',
  },
  plugins: {
    LocalNotifications: {},
    // Over-the-air web updates without a paid Capgo account: the app checks
    // the GitHub release itself (src/ota.ts) and calls the plugin by hand.
    CapacitorUpdater: {
      autoUpdate: false,
      resetWhenUpdate: true,
      appReadyTimeout: 10000,
    },
  },
};

export default config;
