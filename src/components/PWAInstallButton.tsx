import { useEffect, useState } from 'react';
import { Download, Share } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function getIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function getIsIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function PWAInstallButton() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(getIsStandalone);
  const [showIosTip, setShowIosTip] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (isInstalled) return null;

  const isIos = getIsIos();
  if (!deferredPrompt && !isIos) return null;

  const handleInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') setIsInstalled(true);
      setDeferredPrompt(null);
    } else if (isIos) {
      setShowIosTip((prev) => !prev);
    }
  };

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => void handleInstall()}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#e8a45c]/50 bg-[#e8a45c]/15 px-3 py-2 text-xs font-medium text-[#f5e7d2] transition hover:bg-[#e8a45c]/25 cursor-pointer"
      >
        {isIos ? <Share className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
        Install Driftline app
      </button>
      {showIosTip && isIos && (
        <p className="rounded-md bg-black/40 px-2.5 py-2 text-[11px] leading-relaxed text-white/75">
          Tap the browser Share icon, then choose <strong>Add to Home Screen</strong> for fullscreen offline driving.
        </p>
      )}
    </div>
  );
}
