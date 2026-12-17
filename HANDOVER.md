# Handover: React migration, Phase 2

> **Completed.** All four groups (2a–2d) were merged into `riwaq-system`. The merge also deleted the temporary bridge, `app/legacy.tsx`. This guide is kept as a record. For current conventions, see [AGENTS.md](AGENTS.md); for the work log, see [docs/TASK_LOG.md](docs/TASK_LOG.md).

This guide covers the second phase of moving the Riwaq web app to React. You can work from it without any earlier conversation. Read [AGENTS.md](AGENTS.md) for the repository conventions first.

## Where things stand

- **The core is in React.** Phase 1 is merged on branch `riwaq-system`. The studio core runs on React: a zustand store, React dialogs and the Studio page. The old `apps/web/src/app/studio.js` is gone. The scan, 3D-scene and translation engines are now TypeScript.
- **The rest runs through a bridge.** The remaining feature modules still build HTML strings and are wired in through a temporary bridge, [apps/web/src/app/legacy.tsx](apps/web/src/app/legacy.tsx). Its header comment lists every bridge export, which module uses it, and what converted code should use instead. Read it before you start.
- **Every check passes on `riwaq-system`:** typecheck, lint, 86 unit tests, the web build and 26 Playwright tests.

## Who does what

| Group | Owner | Files to convert | Approximate size |
| --- | --- | --- | --- |
| **2a. Design lab** | Codex | `apps/web/src/routes/design/index.js` | 650 lines |
| **2b. Tools strip** | Codex | `features/impact`, `features/sunpath`, `routes/advisor/index.js`, `routes/bills`, `routes/connect/index.js` | 900 lines |
| **2c. Rooms, location, sharing and install** | Codex | `routes/rooms/render.js`, `routes/rooms/RoomList.tsx`, `features/house`, `features/location`, `features/sharing`, `lib/offline.js` | 775 lines |
| **2d. Room advice, schedule and recorder** | Claude | `features/advice`, `features/schedule`, `features/scan/capture.js` | 380 lines |
| **Merge and Phase 3 clean-up** | Claude | Merges each branch, then deletes the bridge | Not applicable |

All paths in the table are under `apps/web/src/`. Groups 2a, 2b and 2c are independent and can run in parallel, one branch each. Run them one at a time if you prefer. Claude merges each branch into `riwaq-system` as it is finished and checks it.

## Rules for every group

1. **Branch and folder.** Branch from `riwaq-system` and work in your own git worktree, so groups never share a folder. Use these names.

   ```sh
   git worktree add ../riwaq-2a -b phase-2a-design riwaq-system
   git worktree add ../riwaq-2b -b phase-2b-tools riwaq-system
   git worktree add ../riwaq-2c -b phase-2c-rooms riwaq-system
   ```

   Open the new folder in its own VS Code window. Run `npm.cmd exec --yes --package=pnpm@10.32.1 -- pnpm install --frozen-lockfile --prefer-offline` in it once.

2. **What "converted" means.**
   - Each part of the interface is a React component in a `.tsx` file.
   - Nothing builds HTML strings or sets `innerHTML`.
   - Nothing uses `<i data-lucide>` icons or `createIcons`. Use `lucide-react` through [app/Icon.tsx](apps/web/src/app/Icon.tsx).
   - Clicks use `onClick` handlers instead of `data-action`. Dialogs use `openDialog`, `closeDialog` and `onDialogClose` from [app/dialog.tsx](apps/web/src/app/dialog.tsx), not `dialog()`.
   - Shared state, saving and re-rendering come from [app/store.ts](apps/web/src/app/store.ts) and [app/commands.tsx](apps/web/src/app/commands.tsx).
   - Form fields use [app/fields.tsx](apps/web/src/app/fields.tsx), and formatting uses [app/format.ts](apps/web/src/app/format.ts).
   - The converted module's old `.js` file is deleted.

3. **Imperative libraries stay imperative.** Three.js, Leaflet, the camera and the vision pipeline stay as they are. Wrap them in a component with a ref and effects. [routes/studio/Visual.tsx](apps/web/src/routes/studio/Visual.tsx) (`TwinCanvas`) is the pattern to follow.

4. **Behaviour stays the same.**
   - Keep the same text, CSS classes and element IDs, because the styles in `apps/web/src/styles/` depend on them.
   - Keep the selectors used by `apps/web/e2e/*.spec.ts`. React buttons may keep a `data-action` attribute purely as a test selector.
   - Arabic is handled by an on-page translator, `apps/web/src/i18n.ts`, which rewrites text nodes. Do not convert strings to i18next keys. Mark user data, such as names, with `translate="no"` where the old code did.

5. **Tests first.** Before converting, add Playwright tests in `apps/web/e2e/<group>.spec.ts` for the behaviour you are about to touch. Run them against the unchanged code, commit them, then convert and run them again. The existing [e2e/studio.spec.ts](apps/web/e2e/studio.spec.ts) shows the style.

6. **The bridge.** Remove only your own entries from `app/legacy.tsx`: your module's `initLegacy()` wiring and the deps only it used. Leave other entries alone, even if they look unused. Update the matching line in the header comment. Keep edits to shared files (`legacy.tsx`, `commands.tsx`, `StudioPage.tsx`, `Layout.tsx`) small and local to make merges easy.

7. **Out of bounds.** Do not edit `docs/TASK_LOG.md` (Claude maintains it), other groups' files, the engines (`features/twin/scene.ts`, `features/scan/{vision,geometry,reconstruction}.ts`, `workers/*`) or anything outside `apps/web` unless the group notes say so. If you have to, keep it minimal and mention it in your report.

## Commands

Run these from the worktree root. pnpm is not on PATH on this machine, so prefix every `pnpm` command with `npm.cmd exec --yes --package=pnpm@10.32.1 --`.

| Check | Command |
| --- | --- |
| Types | `pnpm typecheck` |
| Lint | `pnpm lint` |
| Unit tests | `pnpm test` (86 tests) |
| Build | `pnpm --filter @riwaq/web build` |
| Browser tests | Build first, then `pnpm --filter @riwaq/web e2e --reporter=line` |
| Format | `pnpm exec prettier --write <files>` |

Browser tests need these environment variables. Each group has its own ports, so parallel runs do not collide.

| Variable | 2a | 2b | 2c |
| --- | --- | --- | --- |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` | `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe` | same | same |
| `E2E_PORT_BASE` | `3700` | `3800` | `3900` |
| `E2E_WEB_PORT` | `4773` | `4873` | `4973` |

In PowerShell, set them like this: `$env:E2E_PORT_BASE = "3700"`.

**Do not use ports 3000 or 5173.** The owner runs the app there with `pnpm local`. Never stop processes you did not start.

## Group notes

### 2a. Design lab: `routes/design/index.js`

- **Today.** `createDesigner(deps)` renders the whole `/design` page into a legacy container, hosted by `<LegacyPage page="design">` in [routes/design/DesignPage.tsx](apps/web/src/routes/design/DesignPage.tsx).
- **What the page contains.**
  - Site and building survey uploads, run through `RoomScan` from `features/scan/vision`.
  - The assumed geometry, glazing per side, shading, insulation, roof, air changes and schedule inputs.
  - Four orientations to compare, and saved design alternatives.
  - A 3D building preview (`RiwaqScene` in building mode) with the sun and shadow slider.
  - The impact panel, with the period switch.
- **Target.** `DesignPage` renders React components directly.
  - **Impact panel.** Use `<ImpactPanel>` and `<Sunlight>` from `routes/studio/`. Set `useStudio().impact` the way `showImpact` does today, so the mobile impact bar keeps working.
  - **3D preview.** Wrap the building scene like `TwinCanvas`.
  - **Tools strip.** The design page shows the tools strip from 2b. Keep hosting it with `<LegacyHtml>` until 2b is merged. Whichever of 2a and 2b merges second replaces it with `<ToolStrip/>`.
- **Already tested.** `e2e/studio.spec.ts` covers Save design, the period switch and the site dialog on the design page. Add tests for survey upload with a fixture image, the orientation comparison, editing and deleting alternatives, and the 3D sun slider.

### 2b. Tools strip: `features/impact` and the tools it opens

- **Today.**
  - `createInsights(deps)` returns `bar()`, the HTML for the tool buttons below the studio and design pages, and `open(tool)`, which opens each tool's dialog.
  - The tools are Monthly use, Solar, Upgrade costs, Bills and rates, Heat and peaks, AC health, Sun camera (`features/sunpath`), Ask Riwaq (`routes/advisor/index.js` with [stream.ts](apps/web/src/routes/advisor/stream.ts)), and Smart home (`routes/connect/index.js`).
  - The strip is hosted by `<LegacyHtml>` in [StudioPage.tsx](apps/web/src/routes/studio/StudioPage.tsx).
- **Target.** A `<ToolStrip/>` component plus one React dialog component per tool.
  - **Sun camera.** Keep the device-orientation and camera code imperative behind a ref.
  - **Bills OCR.** Keep using `workers/ocr.worker`.
  - **Ask Riwaq.** Keep its streaming behaviour and the account chat history.
  - **Smart home.** It talks to the Home Assistant bridge. See `docs/bridge/README.md`. Test it with `LOCAL_SIMULATE_BRIDGE=true`, or mock the requests in Playwright.
- **Already tested.** The existing tests cover bill OCR caching and "React cooling switches". Add a test per tool that opens it, changes an input and checks the result, plus the package and "apply all" flow.

### 2c. Rooms, location, sharing and install

- **Today.**
  - **Rooms page (`/rooms`).** `routes/rooms/render.js` and `RoomList.tsx`, which still mount with `createRoot` and `flushSync`, and `features/house`, which places the connected rooms and offers Walk inside and the door labels.
  - **Location picker.** `features/location`, built on Leaflet. It is opened from the header and the design lab, and also handles automatic location on first visit.
  - **Sharing.** `features/sharing`: share as JSON or QR, import from a file, and `#share=` links.
  - **Install.** `lib/offline.js`, the install dialog.
- **Target.**
  - **Rooms.** A React rooms page with no `createRoot` or `flushSync`. Use `<ImpactPanel>` and `<FloorPlan>` from `routes/studio/`, then delete the bridge's string copies of `figures` and `floorPlan` once nothing uses them.
  - **Location.** Keep the Leaflet map imperative behind a ref.
  - **Sharing.** Keep the import validation in `routes/rooms/data.ts` (`importData`, `shareData`), which is already TypeScript and tested.
- **Already tested.** The existing tests cover multiple rooms with a shared wall, the whole-home plan, and opening the share, location and install dialogs. Add tests for the side selector, deleting a room, walking between rooms, a share export and import round trip, an invalid import file, choosing a city and a coordinate, and dragging the map pin (mock the tile requests).

### 2d. Advice, schedule and recorder (Claude)

`features/advice` (recommendations and the AC information dialog), `features/schedule` (the day plan under the studio and the forecast request) and `features/scan/capture.js` (the in-app recorder and the large QR dialog).

## Definition of done for each group

- [ ] The group's `.js` UI files are deleted and replaced by `.tsx` components that follow rule 2.
- [ ] The group's entries are gone from `app/legacy.tsx`, and its header comment is updated.
- [ ] The new Playwright tests passed before the conversion and pass after it.
- [ ] `typecheck`, `lint`, `test` (86 or more), `build` and the full Playwright suite (26 or more) all pass in the worktree.
- [ ] The work is committed on the group's branch in logical commits: tests first, then the conversion. Do not push, and do not merge into `riwaq-system`.

## Reporting back

When a group is done, tell the owner, who will pass it to Claude to merge. Include:
- the branch name and commit list
- what was converted and any files deleted
- the test counts for unit and browser tests
- any visible behaviour or selector changes
- edits to shared files
- anything left undone
