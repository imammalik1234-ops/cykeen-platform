# CYKEEN 2.0 design system

Batch 1 owns foundations and shared controls. Existing application compositions remain in place; this is not a page or navigation redesign. The historical [brand record](cykeen-brand.md) describes the earlier palette. The values below supersede its application colors, while the supplied SVG marks remain unchanged pending the existing asset-rights review.

## Token source

`web/src/styles/tokens.css` is the sole semantic source. Existing `--paper`, `--ink`, `--cobalt`, `--deep-blue`, chart and spacing names are compatibility aliases. Tailwind v4's [CSS theme](https://tailwindcss.com/docs/theme) maps to the same values; do not add a competing JavaScript theme or another page-level root palette.

| Group              | Tokens / usage                                                                                                                                                                                                                |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Brand              | Blue `#2563EB`, navy `#101B35`, selective coral `#FF6B6B`                                                                                                                                                                     |
| Surfaces/text      | Canvas `#F5F7FA`, white content, navy foreground; `--text-secondary` `#64748B` on white; darker `--muted-foreground` `#58677D` for small text on either surface                                                               |
| Semantics          | Primary plus hover/active, success/warning/destructive with paired pale surfaces, information surface; coral pairs with navy, never white body text                                                                           |
| Controls/borders   | Subtle decorative border; stronger `--input` `#7A899F` for control boundaries; opaque primary focus outline, 3px width and 3px offset                                                                                         |
| Type               | Existing Inter/Segoe UI/Arial sans fallback; no network font. 12/14/16/18/24/32px at a 16px root; body line height 1.5; weights 400/500/600/700. Prefer 14–16px controls/body; 12px metadata minimum in new shared components |
| Spacing            | 4px base; 4/8/12/16/20/24/32/40/48px scale                                                                                                                                                                                    |
| Radius/border      | 4/6/8px controls, 12px panels, pill badges, 1px border                                                                                                                                                                        |
| Elevation          | Card, raised menu and dialog shadows; no glass or gradient requirement                                                                                                                                                        |
| Interaction/motion | 44px default and 36px compact controls; 120/180ms transitions, standard easing; reduced-motion durations zero and existing global motion override retained                                                                    |
| Breakpoints        | Tailwind sm 640, md 768, lg 1024, xl 1280, 2xl 1536px at the default root. Use rem-based responsive rules in new components; legacy page breakpoints remain for later scoped work                                             |
| Layering           | Base 0, sticky 20, overlay 90, dialog 100, nested confirmation 101/102, dropdown 110, toast 120, tooltip 130, skip navigation 200; portalled menus remain above dialogs                                                       |

## Accessibility rules

Measure actual foreground/background pairs. Aim for at least 4.5:1 for normal text and 3:1 for relevant control boundaries/focus indicators; see [W3C contrast guidance](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html). Disabled controls and purely decorative accents are distinct cases, not evidence of general contrast compliance. Status always includes visible text; priority also includes an icon. New icon buttons require an accessible name.

Preserve native labels, required/disabled/read-only behavior, form submission and ref forwarding. Associate hint/error IDs with controls. Do not replace a native select, checkbox or radio with custom keyboard behavior without a demonstrated need. Radix retains dialog focus trapping, cancellation, tooltip/menu dismissal and tab keyboard navigation. Default controls target 44px; compact controls are 36px. The [WCAG minimum-target rule](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) also depends on spacing and exceptions; token dimensions alone do not establish conformance.

The showcase's contrast, keyboard and reflow checks are bounded engineering evidence. Screen-reader testing, full application zoom/text-spacing and cross-browser/device acceptance remain outstanding release work. Legacy page labels, illustrations and hard-coded composition details are not silently certified or redesigned by this batch.

## Shared component inventory

All files are under `web/src/components/ui/`. `components.css` owns shared appearance, using the token source. Tailwind utilities can override component-layer layout; existing page-specific rules retain their scope.

| Component                              | Contract and consolidation                                                                                                                                                                                                                             |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Button`, `IconButton`                 | Existing default/outline/ghost, size and `asChild` APIs retained; add secondary/destructive treatments. Default/compact/icon targets 44/36/44px. IconButton requires `aria-label` and defaults to `type="button"`; Button keeps native submit behavior |
| `Input`, `Textarea`, `Select`          | Native props/events/refs, validation and disabled/read-only behavior; one surface/border/focus treatment. Native selects preserve platform keyboard interactions                                                                                       |
| `Field`                                | Associated label, hint and error; render function supplies stable ID, `aria-describedby` and `aria-invalid`. Caller still owns validation and form state                                                                                               |
| `Checkbox`, `Radio`                    | Native inputs inside clickable labels; group radios with a fieldset/legend and shared name. No custom keyboard engine                                                                                                                                  |
| `StatusBadge`, `PriorityBadge`         | Retain existing typed metadata and visible labels: todo/in_progress/review/done and low/medium/high/critical; no domain changes                                                                                                                        |
| `Panel`, `PanelHeader`                 | Small content-surface primitives, not page templates; supply a heading and appropriate section name                                                                                                                                                    |
| `Tabs*`                                | Styled installed Radix primitives, retaining keyboard selection, disabled tabs and panel association                                                                                                                                                   |
| `DropdownMenu*`                        | Styled installed Radix primitives; account menu now consumes this shared wrapper without changing actions                                                                                                                                              |
| `Modal`                                | Existing controlled API, focus trap, dismissal and focus return; named IconButton close control                                                                                                                                                        |
| `ConfirmAction`                        | Extracted existing project confirmation implementation unchanged, including pending/error/retry/cancel behavior; old project import remains a compatibility export. Domain-specific task deletion stays in its existing flow                           |
| `Tooltip`                              | Existing named tooltip and Radix behavior retained; provider required; tooltip supplements a control's accessible name                                                                                                                                 |
| `DataTable`, `ItemList`, `ListItem`    | Native semantic elements; table requires a caption and has a named, keyboard-focusable horizontal scroll region. No fabricated sort, selection or server-pagination behavior                                                                           |
| `Avatar`                               | Installed Radix image/fallback with named initials; legacy initials-avatar CSS uses the same visual tokens                                                                                                                                             |
| `Skeleton`, `PageSkeleton`             | Existing APIs retained; skeleton artwork hidden from assistive technology, loading container announces status, reduced-motion override retained                                                                                                        |
| `EmptyState`, `ErrorState`, `Feedback` | Existing empty/error/retry APIs retained; compact single-icon empty state; errors use alerts and success feedback uses status. No new illustration assets                                                                                              |
| `ToastProvider`, `Toast`               | Installed Radix primitive with controlled visibility, named dismiss button and viewport; use for transient feedback, not as the only record of a critical error. No new global notification store                                                      |
| `Pagination`                           | Controlled one-based page and known pageCount; disables bounds/pending actions and explicitly handles zero pages. Do not infer totals from sampled API pages                                                                                           |

Adoption is deliberately bounded: shared Button/Input, badge/feedback/native-control styling, Modal and account-menu consumers receive the foundation; new primitives are demonstrated in the isolated showcase. Existing feature-specific forms, deletion policies, lists and page layouts are not replaced wholesale.

## Development showcase

From the repository root, with the locked web dependencies installed:

```powershell
npm.cmd --prefix web run design:preview
```

Open **http://127.0.0.1:5175/__design**. This is an opt-in Vite development middleware entry, not an application-router route. It binds to loopback, uses synthetic examples and loads no authentication, workspace or API providers. Normal development returns 404 for this path; mutation methods return 405. The entry itself checks development mode. Production build scans its generated assets and fails if preview entry/route markers are present. No preview page is built or published.

The showcase contains palette/type specimens, real component variants, fixed hover/focus/pressed references, disabled/busy controls, associated validation errors, loading/empty/error states, data display and interactive menus/tabs/dialogs/confirmation/toast examples. State reference attributes and styles exist only in the preview; they are not product component props.

To regenerate the synthetic review captures and interaction measurements:

```powershell
npm.cmd --prefix web run build
npm.cmd --prefix web run test:design
```

Use the installed Playwright Chrome channel; CI installs it with `npx playwright install --with-deps chrome`. The design suite owns ports 5175/5176, one worker and zero retries. It requires those ports to be free and terminates both Vite servers. Screenshots for 320/375/768/1440px, desktop overview, mobile dialog, contrast attachment and failure traces are written under ignored `web/test-results/design-system/`. The final handoff links preserved local copies and the CI artifact. Application acceptance runs first in CI; the design suite uses a nested output directory so it preserves application diagnostics.

Keyboard expectations: native controls retain platform semantics; tab arrows skip disabled tabs; menus support arrows/Escape and return focus; dialogs trap Tab/Shift+Tab and restore focus on dismissal; confirmations initially focus cancellation; notifications have a named keyboard-operable dismiss action. Tables preserve readable column widths inside a named, focusable horizontal scroll region rather than squeezing every column onto a phone.
