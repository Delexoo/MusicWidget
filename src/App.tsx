import { useEffect, useRef } from "react";
import { animate, motion, useMotionValue } from "motion/react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { register, unregister } from "@tauri-apps/plugin-global-shortcut";
import { Dashboard } from "./components/Dashboard";
import { Pill } from "./components/Pill";
import { resizeWindowAnchored, startClickThrough } from "./services/windowPlacement";
import { useMusicStore } from "./stores/musicStore";

const PILL_SIZE = { width: 360, height: 88 };
const DASH_SIZE = { width: 760, height: 820 };
const PILL_MIN = { width: 280, height: 72 };
const DASH_MIN = { width: 420, height: 440 };

async function sizeWindow(open: boolean) {
  try {
    await resizeWindowAnchored(open ? DASH_SIZE : PILL_SIZE, open ? DASH_MIN : PILL_MIN);
  } catch {
    /* best-effort in browser preview */
  }
}

export default function App() {
  const dashHeight = useMotionValue(0);
  const dashOpacity = useMotionValue(0);
  const sizedOnce = useRef(false);
  const { ready, dashboardOpen, hydrate, setDashboardOpen } = useMusicStore();

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => startClickThrough(), []);

  useEffect(() => {
    // Startup already places the pill at the top center. Resizing on this
    // first paint would move it again.
    const firstPaint = !sizedOnce.current;
    sizedOnce.current = true;
    if (!(firstPaint && !dashboardOpen)) {
      void sizeWindow(dashboardOpen);
    }
    const h = animate(dashHeight, dashboardOpen ? 720 : 0, {
      type: "spring",
      stiffness: 380,
      damping: 34,
    });
    const o = animate(dashOpacity, dashboardOpen ? 1 : 0, {
      type: "spring",
      stiffness: 380,
      damping: 34,
    });
    return () => {
      h.stop();
      o.stop();
    };
  }, [dashboardOpen, dashHeight, dashOpacity]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void listen("musicwidget://open-dashboard", () => {
      setDashboardOpen(true);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, [setDashboardOpen]);

  useEffect(() => {
    const hotkey = "Alt+\\";
    void register(hotkey, async () => {
      const win = getCurrentWindow();
      const visible = await win.isVisible();
      if (visible) await invoke("hide_main_window");
      else await invoke("show_main_window");
    }).catch(() => undefined);
    return () => {
      void unregister(hotkey).catch(() => undefined);
    };
  }, []);

  useEffect(() => {
    const blockBrowserChrome = (e: Event) => e.preventDefault();
    document.addEventListener("contextmenu", blockBrowserChrome);
    return () => document.removeEventListener("contextmenu", blockBrowserChrome);
  }, []);

  useEffect(() => {
    const collapseIfAway = () => {
      const { dashboardOpen, keepDashboardOpen, collapseHold } = useMusicStore.getState();
      if (dashboardOpen && !keepDashboardOpen && collapseHold === 0) {
        setDashboardOpen(false);
      }
    };

    const onPointerDown = (e: MouseEvent) => {
      const { dashboardOpen, keepDashboardOpen, collapseHold } = useMusicStore.getState();
      if (!dashboardOpen || keepDashboardOpen || collapseHold > 0) return;
      const target = e.target;
      if (!(target instanceof Element)) return;
      if (
        target.closest(
          "[data-dashboard], [data-dashboard-toggle], [data-drag-handle], [role='dialog'], .app-modal-backdrop",
        )
      ) {
        return;
      }
      setDashboardOpen(false);
    };

    window.addEventListener("blur", collapseIfAway);
    window.addEventListener("mousedown", onPointerDown, true);
    let unlisten: (() => void) | undefined;
    try {
      void getCurrentWindow()
        .onFocusChanged(({ payload: focused }) => {
          if (!focused) collapseIfAway();
        })
        .then((fn) => {
          unlisten = fn;
        })
        .catch(() => undefined);
    } catch {
      /* browser preview has no native window */
    }

    return () => {
      window.removeEventListener("blur", collapseIfAway);
      window.removeEventListener("mousedown", onPointerDown, true);
      unlisten?.();
    };
  }, [setDashboardOpen]);

  if (!ready) {
    return (
      <div className="flex h-full items-start justify-center p-3 text-sm text-[var(--muted)]">
        Loading MusicWidget…
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col items-center gap-1.5 p-3">
      <Pill />
      <motion.div
        className="w-full max-w-[760px] overflow-hidden"
        style={{ height: dashHeight, opacity: dashOpacity }}
      >
        <div className="h-[720px]">
          <Dashboard />
        </div>
      </motion.div>
    </div>
  );
}
