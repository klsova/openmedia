import { useState } from 'react';
import { Platform, View } from 'react-native';

import { Button, Card, ErrorText, Input, Screen, T } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { space } from '@/lib/theme';

export default function SignIn() {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === 'sign-in') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: Platform.OS === 'web' ? window.location.origin : undefined,
          },
        });
        if (error) throw error;
        if (!data.session) setInfo('Check your email to confirm your address, then sign in.');
      }
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={{ marginTop: space.xxl * 2, gap: space.sm }}>
        <T variant="title">openmedia</T>
        <T muted>Just your friends. Newest first. Then you're done.</T>
      </View>
      <Card>
        <Input
          label="Email"
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
        <Input
          label="Password"
          secureTextEntry
          autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={submit}
        />
        <ErrorText error={error} />
        {info ? <T variant="small">{info}</T> : null}
        <Button
          title={mode === 'sign-in' ? 'Sign in' : 'Create account'}
          onPress={submit}
          loading={busy}
          disabled={!email || password.length < 8}
        />
        <Button
          kind="ghost"
          title={mode === 'sign-in' ? 'New here? Create an account' : 'Have an account? Sign in'}
          onPress={() => setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}
        />
        {mode === 'sign-up' ? (
          <T variant="small" muted>Passwords need at least 8 characters.</T>
        ) : null}
      </Card>
    </Screen>
  );
}
