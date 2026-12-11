import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { api, setUnauthorizedHandler, type AuthStatus } from "@/api";

export type ViewName = "memory" | "trails" | "timeline" | "stats" | "settings";

const VALID_VIEWS = new Set<ViewName>(["memory", "trails", "timeline", "stats", "settings"]);

function readViewFromHash(): ViewName {
  const raw = window.location.hash.replace(/^#\/?/, "") as ViewName;
  return VALID_VIEWS.has(raw) ? raw : "memory";
}

function useKleioState() {
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [activeView, setActiveViewState] = useState<ViewName>(readViewFromHash);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<number>(undefined);

  const refreshAuth = async () => setAuth(await api.authStatus());

  useEffect(() => {
    setUnauthorizedHandler(() => setAuth((prev) => prev && { ...prev, authenticated: false }));
    refreshAuth();
    const onHashChange = () => setActiveViewState(readViewFromHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const setActiveView = (view: ViewName) => {
    setActiveViewState(view);
    const nextHash = `#/${view}`;
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
  };

  return {
    auth,
    refreshAuth,
    activeView,
    setActiveView,
    selectedId,
    setSelectedId,
    dataVersion,
    bumpDataVersion: () => setDataVersion((v) => v + 1),
    toast,
    notify: (message: string) => {
      setToast(message);
      window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => setToast(""), 2000);
    },
  };
}

const KleioContext = createContext<ReturnType<typeof useKleioState> | null>(null);

export function KleioProvider({ children }: { children: ReactNode }) {
  const state = useKleioState();
  return (
    <KleioContext.Provider value={state}>
      {children}
      {state.toast && (
        <div
          className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-lg"
          role="status"
          aria-live="polite"
        >
          {state.toast}
        </div>
      )}
    </KleioContext.Provider>
  );
}

export function useKleio() {
  const context = useContext(KleioContext);
  if (!context) throw new Error("useKleio must be used inside KleioProvider");
  return context;
}
