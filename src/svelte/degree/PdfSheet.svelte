<script lang="ts">
  import { untrack } from 'svelte';
  import type { SheetField, TrackingSheet } from '../../types/trackingSheet';
  import type { PdfPage } from '../../services/degree/pdfPage';
  import { trackingSheetService } from '../../services/degree/trackingSheetService';
  import { degreeSheetService } from '../../services/degree/degreeSheetService';
  import { TICK } from '../../services/degree/sheet/writing';
  import { getInlineSVG } from '../../utils/iconPaths';
  import { logger } from '../../utils/logger';
  import { boxAtPoint, courseDrag } from './courseDrag.svelte';
  import { degreeState } from './degreeState.svelte';
  import { boxElement } from './focusHelpers';
  import { cancelHold, pickUp, putDown, takeOff } from './placing';
  import { outlineOf, place, textSize } from './sheetGeometry';
  import { sheetZoom } from './sheetZoom.svelte';
  import SheetBoxControl from './SheetBoxControl.svelte';

  /**
   * WPI's page, drawn by pdf.js, with its boxes laid over it. The picture is
   * only a picture: the boxes carry the names a screen reader needs.
   */
  let { sheet }: { sheet: TrackingSheet } = $props();

  let pane = $state<HTMLElement | null>(null);
  let paneWidth = $state(0);
  let picture = $state.raw<HTMLCanvasElement | null>(null);
  let page = $state.raw<PdfPage | null>(null);
  let failed = $state(false);
  let attempt = $state(0);

  const outlines = $derived(
    new Map(sheet.boxes.map(b => [b.key, outlineOf(b)])),
  );

  /** The box a held course would go in, under the mouse. */
  let hovered = $state<string | null>(null);
  const target = $derived(
    courseDrag.entryKey ? courseDrag.target : degreeState.held && hovered,
  );
  const targetOutline = $derived(target ? outlines.get(target) : undefined);

  // 0 while another page shows; the last real width stands until this is back.
  $effect(() => {
    if (paneWidth > 0) sheetZoom.room = paneWidth;
  });
  $effect(() => {
    sheetZoom.pageWidth = sheet.width;
  });

  const shown = $derived(sheetZoom.room > 0);

  $effect(() => {
    if (!shown) return;
    const wanted = sheet;
    void attempt;
    let opened: PdfPage | null = null;
    let gone = false;
    failed = false;
    void (async () => {
      try {
        const [{ openPdfPage }, pdf] = await Promise.all([
          import('../../services/degree/pdfPage'),
          trackingSheetService.pdf(wanted),
        ]);
        if (gone) return;
        opened = await openPdfPage(pdf);
        if (gone) opened.close();
        else page = opened;
      } catch (error) {
        logger.warn(`Could not show tracking sheet ${wanted.id}`, error);
        if (!gone) failed = true;
      }
    })();
    return () => {
      gone = true;
      opened?.close();
      page = null;
      picture = null;
    };
  });

  // The old picture stays, stretched, until the new size is drawn.
  $effect(() => {
    const drawing = page;
    const scale = sheetZoom.scale;
    if (!drawing) return;
    drawing.draw(scale).then(
      canvas => {
        if (canvas && page === drawing) picture = canvas;
      },
      (error: unknown) => {
        logger.warn('Could not draw the tracking sheet', error);
        if (page === drawing) failed = true;
      },
    );
  });

  /** Move one screen, with overlap so no part of a magnified sheet is skipped. */
  export function pan(direction: -1 | 1): void {
    if (pane) pane.scrollBy({ left: direction * pane.clientWidth * 0.9 });
  }

  // Zooming keeps the middle of what is on screen in the middle.
  let lastScale = untrack(() => sheetZoom.scale);
  $effect(() => {
    const grown = sheetZoom.scale / lastScale;
    lastScale = sheetZoom.scale;
    if (!pane || grown === 1) return;
    const { scrollLeft, scrollTop, clientWidth, clientHeight } = pane;
    pane.scrollLeft = (scrollLeft + clientWidth / 2) * grown - clientWidth / 2;
    pane.scrollTop = (scrollTop + clientHeight / 2) * grown - clientHeight / 2;
  });

  /** pdf.js hands over a canvas it has drawn; this puts it on the page. */
  function showing(node: HTMLElement, canvas: HTMLCanvasElement | null) {
    const update = (next: HTMLCanvasElement | null) =>
      node.replaceChildren(...(next ? [next] : []));
    update(canvas);
    return { update };
  }

  const keyOf = (el: EventTarget | null): string | null =>
    (el as Element | null)?.closest<HTMLElement>('[data-box-key]')?.dataset
      .boxKey ?? null;

  /**
   * A click, a tap or a key press on the sheet. With a course in hand it goes
   * in the box; otherwise a course is picked up. Boxes are small under a
   * finger, so one just beside a box counts as on it.
   */
  function onclick(e: MouseEvent): void {
    const el = e.target as Element;
    const own = keyOf(el);
    const key = own ?? boxAtPoint(sheet, e.clientX, e.clientY);
    if (degreeState.held) {
      // A link or the name field is not a place for a course.
      if (!own && el.closest('a, input, textarea, button')) return;
      if (key) {
        e.preventDefault();
        hovered = null;
        putDown(key);
      }
      return;
    }
    if (!key || (!own && el.closest('a, input, textarea, button'))) return;
    const entry = degreeState.fill?.placed[key];
    if (entry) pickUp(entry.key, e.detail === 0);
    else if (!own) boxElement(key)?.focus({ preventScroll: true });
  }

  function onkeydown(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = keyOf(e.target);
    if (!key) return;
    const isLine = e.target instanceof HTMLInputElement;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const at = sheet.boxes.findIndex(b => b.key === key);
      const next = sheet.boxes[at + (e.key === 'ArrowDown' ? 1 : -1)];
      if (!next) return;
      e.preventDefault();
      boxElement(next.key)?.focus();
    } else if (isLine && (e.key === 'Enter' || e.key === ' ')) {
      // Buttons turn these into a click themselves.
      if (!degreeState.held) return;
      e.preventDefault();
      putDown(key);
    } else if (!isLine && (e.key === 'Delete' || e.key === 'Backspace')) {
      const entry = degreeState.fill?.placed[key];
      if (!entry) return;
      e.preventDefault();
      takeOff(entry.key, true);
    }
  }

  function onWindowKeydown(e: KeyboardEvent): void {
    if (e.key !== 'Escape' || e.defaultPrevented || !degreeState.held) return;
    e.preventDefault();
    cancelHold();
  }

  const textOf = (field: SheetField) => degreeState.written[field.key] ?? '';
</script>

<svelte:window onkeydown={onWindowKeydown} />

<div
  class="degree-pane sheet-pane"
  bind:this={pane}
  bind:clientWidth={paneWidth}
>
  {#if failed}
    <p class="degree-error sheet-failed" role="alert">
      WPI's sheet could not be shown.
      <button
        type="button"
        class="degree-link-btn"
        onclick={() => (attempt += 1)}>Try again</button
      >
    </p>
  {/if}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions (the boxes inside are the controls; this hears their clicks and keys in one place) -->
  <div
    class="sheet-page"
    class:is-holding={degreeState.held || courseDrag.entryKey}
    role="group"
    aria-label="Tracking sheet"
    style="--pt:{sheetZoom.scale}px;{place([0, 0, sheet.width, sheet.height])}"
    {onclick}
    {onkeydown}
    onfocusin={e => degreeState.focusBox(keyOf(e.target))}
    onpointermove={e => {
      if (e.pointerType !== 'touch' && degreeState.held)
        hovered = boxAtPoint(sheet, e.clientX, e.clientY);
    }}
    onpointerleave={() => (hovered = null)}
  >
    <div class="sheet-picture" aria-hidden="true" use:showing={picture}></div>
    {#each sheet.links as link, i (i)}
      <a
        class="sheet-link"
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
        style={place(link.rect)}
        aria-label="Link on the sheet: {link.url}"
        title={link.url}
      ></a>
    {/each}
    {#each sheet.fields as field (field.key)}
      {#if field.type === 'check'}
        <button
          type="button"
          class="sheet-tick"
          role="checkbox"
          aria-checked={textOf(field) !== ''}
          aria-label={field.label}
          style={place(field.rect)}
          onclick={() =>
            degreeSheetService.write(field.key, textOf(field) ? '' : TICK)}
        >
          {#if textOf(field)}{@html getInlineSVG(
              'CHECK',
              'sheet-tick-mark',
            )}{/if}
        </button>
      {:else if field.type === 'lines'}
        <textarea
          class="sheet-line sheet-lines"
          aria-label={field.label}
          style={place(field.rect)}
          value={textOf(field)}
          onchange={e =>
            degreeSheetService.write(field.key, e.currentTarget.value.trim())}
        ></textarea>
      {:else}
        <input
          type="text"
          class="sheet-line"
          autocomplete="off"
          spellcheck="false"
          aria-label={field.label}
          style="{place(field.rect)};{textSize(textOf(field), field.rect)}"
          value={textOf(field)}
          onchange={e =>
            degreeSheetService.write(field.key, e.currentTarget.value.trim())}
        />
      {/if}
    {/each}
    {#each sheet.boxes as box (box.key)}
      <SheetBoxControl
        {box}
        entry={degreeState.fill?.placed[box.key]}
        outline={outlines.get(box.key)!}
      />
    {/each}
    {#if targetOutline}
      <div
        class="sheet-target"
        aria-hidden="true"
        style={place(targetOutline)}
      ></div>
    {/if}
  </div>
</div>
