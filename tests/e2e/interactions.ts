import type { Locator, Page } from '@playwright/test';

/**
 * One finger from (x, y), moved by (dx, dy) over `frames` animation frames,
 * then lifted. Firefox has no touch-drag API, so the TouchEvents are built in
 * the page; a few frames is a flick, many is a slow drag.
 *
 * With `release: false` the finger stays down at the end of the move, for a
 * test that looks at the page mid-gesture; the returned function lifts it.
 */
export async function touchDrag(
  page: Page,
  x: number,
  y: number,
  dx: number,
  dy: number,
  frames: number,
  { release = true }: { release?: boolean } = {},
): Promise<() => Promise<void>> {
  await page.evaluate(
    async ({ x, y, dx, dy, frames, release }) => {
      const target = document.elementFromPoint(x, y);
      if (!target) throw new Error(`Nothing is at ${x},${y}`);
      const fire = (type: string, cx: number, cy: number) => {
        const touch = new Touch({
          identifier: 1,
          target,
          clientX: cx,
          clientY: cy,
        });
        target.dispatchEvent(
          new TouchEvent(type, {
            touches: type === 'touchend' ? [] : [touch],
            changedTouches: [touch],
            bubbles: true,
            cancelable: true,
          }),
        );
      };
      fire('touchstart', x, y);
      for (let i = 1; i <= frames; i++) {
        await new Promise(r => requestAnimationFrame(r));
        fire('touchmove', x + (dx * i) / frames, y + (dy * i) / frames);
      }
      const lift = () => fire('touchend', x + dx, y + dy);
      if (release) lift();
      else (window as unknown as { liftTouch: () => void }).liftTouch = lift;
    },
    { x, y, dx, dy, frames, release },
  );
  return () =>
    page.evaluate(() =>
      (window as unknown as { liftTouch: () => void }).liftTouch(),
    );
}

export interface DraggedFile {
  name: string;
  content: string | Uint8Array;
  type?: string;
}

/**
 * Files dragged over `target`, as a browser reports them. Playwright cannot
 * drag a file in from the desktop, so the drag events carry a DataTransfer
 * built in the page. `over` is the drag arriving, `drop` the release; a test
 * that only cares about the drop can skip `over`.
 */
export async function dragFiles(
  target: Locator,
  files: DraggedFile[],
): Promise<{ over(): Promise<void>; drop(): Promise<void> }> {
  const dataTransfer = await target.page().evaluateHandle(
    list => {
      const data = new DataTransfer();
      for (const f of list) {
        data.items.add(
          new File([new Uint8Array(f.bytes)], f.name, { type: f.type }),
        );
      }
      return data;
    },
    files.map(f => ({
      name: f.name,
      type: f.type ?? '',
      bytes: [
        ...(typeof f.content === 'string'
          ? new TextEncoder().encode(f.content)
          : f.content),
      ],
    })),
  );
  return {
    async over() {
      await target.dispatchEvent('dragenter', { dataTransfer });
      await target.dispatchEvent('dragover', { dataTransfer });
    },
    async drop() {
      await target.dispatchEvent('drop', { dataTransfer });
    },
  };
}
