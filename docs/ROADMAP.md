# Riwaq roadmap

Proposed new features and improvements to existing features for Riwaq · Cooling studio.

This is the original proposal list. Some entries now ship, and references to the old static files and vision model reflect the earlier prototype. See [implementation status](IMPLEMENTATION_STATUS.md) for current progress and the [technology stack](TECHNOLOGY_STACK.md) for the bundled model.

## New features

- **Solar panels sized to match the AC**: size rooftop solar panels, with an optional battery, using the hourly sun data the app already bundles. Overlay solar output on the AC electricity curve and show the share of cooling covered by solar, the payback period and grid kWh avoided.
- **Sun path through the phone camera**: point the phone at a window to see the sun's arc for today and for summer drawn over the live camera view. Show when direct sun hits the glass and how much heat comes in.
- **Moving shadows in the 3D twin**: add a time-of-day slider that moves the sun and casts real shadows through the windows. In the design lab, neighbouring buildings and palm trees cast their own shade.
- **Heat-safety alert for power or AC failure**: estimate how hot a room gets if the AC stops, for example "this room reaches 38°C in 3 hours". Add a mode for homes with elderly people or young children that shows the coolest room and the upgrades that keep the home safe for longest.
- **Traditional Emirati passive design options**: test barjeel (wind tower), mashrabiya screens, courtyards, thick walls, riwaq colonnades and night ventilation in the design lab, each with its estimated effect on cooling.
- **Daily cooling coach**: send forecast-based push notifications, such as "Close the west blinds by 1 pm" or "Open the windows tonight from 23:00".
- **Smart AC and meter connection**: connect Wi-Fi AC controllers or smart meters so the app can run cooling schedules automatically and compare predicted savings with measured ones.
- **Bill photo calibration and savings tracking**: photograph an ADDC/TAQA bill to read the kWh and adjust the model to match. Log monthly readings after an upgrade to compare actual savings with predicted savings.
- **AI cooling advisor**: an Arabic and English chat assistant with voice input that answers "what if" questions by running the app's own simulation.
- **Upgrade costs and payback**: add editable costs for each upgrade and show payback in years, 10-year savings and a ranking by AED saved per AED spent.
- **UAE tariff presets**: offer tiered ADDC/TAQA rates for Emirati and expat accounts instead of a flat AED 0.27/kWh. Confirm current rates before relying on them.
- **Real monthly breakdown**: show a 12-month chart with the summer peak instead of dividing the annual total by 12.
- **"Apply all" recommended package**: apply every recommendation at once and show the true combined saving, since individual savings don't simply add up.
- **Peak-demand and pre-cooling advice**: suggest schedules that shift cooling away from peak hours and show the reduction in peak demand (kW).
- **Relatable equivalents**: express CO₂ as trees and AC condensate (the water an AC removes from the air) as date palms watered.
- **AC age and maintenance inputs**: ask for the AC's age, service history and filter condition. Lower its modelled efficiency accordingly and suggest maintenance.
- **Future climate scenario**: add a "2050 climate" toggle to the design lab.
- **Arabic language and right-to-left layout**: provide a full Arabic interface.
- **Guided first run**: add a three-step onboarding flow: location, then room, then savings.
- **Undo**: offer undo after applying a suggestion or resetting a room.
- **Printable report**: generate a one-page PDF for installers or landlords covering room details, AC size, upgrades, payback and assumptions.
- **Installable offline app**: add a web app manifest and a service worker so the app installs on a phone and works offline, including the cached vision model.

## Improvements to existing features

- **Whole-house digital twin from a full walkthrough**: when someone uploads a video of the whole house, combine the rooms into one connected 3D model with a floor plan, instead of separate room models.
  - Today the scan review already splits a video into rooms at the points the user marks, but each room is rebuilt and modelled on its own.
  - The upgrade would place the rooms next to each other using the doorways the app detects and the direction the camera faces.
  - Users could walk from room to room in 3D.
  - Shared walls would affect each room's cooling, so the house gets one cooling plan instead of separate per-room estimates.
- **Optional saving of scans**: offer opt-in storage on the device (IndexedDB) so reloading the page doesn't wipe a walkthrough.
- **Clearer validation messages**: show form labels such as "Rated cooling COP" in errors instead of internal field names such as "cop".
- **Heat storage in the thermal model**: account for heat stored in walls and furniture. The heat-safety alert, pre-cooling and night ventilation all depend on this.
- **Faster recalculation**: cache simulation results so the floor plan and the My rooms page don't rerun the full-year simulation.
- **Split up the main code**: break `app.js` into modules (rooms, advice, sharing, schedule) and add tests for validation, import and sharing.
- **Finish the rebrand**: rename leftover "Zill" names such as `zill-project-1`, `ZillScene` and `Start_Zill.cmd`.
- **Replace the vision model before launch**: the SegFormer licence allows only non-commercial use, so a product release needs a model with a commercial licence.
