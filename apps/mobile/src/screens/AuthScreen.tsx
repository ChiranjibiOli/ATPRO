import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react-native';
import { Button, Field, Note } from '../components/ui';
import { useNav, useTask } from '../navigation';
import { formErrors } from '../domain/forms';
import { login } from '../auth/client';

export function useCredentials() {
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState('');
  const task = useTask();
  return { email, password, setEmail, setPassword, ...task };
}
export function Credentials({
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
export function LoginForm({ email }: { email?: string }) {
  const nav = useNav(),
    form = useCredentials();
  React.useEffect(() => {
    if (email) form.setEmail(email);
  }, [email]);
  function submit() {
    const errors = formErrors(form.email, form.password);
    form.setFields(errors);
    form.setError('');
    if (Object.keys(errors).length) return;
    void form.run(async () => {
      const result = await login({ email: form.email.trim(), password: form.password, role: nav.app });
      await nav.login(result);
    });
  }
  return (
    <>
      {email ? <Note message="Your account is ready. Sign in to continue." /> : null}
      <Credentials form={form} />
      <Note
        error
        message={
          form.error === 'Invalid email or password.'
            ? 'Check your ' + nav.app + ' email and password.'
            : form.error
        }
      />
      <Button busy={form.busy} label="Sign in" onPress={submit} icon={ArrowRight} />
    </>
  );
}
