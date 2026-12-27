import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, Animated, TextInput } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { GoogleMap, MarkerF, useLoadScript } from '@react-google-maps/api';
import { ThemedText } from '@/src/components/core/themed-text';
import { useThemeColor } from '@/src/hooks/use-theme-color';
import { isLocationResolved, LocationCoordinates } from '@/src/utils/locationValue';
import { LocationPickerProps, useLocationSearch } from './location-picker-shared';
import AutofillHighlight from './autofill-highlight';

const LIBRARIES: 'places'[] = ['places'];
const COLLAPSED_HEIGHT = 44;
// The form row already supplies 6 px below the map and 14 px on each side.
const MAP_BOTTOM_INSET = 8;
const EXPANDED_HEIGHT = 250 + MAP_BOTTOM_INSET;

const LocationPicker: React.FC<LocationPickerProps> = ({
  location,
  hasEditedAddress,
  onChangeText,
  onResolve,
  autofillValue,
  label = 'Location',
  placeholder = 'Enter location...',
  googleMapsApiKey,
  onFocus,
  onBlur,
}) => {
  const [isInputHovered, setIsInputHovered] = useState(false);
  const [cardHeight] = useState(() => new Animated.Value(COLLAPSED_HEIGHT));
  const placesServiceRef = useRef<google.maps.places.PlacesService | null>(null);

  const textColor = useThemeColor({ light: '#000', dark: '#fff' }, 'text');
  const placeholderColor = useThemeColor({ light: '#77847D', dark: '#929C97' }, 'tabIconDefault');
  const hoverColor = useThemeColor({ light: '#EEF2EF', dark: '#2A302D' }, 'menuBackground');

  const { isLoaded } = useLoadScript({
    googleMapsApiKey: googleMapsApiKey || '',
    libraries: LIBRARIES,
    language: 'it',
    region: 'IT',
  });

  useEffect(() => {
    if (isLoaded && !placesServiceRef.current) {
      const div = document.createElement('div');
      placesServiceRef.current = new google.maps.places.PlacesService(div);
    }
  }, [isLoaded]);

  const searchPlaces = useCallback(async (query: string) => {
    const service = placesServiceRef.current;
    if (!service) return null;

    return new Promise<LocationCoordinates | null>((resolve) => {
      service.textSearch({ query, region: 'it' }, (results, status) => {
        const first = results?.[0];
        const point = first?.geometry?.location;
        if (status !== google.maps.places.PlacesServiceStatus.OK || !point) {
          resolve(null);
          return;
        }

        resolve({
          latitude: point.lat(),
          longitude: point.lng(),
          placeId: first.place_id,
        });
      });
    });
  }, []);

  useLocationSearch(location, onResolve, searchPlaces, isLoaded, hasEditedAddress ? 600 : 0);

  const markerPos = useMemo(
    () =>
      isLocationResolved(location) ? { lat: location.latitude, lng: location.longitude } : null,
    [location],
  );
  const isExpanded = isLoaded && markerPos !== null;

  useEffect(() => {
    const animation = Animated.timing(cardHeight, {
      toValue: isExpanded ? EXPANDED_HEIGHT : COLLAPSED_HEIGHT,
      duration: 300,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [cardHeight, isExpanded]);

  return (
    <Animated.View style={[styles.cardContent, { height: cardHeight }]}>
      <AutofillHighlight value={autofillValue}>
        <View style={styles.inputRow}>
          <ThemedText type="default" style={styles.label}>
            {label}
          </ThemedText>
          <TextInput
            accessibilityLabel={label}
            style={[
              styles.textInput,
              { color: textColor, backgroundColor: isInputHovered ? hoverColor : 'transparent' },
            ]}
            onPointerEnter={() => setIsInputHovered(true)}
            onPointerLeave={() => setIsInputHovered(false)}
            value={location.address}
            onChangeText={onChangeText}
            onFocus={onFocus}
            onBlur={onBlur}
            placeholder={placeholder}
            placeholderTextColor={placeholderColor}
          />
          <View style={styles.inputIcon} pointerEvents="none" aria-hidden>
            <MaterialIcons name="place" size={12} color={placeholderColor} />
          </View>
        </View>
      </AutofillHighlight>

      {isLoaded && markerPos && (
        <View style={styles.mapContainer}>
          <GoogleMap
            mapContainerStyle={{ width: '100%', height: '100%' }}
            center={markerPos}
            zoom={15}
            options={{ disableDefaultUI: true, zoomControl: true }}
          >
            <MarkerF position={markerPos} />
          </GoogleMap>
        </View>
      )}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  cardContent: {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'flex-start',
  },
  inputRow: {
    minHeight: COLLAPSED_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  label: {
    width: 110,
    flexShrink: 0,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  textInput: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 10,
    paddingRight: 36,
    paddingVertical: 8,
    borderWidth: 0,
    borderRadius: 10,
    textAlign: 'right',
    fontSize: 15,
    lineHeight: 20,
    outlineColor: 'transparent',
  },
  inputIcon: {
    position: 'absolute',
    right: 10,
    top: 0,
    bottom: 0,
    width: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapContainer: {
    flex: 1,
    marginTop: 10,
    marginBottom: MAP_BOTTOM_INSET,
    borderRadius: 8,
    overflow: 'hidden',
  },
});

export default LocationPicker;
