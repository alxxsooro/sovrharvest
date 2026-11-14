# Field Shift · Crop Rotation Decision Support

A decision-support tool that helps farmers compare crop rotations in **euros and risk**, using decades of **NASA Earth observation data**. Built for the NASA Space Apps Challenge 2026 (Madrid) · Challenge: *Field Shift: Adapting Farms with NASA Data*.

## The problem

Farmers face rising input costs, shifting temperatures, irregular rainfall and declining soil health. Choosing what to plant next is hard, and the long-term effects of a rotation (nitrogen left for the next crop, exposure to drought or frost) are rarely visible when the decision is made.

## What it does

For a given parcel, the tool:

1. Collects the parcel and its data from **SIGPAC, NASA POWER, IMERG, MODIS and SoilGrids** (see `datos/RECOGIDA_DE_DATOS.md`): temperature, precipitation, NDVI and soil.
2. Turns it into crop-relevant indicators: autumn rain, spring rain, heat days at flowering, late frosts.
3. Simulates three rotations over every historical 3-year cycle: the farmer's **current rotation** and **two alternatives with legumes** (pea, vetch-oat), including the nitrogen credit legumes leave for the following cereal.
4. Compares them on **average margin (€/ha/year)**, **worst-case years**, and **nitrogen purchased**.
5. Gives a recommendation weighted by the farmer's priority (profitability, lower risk, soil improvement), with an explanation, the evidence behind it, what information is missing, and a reminder to check with a local technician.

It **supports** the farmer's decision; it does not replace local advice.

Initial use case: dryland cereal farms in Castilla y León, Spain, where fertilizer costs and poor harvests have eroded cereal margins. The method is generic and can be extended to other regions and crops.

## How the recommendation is computed

Transparent rules, not a black box:

`daily climate → period/scenario → yearly indicators → yield factor per crop (1.0 / 0.7 / 0.4) → sliding 3-year rotation cycles with nitrogen credit → €/ha per cycle → mean, worst-case (P10), loss probability → priority-weighted ranking → "keep current rotation" rule → confidence → explanation`

All agronomic parameters, prices and thresholds live in `modelo/parametros.py` with their sources. Anything without a source is labelled as an estimate in the app.

## Data and tools

> **Source of truth for data:** [`datos/RECOGIDA_DE_DATOS.md`](datos/RECOGIDA_DE_DATOS.md). It defines the sources, endpoints, pitfalls and what is still unverified. If this README or any other file disagrees with it, that document wins.

| Source | Use |
|---|---|
| SIGPAC (FEGA) | Parcel polygon, area, land use, mean slope, irrigation coefficient (dryland arable only) |
| NASA POWER | Daily Tmax/Tmin, rainfall (since 1981), evapotranspiration, humidity, radiation and wind (~50 km) |
| NASA GPM IMERG | Monthly precipitation (~10 km), needs a free Earthdata account |
| NASA MODIS (MOD13Q1) | NDVI every 16 days (250 m): spring maximum, peak date, campaign start and campaign NDVI integral |
| SoilGrids (ISRIC, not NASA) | pH, clay, sand, silt, organic carbon, nitrogen, CEC, bulk density, water retention, 0-30 cm (250 m, modelled) |
| Agronomic literature and public agricultural statistics | Yields, costs, nitrogen credits, subsidies (see `modelo/parametros.py`) |

Planned next steps: SMOS 1 km soil moisture (BEC-CSIC), NASA SMAP, future-climate scenarios (NEX-GDDP-CMIP6), and free parcel selection on a map.

## Data collection API (`datos/servidor.py`)

A small FastAPI wrapper around `datos/recogida.py` so a frontend or teammate can request a parcel by its SIGPAC reference. It returns the fast sources first and keeps collecting the slow ones in the background.

```
pip install fastapi uvicorn requests h5py
cd datos
uvicorn servidor:app --port 8000
```

(`fastapi` defines the endpoints, `uvicorn` is the server that runs them; you must run it from `datos/` because `servidor.py` imports `recogida`.)

| Request | What it does |
|---|---|
| `GET /recinto/{referencia}` | Looks up SIGPAC, launches the four sources in parallel, waits up to `?espera=25` seconds for POWER and SoilGrids, and answers with whatever is ready |
| `GET /recinto/{referencia}/estado` | Lightweight status of each source, for polling |
| `GET /recinto/{referencia}?refrescar=true` | Restarts the collection |

Example: `curl "http://localhost:8000/recinto/47-136-0-0-2-12-2"`.

Each source in `fuentes` has `estado`: `pendiente`, `ok` or `error`. Repeat the call until `completo` is `true`. IMERG and MODIS are the slow ones (minutes; MODIS ~50 s per date). Raw responses are not returned; they are saved in `salida/{referencia}/{fuente}_bruto.json`. Non-dryland or non-arable parcels come back as `descartado` with the reasons.

Notes: IMERG needs the `EARTHDATA_TOKEN` environment variable (without it, only that source reports an error). Jobs are cached in memory, so a restart loses them. Years default to 2015 through last year (`DESDE`/`HASTA` in `servidor.py`).

## Project structure
