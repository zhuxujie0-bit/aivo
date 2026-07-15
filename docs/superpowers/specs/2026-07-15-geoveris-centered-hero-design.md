# Geoveris Centered Hero Design

## Goal

Move the complete hero content group to the horizontal center of the first viewport while preserving the existing full-width animated coordinate background and product messaging.

## Layout

- Keep the navigation, hero height, background grid, animated route, and coordinate rings unchanged.
- Convert the hero content grid into a single centered content column.
- Center the eyebrow, headline, supporting line, primary CTA, and proof row as one visual group.
- Limit the copy group to a stable maximum width so the headline remains two lines on desktop.
- Keep the empty signal-stage element available for the existing animation lifecycle without allowing it to consume layout width.

## Responsive Behavior

- Desktop: center the group in the viewport and retain generous white space around it.
- Tablet and mobile: keep the same centered hierarchy, reduce type through existing breakpoints, and prevent the CTA or proof row from overflowing.
- Continue hiding the canvas below the existing narrow-screen breakpoint.

## Accessibility And Interaction

- Preserve the existing heading order, link destination, focus treatment, reduced-motion behavior, and proof-row semantics.
- Do not change copy, pricing, navigation, or external URLs.

## Verification

- Add regression assertions for the centered hero grid and centered child alignment.
- Confirm the headline remains two lines on desktop and narrow screens.
- Run the full Node test suite, TypeScript check, production build, and visual browser comparison.
