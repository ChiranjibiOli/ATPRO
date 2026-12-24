import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChevronRight, Sprout, Truck, ShieldCheck } from 'lucide-react-native';
import { c, Link, Page, s } from '../components/ui';
import { useNav } from '../navigation';
import { getRole, type RoleId } from '../domain/roles';
export const icons = { farmer: Sprout, driver: Truck, admin: ShieldCheck };
export function RolesScreen({ signup }: { signup: boolean }) {
  const { go, preference, remember } = useNav();
  const roles: RoleId[] = signup ? ['farmer', 'driver'] : ['farmer', 'driver', 'admin'];
  return (
    <Page
      title={signup ? 'Create account' : 'Sign in to ATPRO'}
      subtitle={signup ? 'Choose how you’ll use ATPRO.' : 'Choose your account type or use your email below.'}
    >
      {roles.map((role) => {
        const Icon = icons[role],
          saved = role === preference;
        return (
          <Pressable
            key={role}
            accessibilityRole="button"
            accessibilityLabel={(signup ? 'Register as ' : 'Sign in as ') + role}
            onPress={() => {
              remember(role);
              go(signup && role !== 'admin' ? { name: 'register', role } : { name: 'login', role });
            }}
            style={[s.card, s.row, saved && { borderColor: c.green }]}
          >
            <View
              style={[
                s.icon,
                {
                  backgroundColor: role === 'farmer' ? c.mint : role === 'driver' ? c.sand : '#E3EDF9',
                  borderWidth: 0,
                },
              ]}
            >
              <Icon size={23} color={role === 'farmer' ? c.green : role === 'driver' ? c.rust : c.blue} />
            </View>
            <View style={s.grow}>
              <Text style={s.h}>{getRole(role).label}</Text>
              <Text style={s.body}>{getRole(role).headline}</Text>
            </View>
            <ChevronRight color={c.green} size={21} />
          </Pressable>
        );
      })}
      {signup ? (
        <Text style={s.body}>An ATPRO operator creates admin accounts.</Text>
      ) : (
        <Link label="Sign in with email only" onPress={() => go({ name: 'login' })} />
      )}
      {preference ? <Link label="Forget my saved role" onPress={() => remember(null)} /> : null}
    </Page>
  );
}
