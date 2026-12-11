export default {
  expo: {
    name: "Fyll",
    slug: "fyll",
    owner: "fyllapps-team",
    scheme: "fyll",
    version: "2.0.0",
    orientation: "portrait",
    userInterfaceStyle: "automatic",
    newArchEnabled: true,
    icon: "./assets/icon.png",
    splash: {
      image: "./assets/splash-wordmark.png",
      resizeMode: "contain",
      backgroundColor: "#141414"
    },
    ios: {
      supportsTablet: true,
      bundleIdentifier: "app.fyll.ops",
      buildNumber: "1",
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        UISupportedInterfaceOrientations: ["UIInterfaceOrientationPortrait"],
        "UISupportedInterfaceOrientations~ipad": [
          "UIInterfaceOrientationPortrait",
          "UIInterfaceOrientationPortraitUpsideDown",
          "UIInterfaceOrientationLandscapeLeft",
          "UIInterfaceOrientationLandscapeRight"
        ]
      }
    },
    android: {
      edgeToEdgeEnabled: true,
      package: "app.fyll.ops",
      adaptiveIcon: {
        foregroundImage: "./assets/icon.png",
        backgroundColor: "#0B0B0B"
      }
    },
    web: {
      favicon: "./public/favicon-32.png",
      bundler: "metro",
      output: "static"
    },
    plugins: [
      "expo-router",
      // Launch screen: charcoal with the small fyll wordmark; <LaunchSplash /> continues from this frame.
      ["expo-splash-screen", { image: "./assets/splash-wordmark.png", imageWidth: 96, resizeMode: "contain", backgroundColor: "#141414" }],
      "@react-native-community/datetimepicker",
      "expo-asset",
      "expo-build-properties",
      "expo-font",
      "expo-mail-composer",
      [
        "expo-camera",
        {
          cameraPermission: "Fyll uses your camera to scan products and take photos of items, receipts and deliveries.",
          microphonePermission: false,
          recordAudioAndroid: false
        }
      ],
      [
        "expo-image-picker",
        {
          photosPermission: "Fyll uses your photo library so you can add product images, receipts and attachments.",
          cameraPermission: "Fyll uses your camera to take photos of products, receipts and deliveries.",
          microphonePermission: false
        }
      ],
      "expo-notifications",
      [
        "react-native-ble-plx",
        {
          isBackgroundEnabled: false,
          modes: [],
          bluetoothAlwaysPermission: "Fyll uses Bluetooth to connect to your label printer so you can print shipping labels straight from the app.",
        },
      ],
      "expo-secure-store",
      "expo-sqlite",
      "expo-video",
      "expo-web-browser"
    ],
    experiments: {
      typedRoutes: true
    },
    // Add this section to inject environment variables
    extra: {
      eas: {
        projectId: "ab590aa9-e234-4cbc-9c27-2a8ea9fdce6f"
      },
      supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
      supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
      firebaseApiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
      firebaseAuthDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
      firebaseProjectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
      firebaseStorageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
      firebaseMessagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
      firebaseAppId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
      firebaseDatabaseId: process.env.EXPO_PUBLIC_FIREBASE_DATABASE_ID,
      onesignalAppId: process.env.EXPO_PUBLIC_ONESIGNAL_APP_ID,
      onesignalSafariWebId: process.env.EXPO_PUBLIC_ONESIGNAL_SAFARI_WEB_ID,
      fyllOnesignalAppId: process.env.EXPO_PUBLIC_ONESIGNAL_FYLL_APP_ID,
      fyllOnesignalSafariWebId: process.env.EXPO_PUBLIC_ONESIGNAL_FYLL_SAFARI_WEB_ID,
      dashboardOnesignalAppId: process.env.EXPO_PUBLIC_ONESIGNAL_DASHBOARD_APP_ID,
      dashboardOnesignalSafariWebId: process.env.EXPO_PUBLIC_ONESIGNAL_DASHBOARD_SAFARI_WEB_ID,
      wwwOnesignalAppId: process.env.EXPO_PUBLIC_ONESIGNAL_WWW_APP_ID,
      wwwOnesignalSafariWebId: process.env.EXPO_PUBLIC_ONESIGNAL_WWW_SAFARI_WEB_ID,
      partnerOnesignalAppId: process.env.EXPO_PUBLIC_PARTNER_ONESIGNAL_APP_ID,
      partnerOnesignalSafariWebId: process.env.EXPO_PUBLIC_PARTNER_ONESIGNAL_SAFARI_WEB_ID,
    }
  }
};
