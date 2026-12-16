import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useAppDispatch, useAppSelector } from '@/store';
import {
  openMapDirections,
  openMapNavigation,
  getMapNavigationUrl,
  type MapTravelMode,
} from '@/utils/mapUrlUtils';
import { openMapsSheet } from '@apps/waypoint/store/slices/tripPrefsSlice';

interface MapPlace {
  locationName: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
}

interface MapPoint {
  latitude: number;
  longitude: number;
}

/** Every Navigate button and directions link: the person's chosen maps app, asked once when none is chosen yet; with the planning screens off, the link as it always was. */
export function useOpenInMaps() {
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const dispatch = useAppDispatch();
  const mapsApp = useAppSelector(
    (state) => state.waypoint.tripPrefs.personPrefs?.mapsApp ?? null,
  );
  const isLoaded = useAppSelector(
    (state) => state.waypoint.tripPrefs.isPersonPrefsLoaded,
  );

  const navigate = (location: MapPlace) => {
    if (!isEasierPlanning || !isLoaded) {
      openMapNavigation(location);
      return;
    }
    if (mapsApp) {
      openMapNavigation(location, mapsApp);
      return;
    }
    if (getMapNavigationUrl(location) !== null) {
      dispatch(openMapsSheet({ kind: 'NAVIGATE', location }));
    }
  };

  const directions = (from: MapPoint, to: MapPoint, mode: MapTravelMode) => {
    if (!isEasierPlanning || !isLoaded) {
      openMapDirections(from, to, mode);
      return;
    }
    if (mapsApp) {
      openMapDirections(from, to, mode, mapsApp);
      return;
    }
    dispatch(openMapsSheet({ kind: 'DIRECTIONS', from, to, mode }));
  };

  return { navigate, directions };
}
