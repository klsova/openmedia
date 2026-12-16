import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { Avatar, Button, Card, ErrorText, Loading, Screen, T } from '@/components/ui';
import { acceptInvite, invitePreview } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { pendingInvite } from '@/lib/pending-invite';
import { space } from '@/lib/theme';

export default function InviteScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { session, profile } = useAuth();
  const qc = useQueryClient();
  const preview = useQuery({ queryKey: ['invite-preview', code], queryFn: () => invitePreview(code) });

  const accept = useMutation({
    mutationFn: () => acceptInvite(code),
    onSuccess: async () => {
      await pendingInvite.clear();
      qc.invalidateQueries();
      router.replace('/');
    },
  });

  useEffect(() => {
    if (!session || !profile) pendingInvite.set(code);
  }, [session, profile, code]);

  if (preview.isLoading) return <Loading />;
  const inviter = preview.data;

  return (
    <Screen edges={['bottom']}>
      <Card style={{ alignItems: 'center', marginTop: space.xxl }}>
        {inviter ? (
          <>
            <Avatar name={inviter.display_name} path={null} size={72} />
            <T variant="heading" style={{ textAlign: 'center' }}>
              {inviter.display_name} invited you to be friends on openmedia
            </T>
            <T muted style={{ textAlign: 'center' }}>
              A quiet place for just your friends. No ads, no algorithm, no strangers.
            </T>
            <View style={{ alignSelf: 'stretch', gap: space.sm }}>
              {!session ? (
                <Button title="Sign up or sign in to accept" onPress={() => router.replace('/sign-in')} />
              ) : !profile ? (
                <Button title="Finish your profile first" onPress={() => router.replace('/onboarding')} />
              ) : (
                <Button title={`Become friends with ${inviter.display_name}`} onPress={() => accept.mutate()} loading={accept.isPending} />
              )}
              <ErrorText error={accept.error} />
            </View>
          </>
        ) : (
          <T muted style={{ textAlign: 'center' }}>
            This invite has expired or was already used. Ask your friend for a new link.
          </T>
        )}
      </Card>
    </Screen>
  );
}
