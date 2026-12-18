# Riwaq · Cooling studio

A responsive web prototype for the Tatweer Hackathon, focused on homes in Al Dhafra. See [what Riwaq does](riwaq-overview.png) for a one-page overview.

## Try it

- **The full system, online.** Open [Riwaq on Railway](https://tatweerhackathon-production.up.railway.app) to create an account with a username and password or an emailed code, save and sync projects across devices, and download PDF reports. Choose **Take the guided tour** on the sign-in page, or open [the tour directly](https://tatweerhackathon-production.up.railway.app/?tour) and select **Continue as guest**.
- **In the browser, no install.** Open the [guest demo](https://fadilimran.github.io/TatweerHackathon/) and choose **Take the guided tour**. The tour walks you through each feature in about two minutes. Every cooling, scanning and design tool runs in your browser. Accounts, sync and the online advisor need the full system, online or on your computer.
- **The full system on your computer.** Install the [Node.js 22 LTS](https://nodejs.org), then double-click the start file in the project folder: `Start_Riwaq.cmd` on Windows or `Start_Riwaq.command` on macOS. The first run installs packages, which takes a few minutes. The file then starts the database, API and web app and opens http://localhost:5173. See [Local startup and accounts](LOCAL_SETUP.md).

In the full system, on your first visit, sign in with a username and password or an emailed code, or select **Continue as guest**. Guests can sign in later through **Account & sync** in the footer. Once signed in, select your name at the top of the page to add the other sign-in method to the same account (an email to a password account, or a username and password to an email account), or to delete the account and its data.

See [Development and deployment](DEVELOPMENT.md). The [original architecture plan](ARCHITECTURE_PLAN.md) and [original roadmap](ROADMAP.md) are kept for reference.

## Documentation

| Guide | What it covers |
| --- | --- |
| [Product guide](PRODUCT_GUIDE.md) | What the app does, how to use its features, and how to read the results |
| [Code guide](CODE_GUIDE.md) | Repository layout, app entry, model, storage, sync, AI and device flows |
| [Technology stack](TECHNOLOGY_STACK.md) | Libraries, runtimes, tooling and external services used today, and why each was chosen over the alternatives |
| [Implementation status](IMPLEMENTATION_STATUS.md) | Completed work, test evidence, live verification gaps and pending engineering |
| [What Riwaq does](riwaq-overview.png) ([SVG](riwaq-overview.svg)) | A one-page overview: who it helps, how it works, twelve things you can do and what users get |
| [Architecture status diagram](architecture-status.png) ([SVG](architecture-status.svg)) | The planned system, coloured by what is done, built but unverified, and remaining |
| [Hosting plan](HOSTING_PLAN.md) | Step-by-step plan and code changes to host the full system on Render or Railway, with email sign-in and AI keys |
| [Future work](FUTURE_WORK.md) | The plan for regional analytics for utilities and planners, which is not in the current system |
| [Production plan](PRODUCTION_PLAN.md) | Release scope, staging, data handling, validation and pilot acceptance checks |
| [Task log](TASK_LOG.md) | Requested changes, progress, verification and follow-up work |
| [Local startup and accounts](LOCAL_SETUP.md) | One-command startup, environment settings, sign-in and account storage |
| [Development guide](DEVELOPMENT.md) | Local setup, configuration, tests and deployment commands |
| [Bridge guide](bridge/README.md) and [OpenAPI reference](api/openapi.json) | Home Assistant setup and HTTP API details |
| [Architecture plan](ARCHITECTURE_PLAN.md) and [roadmap](ROADMAP.md) | The original migration target and feature proposals |

## Phone capture and location

Open [the recorder](https://fadilimran.github.io/TatweerHackathon/#record) or scan the QR code in the desktop banner. Start the camera and record a slow, level turn from the centre of the room. The browser requests camera access only after the user taps Open camera. The recorder uses no audio, stops after one minute and lets you preview or retake. On mobile browsers without inline recording, use native camera capture or upload a saved video. Analysis and viewing run on the phone. Signed-in projects automatically save the reviewed room inputs and an image-free 3D layout of each scanned room. The video, frames and walkthrough previews are never saved. They stay available during the visit and are gone on reload. The QR code carries only the application URL. It does not transfer scans across devices.

On first use the app requests device location with permission. The pin can be moved by tapping the map, dragging the marker, choosing a city or entering a coordinate pair. A manual location overrides automatic detection. Building sites can be changed independently. Chosen coordinates and loaded weather are kept for the visit. Signed-in projects save a nearby preset instead of an exact custom pin. The API sends rounded coordinates to Open-Meteo for weather requests. Place searches send the search terms to the geocoder. Opening the map requests surrounding tiles from OpenStreetMap. If unavailable, a coordinate grid and manual entry remain available. If weather cannot load, the app identifies nearby weather or uses a labelled example. Map rendering uses Leaflet 1.9.4 under the bundled BSD license.

In scan review choose a full turn only for a complete rotation in one direction. The Inside viewer projects the actual captured frames onto view planes at estimated angles. Partial views may leave gaps. The 3D view uses separate detected regions, observed colours, perspective and apparent floor contact estimates (level camera around 1.5 m high). Estimated geometry can be corrected using Refine 3D and the move tool. Overlay arrows are illustrative. Changes to furniture do not affect the thermal calculation.

## Test it

- **Desktop** — Open [the local client](http://localhost:5173) in Chrome or Edge. The example is a 30 m² living room in Liwa. Change the temperature or switch shading on and off. Compare electricity, cost, CO₂ and recoverable condensate. Use **Reset** to return to the baseline.
- **Phone on the same Wi-Fi** - Serve the built client from a trusted HTTPS origin reachable from your phone. Scan the Share QR code or open that origin on the phone.
- **Phone camera** — Select **Scan my room** and choose a photo or a saved video. Phone browsers may offer native camera capture. For a first test, record a slow 10–20 second pan showing a door, windows, AC and furniture. Use the upload option for unsupported camera controls. Browser support for HEVC and HEIC varies. JPEG or H.264 MP4 is a good starting point.
- **Scan review** — Inspect the sampled frames, tap a frame to split or merge rooms, then expand the room details if you know the actual measurements. The first new room replaces the untouched example. Open **Explore cooling recommendations** to apply ranked upgrades.
- **Walkthrough** — Turn in place slowly so the frames overlap. The 3D room uses all sampled views. Use Walkthrough to scroll through the stitched images or Floor plan for a schematic. Mark transitions manually in the frame strip for a multi-room video.
- **[Building design lab](https://fadilimran.github.io/TatweerHackathon/#design)** — Select a site, search another city or enter latitude and longitude. Upload site and building surveys separately. Review the assumed geometry, glazing on each side, vegetation, shading, insulation, roof, air changes and operating schedule. Test four orientations, compare estimated savings and save alternative designs (kept in a signed-in project, or for the visit as a guest). The lab has its own weather location and baseline. Electricity and carbon rates are shared with Home cooling.
- **Handoff** — Use Share to save or import a room as JSON. The QR code can include the room settings and baseline. It excludes photos. Signed-in projects sync across browsers; guest rooms last only for the visit. Use **My rooms** for totals or to remove a scan.

## Riwaq (رواق) · a shaded gallery

The app offers increasing levels of detail. Coordinates retrieve the selected weather grid, with an explicitly labelled nearby-weather fallback where possible. A climate brief compares heat, strong direct sun, humidity, cooler nights and indicative façade solar exposure. A site or building scan adds visible characteristics. A plan image can be scaled by marking opposite corners and entering the real width. Review all inputs before using building-specific comparisons.

The interactive room contains proposed AC positions and airflow arrows, shade and insulation markers, detected object colours, and a Refine 3D object editor. Captured walls projects retained evidence frames onto the declared room envelope using approximate headings, a 66-degree horizontal field of view and 1.55 m camera height. Unobserved parts remain blank. It is a photo-backed concept model with approximate depth and pose, not metric photogrammetry or verified HVAC placement. The suggested AC wall attempts to avoid openings and tall obstacles based on estimated bearings; an installer must confirm clearances and capacity.

## Model and limits

Riwaq replays 8,784 local hours of 2024 weather. Hourly sensible cooling is the positive balance of envelope conduction, solar gain, infiltration, people and equipment during active hours. Latent load estimates the moisture removal needed at a 55% indoor RH target. It uses 0.5 air changes per hour, 75 W sensible and 55 W latent per person. The default COP is 2.8, with an inverter scenario of at least 3.9. Shading transmits 36% of the original glazing solar gain. Other illustrative material coefficients are in [`thermal.ts`](../packages/model/src/thermal.ts).

Annual kWh is the sum of active-hour cooling divided by COP, plus optional fan power. Monthly results sum the actual calendar hours. Daily results are an annual mean. The weather button applies the current forecast to the schedule only. Running costs and operational CO₂ use editable example factors of AED 0.27/kWh and 0.30 kg CO₂/kWh. Condensate is a theoretical moisture removal estimate, not measured water savings.

The AC card rounds the peak modelled heat load up to a nominal equipment combination. Placement is schematic. Verify actual geometry, construction, airflow, dehumidification and manufacturer performance at high temperatures with an HVAC professional. The nominal sizing calculation allows a three-hour pull-down. A single effective temperature represents storage in walls and furniture at 52 Wh/m²/K, doubled for heavy walls. The heat map is illustrative.

## Vision and privacy

The browser samples up to 36 frames. PP-MobileSeg estimates visible surface classes and suggests a room type. Window fraction is a perspective-dependent estimate. A sufficiently complete door can supply a rough width reference using an assumed 2.1 m height. Otherwise the app uses room-type defaults. A separate image heuristic flags possible AC vents for confirmation. Compass orientation, room depth, insulation, equipment rating, usage and other hidden inputs require review. Frame registration uses normalized correlation on luminance and edges. Nearby views are aligned and feathered into a panorama. Jumps create separate strips. The 3D scene places recognized objects using estimated bearings, a rectangular envelope and approximate collision-free positions. The assumed 66° field of view, assigned bearings for unaligned sections and template furniture make this a concept model. It cannot measure depth or reconstruct unseen objects. Moving forward, zoom, parallax and repetitive textures can produce seams or drift.

The designer's site survey averages exterior pixel fractions. Initial site shade is a heuristic capped at 60%, using 0.5 × greenery + 0.2 × buildings + canopy in percentage points. Visible greenery by itself only affects the preview. Building uploads estimate the front glass fraction from detected glass versus façade pixels, or use the clearest interior window as an uncertain proxy. All assumptions are editable. Stronger exterior shading reduces window gains, and the reflective roof changes the absorbed solar coefficient from 0.025 to 0.011. The 3D preview moves directional sunlight through the day. Its shadow geometry is visual. Energy calculations use orientation, weather and the shading factors instead of tracing individual trees or neighbouring buildings.

Frames and bill photos are processed locally. Signed-in projects save room settings, design alternatives and entered bill readings. For each scanned room they also save an image-free 3D layout: detected object types, directions, distances, sizes, colours and moved positions, as numbers and labels only. After a reload the room returns as a 3D model, but the photo-based Inside, Walls and Panorama views are not available. Videos, photos, camera frames, crops, panoramas and bill photos are never saved, in the account or on the device. Share files contain validated room settings, the baseline and basic rates. Guest projects and chats are temporary. See [local startup and accounts](LOCAL_SETUP.md).

## Explore the tools

1. Choose a site, then scan a room or use the example. For a house walkthrough, mark each room transition in review. **My rooms** connects rectangular spaces using estimated door bearings or the last camera angle. Correct each direction below the model. The fallback favours an adjacent free position. Use **Walk inside** and the labelled doors to move between rooms. Adjacent surfaces reduce exposed area. An approximate partition conductance of 1.6 W/m²/K moves heat between different setpoints. The house plan recomputes the connected totals. Individual room tools assess the room on its own.
2. Explore **Monthly use**, **Solar**, **Upgrade costs** and **Bills & rates**. Select a month to update the main dashboard. PV sizing matches annual cooling with 450 W panels, 2.2 m² each, hourly horizontal irradiation and an illustrative 80% yield. The battery stores surplus at 90% efficiency. Export earns no credit. Costs and simple payback assume steady prices without financing, replacement or deterioration. The app reruns the model after combining upgrades.
3. Check the [published Abu Dhabi residential rates](https://www.addc.ae/en-US/residential/Pages/RatesAndTariffs2025.aspx) against your current bill before using a preset. The presets are dated 2025. Other household loads consume the monthly allowance first. The example flat rate stays available. Check OCR suggestions, billing month and non-cooling consumption before calibrating. Logging matching months before and after an upgrade compares observed and estimated savings. Weather and usage changes can affect the result.
4. **Heat & peaks** simulates a 24-hour loss of cooling on the hottest archived day. A user-selected temperature is a comparison threshold. Never rely on the model to decide how long to stay in a hot room. See [CDC outage guidance](https://www.cdc.gov/natural-disasters/psa-toolkit/prevent-heat-related-illnesses-during-a-power-outage.html). Peak shifting uses 11–14 and 14–18 local hours. **AC health** models assumed penalties for age, dust and missed service. Comparisons use illustrative equivalents of 22 kg CO₂ per tree-year and 100 litres per palm-day.
5. **Sun camera** overlays two paths using a 70° assumed horizontal field of view. Hold the phone upright facing outwards, check the heading and use the sliders if the sensors drift. Solar gains use the matching date in the archive. **Design lab** lets you try six passive measures and illustrative uniform warming of 2°C for 2050. This is a sensitivity scenario.
6. **Ask Riwaq** matches bilingual questions to local simulations using a small weighted nearest-example classifier and temperature and schedule parsing. Check the displayed change before applying. Browser speech recognition may use a remote service. **PDF report** opens the print dialog. Choose A4 and Save as PDF. Use the header to switch languages and the footer to reopen the tour.
7. **Smart home** is optional. Follow the [bridge setup](bridge/README.md) to enable scheduled notifications, Home Assistant AC control and interval comparisons with a cumulative kWh sensor. GitHub Pages hosts only the client.

## Hosting and tests

See [Development and deployment](DEVELOPMENT.md) for local development, tests, offline model caching and production requirements. Only publish the contents of `apps/web/dist`. The [Pages workflow](../.github/workflows/pages.yml) publishes the guest demo from branch `riwaq-system`.

## Sources and credits

- [Open-Meteo Historical Weather API](https://open-meteo.com/en/docs/historical-weather-api) and [forecast service](https://open-meteo.com/en/docs), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The bundled series contain hourly temperature, humidity, direct normal irradiance and diffuse solar radiation, reformatted into arrays. Locations include Liwa, Al Mirfa, Jebel Dhanna, Madinat Zayed, Abu Dhabi, Al Ain, Dubai and Sharjah.
- [PP-MobileSeg Base](https://github.com/PaddlePaddle/PaddleSeg) with [srom5's ONNX export](https://huggingface.co/srom5/pp-mobileseg-base-ade20k-onnx), Apache 2.0. The revision, file checksum and resolution adjustment are in [the model notice](../apps/web/public/models/mobileseg-notice.txt).
- [Tesseract.js](https://github.com/naptha/tesseract.js) and its WASM core use the bundled Apache licenses. The English and Arabic [trained data](https://github.com/tesseract-ocr/tessdata_fast) run in a local worker.
- Third-party notices are in [licenses](../apps/web/public/licenses), [models](../apps/web/public/models) and [assets](../apps/web/public/assets). The starter room is a generated illustration.
