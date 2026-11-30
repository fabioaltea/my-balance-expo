import React, { useEffect } from 'react';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import Head from 'expo-router/head';
import { StatusBar } from 'expo-status-bar';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Rect } from 'react-native-svg';

import { useColorScheme } from '@/src/hooks/use-color-scheme';
import { Platform, View, StyleSheet, ActivityIndicator, Alert, BackHandler } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { NotificationsProvider } from '@/src/state/NotificationsProvider';
import { AuthProvider, useAuthContext } from '@/src/state/AuthProvider';
import { DataProvider } from '@/src/state/DataProvider';
import { PlatformProvider } from '@/src/state/PlatformProvider';
import { QueryProvider } from '@/src/providers/QueryProvider';
import LoginScreen from '@/src/views/login-view';
import Onboarding from './onboarding';
import { webInteractionStyles } from '@/src/constants/web-interaction-styles';
import { useThemeColor } from '@/src/hooks/use-theme-color';

export const unstable_settings = {
  anchor: 'dashboard',
};

function StartupScreen({ migration = false }: { migration?: boolean }) {
  const background = useThemeColor({}, 'background');
  const accent = useThemeColor({ dark: '#91C7AA' }, 'tint');
  const reducedMotion = useReducedMotion();
  const offset = useSharedValue(0);
  const bounceStyle = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }] }));

  useEffect(() => {
    offset.value = 0;
    if (!reducedMotion && !migration) {
      offset.value = withRepeat(
        withTiming(-10, { duration: 420, easing: Easing.inOut(Easing.quad) }),
        -1,
        true,
      );
    }
    return () => cancelAnimation(offset);
  }, [migration, offset, reducedMotion]);

  return (
    <SafeAreaProvider>
      <SafeAreaView
        style={[
          styles.startup,
          Platform.OS === 'web' && StyleSheet.absoluteFill,
          { backgroundColor: background },
        ]}
      >
        <StatusBar style="auto" />
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={migration ? 'Updating data' : 'Preparing MyBalance'}
          accessibilityState={{ busy: true }}
          style={styles.startupContent}
        >
          <Animated.View style={bounceStyle}>
            <Svg width={44} height={48} viewBox="0 0 54 60" fill={accent}>
              <Rect x={0} y={0} width={11} height={60} rx={5} />
              <Rect x={14} y={22} width={11} height={38} rx={5} />
              <Rect x={29} y={7} width={11} height={37} rx={5} />
              <Rect x={43} y={0} width={11} height={60} rx={5} />
            </Svg>
          </Animated.View>
          {migration && <ActivityIndicator size="small" color={accent} />}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

// Main app content that requires authentication
const AuthenticatedApp: React.FC = () => {
  const { dashboardReady } = useAuthContext();
  const colorScheme = useColorScheme();

  console.log('🎨 AuthenticatedApp render - dashboardReady:', dashboardReady);

  // Show loading screen until dashboard is ready
  if (!dashboardReady) {
    return <StartupScreen />;
  }

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <SafeAreaProvider>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen
            name="index"
            options={{
              headerShown: false,
            }}
          />
          <Stack.Screen
            name="dashboard"
            options={{
              headerShown: false,
              gestureEnabled: false,
              headerBackVisible: false,
            }}
          />
          <Stack.Screen
            name="add"
            options={{
              presentation: 'card',
              title: 'Add',
              headerShown: false,
            }}
          />
          <Stack.Screen
            name="import-statement"
            options={{ presentation: 'card', title: 'Importa estratto conto' }}
          />
          <Stack.Screen
            name="accounts"
            options={{
              presentation: 'card',
              title: 'Accounts',
              headerShown: false,
            }}
          />
          <Stack.Screen
            name="categories"
            options={{
              presentation: 'card',
              title: 'Categories',
              headerShown: false,
            }}
          />
          <Stack.Screen
            name="onboarding"
            options={{
              presentation: 'card',
              title: 'Onboarding',
              headerShown: false,
            }}
          />
          <Stack.Screen name="modal" options={{ presentation: 'modal', title: 'Modal' }} />
        </Stack>
        <StatusBar style="auto" />
      </SafeAreaProvider>
    </ThemeProvider>
  );
};

// App router component that handles authentication state
const AppRouter: React.FC = () => {
  const { isAuthenticated, isLoading, error, mode, executeMigration } = useAuthContext();

  // Show migration alert when migration mode is detected.
  // Also re-show when isLoading transitions to false while still in migration mode
  // (e.g. after a failed migration attempt, so the user can retry).
  useEffect(() => {
    if (mode === 'migration' && !isLoading) {
      Alert.alert(
        'Update Available',
        error
          ? 'The upgrade could not be completed. Would you like to try again?'
          : 'A data format update is available. Would you like to upgrade now? Your existing data will be preserved.',
        [
          {
            text: 'Esci',
            style: 'cancel',
            onPress: () => BackHandler.exitApp(),
          },
          {
            text: error ? 'Retry' : 'Upgrade Now',
            onPress: () => executeMigration(),
          },
        ],
        { cancelable: false },
      );
    }
  }, [mode, isLoading, error, executeMigration]);

  if (isLoading || mode === 'migration') return <StartupScreen migration={mode === 'migration'} />;
  if (!isAuthenticated) {
    console.log('📱 Showing LoginScreen');
    return <LoginScreen />;
  }

  if (mode === 'quickstart') {
    console.log('📱 Showing onboarding');
    return <Onboarding />;
  }

  console.log('✅ Showing AuthenticatedApp');
  return (
    <DataProvider>
      <AuthenticatedApp />
    </DataProvider>
  );
};

const styles = StyleSheet.create({
  startup: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  startupContent: { alignItems: 'center', gap: 20 },
});

// Root layout with authentication provider
export default function RootLayout() {
  return (
    <PlatformProvider>
      {Platform.OS === 'web' && (
        <Head>
          <title>My Balance</title>
          <link rel="icon" type="image/png" href="/favicon.png" />
          <style>{webInteractionStyles}</style>
          <style>{`
            :is(input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="file"]):not([type="image"]), textarea, [contenteditable="true"]):focus {
              outline: none !important;
            }
          `}</style>
        </Head>
      )}
      <QueryProvider>
        <AuthProvider>
          <NotificationsProvider>
            <AppRouter />
          </NotificationsProvider>
        </AuthProvider>
      </QueryProvider>
    </PlatformProvider>
  );
}
