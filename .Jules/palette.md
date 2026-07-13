## 2026-07-13 - [A11y] Contextual Action Menus Accessible Names
**Learning:** Action menus in data tables often rely on generic sr-only text (e.g., "Open menu") or lack labels entirely, which is unhelpful for screen readers and can be redundant if both an aria-label and an sr-only span are present.
**Action:** Always favor placing a contextual, localized `aria-label` (e.g., "Actions de la formation") directly on the trigger `<Button>` and avoid redundant or unlocalized inner `<span className="sr-only">` text.
