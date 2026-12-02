# Unslop Anything Chart — Mùa Đông Ấm (SGUET POS & ShiftOps)

- **Style:** `ios-native` (`iOS-Native Web` × `5-Color Design System`, **Light Mode default** `#FFFFFF` + Ocean Blue Translucent Surfaces + Dark Mode `#0d151d`)
- **Palette (5 CSS Tokens — 3-Layer System):**
  - `--baltic-blue`: `#33658a` (Headings, primary system buttons, Admin nav, primary Ocean tint `rgba(51,101,138,0.08)`, All-points pill)
  - `--sky-reflection`: `#86bbd8` (Dominant airy Ocean Blue surface washes `rgba(134,187,216,0.16–0.22)` across bottom bands/bars/dock, Shifts nav, Transfer payment, Donations KPI)
  - `--palm-leaf`: `#758e4f` (Profit KPI, in-shift/stock OK badges, Top Product rank, Pine tree icon)
  - `--honey-bronze`: `#f6ae2d` (Secondary bold warning/location highlight, Rank #3, `HOLA` / Hoà Lạc location theme `[data-loc='hola']`, chart hover bar, semantic `gold` tags)
  - `--blaze-orange`: `#dd6d31` (Softened coral-orange `HSL 21° 72% 53%`; highest priority CTAs, Cash payment, `G3` location theme `[data-loc='g3']`, Peak chart column, Ops nav)
- **Sell-Scoped Dynamic Location Themes (`data-loc`):** Switching duty location on `/sell` applies page-wide tokens (`ocean` for GD4, `g3` orange for G3, `hola` gold/yellow for Hoà Lạc `HOLA`) while saving last chosen location in `localStorage`; non-Sell pages keep Ocean Blue, and sidebar/bottom-nav menus keep a constant milk surface (`--menu-bg: #fbf8f1`) across all locations.
- **Typography (3 Fonts, Vietnamese-verified):**
  - Display: `Barlow` (headings, location selectors, product names, CTAs)
  - UI/Body: `IBM Plex Sans` (forms, descriptions, menu items, tables)
  - Mono: `JetBrains Mono` (`.num`: prices, stock, shifts, tabular numbers)
- **Waivers (`tracked-caps`):**
  - Intentional `text-transform: uppercase` (`Barlow` + `--tracking-caps: 0.03em` + `--leading-caps: 1.24`) on page headings, mobile top-bar active route title, section/card headers, location selector buttons/pills, category pills, product names, and primary CTAs, explicitly requested by user for Vietnamese POS hierarchy while maintaining stacked diacritic clearance.
- **Treated Surfaces:** Shell (`AppLayout`, `main`, `theme`, `favicon.svg`, `Snowflake.tsx`), Home (`/sell`, `/dashboard`, `/login`), and global component tokens (`.ant-tag-*`, `.ant-table`, `.loc-card`, `.heat-table`, `.board-cell`, `.sticky-action`).
