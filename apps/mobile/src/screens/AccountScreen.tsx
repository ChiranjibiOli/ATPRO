import React from 'react';
import { View } from 'react-native';
import { LogOut } from 'lucide-react-native';
import { Button, Note, Page, Pair, s } from '../components/ui';
import { useNav, useTask } from '../navigation';
import { words } from '../domain/forms';
export function AccountScreen() {
  const { user, signOut } = useNav(),
    task = useTask();
  if (!user) return null;
  return (
    <Page title="My account">
      <View style={s.card}>
        <Pair label="Name" value={user.name} />
        <Pair label="Email" value={user.email} />
        <Pair label="Role" value={words(user.role)} />
      </View>
      <Note error message={task.error} />
      <Button
        label="Sign out"
        busy={task.busy}
        variant="secondary"
        icon={LogOut}
        onPress={() => task.run(signOut)}
      />
    </Page>
  );
}
