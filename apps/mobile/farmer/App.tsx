import { DocumentPhotos } from '../src/components/DocumentPhotos';
import { PickupChat, Messages } from '../src/components/Messages';
import React from 'react';
import { AlertListener, EventsScreen } from '../src/components/Alerts';
import { AppShell } from '../src/AppShell';
import { Page, Link } from '../src/components/ui';
import { useNav, type Screen } from '../src/navigation';
import { LoginForm } from '../src/screens/AuthScreen';
import { RegisterScreen } from '../src/screens/RegisterScreen';
import { HomeScreen } from './screens/HomeScreen';
import { FarmerDashboardScreen } from './screens/FarmerDashboardScreen';
import { CreateRequestScreen } from './screens/CreateRequestScreen';
import { RequestDetailScreen } from './screens/RequestDetailScreen';

function FarmerLogin({ email }: { email?: string }) {
  const { replace } = useNav();
  return (
    <Page title="Farmer sign-in" subtitle="Book transport and follow your deliveries.">
      <LoginForm email={email} />
      <Link label="Create a farmer account" onPress={() => replace({ name: 'register' })} />
    </Page>
  );
}
function entry(page: Screen) {
  if (page.name === 'register') return <RegisterScreen role="farmer" />;
  if (page.name === 'login') return <FarmerLogin email={page.email} />;
  return <HomeScreen />;
}
function workspace(page: Screen) {
  if (page.name === 'chat') return <PickupChat id={page.id} vehicleId={page.vehicleId} />;
  if (page.name === 'messages') return <Messages />;
  if (page.name === 'events') return <EventsScreen />;
  if (page.name === 'form') return <CreateRequestScreen existing={page.existing} />;
  if (page.name === 'detail') return <RequestDetailScreen id={page.id} />;
  return <FarmerDashboardScreen />;
}
export default function FarmerApp() {
  return (
    <AppShell
      documents={DocumentPhotos}
      listener={<AlertListener />}
      app="farmer"
      welcomeColor="#DDEEE2"
      entry={entry}
      workspace={workspace}
    />
  );
}
