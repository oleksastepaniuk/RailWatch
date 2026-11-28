# RailWatch

RailWatch is a project for the **12th CASSINI Hackathon**, under Challenge #2, Space-enabled crisis response and civil resilience.

The project explores whether Copernicus Sentinel-1 observations can help railway operators prioritize inspections after an earthquake. The goal is to combine satellite measurements of ground movement with railway geometry and seismic context, then present candidate inspection locations with the supporting evidence and gaps in coverage.

## Project layout

- `ml/` holds the Python environment and will house geospatial processing and analysis.
- `web/` holds the project site and interactive inspection briefing published on GitHub Pages.
- `docs/` is reserved for project notes and research.

## Environments

Use Python 3.11 and uv for the analysis workspace. From the repository root, run:

```sh
cd ml
uv sync
```

This creates `ml/.venv`. Add analysis dependencies as needed with `uv add`.

The web workspace uses Node.js 24 and Vite, matching BogSignal. From the repository root, run:

```sh
cd web
nvm use
npm ci
```

Run `npm run dev` to preview the site and `npm run build` to build it into `web/dist/`. The page has a regional map of shaking, railways and field records, the Şekeroba inspection briefing with charts linked to the route map, and a summary of the research reports. The example data is in `web/public/data/sekeroba/` and the field damage catalog in `web/public/data/catalog/`. Map tiles come from Esri's Dark Gray Canvas, which needs no API key. The Pages workflow in `.github/workflows/pages.yml` publishes builds from `main` when the repository uses GitHub Actions as its Pages source. See [the app handoff](docs/inspector-app-handoff.md) for the dataset contract.

See [Reproduce the inspector report](docs/reproduce-inspector-report.md) for the analysis commands and asset export. The [research reports](docs/research/README.md) document the measurements, validation cases, and wider coverage audits.
