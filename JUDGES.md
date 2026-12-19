# Riwaq | Working MVP for the Tatweer Hackathon

Riwaq helps households and building designers in Al Dhafra understand cooling demand and compare practical ways to reduce electricity bills, peak demand and operating emissions. Residents can explore changes to an existing home, and designers can compare alternatives before construction.

## 1. See the working application

| Demonstration       | Open                                                                       |
| ------------------- | -------------------------------------------------------------------------- |
| Full hosted system  | [Riwaq on Railway](https://tatweerhackathon-production.up.railway.app/)    |
| Guided tour         | [Start the tour](https://tatweerhackathon-production.up.railway.app/?tour) |
| Guest-only fallback | [GitHub Pages demo](https://fadilimran.github.io/TatweerHackathon/)        |

Select **Continue as guest** for immediate access or **Take the guided tour** for a walkthrough of the features. A username and password or an email one-time code provides access to the hosted account features.

### Demonstration itinerary

| What to try                                                                      | What should happen                                                                                                                                                                                                                                 |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home cooling                                                                     | Start with the example room in Liwa. Increase the thermostat setting and compare the electricity, AED cost, CO₂ and condensate estimates with the original plan. Try shading or the recommended upgrade package.                                   |
| Scan my room                                                                     | Upload a room photo or record a short, slow camera pan. Review the suggested inputs, confirm them and explore the 3D representation. Edit the geometry or furniture placement if needed.                                                           |
| My rooms                                                                         | Add a second room, set its relationship to the first, then open the whole-home plan and compare combined cooling demand.                                                                                                                           |
| [Building Design Lab](https://tatweerhackathon-production.up.railway.app/design) | Select a site in Al Dhafra, compare the four building orientations, modify glazing or shading, move the sunlight slider and save a design alternative.                                                                                             |
| Cooling tools                                                                    | Open Monthly use, Solar, Upgrade costs, Bills & rates or Heat & peaks. Change an input and observe the recalculated results.                                                                                                                       |
| Ask Riwaq                                                                        | Ask “What if I set the AC to 26°C?” in English or Arabic. Review the suggested scenario and apply it to see its effect. The local advisor works in guest mode. Online provider answers require a signed-in, synced room and provider availability. |
| Accounts and reports                                                             | Sign in, edit a room, open the account's saved projects, and sign in using a second browser to retrieve it. Chat history can be deleted selectively or cleared. Download or print a report.                                                        |

### Visual evidence

![Live Home Cooling studio with the thermostat changed](docs/judges-evidence/studio.png)

The live Liwa example shows the plan at 24.5°C with exterior shading and an inverter AC enabled. The model estimates annual cooling electricity of 3,124.9 kWh and a cost of AED 843.7, compared with its starting assumptions.

![Live Building Design Lab with the North orientation selected](docs/judges-evidence/design-lab.png)

For the illustrative 280 m² Liwa building, the model estimates 46,023 kWh/year facing north versus 48,780 kWh/year facing west with the same floor plan. The orientation comparison reports an estimated difference of about 2,758 kWh/year.

![Refining objects identified by a live room scan](docs/judges-evidence/scan.png)

The scan used the repository's [example room image](apps/web/public/assets/living.png). The actual vision pipeline analysed it, created a cooling plan and exposed detected objects for correction in the 3D refinement dialog.

These screenshots were taken from the deployed Railway application on 19 December 2026, using the supplied example data. The interactive demo lets judges reproduce the changes themselves. The MVP is browser-based software and needs only a phone or computer. Smart-home controls are optional, and physical Home Assistant equipment is outside the demonstrated deployment.

## 2. How it works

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

## 3. Technical notes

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

## 4. Novelty and relevance to Al Dhafra

Our contribution combines existing computer-vision and web technologies with a shared cooling model and practical design tools.

- **A room becomes an editable cooling scenario.** A photo or video provides starting assumptions that the user can correct. The thermal model connects these assumptions to electricity, cost and environmental outcomes. Try Scan my room, then adjust the cooling settings.
- **Climate-specific comparisons for existing and future homes.** The model evaluates hourly weather, envelope conduction, solar gains, infiltration, occupancy and cooling schedules. The Design Lab adds building orientation, glazing, insulation, shading and a warmer-climate sensitivity scenario. It also estimates the impact of traditional Emirati passive design options, such as barjeel wind towers, mashrabiya screens and shaded riwaq colonnades. Try the four orientations at a site in Al Dhafra.
- **Recommendations backed by calculations.** The local advisor and the online tool-backed advisor use the same model as the studio. Upgrade packages rerun the combined scenario, and the financial tools compare estimated energy savings against editable costs.
- **Privacy and accessibility.** Arabic and English, guest access, browser-side media processing and an installable app reduce barriers to trying the system. The model can run offline after its assets have been cached.

## 5. What is real and what uses sample or simulated data

| Capability                   | Evidence and scope                                                                                                                                                                                                                                          |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hosted application           | Live Railway service with managed PostgreSQL. Account creation, email OTP through Brevo, saved projects, cross-device sync and PDF functionality are implemented.                                                                                           |
| Weather and simulation       | The bundled 2024 climate series is based on Open-Meteo historical weather. Current weather can be retrieved when the service is available. Results are calculated estimates using reviewed inputs.                                                          |
| Example room and bills       | The starter room is an illustrative 30 m² living room in Liwa. Users may enter their own measurements and confirmed bill readings. Tariffs, upgrade costs and equipment assumptions are editable.                                                           |
| Camera and OCR               | Actual processing runs in the browser. Geometric reconstruction is approximate, OCR readings require confirmation, and the 3D layout represents estimated directions and object sizes.                                                                      |
| AI advisor                   | The local advisor works without a provider. Online adapters for Anthropic, OpenAI and Gemini are implemented and credentials have been tested against each provider. Live advisor availability depends on the deployment configuration and provider limits. |
| Smart home and notifications | A Home Assistant bridge and simulator are implemented. Real hardware, remote device control and live push delivery require separate setup and validation. UAE PASS is optional and requires issuer credentials.                                             |
| Estimated impact             | The MVP compares engineering scenarios. Measured energy savings, construction-grade dimensions and verified HVAC sizing require a field study and professional review. Regional analytics are [future work](docs/FUTURE_WORK.md).                           |

## 6. Test evidence and feasibility

The team tested the first-visit experience and real email-code delivery during development. That experience informed the dedicated sign-in screen, guest entry, automatic saving and retrieval, and history controls. Wider household testing and a monitored field pilot are the next validation steps.

The documented release checks as of 19 December 2026 passed **119 unit and integration tests and 56 browser tests**, plus type checking, lint and the production web build. An earlier production-container test also passed 51 of 52 browser tests, with the remaining sync test requiring the independent OTP fixture. See the [implementation status](docs/IMPLEMENTATION_STATUS.md) for the environments used.

| Verification                               | Reproducible evidence                                                                                    |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Mathematical model and reference cases     | [Model tests](packages/model/test)                                                                       |
| Authentication, email and API              | [API tests](apps/api/test)                                                                               |
| Account save, deletion and reconciliation  | [Account storage](apps/web/e2e/account-storage.spec.ts), [cross-browser sync](apps/web/e2e/sync.spec.ts) |
| Studio, design, scanning and cooling tools | [Browser test suite](apps/web/e2e)                                                                       |
| AI tools and fallback                      | [AI tests](packages/ai/evals)                                                                            |

Run checks from the repository root:

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm --filter @riwaq/web build
pnpm --filter @riwaq/web e2e
```

The initial hosted system runs as one application service plus PostgreSQL, and a guest demo can be used free of charge. Most computation is performed on the user's device. Cloud hosting and AI usage are the main operating expenses, so a small team can maintain a pilot with provider limits and a modest hosting plan. Residents and designers benefit from more accessible cooling decisions. A local housing or energy organisation could support a future pilot with representative buildings, bills and domain expertise.

For deeper technical detail, see the [product guide](docs/PRODUCT_GUIDE.md), [code guide](docs/CODE_GUIDE.md), [technology stack](docs/TECHNOLOGY_STACK.md), [hosting plan](docs/HOSTING_PLAN.md) and [production plan](docs/PRODUCTION_PLAN.md).
