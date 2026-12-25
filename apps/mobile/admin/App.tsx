import React from 'react';
import {
  SettingsScreen,
  UsersScreen,
  MemberScreen,
  ActivityScreen,
  RecordScreen,
  ResetDemoScreen,
} from './screens/Management';
import { AdminRides, AdminReviews } from './screens/Operations';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { LockKeyhole } from 'lucide-react-native';
import { AppShell } from '../src/AppShell';
import { Brand, c, Note, s } from '../src/components/ui';
import { useNav } from '../src/navigation';
import { LoginForm } from '../src/screens/AuthScreen';
import { AdminDashboardScreen } from './screens/AdminDashboardScreen';

function AdminLogin() {
  const { notice } = useNav();
  return (
    <KeyboardAvoidingView style={s.grow} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        style={{ backgroundColor: '#122E49' }}
        contentContainerStyle={{ flexGrow: 1 }}
      >
        <View style={{ padding: 26, gap: 28 }}>
          <Brand dark />
          <View style={{ gap: 10, paddingVertical: 12 }}>
            <Text style={[s.title, { color: c.white, fontSize: 36, lineHeight: 43 }]}>
              Transport operations
            </Text>
            <Text style={[s.body, { color: '#D2E4F4' }]}>
              Monitor farmer requests, vehicle counts and trip progress across the network.
            </Text>
          </View>
        </View>
        <View
          style={{
            borderTopLeftRadius: 32,
            borderTopRightRadius: 32,
            padding: 26,
            backgroundColor: c.paper,
            gap: 20,
            flexGrow: 1,
          }}
        >
          <View style={s.row}>
            <LockKeyhole size={21} color={c.blue} />
            <Text style={[s.h, { color: c.blue }]}>Admin sign-in</Text>
          </View>
          <Note message={notice} />
          <LoginForm />
          <Text style={s.body}>Use the credentials your ATPRO operator issued to you.</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
export default function AdminApp() {
  return (
    <AppShell
      app="admin"
      welcomeColor="#122E49"
      entry={() => <AdminLogin />}
      workspace={(page) =>
        page.name === 'settings' ? (
          <SettingsScreen />
        ) : page.name === 'users' ? (
          <UsersScreen role={page.role} />
        ) : page.name === 'member' ? (
          <MemberScreen id={page.id} />
        ) : page.name === 'activity' ? (
          <ActivityScreen id={page.id} kind={page.kind} />
        ) : page.name === 'record' ? (
          <RecordScreen id={page.id} kind={page.kind} recordId={page.recordId} />
        ) : page.name === 'resetDemo' ? (
          <ResetDemoScreen />
        ) : page.name === 'rides' ? (
          <AdminRides />
        ) : page.name === 'monitor' ? (
          <AdminRides id={page.id} />
        ) : page.name === 'reviews' ? (
          <AdminReviews />
        ) : (
          <AdminDashboardScreen />
        )
      }
    />
  );
}
