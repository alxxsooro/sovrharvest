# SovrHarvest · Crop Rotation Decision Support

A decision-support tool that helps farmers compare crop rotations in **euros and risk**, using decades of **NASA Earth observation data**. Built for the NASA Space Apps Challenge 2026 (Madrid) · Challenge: *Field Shift: Adapting Farms with NASA Data*.

## The problem

Farmers face rising input costs, shifting temperatures, irregular rainfall and declining soil health. Choosing what to plant next is hard, and the long-term effects of a rotation (nitrogen left for the next crop, exposure to drought or frost) are rarely visible when the decision is made.

## What it does

For a given parcel, the tool:

1. Pulls ~40 years of daily climate data from **NASA POWER** (temperature, precipitation).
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

| Source | Use |
|---|---|
| NASA POWER | Daily temperature and precipitation (core dataset) |
| *(optional)* MODIS NDVI via AppEEARS | Vegetation context for the parcels |
| Agronomic literature and public agricultural statistics | Yields, costs, nitrogen credits, subsidies (see `modelo/parametros.py`) |

Planned next steps: SMOS 1 km soil moisture (BEC-CSIC), NASA SMAP, future-climate scenarios (NEX-GDDP-CMIP6), and free parcel selection on a map.

## Project structure
