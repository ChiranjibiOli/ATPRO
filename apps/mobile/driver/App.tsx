import React from 'react';
import { AppShell } from '../src/AppShell';
import { Page, Link } from '../src/components/ui';
import { useNav, type Screen } from '../src/navigation';
import { LoginForm } from '../src/screens/AuthScreen';
import { RegisterScreen } from '../src/screens/RegisterScreen';
import { DriverWelcome } from './screens/DriverWelcome';
import { DriverDashboardScreen } from './screens/DriverDashboardScreen';
import { DriverAvailabilityScreen } from './screens/DriverAvailabilityScreen';
import { RegisterVehicleScreen } from './screens/RegisterVehicleScreen';
import { DriverOffersScreen, PlanScreen } from './screens/DriverOffersScreen';
import { TripsScreen } from './screens/TripsScreen';

function DriverLogin({ email }: { email?: string }) {
  const { replace } = useNav();
  return (
    <Page title="Driver sign-in" subtitle="Check invitations and pick up your next load.">
      <LoginForm email={email} />
      <Link label="Create a driver account" onPress={() => replace({ name: 'register' })} />
    </Page>
  );
}
function entry(page: Screen) {
  if (page.name === 'register') return <RegisterScreen role="driver" />;
  if (page.name === 'login') return <DriverLogin email={page.email} />;
  return <DriverWelcome />;
}
function workspace(page: Screen) {
  switch (page.name) {
    case 'vehicle':
      return <RegisterVehicleScreen />;
    case 'shift':
      return <DriverAvailabilityScreen />;
    case 'offers':
      return <DriverOffersScreen />;
    case 'plan':
      return <PlanScreen plan={page.plan} />;
    case 'trips':
      return <TripsScreen />;
    default:
      return <DriverDashboardScreen />;
  }
}
export default function DriverApp() {
  return <AppShell app="driver" welcomeColor="#FFE6BF" entry={entry} workspace={workspace} />;
}
