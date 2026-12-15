import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { getAccessToken } from '../lib/api';
import { useAuth } from './AuthContext';

export type ConnectionStatus = 'connected' | 'reconnecting' | 'disconnected';

export interface RealtimeEvent {
  type: string;
  data: any;
  timestamp?: string;
}

interface RealtimeContextValue {
  status: ConnectionStatus;
  lastEvent: RealtimeEvent | null;
  subscribe: (channel: string) => void;
  unsubscribe: (channel: string) => void;
  addListener: (eventType: string | '*', cb: (ev: RealtimeEvent) => void) => () => void;
}

const RealtimeContext = createContext<RealtimeContextValue | undefined>(undefined);

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [lastEvent, setLastEvent] = useState<RealtimeEvent | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const listenersRef = useRef<Map<string, Set<(ev: RealtimeEvent) => void>>>(new Map());
  const pendingChannelsRef = useRef<Set<string>>(new Set());
  const retryCountRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);

  const emit = useCallback((ev: RealtimeEvent) => {
    setLastEvent(ev);
    const specific = listenersRef.current.get(ev.type);
    specific?.forEach((cb) => cb(ev));
    const wildcard = listenersRef.current.get('*');
    wildcard?.forEach((cb) => cb(ev));
  }, []);

  useEffect(() => {
    if (!user) {
      wsRef.current?.close();
      wsRef.current = null;
      setStatus('disconnected');
      return;
    }

    let cancelled = false;
    let pollTimer: number | null = null;

    const getWsUrl = (token: string) => {
      const apiBase = (import.meta.env.VITE_API_BASE_URL || '').trim();
      if (apiBase.startsWith('http://') || apiBase.startsWith('https://')) {
        const wsBase = apiBase.replace(/^http/, 'ws').replace(/\/+$/, '');
        return `${wsBase}/ws?token=${encodeURIComponent(token)}`;
      }
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${proto}//${window.location.host}/api/v1/ws?token=${encodeURIComponent(token)}`;
    };

    const startPollingFallback = () => {
      if (pollTimer || cancelled) return;
      setStatus('connected');
      pollTimer = window.setInterval(() => {
        if (!cancelled) {
          emit({ type: 'realtime.sync', data: { mode: 'polling' }, timestamp: new Date().toISOString() });
        }
      }, 15000);
    };

    const connect = () => {
      const token = getAccessToken();
      if (!token || cancelled) return;

      const wsUrl = getWsUrl(token);
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        retryCountRef.current = 0;
        setStatus('connected');
        pendingChannelsRef.current.forEach((ch) => {
          ws.send(JSON.stringify({ action: 'subscribe', channel: ch }));
        });
      };

      ws.onmessage = (msg) => {
        try {
          const parsed: RealtimeEvent = JSON.parse(msg.data);
          if (parsed.type !== 'pong') {
            emit(parsed);
          }
        } catch {}
      };

      ws.onclose = () => {
        if (cancelled) return;
        retryCountRef.current += 1;
        if (retryCountRef.current >= 2 && window.location.hostname.endsWith('.vercel.app')) {
          startPollingFallback();
          return;
        }
        setStatus('reconnecting');
        const delay = Math.min(1000 * Math.pow(2, retryCountRef.current - 1), 15000);
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    const heartbeat = window.setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ action: 'ping' }));
      }
    }, 25000);

    return () => {
      cancelled = true;
      window.clearInterval(heartbeat);
      if (pollTimer) window.clearInterval(pollTimer);
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [user, emit]);

  const subscribe = useCallback((channel: string) => {
    pendingChannelsRef.current.add(channel);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ action: 'subscribe', channel }));
    }
  }, []);

  const unsubscribe = useCallback((channel: string) => {
    pendingChannelsRef.current.delete(channel);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ action: 'unsubscribe', channel }));
    }
  }, []);

  const addListener = useCallback((eventType: string | '*', cb: (ev: RealtimeEvent) => void) => {
    if (!listenersRef.current.has(eventType)) {
      listenersRef.current.set(eventType, new Set());
    }
    listenersRef.current.get(eventType)!.add(cb);
    return () => {
      listenersRef.current.get(eventType)?.delete(cb);
    };
  }, []);

  return (
    <RealtimeContext.Provider value={{ status, lastEvent, subscribe, unsubscribe, addListener }}>
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime() {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error('useRealtime must be used inside RealtimeProvider');
  return ctx;
}
