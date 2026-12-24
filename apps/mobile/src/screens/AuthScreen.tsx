import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { ArrowRight, KeyRound } from 'lucide-react-native';
import { Button, c, Field, Link, Note, Page, s } from '../components/ui';
import { useNav, useTask } from '../navigation';
import { formErrors, words } from '../domain/forms';
import { login, register, type UserRole } from '../auth/client';
import { icons } from './RolesScreen';

function useCredentials() {
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState('');
  const task = useTask();
  return { email, password, setEmail, setPassword, ...task };
}
function Credentials({
  form,
  create = false,
}: {
  form: ReturnType<typeof useCredentials>;
  create?: boolean;
}) {
  return (
    <>
      <Field
        label="Email address"
        autoComplete="email"
        placeholder="name@example.com"
        keyboardType="email-address"
        value={form.email}
        onChangeText={form.setEmail}
        error={form.fields.email}
        maxLength={254}
      />
      <Field
        label="Password"
        autoComplete={create ? 'new-password' : 'current-password'}
        secret
        value={form.password}
        onChangeText={form.setPassword}
        placeholder={create ? 'At least 12 characters' : 'Enter your password'}
        error={form.fields.password}
        maxLength={128}
      />
    </>
  );
}
export function LoginScreen({ role, email }: { role?: UserRole; email?: string }) {
  const nav = useNav(),
    form = useCredentials();
  React.useEffect(() => {
    if (email) form.setEmail(email);
  }, [email]);
  const Icon = role ? icons[role] : KeyRound;
  function submit() {
    const errors = formErrors(form.email, form.password);
    form.setFields(errors);
    form.setError('');
    if (Object.keys(errors).length) return;
    void form.run(async () => {
      const result = await login({ email: form.email.trim(), password: form.password, role });
      await nav.login(result);
    });
  }
  return (
    <Page
      title={role ? words(role) + ' sign-in' : 'Welcome back'}
      subtitle={
        role === 'admin'
          ? 'Use the email assigned by your ATPRO operator.'
          : role === 'driver'
            ? 'Check open loads, offers and your next pickup.'
            : role === 'farmer'
              ? 'Book transport and follow your deliveries.'
              : 'Enter your email and password for any ATPRO account.'
      }
    >
      <View
        style={[
          s.icon,
          {
            backgroundColor: role === 'driver' ? c.sand : role === 'admin' ? '#E3EDF9' : c.mint,
            borderWidth: 0,
            width: 62,
            height: 62,
            borderRadius: 22,
          },
        ]}
      >
        <Icon size={31} color={role === 'driver' ? c.rust : role === 'admin' ? c.blue : c.green} />
      </View>
      {email ? <Note message="Your account is ready. Sign in to continue." /> : null}
      <Credentials form={form} />
      <Note
        error
        message={
          form.error && role && form.error === 'Invalid email or password.'
            ? 'Check the account type, email and password.'
            : form.error
        }
      />
      <Button busy={form.busy} label="Sign in" onPress={submit} icon={ArrowRight} />
      {role !== 'admin' ? (
        <Link disabled={form.busy} label="Create a new account" onPress={() => nav.go({ name: 'signup' })} />
      ) : null}
    </Page>
  );
}
export function RegisterScreen({ role }: { role: 'farmer' | 'driver' }) {
  const nav = useNav(),
    form = useCredentials();
  const [name, setName] = useState(''),
    [confirm, setConfirm] = useState('');
  function submit() {
    const errors = formErrors(form.email, form.password, { name, confirm });
    form.setFields(errors);
    form.setError('');
    if (Object.keys(errors).length) return;
    void form.run(
      () =>
        register({
          role,
          email: form.email.trim(),
          password: form.password,
          confirmPassword: confirm,
          name: name.trim(),
        }),
      (result) => nav.replace({ name: 'login', role, email: result.user.email }),
    );
  }
  return (
    <Page
      title={'New ' + role + ' account'}
      subtitle={
        role === 'driver'
          ? 'You can add a vehicle and set your schedule after signing in.'
          : 'Use the name your driver should ask for at pickup.'
      }
    >
      <Field
        label="Full name"
        placeholder="Your full name"
        autoComplete="name"
        autoCapitalize="words"
        maxLength={100}
        value={name}
        onChangeText={setName}
        error={form.fields.name}
      />
      <Credentials create form={form} />
      <Field
        label="Confirm password"
        secret
        autoComplete="new-password"
        value={confirm}
        onChangeText={setConfirm}
        placeholder="Repeat your password"
        error={form.fields.confirmPassword}
        maxLength={128}
      />
      <Note error message={form.error} />
      <Button label={'Create ' + role + ' account'} busy={form.busy} onPress={submit} icon={ArrowRight} />
      <Link
        disabled={form.busy}
        label="I already have an account"
        onPress={() => nav.replace({ name: 'login', role })}
      />
    </Page>
  );
}
