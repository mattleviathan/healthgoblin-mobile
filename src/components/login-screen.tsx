import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { DEFAULT_SERVER_URL } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export function LoginScreen() {
  const theme = useTheme();
  const { signIn } = useAuth();
  const [registering, setRegistering] = useState(false);
  const [serverUrl, setServerUrl] = useState(DEFAULT_SERVER_URL);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await signIn({ serverUrl, email, password, name: registering ? name : undefined });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
      setBusy(false);
    }
  };

  const input = [styles.input, { backgroundColor: theme.backgroundElement, color: theme.text }];
  const placeholder = theme.textSecondary;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView behavior="padding" style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ThemedText type="subtitle">HealthGoblin</ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.lead}>
            {registering ? 'Create your account on your server.' : 'Sign in to your server.'}
          </ThemedText>

          <ThemedText type="smallBold">Server URL</ThemedText>
          <TextInput
            style={input}
            value={serverUrl}
            onChangeText={setServerUrl}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="https://health.example.com"
            placeholderTextColor={placeholder}
          />

          {registering && (
            <>
              <ThemedText type="smallBold">Name</ThemedText>
              <TextInput style={input} value={name} onChangeText={setName} placeholderTextColor={placeholder} />
            </>
          )}

          <ThemedText type="smallBold">Email</ThemedText>
          <TextInput
            style={input}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            placeholderTextColor={placeholder}
          />

          <ThemedText type="smallBold">Password</ThemedText>
          <TextInput
            style={input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete={registering ? 'new-password' : 'current-password'}
            placeholder={registering ? 'At least 10 characters' : undefined}
            placeholderTextColor={placeholder}
            onSubmitEditing={submit}
          />

          {error && <ThemedText style={styles.error}>{error}</ThemedText>}

          <Button
            label={registering ? 'Create account' : 'Sign in'}
            busy={busy}
            disabled={!email || !password || (registering && !name)}
            onPress={submit}
          />
          <Button
            variant="quiet"
            label={registering ? 'I already have an account' : 'Create an account'}
            onPress={() => {
              setRegistering(!registering);
              setError(null);
            }}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.two, flexGrow: 1, justifyContent: 'center' },
  lead: { marginBottom: Spacing.three },
  input: {
    minHeight: 48,
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    fontSize: 16,
    marginBottom: Spacing.two,
  },
  error: { color: '#D64545' },
});
