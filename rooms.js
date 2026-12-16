(function () {
  'use strict';
  const { baseRoom, glazing, wallTypes } = typeof module === 'undefined' ? Thermal : require('./thermal');
  const ranges = {
    width: [1, 40],
    depth: [1, 40],
    height: [2, 8],
    glass: [0, 320],
    people: [0, 200],
    equipment: [0, 20000],
    exposed: [1, 4],
    facing: [0, 3],
    start: [0, 23],
    end: [0, 23],
    temp: [18, 30],
    cop: [1, 6],
    existing: [0, 1000000],
  };
  const labels = {
    width: 'Main wall width (m)',
    depth: 'Depth (m)',
    height: 'Ceiling height (m)',
    glass: 'Window area (m²)',
    people: 'People',
    equipment: 'Lights & devices (W)',
    exposed: 'Exterior walls',
    facing: 'Window faces',
    start: 'Cooling from',
    end: 'Cooling until',
    temp: 'Target (°C)',
    cop: 'Rated cooling COP',
    existing: 'Installed BTU/h',
  };
  function validateRoom(r) {
    if (!r || typeof r.name !== 'string' || !r.name.trim() || r.name.length > 45)
      throw new Error('Give the room a name of up to 45 characters.');
    for (const [key, [min, max]] of Object.entries(ranges)) {
      if (!Number.isFinite(r[key]) || r[key] < min || r[key] > max)
        throw new Error(`Check ${labels[key]} (${min}–${max}).`);
    }
    if (
      !['people', 'exposed', 'facing', 'start', 'end'].every((k) => Number.isInteger(r[k])) ||
      !['shade', 'inverter', 'fan', 'top'].every((k) => typeof r[k] === 'boolean') ||
      !Object.hasOwn(glazing, r.glazing) ||
      !Object.hasOwn(wallTypes, r.wall)
    ) {
      const field = ['people', 'exposed', 'facing', 'start', 'end'].find((k) => !Number.isInteger(r[k]));
      throw new Error(
        field
          ? 'Enter a whole number for ' + labels[field]
          : !Object.hasOwn(glazing, r.glazing)
            ? 'Check window glass.'
            : !Object.hasOwn(wallTypes, r.wall)
              ? 'Check wall and roof type.'
              : 'Check the cooling switches.',
      );
    }
    if (r.glass > r.width * r.height + 0.0001)
      throw new Error('Window area exceeds the width × height of the main wall.');
  }
  function withoutRoomScans(projectState, initialRooms) {
    // Never put scans in localStorage. Only explicitly saved scans enter IndexedDB.
    const activeRoom = projectState.rooms?.[projectState.active];
    const rooms = (projectState.rooms || []).filter(
      (entry) =>
        !entry.scanned &&
        !entry.reconstruction &&
        !entry.image &&
        !entry.point &&
        !entry.acPoint &&
        !entry.confirmed,
    );
    return {
      ...projectState,
      rooms: rooms.length ? rooms : structuredClone(initialRooms),
      active: Math.max(0, rooms.indexOf(activeRoom)),
    };
  }
  function importData(data) {
    function clean(r) {
      validateRoom(r);
      const out = Object.fromEntries(Object.keys(baseRoom()).map((k) => [k, r[k]]));
      for (const k of ['age', 'service', 'calibration']) {
        if (
          r[k] != null &&
          Number.isFinite(r[k]) &&
          r[k] >= (k === 'calibration' ? 0.2 : 0) &&
          r[k] <= (k === 'calibration' ? 5 : k === 'age' ? 60 : 240)
        )
          out[k] = r[k];
      }
      if (['clean', 'dusty', 'blocked'].includes(r.filter)) out.filter = r.filter;
      for (const k of ['coolRoof', 'precool']) if (typeof r[k] === 'boolean') out[k] = r[k];
      return out;
    }
    return {
      plan: clean(data.plan),
      base: clean(data.base),
      place: String(data.place),
      tariff: data.tariff,
      carbon: data.carbon,
    };
  }
  function shareData(entry, state) {
    const place = state.place.startsWith('city') ? 'local-site' : state.place;
    return importData({ ...entry, place, tariff: state.tariff, carbon: state.carbon });
  }
  const api = { validateRoom, ranges, withoutRoomScans, importData, shareData };
  if (typeof module === 'undefined') window.Rooms = api;
  else module.exports = api;
})();
