import React, { useEffect } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import Mapbox from '@rnmapbox/maps';
import GooglePlacesSDK from 'react-native-google-places-sdk';
import { useThemeColor } from '@/src/hooks/use-theme-color';
import { isLocationResolved } from '@/src/utils/locationValue';
import { LocationPickerProps, useLocationSearch } from './location-picker-shared';
import AutofillHighlight from './autofill-highlight';
import TextBox from './text-box.native';

Mapbox.setAccessToken(process.env.EXPO_PUBLIC_MAPBOX_PUBLIC_TOKEN || '');

async function searchPlaces(query: string) {
  const [prediction] = await GooglePlacesSDK.fetchPredictions(query, { countries: ['it'] });
  if (!prediction) return null;

  const place = await GooglePlacesSDK.fetchPlaceByID(prediction.placeID, ['coordinate']);
  return {
    latitude: place.coordinate?.latitude,
    longitude: place.coordinate?.longitude,
    placeId: prediction.placeID,
  };
}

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
  useEffect(() => {
    if (googleMapsApiKey) GooglePlacesSDK.initialize(googleMapsApiKey);
  }, [googleMapsApiKey]);

  const isLoading = useLocationSearch(
    location,
    onResolve,
    searchPlaces,
    !!googleMapsApiKey,
    hasEditedAddress ? 1000 : 0,
  );
  const placeholderColor = useThemeColor({ light: '#666', dark: '#999' }, 'tabIconDefault');

  return (
    <View style={styles.cardContent}>
      <AutofillHighlight value={autofillValue}>
        <TextBox
          label={label}
          value={location.address}
          onChange={onChangeText}
          onFocus={onFocus}
          onBlur={onBlur}
          placeholder={placeholder}
        />
      </AutofillHighlight>

      {isLoading && (
        <ActivityIndicator size="small" color={placeholderColor} style={styles.loadingIcon} />
      )}

      {isLocationResolved(location) && (
        <View style={styles.expandedContent}>
          <View style={[styles.mapContainer, { backgroundColor: '#f0f0f0' }]}>
            <Mapbox.MapView
              style={{ flex: 1 }}
              scrollEnabled={false}
              pitchEnabled={false}
              rotateEnabled={false}
              zoomEnabled={false}
              attributionEnabled={false}
              logoEnabled={false}
              compassEnabled={false}
              scaleBarEnabled={false}
            >
              <Mapbox.Camera
                zoomLevel={15}
                centerCoordinate={[location.longitude, location.latitude]}
                animationDuration={300}
              />
              <Mapbox.PointAnnotation
                id="selected-location"
                coordinate={[location.longitude, location.latitude]}
                title={location.address}
              >
                <View style={styles.marker} />
              </Mapbox.PointAnnotation>
            </Mapbox.MapView>
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  cardContent: {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'flex-start',
  },
  loadingIcon: {
    marginLeft: 8,
  },
  expandedContent: {
    flex: 0,
    paddingBottom: 5,
  },
  mapContainer: {
    height: 150,
    borderRadius: 20,
    marginBottom: 0,
    overflow: 'hidden',
  },
  marker: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FF0000',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
});

export default LocationPicker;
