import { useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  ArrowRight,
  Check,
  ShieldAlert,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useSound } from '../../context/SoundContext';
import { Button } from '../ui/Button';

export function PriorityAlertBanner() {
  const {
    activeAlarm,
    activeQueue,
    audioBlocked,
    audioUnlocked,
    soundState,
    unlockAudio,
    silenceActiveAlarm,
    acknowledgeActiveAlarm,
  } = useSound();
  const navigate = useNavigate();

  // First-time audio onboarding prompt (non-intrusive bar when user has not enabled sound yet)
  const needsOnboarding =
    soundState && !soundState.preferences.audio_onboarded && !audioUnlocked && !activeAlarm;

  if (needsOnboarding) {
    return (
      <div className="border-b border-cyan-electric/25 bg-cyan-electric/[0.07] px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs sm:text-sm text-ink-primary">
          <Volume2 size={16} className="text-cyan-electric shrink-0" aria-hidden="true" />
          <span>
            Enable SOC Alert Sounds so newly arriving{' '}
            <strong className="text-severity-critical">Critical</strong> and{' '}
            <strong className="text-severity-high">High</strong> alerts trigger distinct audible tones.
          </span>
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={() => void unlockAudio()}
        >
          <Volume2 size={14} aria-hidden="true" />
          <span>Enable Alert Sounds</span>
        </Button>
      </div>
    );
  }

  if (!activeAlarm) return null;

  const isCritical = activeAlarm.severity === 'CRITICAL';

  return (
    <div
      role="alert"
      className={`border-b px-4 sm:px-8 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
        isCritical
          ? 'border-severity-critical/50 bg-severity-critical/15'
          : 'border-severity-high/45 bg-severity-high/15'
      }`}
    >
      <div className="flex items-start gap-3 min-w-0">
        {isCritical ? (
          <AlertOctagon
            size={20}
            className="mt-0.5 text-severity-critical shrink-0 animate-sentinel-pulse"
            aria-hidden="true"
          />
        ) : (
          <ShieldAlert
            size={20}
            className="mt-0.5 text-severity-high shrink-0"
            aria-hidden="true"
          />
        )}

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`font-mono text-[12px] font-bold uppercase tracking-wider ${
                isCritical ? 'text-red-300' : 'text-amber-300'
              }`}
            >
              {activeAlarm.severity} PRIORITY ALERT
              {activeQueue.length > 1 ? ` (+${activeQueue.length - 1} queued)` : ''}
            </span>

            {audioBlocked && (
              <span className="inline-flex items-center gap-1 font-mono text-[11px] uppercase px-2 py-0.5 rounded bg-navy-950/80 border border-amber-400/40 text-amber-200">
                <VolumeX size={11} />
                <span>Audio Blocked by Browser · Visual Alert Active</span>
              </span>
            )}
          </div>

          <p className="text-sm font-semibold text-ink-primary mt-0.5 truncate">
            {activeAlarm.title}
          </p>
          <p className="text-xs text-ink-secondary truncate">{activeAlarm.message}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
        {audioBlocked && (
          <Button variant="outline" size="sm" onClick={() => void unlockAudio()}>
            Retry Audio
          </Button>
        )}

        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            void acknowledgeActiveAlarm();
            navigate(activeAlarm.target_route);
          }}
        >
          <span>Investigate</span>
          <ArrowRight size={14} />
        </Button>

        <Button
          variant="primary"
          size="sm"
          onClick={() => void acknowledgeActiveAlarm()}
        >
          <Check size={14} />
          <span>Acknowledge</span>
        </Button>

        <Button variant="ghost" size="sm" onClick={silenceActiveAlarm}>
          <VolumeX size={14} />
          <span>Silence</span>
        </Button>
      </div>
    </div>
  );
}
