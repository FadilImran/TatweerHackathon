# Riwaq product guide

Riwaq is a cooling-planning web app for homes and building concepts in the UAE. It lets a resident or designer compare a baseline with proposed changes using the same room, climate assumptions and reporting period. The app estimates the effects of changes such as a different thermostat setting, exterior shading, glazing, insulation and AC efficiency.

## Start a cooling plan

1. In the [GitHub Pages demo](https://fadilimran.github.io/TatweerHackathon/), choose **Take the guided tour** or **Continue as guest**; accounts need the full system, which runs [online](https://tatweerhackathon-production.up.railway.app) or on your computer. Its sign-in page also offers **Take the guided tour**. In the full system, open the app and sign in with a username and password or an emailed code, or choose **Continue as guest**. Use **Account & sync** in the footer whenever you want to sign in later. To see everything Riwaq can do, select **Demo tour** in the footer. The guided walkthrough highlights each feature in turn. Once signed in, select your name at the top of the page to see your account, change your display name or sign out. There you can also add the missing sign-in method to the same account: **Add email** sends a code to confirm the address, and **Set username and password** adds a password login. An email or username that already belongs to another account is refused; accounts are never merged. **Delete account** removes the account and everything saved in it after you confirm.
2. Start with the example living room or create a room manually. Set the weather location and enter the room dimensions, window area and orientation, operating hours, occupants, equipment and cooling settings.
3. Compare the plan and baseline. Try one change first, then compare a combined package. Keep the baseline as the reference unless you deliberately set a new one.
4. Review monthly electricity, peak demand, estimated cooling costs, operating emissions, condensate and equipment sizing. Export or share the room settings if someone else needs to review the assumptions.

## What each part of the app does

| Area | What you can do | How to interpret it |
| --- | --- | --- |
| **Home cooling** | Adjust the room and compare baseline and plan. Review the suggested upgrade order, running costs, hourly schedule and nominal AC sizing. | Compare changes within the same assumptions. Tariff and carbon inputs are configurable estimates. |
| **Scan my room** | Capture or upload a photo or video, review suggested attributes and correct the room inputs. Mark room boundaries yourself in a longer walkthrough. | The scan uses visible features to propose inputs. Confirm dimensions, orientation, materials and equipment. |
| **My rooms** | Review room cards, connect adjacent rooms and see whole-home totals. Change shared-wall relationships and walk through the approximate layout. | Adjacency affects the simulation. The 3D layout is a schematic reconstruction. |
| **Design lab** | Create a design baseline, compare orientations and edit glazing, insulation and site shading. Try passive design options and a warmer-weather sensitivity case. | Saved alternatives are design studies, saved with a signed-in project. A site photo or drawing helps inform editable assumptions. |
| **Solar and upgrade costs** | Compare rooftop PV and optional battery capacity against hourly cooling demand. Edit upgrade prices and compare simple payback. | Financial results use the chosen tariff, costs and model assumptions. PV generation and the share used for cooling are separate outputs. |
| **Bills & rates** | Read a kWh value from a bill image in the browser, confirm it, log a reading and compare it with the modeled result. | Check the value, billing period and what the bill covers before calibrating. A later change in use or weather can affect comparisons. |
| **Ask Riwaq** | Ask cooling questions in English or Arabic. The local advisor interprets common scenarios. A signed-in user with a synced room can opt into online AI when configured. | The advisor proposes changes and explains estimates. Apply a suggestion yourself after reviewing it. Browser speech recognition may use an online service. |
| **Sun camera, heat and peaks** | Inspect the modeled sun path, compare peak-hour schedules and explore an outage scenario. | These are exploratory tools. The outage view uses modeled temperatures and does not provide an emergency decision or alert. |
| **Sharing and reports** | Share room settings or import a room JSON file. Print the local report. Connected services can also request a server-generated PDF when configured. | Shared room settings exclude captured media and bill data. A camera QR opens the recorder. |
| **Connected services** | Pair a Home Assistant bridge, work with cooling schedules and meter readings, and set up notifications where services are configured. | This requires compatible hardware and a separately configured bridge. Verify applied schedules on the device. |

## Where your data goes

- **In this visit.** Guests keep projects, scan media, bills and chats in memory. Scans are analysed on your device. For everyone, the video, photos, sampled frames, crops, panorama and wall photos stay in memory only and are gone on reload. They are never saved to the account or the device. Bill recognition processes the image locally.
- **In your account.** Edits to rooms, saved designs and entered readings automatically save while signed in. Each scanned room also saves an image-free 3D layout: object types, directions, distances, sizes, colours and any moved positions, as numbers and labels only. After a reload or on another device the room returns as a 3D model with its results, but the photo-based views (Inside, Walls, Panorama) are not available. Open **Account & sync** to retrieve or delete projects and chats. Media and exact custom pins stay out of saved projects. A nearby preset represents a custom location when saved.
- **To online services.** Requests for live weather use rounded coordinates through the API. Map tiles and place search use their respective online services. Optional online advisor questions go through the Riwaq API to the configured AI provider. Signed-in advisor exchanges save to account history. Use **Chat history** to delete selected exchanges or clear the history.
- **When offline.** Previously cached app assets, the supplied climate data and local tools remain available. Vision and OCR assets are cached after first use, so run those tools online before relying on them offline. Live weather, account sign-in, cloud chat and remote device features need their services to be reachable.

## Reading the estimates

Annual results use 8,784 hours from the bundled 2024 weather series. Monthly results add the modeled hours for that month. The daily display can represent an average, while the forecast-based schedule serves a separate planning purpose. Power, energy and cost answer different questions. Check whether a screen reports a peak in kW, energy in kWh, or cost in AED before comparing figures.

The model is useful for comparing scenarios under consistent assumptions. Actual cooling and electricity use depend on the building, installed equipment, operating habits and weather. Treat nominal AC capacity and placement as screening estimates for discussion with an HVAC professional. See the [model assumptions and demo walkthrough](README.md#model-and-limits) and the [code guide](CODE_GUIDE.md#cooling-model-and-weather).
