import {useCallback, useEffect, useState} from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{outcome: 'accepted' | 'dismissed'; platform: string}>;
  prompt(): Promise<void>;
}

// Module-level store so beforeinstallprompt is captured immediately at app boot
// and remains available when navigating to Impostazioni or any other view.
let sharedDeferredPrompt: BeforeInstallPromptEvent | null = null;
let sharedIsInstalled =
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & {standalone?: boolean}).standalone === true);

const listeners = new Set<() => void>();
let initialized = false;

function notifyAll() {
  listeners.forEach((fn) => fn());
}

function initPWAListeners() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    sharedDeferredPrompt = e as BeforeInstallPromptEvent;
    notifyAll();
  });

  window.addEventListener('appinstalled', () => {
    sharedIsInstalled = true;
    sharedDeferredPrompt = null;
    notifyAll();
  });

  const standaloneMedia = window.matchMedia('(display-mode: standalone)');
  standaloneMedia.addEventListener?.('change', (e) => {
    if (e.matches) {
      sharedIsInstalled = true;
      sharedDeferredPrompt = null;
      notifyAll();
    }
  });
}

// Start capturing immediately upon module import
initPWAListeners();

export function usePWAInstall() {
  const [, setTick] = useState(0);

  useEffect(() => {
    initPWAListeners();
    const update = () => setTick((t) => t + 1);
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);

  const isIOS =
    typeof navigator !== 'undefined' &&
    (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) &&
    !(window as unknown as {MSStream?: unknown}).MSStream;

  const isAndroid =
    typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);

  const isInIframe =
    typeof window !== 'undefined' && window.self !== window.top;

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!sharedDeferredPrompt) return 'unavailable';
    const promptEvent = sharedDeferredPrompt;
    await promptEvent.prompt();
    const {outcome} = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      sharedIsInstalled = true;
    }
    sharedDeferredPrompt = null;
    notifyAll();
    return outcome;
  }, []);

  return {
    canPrompt: Boolean(sharedDeferredPrompt) && !sharedIsInstalled,
    isInstalled: sharedIsInstalled,
    isIOS,
    isAndroid,
    isInIframe,
    promptInstall,
  };
}
