import * as L from 'leaflet';
import { useEffect, useRef } from 'react';
import type { Point } from './weather';

export function SiteMap({
  point,
  center,
  onPick,
  onTileError,
}: {
  point: Point;
  center: boolean;
  onPick: (point: Point) => void;
  onTileError: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<{ map: L.Map; pin: L.Marker } | undefined>(undefined);
  const selected = useRef({ point, onPick, onTileError });
  selected.current = { point, onPick, onTileError };

  useEffect(() => {
    if (!host.current) return;
    const map = L.map(host.current, {
      attributionControl: false,
      zoomControl: true,
      scrollWheelZoom: false,
    }).setView(selected.current.point, 13);
    class CoordinateGrid extends L.GridLayer {
      createTile(tilePoint: L.Coords) {
        const tile = document.createElement('div');
        tile.className = 'coordinate-tile';
        const size = this.getTileSize();
        const coord = map.unproject([tilePoint.x * size.x, tilePoint.y * size.y], tilePoint.z).wrap();
        tile.textContent = coord.lat.toFixed(4) + '°, ' + coord.lng.toFixed(4) + '°';
        return tile;
      }
    }
    new CoordinateGrid({ tileSize: 142, maxZoom: 19, zIndex: 0 }).addTo(map);
    L.control.scale({ imperial: false }).addTo(map);
    // OpenStreetMap's tile usage policy requires a Referer; send the site's origin.
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      referrerPolicy: 'strict-origin-when-cross-origin',
    })
      .once('tileerror', () => selected.current.onTileError())
      .addTo(map);
    const icon = L.divIcon({
      className: 'map-drop',
      html: document.createElement('span'),
      iconAnchor: [15, 35],
      iconSize: [30, 35],
    });
    const pin = L.marker(selected.current.point, { draggable: true, icon, title: 'Selected site' }).addTo(
      map,
    );
    scene.current = { map, pin };
    const pick = (coord: L.LatLng) => {
      const { lat, lng } = coord.wrap();
      selected.current.onPick([lat, lng]);
    };
    map.on('click', (event: L.LeafletMouseEvent) => pick(event.latlng));
    pin.on('dragend', () => pick(pin.getLatLng()));
    const frame = requestAnimationFrame(() => map.invalidateSize());
    return () => {
      cancelAnimationFrame(frame);
      scene.current = undefined;
      map.remove();
    };
  }, []);

  useEffect(() => {
    if (!scene.current) return;
    const { map, pin } = scene.current;
    pin.setLatLng(point);
    if (center) map.setView(point, Math.max(13, map.getZoom()), { animate: false });
  }, [point, center]);

  return (
    <div id="site-map" aria-label="Location map. Click to place a pin or drag the marker." ref={host}>
      <div className="leaflet-bottom leaflet-right">
        <div className="leaflet-control-attribution leaflet-control">
          ©{' '}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">
            OpenStreetMap
          </a>{' '}
          contributors
        </div>
      </div>
    </div>
  );
}
