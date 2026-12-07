import { openUrl } from "@tauri-apps/plugin-opener";
import {
  currentMonitor,
  cursorPosition,
  getCurrentWindow,
  LogicalSize,
  PhysicalPosition,
} from "@tauri-apps/api/window";

const TOP_MARGIN = 36;
const DONATION_URL = "https://buy.stripe.com/9B63cu3RE2ouaKgcHLcjS00";

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

/**
 * Resize without moving the pill. The window keeps its top edge and grows or
 * shrinks around the horizontal center, which is where the pill sits. Windows
 * nudges the origin when the size changes, so the position is written again
 * afterward. The window is pulled back on-screen only when the new size would
 * otherwise hang off the monitor.
 */
export async function resizeWindowAnchored(
  size: { width: number; height: number },
  min: { width: number; height: number },
) {
  const win = getCurrentWindow();
  const beforePos = await win.outerPosition();
  const beforeSize = await win.outerSize();
  const monitor = await currentMonitor();

  // Drop the minimum before shrinking. Windows ignores a size below the
  // current minimum, which left the closed dashboard as a tall invisible window.
  try {
    await win.setMinSize(new LogicalSize(min.width, min.height));
  } catch {
    /* capability may omit set-min-size */
  }
  await win.setSize(new LogicalSize(size.width, size.height));

  const afterSize = await win.outerSize();
  let x = beforePos.x + Math.round((beforeSize.width - afterSize.width) / 2);
  let y = beforePos.y;
  if (monitor) {
    const minX = monitor.position.x;
    const minY = monitor.position.y;
    const maxX = monitor.position.x + monitor.size.width - afterSize.width;
    const maxY = monitor.position.y + monitor.size.height - afterSize.height;
    x = clamp(x, minX, Math.max(minX, maxX));
    y = clamp(y, minY, Math.max(minY, maxY));
  }
  await win.setPosition(new PhysicalPosition(x, y));
}

const HIT_SELECTOR =
  "[data-hit], [data-dashboard], [data-dashboard-toggle], [data-drag-handle], [role='dialog'], .app-modal-backdrop";

/**
 * The window is transparent and always on top. Empty space must not take the
 * mouse, including the area left behind when the dashboard collapses.
 */
export function startClickThrough() {
  let stopped = false;
  let ignoring = false;
  let pointerDown = false;

  const onDown = () => {
    pointerDown = true;
  };
  const onUp = () => {
    pointerDown = false;
  };
  window.addEventListener("pointerdown", onDown);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);

  const tick = async () => {
    if (stopped || pointerDown) return;
    try {
      const win = getCurrentWindow();
      const [cursor, origin, size, scale] = await Promise.all([
        cursorPosition(),
        win.outerPosition(),
        win.outerSize(),
        win.scaleFactor(),
      ]);
      const inside =
        cursor.x >= origin.x &&
        cursor.y >= origin.y &&
        cursor.x < origin.x + size.width &&
        cursor.y < origin.y + size.height;
      let interactive = false;
      if (inside) {
        const dpr = window.devicePixelRatio || scale;
        const x = (cursor.x - origin.x) / dpr;
        const y = (cursor.y - origin.y) / dpr;
        const el = document.elementFromPoint(x, y);
        interactive = el instanceof Element && !!el.closest(HIT_SELECTOR);
      }
      const nextIgnore = !interactive;
      if (nextIgnore !== ignoring) {
        await win.setIgnoreCursorEvents(nextIgnore);
        ignoring = nextIgnore;
      }
    } catch {
      /* browser preview has no window */
    }
  };

  const timer = window.setInterval(() => void tick(), 32);
  return () => {
    stopped = true;
    window.clearInterval(timer);
    window.removeEventListener("pointerdown", onDown);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    void getCurrentWindow()
      .setIgnoreCursorEvents(false)
      .catch(() => undefined);
  };
}

/** Move the widget back to the top center of the monitor it's on. */
export async function recenterWindow() {
  try {
    const win = getCurrentWindow();
    const monitor = await currentMonitor();
    if (!monitor) return;
    const outer = await win.outerSize();
    const x =
      monitor.position.x + Math.round((monitor.size.width - outer.width) / 2);
    const y = monitor.position.y + Math.round(TOP_MARGIN * monitor.scaleFactor);
    await win.setPosition(new PhysicalPosition(x, y));
  } catch {
    /* browser preview has no window to move */
  }
}

export async function openDonationPage() {
  try {
    await openUrl(DONATION_URL);
  } catch {
    window.open(DONATION_URL, "_blank", "noopener");
  }
}
