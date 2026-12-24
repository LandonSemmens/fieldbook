/** Directions to one stop in the map app he picked (Settings, Driving). A plain link, so the phone hands it to the app itself. */
import { goTo, MAP_APP_NAMES } from '@fieldbook/core/directions';
import type { LatLng } from '@fieldbook/core/route';
import { Button } from '../components/Button';
import { Icon } from '../components/icons';
import { useSettings } from '../settings';

export function GoButton({ address, at, label = 'Directions', main = false, onGo }: { address: string | null; at: LatLng | null; label?: string; main?: boolean; onGo?: () => void }) {
  const { mapApp } = useSettings().settings.driving;
  const href = goTo(mapApp, { address, at });
  if (!href) return <Button disabled>No address yet</Button>;
  return (
    <a className={main ? 'fb-btn fb-btn--action fb-f-go' : 'fb-btn fb-f-go'} href={href} target="_blank" rel="noreferrer" onClick={onGo} aria-label={`${label}, opens ${MAP_APP_NAMES[mapApp]}`}>
      <Icon name="route" />
      {label}
    </a>
  );
}
