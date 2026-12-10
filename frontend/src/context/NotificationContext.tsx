import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { apiRequest } from '../services/api';
import type { NotificationItem, PulseSnapshot } from '../types/sentinel';
import { useAuth } from './AuthContext';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

interface NotificationContextValue {
  notifications: NotificationItem[];
  unacknowledgedAssignments: NotificationItem[];
  unreadCount: number;
  hasLoaded: boolean;
  pulse: PulseSnapshot;
  toasts: ToastMessage[];
  refreshNotifications: () => Promise<void>;
  markRead: (id: number) => Promise<void>;
  markAllRead: () => Promise<void>;
  acknowledge: (id: number) => Promise<void>;
  acknowledgeAllAssignments: () => Promise<void>;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const DEFAULT_PULSE: PulseSnapshot = {
  state: 'IDLE',
  active_jobs: 0,
  message: 'Ready — no AI enrichment currently running',
  updated_at: new Date().toISOString(),
};

const NotificationContext = createContext<NotificationContextValue | null>(null);

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unacknowledgedAssignments, setUnacknowledgedAssignments] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [pulse, setPulse] = useState<PulseSnapshot>(DEFAULT_PULSE);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const [notifRes, pulseRes] = await Promise.all([
        apiRequest<{
          items: NotificationItem[];
          unread_count: number;
          unacknowledged_assignments?: NotificationItem[];
        }>('/api/notifications'),
        apiRequest<PulseSnapshot>('/api/system/pulse'),
      ]);
      setNotifications(notifRes.items);
      setUnacknowledgedAssignments(notifRes.unacknowledged_assignments ?? []);
      setUnreadCount(notifRes.unread_count);
      setPulse(pulseRes);
      setHasLoaded(true);
    } catch {
      // Keep previous state quietly on background refresh
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setUnacknowledgedAssignments([]);
      setUnreadCount(0);
      setHasLoaded(false);
      setPulse(DEFAULT_PULSE);
      return;
    }
    setHasLoaded(false);
    void refreshNotifications();

    const interval = window.setInterval(() => {
      void refreshNotifications();
    }, 10000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void refreshNotifications();
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [user?.id, refreshNotifications]);

  const markRead = useCallback(async (id: number) => {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
    );
    setUnacknowledgedAssignments((prev) => prev.filter((n) => n.id !== id));
    setUnreadCount((prev) => Math.max(0, prev - 1));
  }, []);

  const acknowledge = useCallback(async (id: number) => {
    const res = await apiRequest<{ notification: NotificationItem }>(
      `/api/notifications/${id}/acknowledge`,
      { method: 'PATCH' }
    );
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? res.notification : n))
    );
    setUnacknowledgedAssignments((prev) => prev.filter((n) => n.id !== id));
    setUnreadCount((prev) => Math.max(0, prev - 1));
  }, []);

  const acknowledgeAllAssignments = useCallback(async () => {
    await apiRequest('/api/notifications/acknowledge-assignments', { method: 'POST' });
    const nowIso = new Date().toISOString();
    setUnacknowledgedAssignments((prev) => {
      const ackIds = new Set(prev.map((n) => n.id));
      if (ackIds.size > 0) {
        setNotifications((all) =>
          all.map((n) =>
            ackIds.has(n.id) ? { ...n, is_read: true, acknowledged_at: nowIso } : n
          )
        );
        setUnreadCount((count) => Math.max(0, count - ackIds.size));
      }
      return [];
    });
  }, []);

  const markAllRead = useCallback(async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnacknowledgedAssignments([]);
    setUnreadCount(0);
  }, []);

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unacknowledgedAssignments,
        unreadCount,
        hasLoaded,
        pulse,
        toasts,
        refreshNotifications,
        markRead,
        markAllRead,
        acknowledge,
        acknowledgeAllAssignments,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used inside NotificationProvider');
  }
  return ctx;
}
