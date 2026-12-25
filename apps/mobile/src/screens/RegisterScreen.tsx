import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react-native';
import { Button, Field, Link, Note, Page } from '../components/ui';
import { useNav } from '../navigation';
import { formErrors } from '../domain/forms';
import { login } from '../auth/client';
import { register } from '../auth/register';
import { Credentials, useCredentials } from './AuthScreen';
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
    void form.run(async () => {
      const result = await register({
        role,
        email: form.email.trim(),
        password: form.password,
        confirmPassword: confirm,
        name: name.trim(),
      });
      try {
        await nav.login(await login({ email: result.user.email, password: form.password, role }), true);
      } catch {
        nav.replace({ name: 'login', email: result.user.email });
      }
    });
  }
  return (
    <Page title={'New ' + role + ' account'}>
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
        onPress={() => nav.replace({ name: 'login' })}
      />
    </Page>
  );
}
