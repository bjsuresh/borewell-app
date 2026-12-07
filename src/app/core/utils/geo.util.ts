export interface LatLng {
  lat: number;
  lng: number;
}

/** Straight-line distance in km (haversine). */
export function distanceKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const hasPin = (p: Partial<LatLng> | null | undefined): p is LatLng =>
  typeof p?.lat === 'number' && typeof p?.lng === 'number' && !Number.isNaN(p.lat) && !Number.isNaN(p.lng);

/** Opens Google Maps (app or web) at the point; works for navigation on the phone. */
export const mapsUrl = (p: LatLng): string => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;

export const formatLatLng = (p: LatLng): string => `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;

/** The device's position from the browser / WebView. Rejects with a readable message. */
export function currentPosition(timeoutMs = 15000): Promise<LatLng & { accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('This device cannot share its location'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) =>
        reject(
          new Error(
            e.code === e.PERMISSION_DENIED
              ? 'Location permission was refused'
              : e.code === e.TIMEOUT
                ? 'Could not get a GPS fix in time — try again outdoors'
                : 'Location is not available right now',
          ),
        ),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 },
    );
  });
}
