import React, { useEffect, useState } from 'react';
import { Navigation, Search } from 'lucide-react';
import LeafletMap from './LeafletMap';
import {
  geocodeAddress,
  getCurrentPosition,
  isValidCoordinates,
  reverseGeocode
} from '../services/location';

export default function LocationPicker({ value, onChange, label = 'Location', required = true, markerType = 'user' }) {
  const [address, setAddress] = useState(value?.address || '');
  const [coordinates, setCoordinates] = useState(
    isValidCoordinates(value?.lat, value?.lng)
      ? { lat: Number(value.lat), lng: Number(value.lng) }
      : null
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [permission, setPermission] = useState('unknown');
  const [searchResults, setSearchResults] = useState([]);

  useEffect(() => {
    setAddress(value?.address || '');
    setCoordinates(
      isValidCoordinates(value?.lat, value?.lng)
        ? { lat: Number(value.lat), lng: Number(value.lng) }
        : null
    );
  }, [value?.address, value?.lat, value?.lng]);

  const saveLocation = (location) => {
    if (!isValidCoordinates(location.lat, location.lng) || !location.address?.trim()) {
      throw new Error('Select a valid address and map location before saving.');
    }
    const savedLocation = {
      lat: Number(location.lat),
      lng: Number(location.lng),
      address: location.address.trim(),
      isManual: Boolean(location.isManual)
    };
    setAddress(savedLocation.address);
    setCoordinates({ lat: savedLocation.lat, lng: savedLocation.lng });
    onChange(savedLocation);
  };

  const handleUseCurrentLocation = async () => {
    setBusy(true);
    setError('');
    setSearchResults([]);
    try {
      const position = await getCurrentPosition();
      setPermission('granted');
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;
      const resolvedAddress = await reverseGeocode(lat, lng);
      saveLocation({ lat, lng, address: resolvedAddress, isManual: false });
    } catch (locationError) {
      if (locationError.code === 1) setPermission('denied');
      setError(locationError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleAddressLookup = async () => {
    const enteredAddress = address.trim();
    if (enteredAddress.length < 3) {
      setError('Enter an address with at least 3 characters.');
      return;
    }

    setBusy(true);
    setError('');
    setSearchResults([]);
    setCoordinates(null);
    onChange({
      address: enteredAddress,
      lat: null,
      lng: null,
      isManual: true
    });
    try {
      const results = await geocodeAddress(enteredAddress);
      if (results.length === 1) {
        saveLocation({ ...results[0], address: enteredAddress, isManual: true });
      } else {
        setSearchResults(results);
      }
    } catch (lookupError) {
      setError(lookupError.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSearchResultSelection = (result) => {
    try {
      saveLocation({ ...result, address: address.trim(), isManual: true });
      setSearchResults([]);
      setError('');
    } catch (selectionError) {
      setError(selectionError.message);
    }
  };

  const handleMapSelection = (lat, lng) => {
    setError('');
    if (!coordinates) {
      setError('Search for an address or detect your location before adjusting the map marker.');
      return;
    }

    const selectedLocation = {
      lat: Number(lat),
      lng: Number(lng),
      address: address.trim(),
      isManual: true
    };
    if (!isValidCoordinates(selectedLocation.lat, selectedLocation.lng)) {
      setError('The selected map coordinates are invalid.');
      return;
    }
    setCoordinates({ lat: selectedLocation.lat, lng: selectedLocation.lng });
    onChange(selectedLocation);
  };

  return (
    <div className="space-y-2">
      <label className="font-bold text-slate-700 block">{label}{required ? ' *' : ''}</label>
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          required={required}
          disabled={busy}
          value={address}
          onChange={(event) => {
            const nextAddress = event.target.value;
            setAddress(nextAddress);
            setCoordinates(null);
            setSearchResults([]);
            setError('');
            onChange({
              address: nextAddress,
              lat: null,
              lng: null,
              isManual: true
            });
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.preventDefault();
          }}
          placeholder="Enter your address, hotel name, restaurant name or area"
          className="min-w-0 flex-1 px-3 py-2 rounded-xl border border-slate-200"
        />
        <button
          type="button"
          onClick={handleAddressLookup}
          disabled={busy || address.trim().length < 3}
          className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 font-semibold disabled:opacity-50"
        >
          <span className="inline-flex items-center gap-1"><Search className="w-3.5 h-3.5" /> SEARCH</span>
        </button>
        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={busy}
          className="px-3 py-2 rounded-xl bg-brand-600 text-white font-semibold disabled:opacity-50"
        >
          <span className="inline-flex items-center gap-1"><Navigation className="w-3.5 h-3.5" /> Use My Current Location</span>
        </button>
      </div>
      {permission === 'denied' && (
        <p className="text-[11px] text-amber-700" role="status">
          GPS permission is denied. Enter an address or select a point on the map instead.
        </p>
      )}
      {error && <p className="text-[11px] text-rose-700" role="alert">{error}</p>}
      {searchResults.length > 1 && (
        <div className="space-y-1" role="group" aria-label="Matching locations">
          <p className="text-xs font-semibold text-slate-700">Select the matching location:</p>
          {searchResults.map((result) => (
            <button
              key={result.id}
              type="button"
              onClick={() => handleSearchResultSelection(result)}
              className="block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs text-slate-700 hover:border-brand-400 hover:bg-brand-50"
            >
              {result.address}
            </button>
          ))}
        </div>
      )}
      {coordinates && (
        <p className="text-[11px] text-slate-500 font-mono">
          {coordinates.lat.toFixed(6)}, {coordinates.lng.toFixed(6)}
        </p>
      )}
      <div className="h-52 rounded-xl overflow-hidden border border-slate-200">
        <LeafletMap
          center={coordinates ? [coordinates.lat, coordinates.lng] : null}
          zoom={coordinates ? 15 : 2}
          markers={coordinates ? [{
            key: 'selected-location',
            lat: coordinates.lat,
            lng: coordinates.lng,
            type: markerType,
            title: address,
            popup: address
          }] : []}
          onLocationSelect={handleMapSelection}
          style={{ height: '208px' }}
        />
      </div>
      <p className="text-[10px] text-slate-500">
        {busy ? 'Resolving location...' : 'Type an address and select SEARCH. Use the map only to adjust the marker.'}
      </p>
    </div>
  );
}
