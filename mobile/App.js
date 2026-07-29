import React, { useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import AppNavigator from './src/navigation/AppNavigator';
import WebFrame from './src/components/WebFrame';
import AlertHost from './src/components/AlertHost';
import MaintenanceScreen from './src/components/MaintenanceScreen';
import { initSentry, captureError } from './src/config/sentry';
import { installAlertBridge } from './src/utils/alertBridge';

initSentry(); // no-op unless a DSN is configured (see src/config/sentry.js)
installAlertBridge(); // routes Alert.alert to the themed <AlertHost/> (native + web)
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
  useEffect(() => { SplashScreen.hideAsync(); }, []);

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
