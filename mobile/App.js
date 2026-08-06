import React, { useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts, Fraunces_500Medium, Fraunces_600SemiBold } from '@expo-google-fonts/fraunces';
import {
  Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold, Manrope_800ExtraBold,
} from '@expo-google-fonts/manrope';
import AppNavigator from './src/navigation/AppNavigator';
import WebFrame from './src/components/WebFrame';
import AlertHost from './src/components/AlertHost';
import MaintenanceScreen from './src/components/MaintenanceScreen';
import { initSentry, captureError } from './src/config/sentry';
import { installAlertBridge } from './src/utils/alertBridge';
import { installGlobalFont } from './src/utils/fonts';

initSentry(); // no-op unless a DSN is configured (see src/config/sentry.js)
installAlertBridge(); // routes Alert.alert to the themed <AlertHost/> (native + web)
installGlobalFont(); // Manrope as the app-wide default body font (weight-aware)
SplashScreen.preventAutoHideAsync();

// Catches any render/runtime error so the app shows a recovery screen
// instead of a white crash. Resets back into the navigator on "Try again".
class ErrorBoundary extends React.Component {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(error, info) {
    // eslint-disable-next-line no-console
    console.warn('App crash caught by ErrorBoundary:', error?.message, info?.componentStack);
    captureError(error, { componentStack: info?.componentStack }); // reports to Sentry when enabled
  }
  render() {
    if (this.state.hasError) {
      return (
        <View style={eb.wrap}>
          <Text style={eb.moon}>🌙</Text>
          <Text style={eb.title}>Something slipped out of the dream</Text>
          <Text style={eb.sub}>An unexpected error occurred. Let's try that again.</Text>
          <TouchableOpacity style={eb.btn} onPress={() => this.setState({ hasError: false })} activeOpacity={0.85}>
            <Text style={eb.btnTxt}>Try again</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

const eb = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#08070e', alignItems: 'center', justifyContent: 'center', padding: 32 },
  moon: { fontSize: 52, marginBottom: 16 },
  title: { color: '#fbfaff', fontSize: 20, fontWeight: '800', textAlign: 'center', marginBottom: 8 },
  sub: { color: '#8b8499', fontSize: 14, textAlign: 'center', lineHeight: 21, marginBottom: 28 },
  btn: { backgroundColor: '#7c3aed', borderRadius: 999, paddingHorizontal: 30, paddingVertical: 14 },
  btnTxt: { color: '#fff', fontSize: 15, fontWeight: '800' },
});

export default function App() {
  // Fraunces (display) + Manrope (body) — the Ethereal Luxe type system, shared
  // with web. Splash stays up until they're ready so no text flashes in a
  // fallback face first.
  const [fontsLoaded, fontError] = useFonts({
    Fraunces_500Medium, Fraunces_600SemiBold,
    Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold, Manrope_800ExtraBold,
  });
  // Fail open: if a font ever fails to load, boot anyway with system fonts rather
  // than trapping the app on the splash screen forever.
  useEffect(() => { if (fontsLoaded || fontError) SplashScreen.hideAsync(); }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null; // hold the native splash only while fonts are still loading

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <ErrorBoundary>
          <WebFrame>
            <AppNavigator />
            <AlertHost />
            <MaintenanceScreen />
          </WebFrame>
        </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
