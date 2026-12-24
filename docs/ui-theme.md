# UI theme: green and white

The UI uses only green and white shades. There is no black anywhere.

## How it works

The colours live in `frontend/tailwind.config.js`. Instead of renaming hundreds of class names, the standard Tailwind palettes are remapped to greens:

| Tailwind name | Now means | Used for |
|---|---|---|
| `zinc` | deep-green text scale (100 strongest, 500 muted, 600 decorative) | text, borders, icons |
| `emerald` | emerald | success, done, primary accents |
| `sky` | leaf green | in progress, info |
| `violet` | sea green | review, planner |
| `amber` | lime | waiting, warnings |
| `cyan` | mint | testing |
| `rose` | deepest forest green | failed, critical, danger |

For each palette, steps 200 to 400 are dark enough to read on white (contrast 4.5:1 or better). Step 500 is the base colour, used with `/10` and `/30` alpha for tinted backgrounds and borders.

Extra tokens:

- `surface` 0 to 3: page background `#f2f9f5`, cards `#ffffff`, tints `#eaf5ef` and `#d9eee2`
- `accent` `#12804a` (hover `#0e6c3d`): primary buttons, with white text
- `forest`: the sidebar gradient and overlays (`bg-forest/40` behind modals)
- shadows `card` and `pop`; font Inter Variable (`@fontsource-variable/inter`)

Badge colours are set as explicit hex in `components/ui/Badge.tsx`, and chart colours in `lib/status.ts` (`toneHex`, `toneDot`).

## Failure states

Failed and critical items use a solid deep-green badge with white text, so they stand out from the light tinted badges. The label ("Failed", "Critical") always carries the meaning. To bring back red for errors, change the `rose` palette in `tailwind.config.js` and the `red` tone in `Badge.tsx`.
