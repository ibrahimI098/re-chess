/**
 * Capacitor configuration for packaging the identical Re:Chess Vite build (`dist/`)
 * for both Google Play Store (Android) and Apple App Store (iOS).
 *
 * Compatible with `@capacitor/cli` (`CapacitorConfig`).
 */
const config = {
  appId: 'com.rechess.studio',
  appName: 'Re:Chess',
  webDir: 'dist',
  backgroundColor: '#1b1a18',
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
    cleartext: false,
  },
  ios: {
    contentInset: 'automatic',
    backgroundColor: '#1b1a18',
    preferredContentMode: 'mobile',
    allowsLinkPreview: false,
  },
  android: {
    backgroundColor: '#1b1a18',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#1b1a18',
      overlaysWebView: false,
    },
    SplashScreen: {
      launchShowDuration: 1400,
      launchAutoHide: true,
      backgroundColor: '#1b1a18',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    Keyboard: {
      resize: 'body',
      style: 'DARK',
      resizeOnFullScreen: true,
    },
  },
}

export default config
