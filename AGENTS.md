# Agent guide

## Project structure

- `src/` contains the vanilla HTML, CSS, and JavaScript frontend.
- `src-tauri/` contains the Tauri 2 and Rust backend.
- `src-tauri/tauri.conf.json` points `frontendDist` to `../src`.
- `workbook.schema.json` describes the saved workbook data.

## Project conventions

- Keep user-facing text in Armenian and follow the existing UI patterns.
- Keep changes focused; avoid adding frontend dependencies or build tooling unless requested.
- Workbook files use the `.pdw` extension and are ZIP archives containing `workbook.json` and image assets.
- Math Grid state stores its dimensions, cell contents, and border data.
- Plane state stores the origin, points (label, integer x/y), and segments between point labels.
- Keep `workbook.schema.json` and the user documentation in sync with changes to the saved format or user workflows.
- When changing the application version, update both `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`.

## Validation

- Check frontend syntax with `node --input-type=module --check < src/main.js`, `node --input-type=module --check < src/components/math-grid/math-grid.js`, and `node --input-type=module --check < src/components/plane/plane.js`. Plain `node --check file.js` treats the files as CommonJS on recent Node versions and reports false errors for the private class members in the component files.
- Check Rust formatting with `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check`.
- Run backend tests with `cargo test --manifest-path src-tauri/Cargo.toml`.
