import React, { useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { TouchableOpacity } from '@/src/components/core/interactive';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useThemeColor } from '@/src/hooks/use-theme-color';
import { useAuthContext } from '../state/AuthProvider';

export default function LoginScreen() {
  const { loginWithGoogle, error, clearError } = useAuthContext();
  const [pending, setPending] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const background = useThemeColor({}, 'background');
  const wash = useThemeColor({ light: '#E8F2ED', dark: '#1C2A25' }, 'menuBackground');
  const text = useThemeColor({}, 'text');
  const muted = useThemeColor({}, 'tabIconDefault');
  const border = useThemeColor({}, 'cardBorder');
  const accent = useThemeColor({ light: '#2F4F3F', dark: '#A8D9BE' }, 'tint');
  const errorBackground = useThemeColor({ light: '#FCEFEB', dark: '#352623' }, 'menuBackground');
  const errorText = useThemeColor({ light: '#8D3326', dark: '#FAC2B6' }, 'text');
  const message = loginError ?? error;

  const dismissError = () => {
    setLoginError(null);
    clearError();
  };

  const handleGoogleLogin = async () => {
    dismissError();
    setPending(true);
    try {
      await loginWithGoogle();
    } catch (failure) {
      setLoginError(failure instanceof Error ? failure.message : 'Could not sign in with Google.');
    } finally {
      setPending(false);
    }
  };

  return (
    <SafeAreaProvider>
      <LinearGradient colors={[wash, background, background]} style={styles.screen}>
        <StatusBar style="auto" />
        <SafeAreaView style={styles.screen}>
          <ScrollView contentContainerStyle={styles.center}>
            <View style={styles.content}>
              <Image source={require('../../assets/images/icon.png')} style={styles.logo} />
              <Text style={[styles.brand, { color: text }]}>MyBalance</Text>
              <View style={[styles.divider, { borderColor: border }]} />
              <Text accessibilityRole="header" style={[styles.title, { color: text }]}>
                Sign in
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Sign in with Google"
                accessibilityState={{ busy: pending, disabled: pending }}
                disabled={pending}
                onPress={handleGoogleLogin}
                style={[styles.button, { backgroundColor: accent }, pending && styles.pending]}
              >
                {pending ? (
                  <ActivityIndicator size="small" color={background} style={styles.buttonIcon} />
                ) : (
                  <Ionicons
                    name="logo-google"
                    size={20}
                    color={background}
                    style={styles.buttonIcon}
                  />
                )}
                <Text style={[styles.buttonLabel, { color: background }]}>Sign in with Google</Text>
              </TouchableOpacity>
              {message && (
                <View
                  accessibilityLiveRegion="polite"
                  style={[styles.error, { backgroundColor: errorBackground }]}
                >
                  <Text style={[styles.errorText, { color: errorText }]}>{message}</Text>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Dismiss sign-in error"
                    onPress={dismissError}
                    style={styles.dismiss}
                  >
                    <Ionicons name="close" size={20} color={errorText} />
                  </TouchableOpacity>
                </View>
              )}
              <View style={styles.privacy}>
                <Ionicons name="shield-checkmark-outline" size={16} color={accent} />
                <Text style={[styles.privacyText, { color: muted }]}>
                  Your data stays in Google Sheets
                </Text>
              </View>
            </View>
          </ScrollView>
        </SafeAreaView>
      </LinearGradient>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  content: { width: '100%', maxWidth: 380 },
  logo: { width: 64, height: 64, borderRadius: 16, marginBottom: 16 },
  brand: { fontSize: 38, fontWeight: '700' },
  divider: { borderBottomWidth: 1, marginVertical: 24 },
  title: { fontSize: 21, fontWeight: '600', marginBottom: 14 },
  button: {
    minHeight: 52,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  buttonIcon: { width: 20, textAlign: 'center' },
  buttonLabel: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
  pending: { opacity: 0.85 },
  error: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 8,
    marginTop: 12,
    paddingLeft: 12,
  },
  errorText: { flex: 1, fontSize: 14, lineHeight: 20, paddingVertical: 10 },
  dismiss: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 18 },
  privacyText: { flexShrink: 1, fontSize: 13, lineHeight: 19 },
});
