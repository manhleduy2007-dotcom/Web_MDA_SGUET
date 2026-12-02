# Unslop Visit Log — 2026-12-02 22:20 (Soft Blaze Orange + Location-Aware Theme Switching + HOLA)

- **Softened Blaze Orange (`--blaze-orange`):**
  - Adjusted from `#f26419` (`HSL 21°, 89%, 52%`) to calmer `#dd6d31` (`HSL 21°, 72%, 53%`; `5.38:1` WCAG AA vs `#0f1821`) across [styles.css](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/styles.css), [main.tsx](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/main.tsx), [favicon.svg](file:///d:/SGUET/Web_MDA_SGUET/frontend/public/favicon.svg), and [Snowflake.tsx](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/components/Snowflake.tsx).
- **Dynamic Page-Wide Theme by Duty Location (`[data-loc]` + `useSyncLocTheme` + `LOC_ANTD`):**
  - Added location mapping helpers (`locThemeOf`, `locToneOf`, `locDisplayCode`, `locDisplayName`) in [format.ts](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/utils/format.ts) and context sync (`useSyncLocTheme`, auto-resetting to `'ocean'` on unmount) in [theme.tsx](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/hooks/theme.tsx).
  - Wired into [SellPage.tsx](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/pages/SellPage.tsx), [OrdersPage.tsx](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/pages/OrdersPage.tsx), [ShiftsPage.tsx](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/pages/ShiftsPage.tsx), [BillsPage.tsx](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/pages/admin/BillsPage.tsx), [ReceiptsTab.tsx](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/components/ReceiptsTab.tsx), and [LocationBlocks.tsx](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/components/LocationBlocks.tsx):
    - **GD4 / Default (`data-loc="ocean"`):** Ocean Blue (`#33658a` / `#86bbd8`).
    - **G3 (`data-loc="g3"`):** Warm Orange (`#dd6d31` / `#b84d18`, `#fffaf7` Light frame / `#17100c` Dark frame, harmonized `.shift-strip.tone-info` & `.menu-group-shifts`).
    - **HOLA (`data-loc="hola"`):** Gold/Yellow (`#f6ae2d` / `#855600` with high-contrast `#181203` ink on gold badges/buttons, `#fffcf2` Light frame / `#14110a` Dark frame).
- **Hoà Lạc Code Standardization (`HOLA`):**
  - Normalized `'HL'` / `'HOA_LAC'` UI display codes and block/card/table titles to **`HOLA`** (`HOLA – Kho Hoà Lạc`) across Sell, Orders, Shifts, Bills, Inventory, Receipts, and Roster views without mutating backend seed identifiers.
- **Checks:**
  - `npm run lint` (`oxlint`): `0` errors (`32` pre-existing warnings across `43` files, `91ms`).
  - `npm run build` (`tsc -b && vite build`): succeeded in `793ms`.
  - Live Browser (`http://localhost:5173`): Verified `GD4` (`ocean`), `G3` (`g3`), and `HOLA` (`hola`) on `/sell` (`1440×900` & `375×812`) and `/shifts` (`1440×900`, Light + Dark mode settled) with `0` console errors and `0` HTTP `>= 400` responses.
