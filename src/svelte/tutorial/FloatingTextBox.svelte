<script lang="ts">
  import type { TutorialService } from '../../services/tutorial/TutorialService';
  import { tutorialOverlayState } from './tutorialOverlayState.svelte';
  import { animateFindDot } from './findDot';
  import { scaleFade } from '../transitions';
  import {
    clampToViewport,
    clickTarget,
    placeBox,
    stepOnScreen,
    targetOnScreen,
  } from './floatingBox.position';
  import styles from '../../styles/components/floating-text-box.module.css';

  let { tutorialService }: { tutorialService: TutorialService } = $props();

  // Step state is driven by the tutorialOverlayState rune store (written by
  // TutorialService).
  const step = $derived(tutorialOverlayState.step);
  const index = $derived(tutorialOverlayState.index);
  const total = $derived(tutorialOverlayState.total);

  const SETTLE_MS = 1200;
  const FIND_WAIT_MS = 1500;

  let backDisabled = $state(false);

  // Bound inside an {#if}, so it must be reactive.
  let boxEl = $state<HTMLElement | null>(null);

  const visible = $derived(step !== null);
  const isLastStep = $derived(index + 1 === total);
  const showBack = $derived(index > 0);
  // The last tutorial names its final step's button, and has nothing after it.
  const hasNextTutorial = $derived(
    step !== null && tutorialService.hasNextTutorial(),
  );
  const nextLabel = $derived(
    isLastStep ? (hasNextTutorial ? 'Next Tutorial' : 'Finish') : 'Next',
  );

  // Set once the student drags the box: from then on their spot stands, unless
  // it's on what the step needs.
  let dragged = false;

  // A step or its revealed target changed. Wait for Svelte to finish
  // rendering the popup and for the target's entrance transition to finish.
  $effect(() => {
    if (!step || !boxEl) {
      dragged = false;
      return;
    }
    const box = boxEl;
    const target = tutorialOverlayState.target;
    if (!target && (step.about || step.waitFor === 'click')) return;
    const place = () => {
      if (!dragging) placeBox(box, target, dragged);
    };
    let disposed = false;
    const frame = requestAnimationFrame(() => {
      const entering: Promise<Animation>[] = [];
      for (let el = target; el; el = el.parentElement) {
        for (const animation of el.getAnimations()) {
          if (
            animation.playState === 'running' &&
            animation.effect?.getComputedTiming().iterations !== Infinity
          )
            entering.push(animation.finished);
        }
      }
      void Promise.allSettled(entering).then(() => {
        if (!disposed) place();
      });
    });
    window.addEventListener('resize', place);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', place);
    };
  });

  // Resizing the popup or showing the lost hint can push it offscreen.
  $effect(() => {
    if (!boxEl) return;
    const box = boxEl;
    const resize = new ResizeObserver(() => clampToViewport(box));
    resize.observe(box);
    return () => resize.disconnect();
  });

  // Once a step has settled, notice when its target is out of reach (the student
  // closed its window, say) and offer the way back.
  let targetLost = $state(false);
  $effect(() => {
    if (!step) return;
    const current = step;
    const settleUntil = performance.now() + SETTLE_MS;
    targetLost = false;
    const poll = setInterval(() => {
      if (performance.now() > settleUntil) {
        targetLost = !stepOnScreen(current);
      }
    }, 500);
    return () => clearInterval(poll);
  });

  let dragging = false;
  let dragOffsetX = 0;
  let dragOffsetY = 0;

  // Pointer Events (not mouse) so the box is draggable by touch and pen too -
  // it can obstruct the very element the tutorial is highlighting. Pointer
  // capture keeps move/up coming to the header even once the pointer leaves it,
  // so no document-level listeners (and no teardown bookkeeping) are needed.
  // Same pattern as ResizeHandle.svelte.
  function onDragStart(e: PointerEvent): void {
    e.preventDefault();
    if (!boxEl) return;
    const rect = boxEl.getBoundingClientRect();
    boxEl.style.top = `${rect.top}px`;
    boxEl.style.bottom = 'auto';
    dragOffsetX = e.clientX - rect.left;
    dragOffsetY = e.clientY - rect.top;
    dragging = true;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* capture is best-effort; dragging still works without it */
    }
  }

  function onDragMove(e: PointerEvent): void {
    if (!dragging || !boxEl) return;
    const x = Math.max(
      0,
      Math.min(window.innerWidth - boxEl.offsetWidth, e.clientX - dragOffsetX),
    );
    const y = Math.max(
      0,
      Math.min(
        window.innerHeight - boxEl.offsetHeight,
        e.clientY - dragOffsetY,
      ),
    );
    boxEl.style.left = `${x}px`;
    boxEl.style.top = `${y}px`;
    dragged = true;
  }

  function onDragEnd(e: PointerEvent): void {
    if (!dragging) return;
    dragging = false;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* no-op if capture was never established */
    }
  }

  // Relocating can take a moment to mount the target, so the dot waits for it.
  function onFindElement(): void {
    tutorialService.relocate();
    if (!step) return;
    const { title, selector, via, about } = step;
    const giveUpAt = performance.now() + FIND_WAIT_MS;
    const fly = () => {
      if (tutorialOverlayState.step?.title !== title) return;
      // Next is in the box already, so what's worth finding is what the text means.
      const target = about ?? clickTarget({ selector, via });
      if (targetOnScreen(target)) animateFindDot(target);
      else if (performance.now() < giveUpAt) setTimeout(fly, 100);
    };
    fly();
  }

  function onNext(): void {
    tutorialService.nextStep();
  }

  async function onBack(): Promise<void> {
    backDisabled = true;
    try {
      await tutorialService.goBack();
    } finally {
      backDisabled = false;
    }
  }

  const stopPointerdown = (e: PointerEvent) => e.stopPropagation();
</script>

{#if visible}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    bind:this={boxEl}
    class={styles['container']}
    role="dialog"
    aria-label="Tutorial"
    data-tutorial-box
    transition:scaleFade={{ duration: 200 }}
  >
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class={styles['header']}
      onpointerdown={onDragStart}
      onpointermove={onDragMove}
      onpointerup={onDragEnd}
      onpointercancel={onDragEnd}
    >
      <span class={styles['title']}>Tutorial</span>
      <button
        class={styles['findBtn']}
        data-tutorial-find
        onpointerdown={stopPointerdown}
        onclick={onFindElement}
      >
        Find Element
      </button>
      {#if hasNextTutorial}
        <button
          class={styles['nextTutorialBtn']}
          data-tutorial-next-tutorial
          onpointerdown={stopPointerdown}
          onclick={() => tutorialService.skipToNextTutorial()}
        >
          Next Tutorial
        </button>
      {/if}
      <button
        class={styles['skipBtn']}
        data-tutorial-skip
        onpointerdown={stopPointerdown}
        onclick={() => tutorialService.exit()}
      >
        Skip tutorial
      </button>
    </div>
    <div class={styles['body']} aria-live="polite">
      <div class={styles['stepTitle']}>{step?.title ?? ''}</div>
      <!-- eslint-disable-next-line svelte/no-at-html-tags - tutorial copy is author-controlled -->
      <div class={styles['stepDescription']}>
        {@html step?.description ?? ''}
      </div>
      {#if targetLost}
        <div class={styles['lostHint']} data-tutorial-lost>
          Can't see it? Find Element brings it back, or use Back.
        </div>
      {/if}
    </div>
    <div class={styles.progress} aria-hidden="true">
      <div style:width={((index + 1) / total) * 100 + '%'}></div>
    </div>
    <div class={styles['footer']}>
      <span class={styles['stepCounter']}>Step {index + 1} of {total}</span>
      <button
        class={styles['backBtn']}
        data-tutorial-back
        style:display={showBack ? '' : 'none'}
        disabled={backDisabled}
        onpointerdown={stopPointerdown}
        onclick={onBack}
      >
        <span>Back</span>
      </button>
      <button
        class={styles['nextBtn']}
        data-tutorial-next
        style:margin-left={showBack ? '' : 'auto'}
        onpointerdown={stopPointerdown}
        onclick={onNext}
      >
        <span>{nextLabel}</span>
      </button>
    </div>
  </div>
{/if}
