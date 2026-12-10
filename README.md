# Falaj

A browser-based daily irrigation planner for the Tatweer Hackathon. Six example plots across three farms in Liwa Oasis share a freshwater source and a brackish source. Farm A grows date palms and grain barley, Farm B grows tomatoes and cucumbers, and Farm C grows peppers and lettuce. Plantings, parcel locations and water supplies are illustrative.

The crop selector fills in the irrigation-water conductivity reference from FAO Table 4, using the ECw column for 100% yield potential. Growers can enter a plot-specific limit. Each farm’s brackish percentage is its total brackish volume divided by its total delivered irrigation. Earlier saved scenarios open as date palm plots with their original limits. [FAO crop salinity data](https://www.fao.org/4/T0234e/T0234E03.htm)

## Run

Open `index.html` directly in a modern browser. For a stable browser-storage origin during development, run the following command from this folder and open `http://localhost:8000`.

```shell
python -m http.server 8000 --bind 127.0.0.1
```

The dashboard runs entirely in the browser. A static host can serve `index.html`, `styles.css`, `app.js`, `model.js`, `field-map.js` and `mark.svg` together in the same directory. There is no build step, API key or backend. Scenario edits persist in the current browser when storage is available. CSV export downloads the displayed plan.

## Model

The inputs are daily source capacities and plot demands in m³, and source conductivity and plot irrigation-water limits in dS/m. The model uses volume-weighted conductivity as a first approximation.

1. Exclude any plot whose limit is below the fresher source EC. Exclude zero-demand plots from the shared blend calculation.
2. When the source ECs differ, calculate each eligible plot's minimum freshwater fraction as `max(0, (brackishEC - plotLimit) / (brackishEC - freshEC))`. Equal-EC sources can substitute freely for eligible plots.
3. The tailored method uses individual fractions. The uniform method uses the highest required fraction across eligible plots.
4. First maximize equal proportional fulfillment of eligible demand, respecting the freshwater cap and combined supply cap. Then minimize freshwater use at that coverage, substituting fresh water wherever necessary to stay within the brackish cap.
5. Compare actual freshwater withdrawals at equal delivery. If delivery differs, report the extra demand met instead.

Supply limits are shared across the farms. The model assumes water can be mixed and delivered independently to each plot. It does not simulate root-zone salinity, leaching, drainage or yield. Field use would require local measurements, validated irrigation-water limits and confirmation of shared access.

## Verify the allocation model

```shell
node --test model.test.js
```
