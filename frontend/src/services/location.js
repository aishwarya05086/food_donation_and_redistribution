export function isValidCoordinates(latitude, longitude) {
  if (
    !['number', 'string'].includes(typeof latitude) ||
    !['number', 'string'].includes(typeof longitude) ||
    latitude == null ||
    longitude == null ||
    (typeof latitude === 'string' && latitude.trim() === '') ||
    (typeof longitude === 'string' && longitude.trim() === '')
  ) return false;
  const lat = Number(latitude);
  const lng = Number(longitude);
  return Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180;
}

export function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('This browser does not support GPS geolocation.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      resolve,
      (error) => {
        const messages = {
          1: 'Location permission was denied. Allow location access in your browser settings and try again.',
          2: 'Your current location is unavailable. Check your device GPS or enter an address manually.',
          3: 'Location detection timed out. Try again or enter an address manually.'
        };
        const locationError = new Error(messages[error.code] || 'Unable to determine your current location.');
        locationError.code = error.code;
        reject(locationError);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 }
    );
  });
}

async function fetchLocationService(url, fallbackMessage) {
  let response;
  try {
    response = await fetch(url);
  } catch (error) {
    console.error('Location service request failed:', error);
    throw new Error('Could not reach the location service. Make sure the backend is running and try again.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || fallbackMessage);
  }
  return data;
}

export async function geocodeAddress(address) {
  const query = address.trim();
  if (query.length < 3) {
    throw new Error('Enter an address, venue, street, or area with at least 3 characters.');
  }

  const params = new URLSearchParams({ q: query });
  const result = await fetchLocationService(
    `/api/location/geocode?${params}`,
    'Address lookup is temporarily unavailable. Try again or select a point on the map.'
  );
  if (!result || !Array.isArray(result.results)) {
    throw new Error('The address lookup returned an invalid response. Try again.');
  }

  const matches = result.results.filter((match) =>
    match &&
    isValidCoordinates(match.lat, match.lng) &&
    typeof match.address === 'string' &&
    match.address.trim()
  );
  if (matches.length === 0) {
    throw new Error('No matching location was found. Try a more specific address or venue name.');
  }

  return matches.map((match, index) => ({
    id: String(match.id || `${match.lat},${match.lng},${index}`),
    lat: Number(match.lat),
    lng: Number(match.lng),
    address: match.address
  }));
}

export async function reverseGeocode(latitude, longitude) {
  if (!isValidCoordinates(latitude, longitude)) {
    throw new Error('The selected map coordinates are invalid.');
  }

  const params = new URLSearchParams({
    lat: String(latitude),
    lng: String(longitude)
  });
  const result = await fetchLocationService(
    `/api/location/reverse?${params}`,
    'Address lookup for this location failed. Try another point or enter an address manually.'
  );
  if (!result.address) {
    throw new Error('No approximate address was found for this location.');
  }

  return result.address;
}
