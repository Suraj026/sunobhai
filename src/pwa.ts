import { useEffect, useRef, useState } from "react";
import { hasOpenWorkout, loadWorkout } from "./storage/workout-store";

type InstallPrompt = Event & { prompt: () => Promise<unknown> };

export function usePwa() {
  const [offlineReady, setOfflineReady] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt>();
  const registration = useRef<ServiceWorkerRegistration | undefined>(undefined);
  const acceptUpdate = useRef<(() => boolean) | undefined>(undefined);

  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    const workers = navigator.serviceWorker;
    let disposed = false;
    let observed: ServiceWorker | null = null;
    function check() {
      if (disposed) return;
      setOfflineReady(Boolean(workers.controller));
      setUpdateReady(Boolean(registration.current?.waiting));
    }
    function watchInstalling() {
      observed?.removeEventListener("statechange", check);
      observed = registration.current?.installing ?? null;
      observed?.addEventListener("statechange", check);
      check();
    }
    function controllerChanged() {
      check();
      if (acceptUpdate.current?.()) window.location.reload();
      acceptUpdate.current = undefined;
    }
    function captureInstall(event: Event) {
      event.preventDefault();
      setInstallPrompt(event as InstallPrompt);
    }
    function installed() {
      setInstallPrompt(undefined);
    }
    workers.addEventListener("controllerchange", controllerChanged);
    window.addEventListener("beforeinstallprompt", captureInstall);
    window.addEventListener("appinstalled", installed);
    void workers
      .register("/sw.js")
      .then((active) => {
        if (disposed) return;
        registration.current = active;
        active.addEventListener("updatefound", watchInstalling);
        watchInstalling();
      })
      .catch(() => {
        // The app can still work online if the browser rejects registration.
      });
    return () => {
      disposed = true;
      registration.current?.removeEventListener("updatefound", watchInstalling);
      observed?.removeEventListener("statechange", check);
      workers.removeEventListener("controllerchange", controllerChanged);
      window.removeEventListener("beforeinstallprompt", captureInstall);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  async function update(canUpdate: () => boolean) {
    try {
      if (!canUpdate() || hasOpenWorkout(await loadWorkout()) || !canUpdate())
        return;
      const waiting = registration.current?.waiting;
      if (!waiting) return;
      acceptUpdate.current = canUpdate;
      waiting.postMessage({ type: "SKIP_WAITING" });
    } catch {
      acceptUpdate.current = undefined;
    }
  }

  async function install() {
    const prompt = installPrompt;
    setInstallPrompt(undefined);
    try {
      await prompt?.prompt();
    } catch {
      // Installation instructions stay available in Settings.
    }
  }

  return {
    offlineReady,
    updateReady,
    update,
    install: installPrompt ? install : undefined,
  };
}
