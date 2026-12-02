# Unslop Visit Log — 2026-12-02 22:25 (Sell-Only Location Theme + Persistent Location + Milky Menu + POS Donations CTA)

- **POS Product List `QUYÊN GÓP` CTA:**
  - Added `<Link to="/donations" className="pos-item pos-donate-item">` inside `.pos-list` on [SellPage.tsx](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/pages/SellPage.tsx) with a dedicated `QUYÊN GÓP →` action pill (`.pos-donate-icon`, `.pos-donate-cta` in [styles.css](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/styles.css)) linking straight to `/donations`.
- **Fixed Location Reset Bug & Preserved Last Selection:**
  - Updated [SellPage.tsx](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/pages/SellPage.tsx) (`autoPicked` effect and synchronous `selectWarehouse` `localStorage.setItem('mda_sell_warehouse', ...)`): previously, returning to `/sell` without `?wh=` let `myShiftMatch` / open-shift fallback overwrite saved `G3`/`HOLA` with `GD4`. Now any valid saved selection in `localStorage` is always respected on return; auto-pick runs only if `?wh=` is invalid and no valid saved selection exists.
- **Scoped Dynamic Location Theme Strictly to `/sell`:**
  - Removed `useSyncLocTheme` from [OrdersPage.tsx](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/pages/OrdersPage.tsx), [ShiftsPage.tsx](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/pages/ShiftsPage.tsx), [BillsPage.tsx](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/pages/admin/BillsPage.tsx), and [ReceiptsTab.tsx](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/components/ReceiptsTab.tsx) while retaining `HOLA` naming and card tones (`locDisplayName`, `locToneOf`). Leaving `/sell` resets `html[data-loc]` to `'ocean'`; returning restores both the saved warehouse ID and its theme.
- **Milky Cream Fixed Menu (`--menu-bg: #fbf8f1`):**
  - Added `--menu-*` tokens (`#fbf8f1` / `rgba(251, 248, 241, 0.95)` in Light Mode, `#131d27` in Dark Mode) in [styles.css](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/styles.css), updated Drawer in [AppLayout.tsx](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/components/AppLayout.tsx) and static `Menu`/`Layout.siderBg` in [main.tsx](file:///d:/SGUET/Web_MDA_SGUET/frontend/src/main.tsx), keeping sidebar, drawer, and `.bottom-nav` constant across `GD4`, `G3`, and `HOLA`.
- **Checks:**
  - `npm run lint` (`oxlint`): `0` errors (`32` pre-existing warnings on `43` files, `73ms`).
  - `npm run build` (`tsc -b && vite build`): succeeded in `801ms`.
  - Live Browser (`http://localhost:5173`): Verified `QUYÊN GÓP` CTA navigation to `/donations`, `ocean` theme on `/donations`/`/orders`/`/shifts`, saved `G3` and `HOLA` persistence across page round-trips back to `/sell`, constant milky sidebar & bottom-nav across locations, `0` console errors, `0` HTTP `>= 400`, `0` horizontal overflow on `375×812`.
