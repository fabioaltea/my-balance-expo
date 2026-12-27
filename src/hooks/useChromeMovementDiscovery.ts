import { useEffect, useRef, useState } from 'react';
import { getChromeAIAvailability, prepareChromeAI } from '@/src/helpers/ChromeBuiltInAI';
import { suggestMovementWithChrome } from '@/src/helpers/ChromeMovementDiscovery';

export function useChromeMovementDiscovery() {
  const [availability, setAvailability] =
    useState<Awaited<ReturnType<typeof getChromeAIAvailability>>>();
  const download = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<number>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void getChromeAIAvailability().then((status) => {
      if (active) setAvailability(status);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => () => download.current?.abort(), []);

  const enable = async () => {
    if (download.current) return;
    const controller = new AbortController();
    download.current = controller;
    setFailed(false);
    setProgress(0);
    try {
      await prepareChromeAI(controller.signal, (fraction) => {
        if (!controller.signal.aborted) setProgress(Math.round(fraction * 100));
      });
      const status = await getChromeAIAvailability();
      if (!controller.signal.aborted) setAvailability(status);
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      download.current = null;
      if (!controller.signal.aborted) setProgress(undefined);
    }
  };

  return {
    suggest: availability === 'available' ? suggestMovementWithChrome : undefined,
    canEnable: availability === 'downloadable' || availability === 'downloading',
    enable,
    progress,
    failed,
  };
}
