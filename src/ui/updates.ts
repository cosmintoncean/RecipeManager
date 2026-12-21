import { useCallback, useEffect, useRef, useState } from 'react';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';

export type UpdateState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'current' }
  | { kind: 'available'; version: string; notes: string }
  | { kind: 'installing'; version: string; percent: number | null }
  | { kind: 'error'; message: string };

type Mode = 'startup' | 'later' | 'manual';

const EVERY_12_HOURS = 12 * 60 * 60 * 1000;

const describe = (error: unknown) => {
  const text = error instanceof Error ? error.message : String(error);
  return /network|connect|dns|timed? ?out|error sending request|resolve|offline/i.test(text)
    ? 'Could not reach the update server. Check your internet connection and try again.'
    : `The update failed: ${text}`;
};

/**
 * Looks for a newer version, signed by the app's own key, and installs it.
 * A quiet failure (offline, no release yet) only shows up when the user asked for the check.
 */
export function useUpdater(options: { ready: boolean; enabled: boolean; automatic: boolean; beforeInstall: () => Promise<void> }) {
  const [state, setState] = useState<UpdateState>({ kind: 'idle' });
  const found = useRef<Update | null>(null);
  const busy = useRef(false);
  const latest = useRef(options);
  latest.current = options;

  const install = useCallback(async () => {
    const update = found.current;
    if (!update || busy.current) return;
    busy.current = true;
    setState({ kind: 'installing', version: update.version, percent: null });
    try {
      // The new version may change how data is stored, so keep a copy first; no copy, no update.
      await latest.current.beforeInstall();
      let total = 0;
      let received = 0;
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') total = event.data.contentLength ?? 0;
        if (event.event === 'Progress') {
          received += event.data.chunkLength;
          const percent = total ? Math.min(100, Math.round((received / total) * 100)) : null;
          setState((s) => (s.kind === 'installing' ? { ...s, percent } : s));
        }
      });
      await relaunch();
    } catch (error) {
      busy.current = false;
      setState({ kind: 'error', message: describe(error) });
    }
  }, []);

  const checkNow = useCallback(async (mode: Mode) => {
    if (busy.current) return;
    if (mode === 'manual') setState({ kind: 'checking' });
    try {
      const update = await check({ timeout: 20000 });
      if (!update) {
        found.current = null;
        setState(mode === 'manual' ? { kind: 'current' } : { kind: 'idle' });
        return;
      }
      found.current = update;
      setState({ kind: 'available', version: update.version, notes: update.body ?? '' });
      if (mode === 'startup' && latest.current.automatic) await install();
    } catch (error) {
      if (mode === 'manual') setState({ kind: 'error', message: describe(error) });
      else setState((s) => (s.kind === 'checking' ? { kind: 'idle' } : s));
    }
  }, [install]);

  const started = useRef(false);
  useEffect(() => {
    if (!options.ready || !options.enabled || started.current) return;
    started.current = true;
    checkNow('startup');
  }, [options.ready, options.enabled, checkNow]);

  useEffect(() => {
    if (!options.enabled) return;
    const timer = setInterval(() => checkNow('later'), EVERY_12_HOURS);
    return () => clearInterval(timer);
  }, [options.enabled, checkNow]);

  return { state, checkNow, install };
}
