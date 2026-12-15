# Riwaq · Cooling studio

A responsive web prototype for the Tatweer Hackathon, focused on homes in Al Dhafra. The app runs in a browser with no account or build step.

## Phone capture and location

Open [the recorder](https://fadilimran.github.io/TatweerHackathon/#record) or scan the QR code in the desktop banner. Start the camera and record a slow, level turn from the centre of the room. The browser requests camera access only after the user taps Open camera. The recorder uses no audio, stops after one minute and lets you preview or retake. On mobile browsers without inline recording, use native camera capture or upload a saved video. Analysis and viewing run on the phone. Captured home rooms, previews and reconstructed layouts are session-only and disappear on reload. The QR code carries only the application URL. It does not transfer scans across devices.

On first use the app requests device location with permission. The pin can be moved by tapping the map, dragging the marker, choosing a city or entering a coordinate pair. A manual location overrides automatic detection. Building sites can be changed independently. The browser stores chosen coordinates and weather locally. Open-Meteo receives coordinates for weather requests and search terms for place searches. Opening the map requests surrounding tiles from OpenStreetMap. If unavailable, a coordinate grid and manual entry remain available. If weather cannot load, the app identifies nearby weather or uses a labelled example. Map rendering uses Leaflet 1.9.4 under the bundled BSD license.

In scan review choose a full turn only for a complete rotation in one direction. The Inside viewer projects the actual captured frames onto view planes at estimated angles. Partial views may leave gaps. The 3D view uses separate detected regions, observed colours, perspective and apparent floor contact estimates (level camera around 1.5 m high). Estimated geometry can be corrected using Refine 3D and the move tool. Overlay arrows are illustrative. Changes to furniture do not affect the thermal calculation.

## Test it

- **Desktop** — Open `index.html` in Chrome or Edge. The example is a 30 m² living room in Liwa. Change the temperature or switch shading on and off. Compare electricity, cost, CO₂ and recoverable condensate. Use **Reset** to return to the baseline.
- **Phone on the same Wi-Fi** — Run `Start_Zill.cmd` on Windows with Python 3, or run `python serve.py` from this folder. Keep the server window open. Use the Share icon on the desktop and scan the QR code, or type the Wi-Fi address printed in the terminal. If several addresses appear, use the one for the Wi-Fi adapter. The server exposes only the static app on the local network. Stop it with Ctrl+C.
- **Phone camera** — Select **Scan my room** and choose a photo or a saved video. Phone browsers may offer native camera capture. For a first test, record a slow 10–20 second pan showing a door, windows, AC and furniture. Use the upload option for unsupported camera controls. Browser support for HEVC and HEIC varies. JPEG or H.264 MP4 is a good starting point.
- **Scan review** — Inspect the sampled frames, tap a frame to split or merge rooms, then expand the room details if you know the actual measurements. The first new room replaces the untouched example. Open **View recommendations** to apply ranked upgrades.
- **Walkthrough** — Turn in place slowly so the frames overlap. The 3D room uses all sampled views. Use Walkthrough to scroll through the stitched images or Floor plan for a schematic. Mark transitions manually in the frame strip for a multi-room video.
- **[Building design lab](https://fadilimran.github.io/TatweerHackathon/#design)** — Select a site, search another city or enter latitude and longitude. Upload site and building surveys separately. Review the assumed geometry, glazing on each side, vegetation, shading, insulation, roof, air changes and operating schedule. Test four orientations, compare estimated savings and save alternative designs locally. The lab has its own weather location and baseline. Electricity and carbon rates are shared with Home cooling.
- **Handoff** — Use Share to save or import a room as JSON. The QR code can include the room settings and baseline. It excludes photos. Each browser keeps its own copy. Use **My rooms** for totals or to remove a scan.

## Riwaq (رواق) · a shaded gallery

The app offers increasing levels of detail. Coordinates retrieve the selected weather grid, with an explicitly labelled nearby-weather fallback where possible. A climate brief compares heat, strong direct sun, humidity, cooler nights and indicative façade solar exposure. A site or building scan adds visible characteristics. A plan image can be scaled by marking opposite corners and entering the real width. Review all inputs before using building-specific comparisons.

The interactive room contains proposed AC positions and airflow arrows, shade and insulation markers, detected object colours, and a Refine 3D object editor. Captured walls projects retained evidence frames onto the declared room envelope using approximate headings, a 66-degree horizontal field of view and 1.55 m camera height. Unobserved parts remain blank. It is a photo-backed concept model with approximate depth and pose, not metric photogrammetry or verified HVAC placement. The suggested AC wall attempts to avoid openings and tall obstacles based on estimated bearings; an installer must confirm clearances and capacity.

## Model and limits

Riwaq replays 8,784 local hours of 2024 weather. Hourly sensible cooling is the positive balance of envelope conduction, solar gain, infiltration, people and equipment during active hours. Latent load estimates the moisture removal needed at a 55% indoor RH target. It uses 0.5 air changes per hour, 75 W sensible and 55 W latent per person. The default COP is 2.8, with an inverter scenario of at least 3.9. Shading transmits 36% of the original glazing solar gain. Other illustrative material coefficients are in `thermal.js`.

Annual kWh is the sum of active-hour cooling divided by COP, plus optional fan power. Monthly and daily values are annual averages. The weather button applies the current forecast to the schedule only. Running costs and operational CO₂ use editable example factors of AED 0.27/kWh and 0.30 kg CO₂/kWh. Condensate is a theoretical moisture removal estimate, not measured water savings.

The AC card rounds the peak modelled heat load up to a nominal equipment combination. Placement is schematic. Verify actual geometry, construction, airflow, dehumidification and manufacturer performance at high temperatures with an HVAC professional. The model omits thermal storage, cooling startup transients and inter-room heat exchange. The heat map is illustrative.

## Vision and privacy

The browser samples up to 36 frames. SegFormer estimates visible surface classes and suggests a room type. Window fraction is a perspective-dependent estimate. A sufficiently complete door can supply a rough width reference using an assumed 2.1 m height. Otherwise the app uses room-type defaults. A separate image heuristic flags possible AC vents for confirmation. Compass orientation, room depth, insulation, equipment rating, usage and other hidden inputs require review. Frame registration uses normalized correlation on luminance and edges. Nearby views are aligned and feathered into a panorama. Jumps create separate strips. The 3D scene places recognized objects using estimated bearings, a rectangular envelope and approximate collision-free positions. The assumed 66° field of view, assigned bearings for unaligned sections and template furniture make this a concept model. It cannot measure depth or reconstruct unseen objects. Moving forward, zoom, parallax and repetitive textures can produce seams or drift.

The designer's site survey averages exterior pixel fractions. Initial site shade is a heuristic capped at 60%, using 0.5 × greenery + 0.2 × buildings + canopy in percentage points. Visible greenery by itself only affects the preview. Building uploads estimate the front glass fraction from detected glass versus façade pixels, or use the clearest interior window as an uncertain proxy. All assumptions are editable. Stronger exterior shading reduces window gains, and the reflective roof changes the absorbed solar coefficient from 0.025 to 0.011. The single-zone screening model cannot predict shadows at specific times or replace a full building simulation.

Frames are processed on the device. Home room scans and their derived layouts remain in memory for the current page only. Reloading clears them, including any scans previously stored by older versions. Manually entered rooms, design lab alternatives, location and preferences can still be saved. The raw walkthrough is never saved by Riwaq. City search and forecast requests send location queries to Open-Meteo. The eight preloaded locations and on-device vision work without those requests.

## Hosting and tests

Serve `index.html`, `app.js`, `style.css`, `studio.css`, `oasis.css`, `tour.css`, `capture.js`, `locations.js`, `thermal.js`, `vision.js`, `scene.js`, `designer.js`, `reconstruction.js`, `assets/` and `vendor/` from one folder on a static HTTPS host. Keep relative paths intact. The scanner lazily loads about 20 MB of JavaScript data on first use. Run `node --test` with Node.js 18+.

## Sources and credits

- [Open-Meteo Historical Weather API](https://open-meteo.com/en/docs/historical-weather-api) and [forecast service](https://open-meteo.com/en/docs), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The bundled series contain hourly temperature, humidity, direct normal irradiance and diffuse solar radiation, reformatted into arrays. Locations include Liwa, Al Mirfa, Jebel Dhanna, Madinat Zayed, Abu Dhabi, Al Ain, Dubai and Sharjah.
- [NVIDIA SegFormer B0](https://huggingface.co/nvidia/segformer-b0-finetuned-ade-512-512), [Xenova quantized ONNX conversion](https://huggingface.co/Xenova/segformer-b0-finetuned-ade-512-512), packaged as Base64 in `vendor/vision-data.js` with ONNX Runtime Web 1.17.3 SIMD WASM. The SegFormer license limits use to non-commercial research or evaluation. See `vendor/segformer-license.txt`.
- Three.js 0.160.1, DM Sans, Lucide 0.468.0, qrcode-generator 1.4.4 and ONNX Runtime licenses are included in the asset folders. The starter room is a generated illustration.
