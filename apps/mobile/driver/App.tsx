import { DocumentPhotos } from '../src/components/DocumentPhotos';
import { PickupChat, Messages } from '../src/components/Messages';
import React from 'react';
import { AlertListener, EventsScreen } from './alerts';
import { AppShell } from '../src/AppShell';
import { Page, Link } from '../src/components/ui';
import { useNav, type Screen } from '../src/navigation';
import { LoginForm } from '../src/screens/AuthScreen';
import { RegisterScreen } from '../src/screens/RegisterScreen';
import { DriverWelcome } from './screens/DriverWelcome';
import { DriverDashboardScreen, PickupScreen, PoolScreen } from './screens/DriverDashboardScreen';
import { DriverAvailabilityScreen } from './screens/DriverAvailabilityScreen';
import { RegisterVehicleScreen } from './screens/RegisterVehicleScreen';
import { DriverOffersScreen, PlanScreen } from './screens/DriverOffersScreen';
import { ChoosePickups } from './screens/ChoosePickups';
import { TripsScreen, RideScreen } from './screens/TripsScreen';

function DriverLogin({ email }: { email?: string }) {
  const { replace } = useNav();
  return (
    <Page title="Driver sign-in">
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
  if (page.name === 'chat') return <PickupChat id={page.id} vehicleId={page.vehicleId} />;
  if (page.name === 'messages') return <Messages />;
  switch (page.name) {
    case 'events':
      return <EventsScreen />;
    case 'choose':
      return <ChoosePickups tripId={page.tripId} />;
    case 'pool':
      return <PoolScreen id={page.id} />;
    case 'ride':
      return <RideScreen id={page.id} />;
    case 'pickup':
      return <PickupScreen id={page.id} />;
    case 'invitation':
      return <DriverOffersScreen id={page.id} />;
    case 'addVehicle':
      return <RegisterVehicleScreen fromProfile />;
    case 'vehicle':
      return <RegisterVehicleScreen />;
    case 'shift':
      return <DriverAvailabilityScreen vehicleId={page.vehicleId} date={page.date} />;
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
  return (
    <AppShell
      documents={DocumentPhotos}
      listener={<AlertListener />}
      app="driver"
      welcomeColor="#FFE6BF"
      entry={entry}
      workspace={workspace}
    />
  );
}
