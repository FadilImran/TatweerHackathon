'use strict';
window.SitePicker = function ({
  $,
  cities,
  city,
  placeKey,
  tab,
  state,
  dialog,
  modal,
  action,
  icon,
  esc,
  numeric,
  select,
  save,
  render,
  notify,
}) {
  const stationKeys = Object.keys(cities).filter((k) => !k.startsWith('city'));
  const coords = (c) => [c.requestedLat ?? c.lat, c.requestedLon ?? c.lon];
  const pair = ([a, b]) => `${a.toFixed(5)}, ${b.toFixed(5)}`;
  const position = () =>
    new Promise((ok, no) => {
      if (!navigator.geolocation) return no(new Error('No geolocation'));
      navigator.geolocation.getCurrentPosition((p) => ok([p.coords.latitude, p.coords.longitude]), no, {
        maximumAge: 120000,
        timeout: 11000,
        enableHighAccuracy: true,
      });
    });
  function closest([lat, lon]) {
    return stationKeys
      .map((key) => ({
        key,
        km:
          111.2 *
          Math.hypot(cities[key].lat - lat, (cities[key].lon - lon) * Math.cos((lat * Math.PI) / 180)),
      }))
      .sort((a, b) => a.km - b.km)[0];
  }
  let generation = 0,
    request,
    cleanup,
    autoStatus = '',
    pending = false,
    unavailable = null;
  const isLab = () => tab() === 'design';
  const owner = () => (isLab() ? state.lab : state);
  function label() {
    const c = city(),
      key = placeKey(),
      mode = owner().locationMode;
    let name = key.startsWith('city') ? c.name : c.name + ', UAE';
    if (mode === 'auto') {
      const station = closest(coords(c));
      const near =
        station.km < 50
          ? 'Near ' + cities[station.key].name
          : coords(c)
              .map((x) => x.toFixed(3) + '°')
              .join(', ');
      name = near;
    }
    if (key === 'liwa' && !mode) name = autoStatus || 'Liwa · example';
    if (c.proxy && mode !== 'auto') name += ' · nearby weather';
    if (unavailable && mode !== 'manual') name = 'GPS · weather unavailable';
    $('city').textContent = name;
    const button = $('city').closest('button');
    button.title = name + ' · ' + pair(coords(c)) + ' · Change location';
  }
  function storeClimate(key, value) {
    cities[key] = value;
    try {
      localStorage.setItem('riwaq-city-' + key, JSON.stringify(value));
    } catch {
      notify('Location is available for this visit only.');
    }
  }
  async function weather(point, name, signal) {
    const [lat, lon] = point;
    const hourly = 'temperature_2m,relative_humidity_2m,direct_normal_irradiance,diffuse_radiation';
    const params = new URLSearchParams({
      latitude: lat.toFixed(4),
      longitude: lon.toFixed(4),
      start_date: '2024-01-01',
      end_date: '2024-12-31',
      hourly,
      timezone: 'auto',
    });
    const response = await fetch('https://archive-api.open-meteo.com/v1/archive?' + params, { signal });
    if (!response.ok) throw Error('No weather');
    const data = await response.json();
    const hours = hourly.split(',').map((k) => data.hourly[k]);
    if (!hours.every((a) => a?.length === 8784 && a.every(Number.isFinite)))
      throw Error('Incomplete weather');
    return {
      name: name || pair(point),
      country: 'Site',
      requestedLat: lat,
      requestedLon: lon,
      lat: data.latitude,
      lon: data.longitude,
      offset: data.utc_offset_seconds / 3600,
      hours,
    };
  }
  function proxy(point, station) {
    const c = cities[station.key];
    return {
      ...c,
      requestedLat: point[0],
      requestedLon: point[1],
      country: 'Site',
      name: pair(point),
      proxy: c.name,
      proxyKm: Math.round(station.km),
    };
  }
  function apply(target, key, mode) {
    target.place = key;
    target.locationMode = mode;
    if (target === state && state.lab.locationMode !== 'manual' && !state.lab.independent) {
      state.lab.place = key;
      state.lab.locationMode = mode;
    }
    if (target === state.lab) state.lab.independent = true;
    unavailable = null;
    save();
  }
  function repaint() {
    if (modal.open) {
      pending = true;
      label();
    } else render();
  }
  modal.addEventListener('close', () => {
    if (modal.open) return;
    cleanup?.();
    cleanup = null;
    if (pending) {
      pending = false;
      render();
    }
  });
  async function automatic() {
    if (!state.locationMode && state.place !== 'liwa') state.locationMode = 'manual';
    if (!state.lab.locationMode && state.lab.place !== state.place && state.lab.place !== 'liwa')
      state.lab.locationMode = 'manual';
    if (state.locationMode === 'manual' && state.lab.locationMode !== 'auto') return;
    const id = ++generation;
    autoStatus = 'Locating…';
    label();
    try {
      const point = await position();
      if (id !== generation) return;
      const station = closest(point);
      const key = 'cityDevice';
      const targets = [state, state.lab].filter((t) => t.locationMode !== 'manual');
      const use = (c) => {
        if (id !== generation) return;
        storeClimate(key, c);
        for (const t of targets) {
          t.place = key;
          t.locationMode = 'auto';
        }
        save();
        repaint();
      };
      if (station.km < 150) use(proxy(point, station));
      else if (owner().locationMode !== 'manual') $('city').textContent = pair(point) + ' · loading';
      request = new AbortController();
      const autoRequest = request;
      const timer = setTimeout(() => autoRequest.abort(), 22000);
      try {
        use(await weather(point, null, request.signal));
      } catch {
        if (id !== generation) return;
        if (station.km >= 150) {
          unavailable = point;
          label();
          notify(
            'Using ' + city().name + ' weather. Open the map to retry weather for your device location.',
          );
        } else notify('Using nearby ' + cities[station.key].name + ' weather for your selected point.');
      } finally {
        clearTimeout(timer);
      }
    } catch {
      if (id !== generation) return;
      autoStatus = 'Liwa · example';
      label();
      if (!state.locationMode && !modal.open)
        notify('Device location unavailable. Tap the location pin to select a site.');
    }
  }
  function open() {
    generation++;
    request?.abort();
    cleanup?.();
    autoStatus = '';
    const target = owner();
    const c = city();
    let point = unavailable || coords(c),
      key = unavailable ? '' : placeKey(),
      mode = unavailable ? 'auto' : target.locationMode || 'manual',
      name = c.name,
      map,
      pin,
      controller,
      seq = 0;
    dialog(
      isLab() ? 'Choose a building site' : 'Location & rates',
      `<form id="rates" class="modal-body">
     <div id="point-name" class="point-name"></div><div class="searchline"><input type="search" id="query" aria-label="City or latitude, longitude" placeholder="Search a city or paste latitude, longitude">${action('search', 'Find', 'search')}</div>
     <div id="matches" role="status"></div>
     <div id="site-map" aria-label="Location map. Click to place a pin or drag the marker."></div>
     <div class="map-row">${action('locate', 'Use my location', 'locate-fixed', 'textbtn')}<small id="map-label">Tap the map or drag the pin</small></div>
     <div class="fields map-fields">${numeric('latitude', 'Latitude', +point[0].toFixed(6), [-90, 90])}${numeric('longitude', 'Longitude', +point[1].toFixed(6), [-180, 180])}</div>
     ${select('city', 'Quick locations', { point: 'Custom pin', ...Object.fromEntries(stationKeys.map((k) => [k, cities[k]])) }, stationKeys.includes(key) ? key : 'point')}
     <p id="pin-status" role="status"></p>
     <details><summary>Electricity and emissions rates</summary><div class="fields">${numeric('tariff', 'Electricity (AED/kWh)', state.tariff, [0, 99])}${numeric('carbon', 'Grid CO₂ (kg/kWh)', state.carbon, [0, 10])}</div></details>
     <p class="sub">The pin marks your selected site. Open-Meteo supplies weather for the surrounding grid. Map tiles come from OpenStreetMap. Location settings stay in this browser.</p>
     <div class="modal-actions">${action('close', 'Cancel')}<button class="btn primary" id="save-pin">Update location</button></div></form>`,
      'map-dialog',
    );
    const form = $('rates'),
      fields = form.elements,
      status = $('pin-status'),
      matches = $('matches');
    const valid = ([a, b]) =>
      Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180;
    function note() {
      const data = cities[key];
      $('point-name').textContent =
        (mode === 'auto' ? 'Device location' : name || 'Selected pin') + ' · ' + pair(point);
      status.textContent = data?.proxy
        ? `Using ${data.proxy} weather about ${data.proxyKm} km from this site.`
        : data
          ? `Weather grid · ${pair([data.lat, data.lon])}`
          : 'Select Update location to load weather for this pin.';
    }
    function change(pt, k = '', method = 'manual', text = '', move = true) {
      if (!valid(pt)) return;
      controller?.abort();
      ++seq;
      $('save-pin').disabled = false;
      point = pt;
      key = k;
      mode = method;
      name = text;
      matches.replaceChildren();
      fields.latitude.value = +pt[0].toFixed(6);
      fields.longitude.value = +pt[1].toFixed(6);
      fields.city.value = stationKeys.includes(k) ? k : 'point';
      pin?.setLatLng(point);
      if (move) map?.setView(point, Math.max(13, map.getZoom()), { animate: false });
      note();
    }
    if (window.L) {
      map = L.map('site-map', {
        attributionControl: true,
        zoomControl: true,
        scrollWheelZoom: false,
      }).setView(point, 13);
      map.attributionControl.setPrefix(false);
      // Offline reference grid stays behind the base tiles, with actual
      // coordinates at the current zoom when the tile host is unavailable.
      const Grid = L.GridLayer.extend({
        createTile(pt) {
          const tile = document.createElement('div');
          tile.className = 'coordinate-tile';
          const size = this.getTileSize();
          const ll = map.unproject([pt.x * size.x, pt.y * size.y], pt.z).wrap();
          tile.textContent = ll.lat.toFixed(4) + '°, ' + ll.lng.toFixed(4) + '°';
          return tile;
        },
      });
      new Grid({ tileSize: 142, maxZoom: 19, zIndex: 0 }).addTo(map);
      L.control.scale({ imperial: false }).addTo(map);
      const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
      });
      tiles.once('tileerror', () => {
        if ($('map-label')) $('map-label').textContent = 'Street tiles unavailable · coordinate grid';
      });
      tiles.addTo(map);
      const locationIcon = L.divIcon({
        className: 'map-drop',
        html: '<span></span>',
        iconAnchor: [15, 35],
        iconSize: [30, 35],
      });
      pin = L.marker(point, { draggable: true, icon: locationIcon, title: 'Selected site' }).addTo(map);
      const place = (p) => {
        const q = p.wrap();
        change([q.lat, q.lng], '', 'manual', '', false);
      };
      map.on('click', (e) => place(e.latlng));
      pin.on('dragend', () => place(pin.getLatLng()));
      requestAnimationFrame(() => {
        if (form.isConnected) map.invalidateSize();
      });
    } else $('site-map').hidden = true;
    cleanup = () => {
      seq++;
      controller?.abort();
      map?.remove();
    };
    note();
    for (const f of [fields.latitude, fields.longitude])
      f.onchange = () => change([fields.latitude.valueAsNumber, fields.longitude.valueAsNumber]);
    fields.city.onchange = () => {
      const k = fields.city.value;
      if (cities[k]) change(coords(cities[k]), k, 'manual', cities[k].name);
      else change(point);
    };
    form.querySelector('[data-action=locate]').onclick = async () => {
      const id = ++seq;
      controller?.abort();
      $('save-pin').disabled = false;
      status.textContent = 'Finding your location…';
      try {
        const pt = await position();
        if (id === seq) change(pt, '', 'auto');
      } catch {
        if (id === seq)
          status.textContent = 'Location access unavailable. Use the map, search or coordinates.';
      }
    };
    async function search() {
      const query = $('query').value.trim();
      const numbers = query.split(/\s*,\s*|\s+/);
      if (numbers.length === 2 && numbers.every((n) => n !== '' && Number.isFinite(+n))) {
        const pt = numbers.map(Number);
        if (!valid(pt)) {
          matches.textContent = 'Check the latitude and longitude.';
          return;
        }
        change(pt);
        return;
      }
      if (query.length < 2) {
        matches.textContent = 'Enter a city or coordinate pair.';
        return;
      }
      const id = ++seq;
      controller?.abort();
      $('save-pin').disabled = false;
      matches.textContent = 'Finding places…';
      try {
        const results =
          (
            await (
              await fetch(
                'https://geocoding-api.open-meteo.com/v1/search?count=5&name=' + encodeURIComponent(query),
              )
            ).json()
          ).results || [];
        if (id !== seq) return;
        matches.textContent = results.length ? '' : 'No matching places.';
        for (const place of results) {
          const b = document.createElement('button');
          b.className = 'option';
          b.type = 'button';
          b.textContent = [place.name, place.admin1, place.country].filter(Boolean).join(', ');
          b.onclick = () =>
            change(
              [place.latitude, place.longitude],
              '',
              'manual',
              [place.name, place.country_code].filter(Boolean).join(', '),
            );
          matches.append(b);
        }
      } catch {
        if (id === seq) matches.textContent = 'Search is offline. Use a quick location or coordinates.';
      }
    }
    form.querySelector('[data-action=search]').onclick = search;
    $('query').onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        search();
      }
    };
    function finish() {
      state.tariff = +fields.tariff.value;
      state.carbon = +fields.carbon.value;
      if (target === state && !state.guide) state.guide = 1;
      apply(target, key, mode);
      modal.close();
      render();
    }
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (key) {
        finish();
        return;
      }
      const id = ++seq;
      $('save-pin').disabled = true;
      status.textContent = 'Loading local hourly weather…';
      const job = (controller = new AbortController());
      const timer = setTimeout(() => job.abort(), 22000);
      try {
        const result = await weather(point, name, job.signal);
        if (id !== seq) return;
        key = 'cityPin' + (target === state ? 'Home' : 'Lab');
        storeClimate(key, result);
        finish();
      } catch {
        if (id !== seq) return;
        status.textContent = 'Weather unavailable. Try again or use a quick location. ';
        $('save-pin').disabled = false;
        const station = closest(point);
        if (station.km < 180) {
          const b = document.createElement('button');
          b.className = 'textbtn';
          b.type = 'button';
          b.textContent = `Use ${cities[station.key].name} weather (${Math.round(station.km)} km away)`;
          b.onclick = () => {
            key = 'cityPin' + (target === state ? 'Home' : 'Lab');
            storeClimate(key, proxy(point, station));
            finish();
          };
          status.append(b);
        }
      } finally {
        clearTimeout(timer);
      }
    };
  }
  return { open, automatic, label };
};
