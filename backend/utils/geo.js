// Geolocation, distance and smart ETA calculation utilities

function isValidCoordinates(latitude, longitude) {
  if (
    !['number', 'string'].includes(typeof latitude) ||
    !['number', 'string'].includes(typeof longitude) ||
    latitude == null ||
    longitude == null
  ) return false;
  const lat = typeof latitude === 'string' && latitude.trim() === '' ? NaN : Number(latitude);
  const lng = typeof longitude === 'string' && longitude.trim() === '' ? NaN : Number(longitude);
  return Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180;
}

/**
 * Calculate Great-Circle distance using Haversine formula (km)
 */
function calculateHaversineDistance(lat1, lon1, lat2, lon2) {
  if (!isValidCoordinates(lat1, lon1) || !isValidCoordinates(lat2, lon2)) return null;
  const coordinates = [lat1, lon1, lat2, lon2].map((value) =>
    Number(value)
  );
  const [latitude1, longitude1, latitude2, longitude2] = coordinates;

  const R = 6371; // Earth's radius in km
  const dLat = ((latitude2 - latitude1) * Math.PI) / 180;
  const dLon = ((longitude2 - longitude1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((latitude1 * Math.PI) / 180) *
      Math.cos((latitude2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(Math.min(1, a)), Math.sqrt(Math.max(0, 1 - a)));
  const d = R * c;
  return Math.round(d * 10) / 10; // 1 decimal place
}

/**
 * Smart travel time estimation with urban traffic factors and vehicle types
 * @param {number} distanceKm Distance in kilometers
 * @param {string} vehicleType 'Bike' | 'Scooter' | 'Car' | 'Van'
 * @returns {number} Estimated minutes
 */
function estimateTravelMinutes(distanceKm, vehicleType = 'Bike') {
  if (!distanceKm || distanceKm <= 0) return 5;

  // Average city speeds (km/h) including traffic signals and urban turns
  const speedMap = {
    Bike: 22,
    Scooter: 24,
    Car: 20,
    Van: 18,
    None: 4.5 // Walking
  };

  const speed = speedMap[vehicleType] || 22;
  const hours = distanceKm / speed;
  const minutes = Math.round(hours * 60);

  // Add 3 minutes traffic variance
  return Math.max(5, minutes + 3);
}

async function calculateOSRMRouting(start, end) {
  if (!isValidCoordinates(start.lat, start.lng) || !isValidCoordinates(end.lat, end.lng)) {
    return null;
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeout = controller ? setTimeout(() => controller.abort(), 8000) : null;
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${start.lng},${start.lat};${end.lng},${end.lat}?overview=false&steps=false`;
    const response = await fetch(url, controller ? { signal: controller.signal } : undefined);
    if (!response.ok) return null;
    const data = await response.json();
    const route = data.routes && data.routes[0];
    if (!route) return null;
    return {
      roadDistanceKm: Math.round((route.distance / 1000) * 10) / 10,
      durationMinutes: Math.max(1, Math.round(route.duration / 60)),
      source: 'OSRM'
    };
  } catch (error) {
    return null;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

/**
 * Smart Pickup and Delivery Feasibility Check
 * Compares (Pickup ETA + Delivery ETA + Handling Buffer) with Remaining Safe Consumption Time
 */
function evaluateDeliveryFeasibility({
  volunteerLat,
  volunteerLng,
  donorLat,
  donorLng,
  receiverLat,
  receiverLng,
  remainingSafeHours,
  vehicleType = 'Bike'
}) {
  // 1. Volunteer to Donor distance & ETA
  let distVolToDonor = null;
  let pickupEtaMin = 10;
  if ([volunteerLat, volunteerLng, donorLat, donorLng].every((value) => value != null)) {
    const distance = calculateHaversineDistance(volunteerLat, volunteerLng, donorLat, donorLng);
    if (distance != null) {
      distVolToDonor = distance;
      pickupEtaMin = estimateTravelMinutes(distVolToDonor, vehicleType);
    }
  }

  // 2. Donor to Receiver distance & ETA
  const routeDistance = calculateHaversineDistance(donorLat, donorLng, receiverLat, receiverLng);
  const distDonorToReceiver = routeDistance;
  const deliveryEtaMin = routeDistance == null
    ? null
    : estimateTravelMinutes(routeDistance, vehicleType);

  // 3. Handling buffer (food inspection, packaging check, temperature check, loading & unloading)
  const handlingBufferMin = 12; // 12 minutes safety buffer

  // 4. Total mission duration
  const totalMissionMin = deliveryEtaMin == null
    ? null
    : pickupEtaMin + deliveryEtaMin + handlingBufferMin;
  const totalMissionHours = totalMissionMin == null
    ? null
    : Math.round((totalMissionMin / 60) * 10) / 10;

  // 5. Compare with safe consumption time
  const remainingSafeMin = Math.round(remainingSafeHours * 60);
  const isSafe = totalMissionMin != null && totalMissionMin <= remainingSafeMin;
  const marginMinutes = totalMissionMin == null ? null : remainingSafeMin - totalMissionMin;

  let status = totalMissionMin == null ? 'LOCATION REQUIRED' : 'SAFE TIME AVAILABLE';
  let warningMessage = totalMissionMin == null
    ? 'Valid donor and receiver coordinates are required to assess delivery safety.'
    : null;

  if (remainingSafeHours <= 0) {
    status = 'EXPIRED / UNSAFE';
    warningMessage = 'Food has passed safe consumption time. Distribution cannot proceed.';
  } else if (totalMissionMin == null) {
    status = 'LOCATION REQUIRED';
  } else if (!isSafe) {
    status = 'INSUFFICIENT TIME / UNSAFE';
    warningMessage = `Estimated mission time (${totalMissionMin} mins) exceeds remaining safe consumption time (${remainingSafeMin} mins). Food may spoil in transit.`;
  } else if (marginMinutes < 30) {
    status = 'TIGHT SAFETY MARGIN';
    warningMessage = `Safe margin is under 30 minutes (${marginMinutes} mins buffer). Fast priority pickup required.`;
  }

  return {
    distDonorToReceiverKm: distDonorToReceiver,
    distVolunteerToDonorKm: distVolToDonor,
    pickupEtaMinutes: pickupEtaMin,
    deliveryEtaMinutes: deliveryEtaMin,
    handlingBufferMinutes: handlingBufferMin,
    totalMissionMinutes: totalMissionMin,
    totalMissionHours,
    remainingSafeMinutes: remainingSafeMin,
    remainingSafeHours,
    marginMinutes,
    isSafe,
    status,
    warningMessage
  };
}

module.exports = {
  isValidCoordinates,
  calculateHaversineDistance,
  estimateTravelMinutes,
  calculateOSRMRouting,
  evaluateDeliveryFeasibility
};
