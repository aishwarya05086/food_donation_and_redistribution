const express = require('express');
const { isValidCoordinates } = require('../utils/geo');

const router = express.Router();
const applicationUserAgent = 'ZeroHungerHub/1.0 (https://github.com/aishwarya05086/food_donation_and_redistribution)';
let geocoderQueue = Promise.resolve();
let lastRequestAt = 0;

function requestNominatim(url) {
  const request = geocoderQueue.then(async () => {
    const wait = 1000 - (Date.now() - lastRequestAt);
    if (wait > 0) {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    lastRequestAt = Date.now();

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': applicationUserAgent,
          'Accept-Language': 'en'
        },
        signal: controller.signal
      });
      if (!response.ok) {
        throw new Error(`OpenStreetMap lookup returned HTTP ${response.status}.`);
      }
      return await response.json();
    } finally {
      clearTimeout(timeout);
    }
  });

  geocoderQueue = request.catch(() => {});
  return request;
}

router.get('/geocode', async (req, res) => {
  const address = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (address.length < 3 || address.length > 250) {
    return res.status(400).json({ error: 'Enter an address between 3 and 250 characters.' });
  }

  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', '5');
  url.searchParams.set('q', address);

  try {
    const results = await requestNominatim(url);
    const matches = Array.isArray(results)
      ? results
        .filter((result) =>
          isValidCoordinates(result.lat, result.lon) &&
          typeof result.display_name === 'string' &&
          result.display_name.trim()
        )
        .map((result) => ({
          id: String(result.place_id || `${result.lat},${result.lon}`),
          lat: Number(result.lat),
          lng: Number(result.lon),
          address: result.display_name
        }))
      : [];
    return res.json({ results: matches });
  } catch (error) {
    console.error('Address geocoding failed:', error);
    return res.status(502).json({
      error: 'Address lookup is temporarily unavailable. Try again or select a point on the map.'
    });
  }
});

router.get('/reverse', async (req, res) => {
  const rawLat = req.query.lat;
  const rawLng = req.query.lng;
  if (
    typeof rawLat !== 'string' ||
    typeof rawLng !== 'string' ||
    rawLat.trim() === '' ||
    rawLng.trim() === ''
  ) {
    return res.status(400).json({ error: 'Valid latitude and longitude are required.' });
  }

  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (!isValidCoordinates(lat, lng)) {
    return res.status(400).json({ error: 'Valid latitude and longitude are required.' });
  }

  const url = new URL('https://nominatim.openstreetmap.org/reverse');
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('lat', String(lat));
  url.searchParams.set('lon', String(lng));

  try {
    const result = await requestNominatim(url);
    if (!result || typeof result.display_name !== 'string' || !result.display_name.trim()) {
      return res.status(404).json({ error: 'No approximate address was found for this location.' });
    }
    return res.json({ address: result.display_name });
  } catch (error) {
    console.error('Reverse geocoding failed:', error);
    return res.status(502).json({
      error: 'Address lookup for this location failed. Try another point or enter an address manually.'
    });
  }
});

module.exports = router;
