# SovrHarvest · Crop Rotation Decision Support

A decision-support tool that helps farmers compare crop rotations in **euros and risk**, using decades of **NASA Earth observation data**. Built for the NASA Space Apps Challenge 2026 (Madrid) · Challenge: *Field Shift: Adapting Farms with NASA Data*.

## The problem

Farmers face rising input costs, shifting temperatures, irregular rainfall and declining soil health. Choosing what to plant next is hard, and the long-term effects of a rotation (nitrogen left for the next crop, exposure to drought or frost) are rarely visible when the decision is made.

## What it does

The farmer enters a parcel by its **SIGPAC reference** (or an address) and the crops of the last three campaigns. For that parcel, the tool:

1. Collects its data from **SIGPAC, NASA POWER, NASA IMERG, NASA MODIS and SoilGrids** (see `datos/RECOGIDA_DE_DATOS.md`): slope, ~44 years of daily temperature and rain, NDVI and soil.
2. Turns it into yearly crop-relevant indicators per campaign: autumn rain, spring rain, heat days in May, winter frosts below −8 °C and spring frosts.
3. Evaluates **six legumes** (lentil, pea, chickpea, bitter vetch, lupin and vetch-oat) in a legume–wheat–barley rotation, and the farmer's **current rotation** (wheat, durum wheat, barley, oats, rye, triticale, sunflower or fallow) with the same method.
4. Ranks the legumes by **€/ha over 3 campaigns**, already discounting the risk of bad years, plus the **nitrogen they leave** for the next cereal (valued at the market price of urea).
5. Explains each option: bad years out of the last 15, main risk, a good/fair/poor note for drought, heat, frost, soil and money, what data is missing and what to check with a technician.
6. Checks with the **MODIS satellite** whether the regional climate describes the parcel well (does the parcel get less green in May in dry springs?) and reports it as the **confidence** of the result.

It **supports** the farmer's decision; it does not replace local advice.

Initial use case: dryland cereal farms in Castilla y León, Spain, where fertilizer costs and poor harvests have eroded cereal margins. The method is generic and can be extended to other regions and crops.

## How the recommendation is computed

Transparent rules, not a black box (`motor/engine.py`):

`SIGPAC + POWER + SoilGrids + MODIS → yearly indicators per campaign (motor/adaptador.py) → soil filters (pH, lime, waterlogging) → yield of every crop in every year of the series (normal-year yield × response to that spring's rain, different per crop × losses for the heat, frost, dry autumn or wet spring of that year × soil and slope) → margin per year = yield × price − direct costs → mean of the whole series and the last 15 years → legume–wheat–barley rotation + CAP eco-scheme vs the current rotation, computed the same way → ranking by € including the nitrogen credit → factor notes, explanation and confidence (MODIS NDVI vs spring rain)`

All agronomic parameters, prices, costs and thresholds are at the top of `motor/engine.py` (`LEGUMINOSAS`, `CEREAL`, `CULTIVOS_ROTACION`) with their sources. Values without a source are marked `# estimación` in the code.

## Data and tools

> **Source of truth for data:** [`datos/RECOGIDA_DE_DATOS.md`](datos/RECOGIDA_DE_DATOS.md). It defines the sources, endpoints, pitfalls and what is still unverified. If this README or any other file disagrees with it, that document wins.

| Source | Use |
|---|---|
| SIGPAC (FEGA) | Parcel polygon, area, land use, mean slope, irrigation coefficient (dryland arable only) |
| NASA POWER | Daily Tmax/Tmin, rainfall (since 1981), evapotranspiration, humidity, radiation and wind (~50 km) |
| NASA GPM IMERG | Monthly precipitation (~10 km), needs a free Earthdata account |
| NASA MODIS (MOD13Q1) | NDVI every 16 days (250 m). The engine uses the mean May NDVI (without cloudy images) to compute the confidence of the result. Also readable from an AppEEARS CSV (`ndvi_desde_appeears`) |
| SoilGrids (ISRIC, not NASA) | pH, clay, sand, silt, organic carbon, nitrogen, CEC, bulk density, water retention, 0-30 cm (250 m, modelled) |
| Agronomic literature, public statistics and market prices | Yields (Junta de Castilla y León), crop costs (Universidad de Valladolid for the Junta), grain prices (Segovia and León exchanges), urea price, nitrogen credits (ITACyL), CAP eco-scheme. See `motor/engine.py` |

Planned next steps: summer risk for sunflower, SMOS 1 km soil moisture (BEC-CSIC), NASA SMAP and future-climate scenarios (NEX-GDDP-CMIP6).

## Running the app

One server runs the web and the API (`main.py`):

```
pip install -r requirements.txt
copy .env.example .env          # and paste your Earthdata token (only needed for IMERG)
uvicorn main:app --reload
```

Open **http://localhost:8000/**. API docs at http://localhost:8000/docs.

| Request | What it does |
|---|---|
| `GET /sigpac?provincia=47&municipio=136&poligono=2&parcela=12&recinto=2` | Finds the SIGPAC parcel and starts collecting its data in the background |
| `GET /sigpac/punto?lat=..&lon=..` | Parcel at a point (search by address) |
| `GET /sigpac/ejemplo` | A real dryland arable parcel, for the example button |
| `GET /analyze?referencia=47-136-0-0-2-12-2&rotacion=trigo,cebada,trigo&riego=secano` | Data collection → adapter → engine. Slow sources (IMERG, MODIS) come in `pendientes` until they finish; call again to complete |
| `GET /analyze?lat=..&lon=..` | Without a reference: the invented example data of `contrato/ejemplo.json` |
| `GET /health` | Status and whether data collection is available |

Tests: `pytest` (engine, adapter and API, without network).

### Demo parcels (real SIGPAC references, dryland arable land)

Chosen so that each one shows a different result with real NASA and SoilGrids data:

| Parcel | SIGPAC reference | What it shows |
|---|---|---|
| Tierra de Campos (Valladolid) | `47-136-0-0-2-12-2` | Calcareous soil: pea first, lupin discarded |
| La Armuña (Salamanca) | `37-230-0-0-501-27-1` | Inside the *Lenteja de La Armuña* PGI area: lentil first |
| Campo de Gómara (Soria) | `42-152-0-4-6-26-1` | Vetch-oat forage first (Soria's yields for vetch) |
| Aliste (Zamora) | `49-190-0-0-33-787-3` | Acid soil (pH 6.1): lupin enters the ranking, nothing discarded |

Besides the climate, each legume's yield is adjusted by its relative performance in the province compared with wheat (MAPA Statistical Yearbook 2023, 2022 campaign), and lentil inside the La Armuña PGI area uses the PGI price (Salamanca exchange). The PGI area is approximated with a rectangle around its 34 municipalities, because SIGPAC municipality codes are not INE codes.

## Data collection API (`datos/servidor.py`)

`main.py` uses this module internally, so you do not need to run it separately. It can still be run on its own for testing the data collection.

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

| Path | Who | What |
|---|---|---|
| `main.py` | B | Single server: API (`/sigpac`, `/analyze`) and the web |
| `motor/engine.py` | B | Rule engine: parameters with sources, risks, ranking, factor notes, confidence |
| `motor/adaptador.py` | B | Turns the data collection output (A) into the contract blocks: yearly indicators, soil, SIGPAC, NDVI |
| `datos/recogida.py`, `datos/servidor.py` | A | Data collection from SIGPAC, NASA POWER, IMERG, MODIS and SoilGrids |
| `datos/RECOGIDA_DE_DATOS.md` | A | Data sources, endpoints and pitfalls (source of truth for data) |
| `frontend/` | C | Web (HTML, CSS, JavaScript and Leaflet) |
| `contrato/` | A, B, C | Data contract between the three parts (`README.md`, `DATOS_FUENTES.md`) and invented example data |
| `tests/` | B | Tests (`pytest`) |
| `test_motor.py` | B | Prints the engine result for the example data (`python test_motor.py`) |
