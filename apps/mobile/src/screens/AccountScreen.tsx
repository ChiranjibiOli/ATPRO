import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { LogOut } from 'lucide-react-native';
import { Button, Note, Page, Pair, s, Field, Link, c } from '../components/ui';
import { useNav, useTask, useFeed } from '../navigation';
import { apiRequest } from '../auth/client';
import { words } from '../domain/forms';
type Identity = {
  strict: boolean;
  smsEnabled: boolean;
  sent: boolean;
  phone?: string;
  review?: string;
  district?: string;
  verified: boolean;
  newVehicle: boolean;
};
function IdentityCheck() {
  const { token, app } = useNav(),
    task = useTask();
  const feed = useFeed(() => apiRequest<Identity>('/api/auth/identity', 'GET', undefined, token));
  const [phone, setPhone] = useState(''),
    [code, setCode] = useState(''),
    [district, setDistrict] = useState('');
  const info = feed.data;
  function post(action: string, body: object) {
    task.run(
      () => apiRequest('/api/auth/identity/' + action, 'POST', body, token),
      () => {
        setCode('');
        void feed.refresh();
      },
    );
  }
  return (
    <View style={s.card}>
      <Text style={s.h}>Verification</Text>
      <Note error message={task.error || feed.error} />
      {info ? (
        <>
          <Text style={[s.label, { color: info.verified ? c.green : c.rust }]}>
            {info.verified ? 'Verified' : 'Unverified'}
            {info.strict ? '' : ' · Test mode'}
          </Text>
          {info.phone ? (
            <Pair label="Phone verified" value={info.phone} />
          ) : info.smsEnabled ? (
            <View style={s.group}>
              <Field
                label="Nepal mobile number"
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
                placeholder="+977"
              />
              <Button
                busy={task.busy}
                variant="secondary"
                label={info.sent ? 'Resend code' : 'Send SMS code'}
                onPress={() => post('send', { phone })}
              />
              {info.sent ? (
                <>
                  <Field
                    label="SMS code"
                    keyboardType="number-pad"
                    value={code}
                    onChangeText={setCode}
                    autoComplete="sms-otp"
                  />
                  <Button label="Verify phone" busy={task.busy} onPress={() => post('confirm', { code })} />
                </>
              ) : null}
            </View>
          ) : (
            <Text style={s.body}>SMS verification is unavailable on this server.</Text>
          )}
          <Pair label="Document check" value={info.review ? words(info.review) : 'Not submitted'} />
          {info.newVehicle && info.review === 'approved' ? (
            <Note message="New vehicles need a document check." />
          ) : null}
          {info.review !== 'approved' || info.newVehicle ? (
            <Text style={s.body}>
              {app === 'driver'
                ? 'Show the admin your original ID, licence and vehicle registration.'
                : 'Show the admin your original ID and farm records.'}
            </Text>
          ) : null}
          {info.review !== 'pending' &&
          (info.review !== 'approved' || info.newVehicle) &&
          (!info.strict || info.phone) ? (
            <>
              <Field
                label="District"
                value={district}
                placeholder={info.district ?? 'Your district'}
                onChangeText={setDistrict}
              />
              <Button
                label="Request in-person review"
                busy={task.busy}
                onPress={() => post('submit', { district: district || info.district })}
              />
            </>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
function Password() {
  const { token } = useNav(),
    task = useTask();
  const [open, setOpen] = useState(false),
    [current, setCurrent] = useState(''),
    [next, setNext] = useState(''),
    [message, setMessage] = useState('');
  if (!open)
    return (
      <>
        <Note message={message} />
        <Link
          label="Change password"
          onPress={() => {
            setOpen(true);
            setMessage('');
          }}
        />
      </>
    );
  return (
    <View style={s.card}>
      <Field
        secret
        label="Current password"
        autoCapitalize="none"
        value={current}
        onChangeText={setCurrent}
      />
      <Field
        secret
        label="New password"
        hint="12–128 characters"
        autoCapitalize="none"
        value={next}
        onChangeText={setNext}
      />
      <Note error message={task.error} />
      <Button
        label="Update password"
        busy={task.busy}
        onPress={() =>
          task.run(
            () => apiRequest('/api/auth/password', 'POST', { current, next }, token),
            () => {
              setCurrent('');
              setNext('');
              setMessage('Password changed. Other sessions signed out.');
              setOpen(false);
            },
          )
        }
      />
    </View>
  );
}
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
      {user.role !== 'admin' ? <IdentityCheck /> : null}
      <Password />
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
