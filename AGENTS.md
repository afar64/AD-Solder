# Repository Guidelines

## Project Structure

- `native/` contains the Altium Designer scripts. `RunSolder` opens a dedicated `AD-Solder.3D` document. The DFM supplies localized strings. Keep the legacy form hidden.
- `src/` contains the shared interface. Keep Altium parsing and STEP conversion in workers. Keep component grouping, camera math, and project resolution independent of the DOM.
- `desktop/` hosts WebView2 in AD or a standalone Windows application. `AdDocument.cs` checks the document handle before creating a child window. `StepService.cs` isolates model conversion. `scripts/` builds all three entry points.
- `tests/` holds Node, browser, and AD checks. Keep board files in `work/` and generated deliverables in `outputs/`. Neither directory belongs in Git.
- `docs/Tutorial.zh-CN.md` walks through installation and soldering. Use the built-in Aurora board for public illustrations.

## Build and Development

Run commands from the repository root with Node.js 24 and PowerShell 7.

- `Build-Windows.cmd` runs the local setup script. In a fresh checkout, `npm ci --ignore-scripts` installs the locked dependencies.
- `npm run build` generates the standalone HTML page.
- `npm run build:windows` also builds the AD script and Windows executable. It requires the .NET 10 SDK. Close the soldering tab and standalone application before rebuilding.
- `npm run build:native` regenerates the AD script and launcher after relocating the repository. Run `outputs\AD-Solder\Run-AD24.cmd -Check` to verify AD discovery without launching it.

## Coding Style

Use UTF-8 without a BOM. Use two spaces for JavaScript and four spaces for Pascal and C#. Run `npm run format` for browser sources and build modules. Use explicit units when translating mil to millimetres. Preserve original designators and source identifiers.

## Testing

Run `npm test` for Node tests named `*.test.mjs`. Run `npm run smoke` for offline browser interactions. For import or rendering changes, prepare the public fixture in [README.md](README.md) and run `npm run test:project` and `npm run test:windows`. Test `Run-AD24.cmd` in a disposable project. Verify free rotation, synchronized selection, tab switching, cleanup on close, and unchanged design files. No percentage coverage target is configured.

## Commits and Pull Requests

Use short imperative subjects, such as `Fix exact component lookup`. Keep changes focused. Describe the affected entry points, link related issues, and report verification results and limitations. Use public or synthetic boards for visual evidence. Exclude private designs, generated binaries, and saved soldering progress.
