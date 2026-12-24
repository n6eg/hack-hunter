import { useEffect, useRef, useState } from 'react';
import { getWsUrl } from '../api/client';

export type LiveMessage = { type: string; payload: any; ts?: string };

export function useLive(onMessage: (msg: LiveMessage) => void) {
  const [connected, setConnected] = useState(false);
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;

  useEffect(() => {
    let ws: WebSocket | null = null;
    let stopped = false;
    let retry = 0;
    let timer: any = null;

    function connect() {
      if (stopped) return;
      const url = getWsUrl();
      try {
        ws = new WebSocket(url);
      } catch {
        schedule();
        return;
      }
      ws.onopen = () => { setConnected(true); retry = 0; };
      ws.onclose = () => { setConnected(false); if (!stopped) schedule(); };
      ws.onerror = () => { /* close will follow */ };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          onMessageRef.current(msg);
        } catch { /* ignore */ }
      };
    }

    function schedule() {
      const delay = Math.min(1000 * Math.pow(2, retry++), 10000);
      timer = setTimeout(connect, delay);
    }

    connect();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      try { ws?.close(); } catch {}
    };
  }, []);

  return { connected };
}
