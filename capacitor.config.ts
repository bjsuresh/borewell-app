import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.boretrack.app',
  appName: 'BoreTrack',
  webDir: 'www',
  server: {
    // Version 1 left a service worker on phones that answers "/" with its own old copy of the
    // app. It ignores addresses with "__", so starting here opens the version in the APK.
    appStartPath: '/__start',
  },
};

export default config;
