/**
 * Click-away for an overlay whose backdrop is the element the handlers go on.
 *
 * It closes on the click, not the press: on a phone, an overlay gone by the
 * time the finger lifts lets the tap land on what was under it. And only a
 * press that began on the backdrop counts. One that starts inside and is
 * released outside is reported as a click on the backdrop (their common
 * ancestor), so selecting text out of a field would otherwise close it.
 */
export function backdropDismiss(onDismiss: () => void) {
  let pressed = false;
  return {
    press: (event: PointerEvent): void => {
      pressed = event.target === event.currentTarget;
    },
    click: (event: MouseEvent): void => {
      const began = pressed;
      pressed = false;
      if (began && event.target === event.currentTarget) onDismiss();
    },
  };
}
