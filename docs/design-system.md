# WPI Planner design system

Use the same controls, terms and status labels wherever a student encounters a section. Keep the course code, decision and consequence easy to find. A student comparing lectures should be able to scan the same line for open seats in the catalogue and the schedule picker.

## Preview changes

Run `bun run dev` and open the [component gallery](http://localhost:3000/wpiplannerV2/design-system.html). Select a theme, toggle a lecture, drag the seat slider to zero, and clear the schedule name to see validation. The gallery uses sample data and the app's Svelte components. Theme previews do not save a preference. It is [a page of its own](../design-system.html), so the planner does not start, and the production build leaves it out.

| Change | Source |
| --- | --- |
| Type, spacing, shapes, icon sizes, motion | [Shared foundations](../src/themes/styles/base.css) |
| Theme colors, elevation and header height | [Theme definitions](../src/themes/definitions) and [ThemeManager](../src/themes/ThemeManager.ts) |
| Reusable controls and academic displays | [Svelte UI library](../src/svelte/ui) |
| Global styles and load order | [Stylesheet entry point](../src/style.css) |
| Examples and interaction tests | [Gallery](../src/svelte/dev/DesignSystem.svelte) and [Firefox tests](../tests/e2e/design-system.spec.ts) |

## Hierarchy

Use Source Sans 3 for reading and JetBrains Mono for short identifiers. Use tabular figures for aligned numbers. Choose a heading level for the document structure, then apply its visual role. Keep details smaller than their heading. The sizes below assume the default root font size.

| CSS variable | Desktop / phone | Purpose |
| --- | --- | --- |
| `--font-size-title` | 24 / 22 px | Page, dialog or empty state title |
| `--font-size-section` | 20 / 18 px | Panel or group heading |
| `--font-size-card` | 16 px | Section identifier or card heading |
| `--font-size-body` | 15 px | Prose and important values |
| `--font-size-detail` | 14 px | Controls, times and remaining seats |
| `--font-size-caption` | 13 px | CRN, metadata and metric labels |

The upper two roles step down at 560 px. Schedule blocks are a deliberate exception. Their labels respond to the actual time slot width so simultaneous classes stay visible. Keep full details available through Section Info.

## Layout and surfaces

Use `--space-1`, `-2`, `-3`, `-4`, `-6`, `-8` and `-12` for 4, 8, 12, 16, 24, 32 and 48 px. Group a label and its value with 4 px. Leave 8 px between related controls, 12 px inside a compact card, 16 px inside a panel and 24 px between sections. Keep hairlines, circular shapes, chart geometry and positioning offsets independent of that scale.

| Surface | Token | Treatment |
| --- | --- | --- |
| Small mark | `--radius-small` | 4 px, weekday and selection labels |
| Control | `--radius-control` | 6 px, fields and buttons |
| Card | `--radius-card` | 8 px, surface background and 1 px border |
| Dialog | `--radius-dialog` | 12 px, raised over a backdrop |

Use `.planner-card` for a bounded section summary. Use whitespace for groups inside it. Keep shadows for content that floats above its surroundings. A narrow drawer may tighten the gap with `--section-summary-gap`. It should retain the reading order and let controls wrap.

## Components

Import components from [src/svelte/ui](../src/svelte/ui). The parent owns layout, actions and application state. Controls own their visual states.

```svelte
<script lang="ts">
  import Button from './ui/Button.svelte';
  import IconButton from './ui/IconButton.svelte';
  import TextField from './ui/TextField.svelte';

  let name = $state('');
  let saved = $state('');
  let bookmarked = $state(false);
</script>

<TextField id="schedule-name" label="Schedule name" bind:value={name} />
<Button variant="primary" icon="CHECK" disabled={!name.trim()}
  onclick={() => (saved = name.trim())}>Save</Button>
<IconButton label="Bookmark" icon="BOOKMARK" aria-pressed={bookmarked}
  onclick={() => (bookmarked = !bookmarked)} />
<output>{saved}</output>
```

- **Button** defaults to secondary and `type="button"`. Reserve primary for the next action, quiet for low-emphasis actions and danger for destructive changes. `.modal-footer` sizes the buttons in a dialog's footer. Pass `compact` for a small action inside a list or card, such as Select all. Pass a leading icon as `icon`, not as markup. Pass native attributes and event handlers directly. Use links for navigation. A native element that needs a Svelte transition or DOM binding can use the same `.btn` and `.btn-primary` or `.btn-secondary` classes.
- **IconButton** requires a label. Its native equivalent is `.btn .icon-action`. Add `.header-control` in the header, where a theme colors every control by setting the `--header-control-*` variables on `.app-header`. Use **CloseButton** for dismissal. Source icons through [the icon registry](../src/utils/iconPaths.ts). Add licensed SVGs to [the asset directory](../src/assets/icons) and run `bun run generate-icons`. Use small, medium and large icon tokens for 16, 20 and 24 px. Larger empty-state artwork is intentional.
- **Field** supplies labels, hints and errors. **TextField** owns the input, focus ring and trailing action. Use **EmptyState** for a heading, one short explanation and an existing icon.
- **SegmentButton** is one side of a short either-or choice. Put two to five in a `.segmented-control` group with a label. **TermToggle** turns one term on or off; put a set in a `.term-row` group. **OptionPicker** picks one value from a long list, or one with long names, and can search it and group it under headings. Keep a native `<select>` for a short fixed list.
- **EventSummary** shows a calendar event's name, days, time and terms. Pass tags such as One-time as the `tags` snippet.
- **TermBadge** renders a static label or a button when passed an action. Supply `expanded` for disclosure and `pressed` for selection. Keep full and unavailable distinct. A full section can still be inspected.
- **SectionSummary** combines a section number, CRN, meetings, instructors and seats. Supply `kind` for catalogue cards and `selected` for a picker. **MeetingTime** orders weekdays Monday through Friday, adds weekends when present, and exposes full day names. **ProfessorRatings** shows rating, difficulty and retake percentage. Omit missing retake data and keep a reported zero.
- **SeatAvailability** displays the open count and a 6 px occupancy meter. The fill increases as seats are taken. Clamp the bar to capacity while keeping the actual enrollment count. Keep interest lists and uncapped sections separate from full sections.

## Color, interaction and motion

Keep WPI Classic, Dark, Light and High Contrast interchangeable. Use theme roles for text, muted text, background, surface, border and focus. Crimson marks primary actions and selection. Green signals availability, amber indicates caution and danger marks destructive actions. Pair color with text, an icon, a shape or an accessible state.
**WPI Classic** uses a crimson masthead with a white active tab. Use cool grey for the canvas and white for cards. The active department and open course share a leading crimson stripe. Use `--color-rule` for decorative dividers and `--color-border` for field outlines.

**High Contrast** uses black and white for navigation and selection. Open terms have white text on deep green. Full terms have a red outline and dot. Unavailable terms use a dashed outline. When a badge contains a link, inherit the badge text color. A dark foreground over a dark status fill can make the link disappear.

Compare the meeting types in the gallery’s **Status colors** section. The [browser tests](../tests/e2e/design-system.spec.ts) check the rendered text and background pairs against a 4.5:1 minimum in Classic and 7:1 in High Contrast. The latter uses the [WCAG enhanced contrast target](https://www.w3.org/WAI/WCAG22/Understanding/contrast-enhanced.html) for these labels. Check the open and full term badges as well as the regular and tinted surfaces whenever a status color changes.

Use `--motion-feedback` (120 ms) for hover and press, `--motion-standard` (200 ms) for ordinary state changes and `--motion-panel` (300 ms) for larger transitions. Use `--effect-transition` for color and shadow. Name additional properties explicitly. Wrap Svelte durations with [dur](../src/svelte/transitions.ts). Keep drag tracking immediate. CSS motion tokens resolve to zero under reduced motion.

## Review a change

1. Add a representative state to the gallery when introducing a reusable component. Keep the example independent of live course data.
2. Check all four themes, keyboard focus, disabled and selected states, and reduced motion. Test the 320 px layout, a desktop layout and a resized sidebar. Verify that a long name wraps and an empty value has a meaningful fallback.
3. Check the actual workflow in Classes, Schedule or Degree. Verify that dialog focus returns to its trigger and an icon-only action has an accessible name.
4. Run `bun run check`, `bun run build` and `bun run test:e2e design-system`, which builds the gallery into its own test bundle. Include the affected workflow specs. Keep [the gallery tests](../tests/e2e/design-system.spec.ts) aligned with the public control behavior.

The approach draws on [Atlassian design tokens](https://atlassian.design/foundations/tokens/), [Carbon product typography](https://carbondesignsystem.com/elements/typography/overview/) and [Fluent 2 spacing](https://fluent2.microsoft.design/layout). The implementation uses the planner's existing Svelte, CSS, fonts and icon assets.
