# Geoveris Favicon Design

## Goal

Replace the browser-tab icon for `geoveris.szyqai.com` with the standalone Geoveris geometric mark shown in the approved reference, while leaving the visible header and footer wordmark unchanged.

## Source And Treatment

- Use the left geometric mark from `public/brand/geoveris-logo-black.png` as the source.
- Preserve the exact black geometry; do not redraw, recolor, stylize, or add text.
- Place the mark on a transparent square canvas with even optical padding so it remains legible at 16px and 32px.
- Export a browser favicon asset and an Apple touch icon from the same approved mark.

## Integration

- Update only favicon-related `<link>` elements in `public/chenyu-geo.html`.
- Keep the page title unchanged.
- Keep the navigation and footer references to `geoveris-logo-black.png` unchanged.
- Use explicit file types and sizes so browsers do not reuse the horizontal wordmark as the tab icon.

## Verification

- Add a regression test that checks the page references the standalone favicon rather than the horizontal wordmark.
- Verify the exported assets are square and have transparency where applicable.
- Run the Geoveris test file, the full test suite, type checking, and the production build.
- Confirm the favicon visually in a fresh browser tab after cache busting.
