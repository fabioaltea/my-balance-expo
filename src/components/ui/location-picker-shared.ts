import { useEffect, useState } from 'react';
import { ILocation, isLocationResolved, LocationCoordinates } from '@/src/utils/locationValue';

export interface LocationPickerProps {
  location: ILocation;
  hasEditedAddress: boolean;
  onChangeText: (address: string) => void;
  onResolve: (requestedLocation: ILocation, coordinates: LocationCoordinates) => void;
  autofillValue?: string;
  label?: string;
  placeholder?: string;
  googleMapsApiKey?: string;
  onFocus?: () => void;
  onBlur?: () => void;
}

export function useLocationSearch(
  location: ILocation,
  onResolve: LocationPickerProps['onResolve'],
  search: (query: string) => Promise<Partial<LocationCoordinates> | null>,
  enabled: boolean,
  delay: number,
) {
  const [pendingLocation, setPendingLocation] = useState<ILocation | null>(null);

  useEffect(() => {
    const query = location.address.trim();
    if (!enabled || query.length < 3 || isLocationResolved(location)) return;

    let active = true;
    const resolve = async () => {
      setPendingLocation(location);
      try {
        const coordinates = await search(query);
        if (active && isLocationResolved(coordinates)) onResolve(location, coordinates);
      } catch (error) {
        if (active) console.error('Error searching places:', error);
      } finally {
        if (active) setPendingLocation(null);
      }
    };

    const timer = setTimeout(resolve, delay);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [delay, enabled, location, onResolve, search]);

  return enabled && pendingLocation === location;
}
