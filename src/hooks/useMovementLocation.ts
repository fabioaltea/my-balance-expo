import { useCallback, useState } from 'react';
import { ILocation, LocationCoordinates, parseLocationValue } from '@/src/utils/locationValue';

interface MovementLocationField {
  sourceId: string;
  initialValue?: string | null;
  location: ILocation;
  hasEditedAddress: boolean;
}

export function useMovementLocation(sourceId: string, initialValue?: string | null) {
  const [field, setField] = useState<MovementLocationField>(() => ({
    sourceId,
    initialValue,
    location: parseLocationValue(initialValue),
    hasEditedAddress: false,
  }));

  if (
    field.sourceId !== sourceId ||
    (!field.hasEditedAddress && field.initialValue !== initialValue)
  ) {
    setField({
      sourceId,
      initialValue,
      location: parseLocationValue(initialValue),
      hasEditedAddress: false,
    });
  }

  const onChangeText = useCallback((address: string) => {
    setField((current) => ({ ...current, location: { address }, hasEditedAddress: true }));
  }, []);

  const onResolve = useCallback(
    (requestedLocation: ILocation, coordinates: LocationCoordinates) => {
      setField((current) => {
        // Match the exact edit so an earlier lookup for the same text can't attach coordinates.
        if (current.location !== requestedLocation) return current;
        return { ...current, location: { ...current.location, ...coordinates } };
      });
    },
    [],
  );

  return {
    location: field.location,
    hasEditedAddress: field.hasEditedAddress,
    onChangeText,
    onResolve,
  };
}
