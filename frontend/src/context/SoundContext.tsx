import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { apiRequest } from '../services/api';
import { sentinelSoundEngine } from '../services/soundEngine';
import type { NotificationItem, SoundStateResponse } from '../types/sentinel';
import { useAuth } from './AuthContext';
import { useNotifications } from './NotificationContext';

interface SoundContextValue {
  soundState: SoundStateResponse | null;
  audioUnlocked: boolean;
  audioBlocked: boolean;
  audioSupported: boolean;
  activeQueue: NotificationItem[];
  activeAlarm: NotificationItem | null;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  unlockAudio: () => Promise<boolean>;
  testCriticalSound: () => Promise<boolean>;
  testHighSound: () => Promise<boolean>;
  silenceActiveAlarm: () => void;
  acknowledgeActiveAlarm: () => Promise<void>;
  updatePreferences: (patch: Partial<SoundStateResponse['preferences']>) => Promise<void>;
  updatePolicy: (patch: Partial<SoundStateResponse['policy']>) => Promise<void>;
}

const SoundContext = createContext<SoundContextValue | null>(null);

export function SoundProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { notifications, hasLoaded, acknowledge, pushToast } = useNotifications();

  const [soundState, setSoundState] = useState<SoundStateResponse | null>(null);
  const [audioUnlocked, setAudioUnlocked] = useState(
    () => sentinelSoundEngine.getState() === 'running'
  );
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeQueue, setActiveQueue] = useState<NotificationItem[]>([]);

  // Track baseline notification IDs on initial load so historical alerts never trigger sound
  const initializedRef = useRef(false);
  const seenIdsRef = useRef<Set<number>>(new Set());
  const silencedIdsRef = useRef<Set<number>>(new Set());
  const repeatTimerRef = useRef<number | null>(null);

  const audioSupported = sentinelSoundEngine.isSupported();

  // Fetch sound preferences & workspace policy when authenticated (reset trackers on account switch)
  useEffect(() => {
    setActiveQueue([]);
    initializedRef.current = false;
    seenIdsRef.current.clear();
    silencedIdsRef.current.clear();

    if (!user) {
      setSoundState(null);
      return;
    }

    apiRequest<SoundStateResponse>('/api/sound/preferences')
      .then((res) => setSoundState(res))
      .catch(() => {});
  }, [user?.id]);

  // Monitor arriving notifications for new CRITICAL or HIGH alerts only
  useEffect(() => {
    if (!user || !hasLoaded) return;

    if (!initializedRef.current) {
      // Mark baseline notifications as seen even if the initial list is empty,
      // so the very first alert assigned to a fresh Analyst triggers immediately.
      // Unread, unacknowledged CRITICAL/HIGH ASSIGNMENT (Analyst) or ESCALATION (Admin)
      // notifications remain discoverable with NO fixed time expiry until acknowledged.
      const pendingUrgent: NotificationItem[] = [];

      for (const n of notifications) {
        seenIdsRef.current.add(n.id);
        const isPendingPriority =
          !n.is_read &&
          !n.acknowledged_at &&
          (n.severity === 'CRITICAL' || n.severity === 'HIGH') &&
          ((user.role === 'ANALYST' && n.category === 'ASSIGNMENT') ||
            (user.role === 'ADMIN' && n.category === 'ESCALATION'));

        if (isPendingPriority) {
          pendingUrgent.push(n);
        }
      }

      initializedRef.current = true;
      if (pendingUrgent.length > 0) {
        setActiveQueue(
          pendingUrgent.sort((a, b) => {
            if (a.severity === b.severity) return b.id - a.id;
            return a.severity === 'CRITICAL' ? -1 : 1;
          })
        );
      }
      return;
    }

    const newlyArrived = notifications.filter(
      (n) =>
        !seenIdsRef.current.has(n.id) &&
        !n.acknowledged_at &&
        (n.severity === 'CRITICAL' || n.severity === 'HIGH')
    );

    notifications.forEach((n) => seenIdsRef.current.add(n.id));

    if (newlyArrived.length > 0) {
      setActiveQueue((prev) => {
        const merged = [...prev];
        for (const item of newlyArrived) {
          if (!merged.some((x) => x.id === item.id) && !silencedIdsRef.current.has(item.id)) {
            merged.push(item);
          }
        }
        // Prioritize CRITICAL ahead of HIGH so a Critical alert is never buried
        return merged.sort((a, b) => {
          if (a.severity === b.severity) return b.id - a.id;
          return a.severity === 'CRITICAL' ? -1 : 1;
        });
      });
    }

    // Remove any items that were acknowledged elsewhere (e.g. Analyst Review)
    setActiveQueue((prev) =>
      prev.filter((queued) => {
        const latest = notifications.find((n) => n.id === queued.id);
        return latest ? !latest.acknowledged_at : false;
      })
    );
  }, [user?.id, hasLoaded, notifications]);

  const activeAlarm = activeQueue[0] ?? null;

  // Non-overlapping priority audio playback scheduler
  useEffect(() => {
    if (repeatTimerRef.current !== null) {
      window.clearInterval(repeatTimerRef.current);
      repeatTimerRef.current = null;
    }

    if (!activeAlarm || !soundState) return;

    const vol = soundState.effective.volume;

    if (activeAlarm.severity === 'CRITICAL' && soundState.effective.critical_sound_active) {
      const trigger = async () => {
        const played = await sentinelSoundEngine.playCriticalSiren(vol);
        setAudioUnlocked(played);
        setAudioBlocked(!played);
      };
      void trigger();

      const repeatMs = Math.max(3, soundState.policy.critical_repeat_seconds) * 1000;
      repeatTimerRef.current = window.setInterval(() => {
        void trigger();
      }, repeatMs);
    } else if (activeAlarm.severity === 'HIGH' && soundState.effective.high_sound_active) {
      void sentinelSoundEngine.playHighTone(vol).then((played) => {
        setAudioUnlocked(played);
        setAudioBlocked(!played);
      });
    }

    return () => {
      if (repeatTimerRef.current !== null) {
        window.clearInterval(repeatTimerRef.current);
        repeatTimerRef.current = null;
      }
    };
  }, [activeAlarm?.id, activeAlarm?.severity, soundState]);

  const unlockAudio = useCallback(async () => {
    const ok = await sentinelSoundEngine.unlock();
    setAudioUnlocked(ok);
    setAudioBlocked(!ok);
    if (ok && soundState && !soundState.preferences.audio_onboarded) {
      try {
        const updated = await apiRequest<SoundStateResponse>('/api/sound/preferences', {
          method: 'PATCH',
          body: JSON.stringify({ audio_onboarded: true }),
        });
        setSoundState(updated);
      } catch {
        // Non-blocking
      }
    }
    return ok;
  }, [soundState]);

  const testCriticalSound = useCallback(async () => {
    const ok = await sentinelSoundEngine.playCriticalSiren(soundState?.effective.volume ?? 0.75);
    setAudioUnlocked(ok);
    setAudioBlocked(!ok);
    if (!ok) {
      pushToast({
        tone: 'error',
        title: 'Browser blocked audio playback',
        description: 'Interact with the page or enable sound permissions in your browser settings.',
      });
    }
    return ok;
  }, [soundState, pushToast]);

  const testHighSound = useCallback(async () => {
    const ok = await sentinelSoundEngine.playHighTone(soundState?.effective.volume ?? 0.75);
    setAudioUnlocked(ok);
    setAudioBlocked(!ok);
    if (!ok) {
      pushToast({
        tone: 'error',
        title: 'Browser blocked audio playback',
        description: 'Interact with the page or enable sound permissions in your browser settings.',
      });
    }
    return ok;
  }, [soundState, pushToast]);

  const silenceActiveAlarm = useCallback(() => {
    if (!activeAlarm) return;
    silencedIdsRef.current.add(activeAlarm.id);
    setActiveQueue((prev) => prev.filter((item) => item.id !== activeAlarm.id));
  }, [activeAlarm]);

  const acknowledgeActiveAlarm = useCallback(async () => {
    if (!activeAlarm) return;
    const id = activeAlarm.id;
    silencedIdsRef.current.add(id);
    setActiveQueue((prev) => prev.filter((item) => item.id !== id));
    try {
      await acknowledge(id);
      pushToast({ tone: 'success', title: 'Alert notification acknowledged' });
    } catch {
      // Visual removal already applied
    }
  }, [activeAlarm, acknowledge, pushToast]);

  const updatePreferences = useCallback(
    async (patch: Partial<SoundStateResponse['preferences']>) => {
      const updated = await apiRequest<SoundStateResponse>('/api/sound/preferences', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setSoundState(updated);
    },
    []
  );

  const updatePolicy = useCallback(
    async (patch: Partial<SoundStateResponse['policy']>) => {
      const updated = await apiRequest<SoundStateResponse>('/api/sound/policy', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setSoundState(updated);
    },
    []
  );

  return (
    <SoundContext.Provider
      value={{
        soundState,
        audioUnlocked,
        audioBlocked,
        audioSupported,
        activeQueue,
        activeAlarm,
        settingsOpen,
        setSettingsOpen,
        unlockAudio,
        testCriticalSound,
        testHighSound,
        silenceActiveAlarm,
        acknowledgeActiveAlarm,
        updatePreferences,
        updatePolicy,
      }}
    >
      {children}
    </SoundContext.Provider>
  );
}

export function useSound(): SoundContextValue {
  const ctx = useContext(SoundContext);
  if (!ctx) {
    throw new Error('useSound must be used inside SoundProvider');
  }
  return ctx;
}
