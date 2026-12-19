# Riwaq | Working MVP for the Tatweer Hackathon

Riwaq helps households and building designers in Al Dhafra understand cooling demand and compare practical ways to reduce electricity bills, peak demand and operating emissions. Residents can explore changes to an existing home, and designers can compare alternatives before construction.

This file follows the judging criteria: the [working MVP](#1-see-the-working-application), [problem and fit](#2-the-problem-and-who-it-is-for), [evidence from real users](#3-evidence-from-real-users), [novelty](#6-novelty-and-relevance-to-al-dhafra) and [feasibility and impact](#8-feasibility-and-impact).

## 1. See the working application

| Demonstration       | Open                                                                       |
| ------------------- | -------------------------------------------------------------------------- |
| Full hosted system  | [Riwaq on Railway](https://tatweerhackathon-production.up.railway.app/)    |
| Guided tour         | [Start the tour](https://tatweerhackathon-production.up.railway.app/?tour) |
| Guest-only fallback | [GitHub Pages demo](https://fadilimran.github.io/TatweerHackathon/)        |

Select **Continue as guest** for immediate access or **Take the guided tour** for a walkthrough of the features. A username and password or an email one-time code provides access to the hosted account features.

### Demonstration itinerary

| What to try                                                                      | What should happen                                                                                                                                                                                                                                                                                               |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home cooling                                                                     | Start with the example room in Liwa. Increase the thermostat setting and compare the electricity, AED cost, CO₂ and condensate estimates with the original plan. Try shading or the recommended upgrade package.                                                                                                 |
| Scan my room                                                                     | Upload a room photo or record a short, slow camera pan. Review the suggested inputs, confirm them and explore the 3D representation. Edit the geometry or furniture placement if needed.                                                                                                                         |
| My rooms                                                                         | Add a second room, set its relationship to the first, then open the whole-home plan and compare combined cooling demand.                                                                                                                                                                                         |
| [Building Design Lab](https://tatweerhackathon-production.up.railway.app/design) | Select a site in Al Dhafra, compare the four building orientations, modify glazing or shading, move the sunlight slider and save a design alternative.                                                                                                                                                           |
| Cooling tools                                                                    | Open Monthly use, Solar, Upgrade costs, Bills & rates or Heat & peaks. Change an input and observe the recalculated results.                                                                                                                                                                                     |
| Ask Riwaq                                                                        | Ask “What if I set the AC to 26°C?” in English or Arabic. Review the suggested scenario and apply it to see its effect. The local advisor works in guest mode. Online provider answers require a signed-in, synced room and provider availability.                                                               |
| Accounts and reports                                                             | Sign in, edit a room, open the account's saved projects, and sign in using a second browser to retrieve it. Chat history can be deleted selectively or cleared. Download or print a report. In the profile panel (your name, top right), add the other sign-in method to the same account or delete the account. |

### Visual evidence

![Live Home Cooling studio with the thermostat changed](docs/judges-evidence/studio.png)

The live Liwa example shows the plan at 24.5°C with exterior shading and an inverter AC enabled. The model estimates annual cooling electricity of 3,124.9 kWh and a cost of AED 843.7, compared with its starting assumptions.

![Live Building Design Lab with the North orientation selected](docs/judges-evidence/design-lab.png)

For the illustrative 280 m² Liwa building, the model estimates 46,023 kWh/year facing north versus 48,780 kWh/year facing west with the same floor plan. The orientation comparison reports an estimated difference of about 2,758 kWh/year.

![Refining objects identified by a live room scan](docs/judges-evidence/scan.png)

The scan used the repository's [example room image](apps/web/public/assets/living.png). The actual vision pipeline analysed it, created a cooling plan and exposed detected objects for correction in the 3D refinement dialog.

These screenshots were taken from the deployed Railway application on 19 December 2026, using the supplied example data. The interactive demo lets judges reproduce the changes themselves. The MVP is browser-based software and needs only a phone or computer. Smart-home controls are optional, and physical Home Assistant equipment is outside the demonstrated deployment.

## 2. The problem and who it is for

Air conditioning uses about 60–70% of the electricity in UAE buildings, and AC systems are often oversized by 25–35% (Abu Dhabi Department of Energy, 2025). Riwaq's own 2024 hourly weather for Liwa shows a peak of 49.3 °C, 2,374 hours at or above 35 °C (27% of the year) and 2,577 hours of strong direct sun. Most families and small contractors cannot tell which change would actually help: shading, a new AC, insulation, better glass or a different setpoint. Professional simulation tools exist, but they need trained engineers and detailed drawings.

- **Households** living in, buying or renovating a home who want a cooler room and a lower bill.
- **Contractors and installers** who need to show a client why a change is worth paying for.
- **Building designers** choosing orientation, glazing and shading before a villa is built.

**Track fit: Track 1, Environment.** Cooling is the largest share of electricity use in Al Dhafra's homes, and Riwaq turns each proposed change into its estimated electricity, cost and CO₂ impact, so households, contractors and designers can cut emissions where it matters most. Because every recommendation uses the site's own hourly climate, the same tools work elsewhere in the UAE with that location's weather and tariffs.

## 3. Evidence from real users

We pivoted from optimising farm water use to reducing the electricity needed to cool homes and buildings: in Al Dhafra's extreme heat, cooling drives much of the electricity demand and carbon emissions. Two people then tested the working prototype on their own.

- **A homebuyer** planning the HVAC system for a new house scanned rooms and explored the recommendations: "I could see the savings, but I didn't understand why it was suggesting these things. Recording on my phone and then uploading separately was annoying."
- **A construction contractor** used the designer mode for a new project: "I'd need the reasoning before showing this to a client. I shouldn't have to type the site location every time, and the 3D model needs to be more accurate for real planning."

Based on their feedback, we:

- added in-app phone recording, with a QR code on desktop to open the recorder on a phone;
- added automatic location detection using local weather data, with manual adjustment;
- added a plain-language explanation to every recommendation, alongside its kWh and CO₂ savings;
- added a Refine 3D editor so users can correct the room model.

Both testers wanted clearer reasoning, showing us that trust matters as much as the savings figure. Next, we are improving automatic 3D reconstruction accuracy for professional use, and testing with 3–5 more users.

## 4. How it works

![Riwaq overview](docs/riwaq-overview.png)

The following diagram shows the data flow of the hosted MVP. The same calculation package is reused by the browser, API and advisor tools.

```mermaid
flowchart TD
    User["Resident or designer"] --> Browser["React web app / installable PWA"]
    Camera["Camera, photo, bill or floor plan"] --> Workers["On-device vision and OCR workers"]
    Workers --> Review["Editable room / building assumptions"]
    Browser --> Review
    Weather["Bundled hourly climate data / Open-Meteo"] --> Model["Shared thermal and planning model"]
    Review --> Model
    Model --> Output["3D preview, energy, AED, CO2, peak demand and comparisons"]
    Output --> Browser
    Browser -->|"Signed-in settings and image-free 3D layout"| API["Fastify API on Railway"]
    API --> DB["PostgreSQL"]
    API --> Email["Brevo HTTPS email delivery"]
    API --> Advisor["AI adapter and controlled simulation tools"]
    Advisor --> Model
    API --> Jobs["In-process PDF and cleanup jobs"]
    Jobs --> DB
    API -->|"Saved project, report or streamed answer"| Browser
```

Guests keep their work in memory for the visit. Signed-in users save and sync validated project data through the API. Camera media and bill images are processed on the user's device. The saved scan representation contains labels and approximate object geometry and colours, with no original images.

## 5. Technical notes

| Component               | Implementation and entry point                                                                                                                                                                                                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend                | React, TypeScript, Vite, Three.js and Leaflet. [App entry](apps/web/src/main.tsx), [Studio](apps/web/src/routes/studio/StudioPage.tsx), [Design Lab](apps/web/src/routes/design/DesignPage.tsx), [Rooms](apps/web/src/routes/rooms/RoomsPage.tsx).                                    |
| Cooling engine          | [Thermal simulation](packages/model/src/thermal.ts), [connected rooms](packages/model/src/house.ts), [upgrade planning](packages/model/src/planning.ts), [solar PV](packages/model/src/solar-pv.ts) and [payback](packages/model/src/payback.ts).                                     |
| Climate                 | [Climate package](packages/climate/src) provides bundled hourly 2024 weather, including Liwa, Al Mirfa, Jebel Dhanna and Madinat Zayed, with live weather retrieval through Open-Meteo.                                                                                               |
| Room scanning and bills | [Vision pipeline](apps/web/src/features/scan/vision.ts), [reconstruction](apps/web/src/features/scan/reconstruction.ts), [web workers](apps/web/src/workers) and [bill tool](apps/web/src/routes/bills/Bills.tsx). Uses PP-MobileSeg via ONNX Runtime Web and Tesseract OCR.          |
| API and storage         | [Fastify application](apps/api/src/app.ts), [authentication](apps/api/src/modules/auth/index.ts), [sync client](apps/web/src/lib/sync.ts), [shared schemas](packages/shared/src/index.ts), [PostgreSQL schema](packages/db/schema/index.ts) and [migrations](packages/db/migrations). |
| AI advisor              | [Advisor interface](apps/web/src/routes/advisor/Advisor.tsx), [local advisor](packages/ai/src/offline/index.ts), [tool-backed agent](packages/ai/src/agent.ts), [provider adapters](packages/ai/src/providers) and [API chat routes](apps/api/src/modules/chat/index.ts).             |
| Deployment              | [Dockerfile](infra/docker/Dockerfile), [Railway settings](railway.json), [CI workflow](.github/workflows/ci.yml) and [OpenAPI reference](docs/api/openapi.json).                                                                                                                      |

### Run on your own computer

1. Install Node.js 22.13 or newer in the Node 22 series.
2. Clone this repository and use the `riwaq-system` branch.
3. Double-click [Start_Riwaq.cmd](Start_Riwaq.cmd) on Windows or [Start_Riwaq.command](Start_Riwaq.command) on macOS.
4. Open http://localhost:5173. The launcher installs dependencies on the first run and starts the web app, API and embedded PostgreSQL. Press Ctrl+C to stop it.

Alternatively, from the project root, with pnpm 10.32.1 installed:

```sh
pnpm install --frozen-lockfile
pnpm local
```

The default local configuration needs no API keys or Docker. It supports password authentication and provides local email codes in the terminal. For real email or online AI, configure the relevant server credentials in the ignored root `.env` using [.env.example](.env.example).

## 6. Novelty and relevance to Al Dhafra

Our contribution combines existing computer-vision and web technologies with a shared cooling model and practical design tools.

- **A room becomes an editable cooling scenario.** A photo or video provides starting assumptions that the user can correct. The thermal model connects these assumptions to electricity, cost and environmental outcomes. Try Scan my room, then adjust the cooling settings.
- **Climate-specific comparisons for existing and future homes.** The model evaluates hourly weather, envelope conduction, solar gains, infiltration, occupancy and cooling schedules. The Design Lab adds building orientation, glazing, insulation, shading and a warmer-climate sensitivity scenario. It also estimates the impact of traditional Emirati passive design options, such as barjeel wind towers, mashrabiya screens and shaded riwaq colonnades. Try the four orientations at a site in Al Dhafra.
- **Recommendations backed by calculations.** The local advisor and the online tool-backed advisor use the same model as the studio. Upgrade packages rerun the combined scenario, and the financial tools compare estimated energy savings against editable costs.
- **Privacy and accessibility.** Arabic and English, guest access, browser-side media processing and an installable app reduce barriers to trying the system. The model can run offline after its assets have been cached.

|                                                  | Bill calculators | Professional simulation (EnergyPlus, DesignBuilder) | Room-scanning apps | Riwaq |
| ------------------------------------------------ | ---------------- | --------------------------------------------------- | ------------------ | ----- |
| Works from a phone video                         | No               | No                                                  | Yes                | Yes   |
| Hourly simulation on local weather               | No               | Yes                                                 | No                 | Yes   |
| Usable without an engineer                       | Yes              | No                                                  | Yes                | Yes   |
| Ranked upgrades with reasons and AED savings     | Limited          | Needs expert reading                                | No                 | Yes   |
| Emirati passive design options, Arabic interface | No               | No                                                  | No                 | Yes   |

## 7. What is real and what uses sample or simulated data

| Capability                   | Evidence and scope                                                                                                                                                                                                                                          |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hosted application           | Live Railway service with managed PostgreSQL. Account creation, email OTP through Brevo, saved projects, cross-device sync and PDF functionality are implemented.                                                                                           |
| Weather and simulation       | The bundled 2024 climate series is based on Open-Meteo historical weather. Current weather can be retrieved when the service is available. Results are calculated estimates using reviewed inputs.                                                          |
| Example room and bills       | The starter room is an illustrative 30 m² living room in Liwa. Users may enter their own measurements and confirmed bill readings. Tariffs, upgrade costs and equipment assumptions are editable.                                                           |
| Camera and OCR               | Actual processing runs in the browser. Geometric reconstruction is approximate, OCR readings require confirmation, and the 3D layout represents estimated directions and object sizes.                                                                      |
| AI advisor                   | The local advisor works without a provider. Online adapters for Anthropic, OpenAI and Gemini are implemented and credentials have been tested against each provider. Live advisor availability depends on the deployment configuration and provider limits. |
| Smart home and notifications | A Home Assistant bridge and simulator are implemented. Real hardware, remote device control and live push delivery require separate setup and validation. UAE PASS is optional and requires issuer credentials.                                             |
| Estimated impact             | The MVP compares engineering scenarios. Measured energy savings, construction-grade dimensions and verified HVAC sizing require a field study and professional review. Regional analytics are [future work](docs/FUTURE_WORK.md).                           |

## 8. Feasibility and impact

- **What it costs today.** The full system runs on Railway's free plan, and the other services it uses cost nothing at current volume. The heavy work (vision, OCR and simulation) runs on users' devices, so a pilot of hundreds of homes fits Railway's Hobby (USD 5/month) or Pro (USD 20/month) plan. The optional online AI advisor would add per-question API costs.
- **Who benefits.** The example Liwa room saves about 3,100 kWh a year (6,253.7 kWh at the start, 3,124.9 kWh after the changes shown above): about AED 840 for an expatriate household (26.8 fils/kWh) and about AED 210 for a UAE national household (6.7 fils/kWh). For subsidised households the case is comfort, a correctly sized AC and a lower government subsidy, so the long-term payer is most likely a utility or government efficiency programme.
- **Who runs it.** The team during a 2027 pilot in Liwa, Madinat Zayed and Ghayathi; the team with a local partner (municipality, utility or contractor network) to scale up; long term, a utility or government programme as licensee, with the team as technology provider. Households stay free; contractors would pay for saved projects and branded reports.
- **Impact (illustrative).** If 2,500 homes, about 5% of Al Dhafra's roughly 51,700 housing units (SCAD, 2024), applied the example room's changes to one room each, they would save about 7.8 GWh and 2,350 t of CO₂ a year. This is a projection from one modelled room, not a measurement; the pilot replaces it with bill-calibrated savings.
- **Partnership.** No Al Dhafra partnership is in place yet. Approaching one for a letter of interest is part of the [road to implementation](docs/README.md#road-to-implementation).

## 9. Automated test evidence

The documented release checks as of 19 December 2026 passed **119 unit and integration tests and 56 browser tests**, plus type checking, lint and the production web build. An earlier production-container test also passed 51 of 52 browser tests, with the remaining sync test requiring the independent OTP fixture. See the [implementation status](docs/IMPLEMENTATION_STATUS.md) for the environments used.

| Verification                                 | Reproducible evidence                                                                                    |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Mathematical model and reference cases       | [Model tests](packages/model/test)                                                                       |
| Authentication, email and API                | [API tests](apps/api/test)                                                                               |
| Account save, deletion and reconciliation    | [Account storage](apps/web/e2e/account-storage.spec.ts), [cross-browser sync](apps/web/e2e/sync.spec.ts) |
| Linking sign-in methods and account deletion | [API tests](apps/api/test/linking.test.ts), [browser tests](apps/web/e2e/account-linking.spec.ts)        |
| Studio, design, scanning and cooling tools   | [Browser test suite](apps/web/e2e)                                                                       |
| AI tools and fallback                        | [AI tests](packages/ai/evals)                                                                            |

Run checks from the repository root:

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm --filter @riwaq/web build
pnpm --filter @riwaq/web e2e
```

For the market figures, sources and full roadmap, see the [README](docs/README.md). For deeper technical detail, see the [product guide](docs/PRODUCT_GUIDE.md), [code guide](docs/CODE_GUIDE.md), [technology stack](docs/TECHNOLOGY_STACK.md), [hosting plan](docs/HOSTING_PLAN.md) and [production plan](docs/PRODUCTION_PLAN.md).
