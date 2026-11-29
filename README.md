# LabPlotLib Sidebar

A VS Code activity-bar sidebar for a plotting-first LabPlotLib catalogue. Each
card shows a small SVG plot preview, the function name, required and optional
parameters, and actions for insertion and copying the import.

## Getting started

1. Install the packaged VSIX with **Extensions: Install from VSIX**, or open
   this extension's folder in VS Code and press **F5** to launch an Extension
   Development Host.
2. Open a Python file, then select the LabPlotLib icon in the activity bar.

The sidebar loads the packaged catalogue immediately. Browsing and inserting
do not require Python, the Python extension, or LabPlotLib to be installed. To
inspect the API currently installed in the selected Python environment, run
**LabPlotLib: Refresh Catalogue from Current Python Installation** from the
Command Palette (`Ctrl+Shift+P`) or select the refresh button. The extension
does not probe Python automatically.

The bundled catalog is generated from LabPlotLib 0.16.0 at commit
`2ba1cdbfb4d37f6107db122e274fb97d5c5a7940`. Run
**LabPlotLib: Use Packaged Catalogue** to discard an installed-environment
refresh for the current extension session.

## Inserting snippets

- **Plotting first:** the Plotting collection opens by default. Switch
  collections to inspect fitting, measurement, electronics, dimensions,
  methods, styling, SI units, and constants.
- **Compact parameters:** required parameter chips are always included in an
  inserted call. Check an optional parameter chip to include it.
- **Plot previews:** line, scatter, fit, bands, error-bar, Bode, and generic API
  cards have lightweight SVG previews that work offline.
- **Import controls:** copy an import without changing the editor, or enable
  **Add import before insertion** to include it with a call.
- Check **Add import statement** to insert the matching import immediately
  before the snippet at the cursor. An identical import line already in the
  document is not inserted again.

Run the inserted code in an environment with `labplotlib` installed:
`python -m pip install labplotlib`.

## Development

Run the JavaScript tests with `npm test`. To package the extension for local
installation, use `npx @vscode/vsce package` and install the resulting VSIX via
VS Code's **Extensions: Install from VSIX** command.

The catalog is pinned to the LabPlotLib version and source commit shown above.
With that LabPlotLib version installed in the selected Python environment,
regenerate and verify it with:

```powershell
python src/catalog.py --output src/default-catalog.json
python src/catalog.py --check
```

When updating the catalog, change both pins in `src/catalog.py`, update the
version and source commit here and in `LICENSE.md`, then run `npm test`.
