import { Lock, Shield, Volume2, VolumeX } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { useSound } from '../../context/SoundContext';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

export function SoundControlsModal() {
  const { isAdmin } = useAuth();
  const { pushToast } = useNotifications();
  const {
    soundState,
    audioUnlocked,
    audioBlocked,
    audioSupported,
    settingsOpen,
    setSettingsOpen,
    unlockAudio,
    testCriticalSound,
    testHighSound,
    updatePreferences,
    updatePolicy,
  } = useSound();

  if (!soundState) return null;

  const { policy, preferences, effective } = soundState;

  return (
    <Modal
      open={settingsOpen}
      onClose={() => setSettingsOpen(false)}
      title="Intelligent Alert Sound System"
      subtitle="Configure distinct SOC audible alerts for Critical and High incidents. Medium and Low notifications always remain silent."
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-6">
        {/* Browser Audio Readiness */}
        <div className="rounded-btn border border-white/12 bg-navy-950/75 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            {audioUnlocked ? (
              <Volume2 size={18} className="mt-0.5 text-lime-signal shrink-0" />
            ) : (
              <VolumeX size={18} className="mt-0.5 text-amber-300 shrink-0" />
            )}
            <div>
              <p className="text-sm font-semibold text-ink-primary">
                {!audioSupported
                  ? 'Web Audio Unavailable in This Browser'
                  : audioUnlocked
                    ? 'Browser Audio Active & Ready'
                    : audioBlocked
                      ? 'Audio Blocked by Browser Policy'
                      : 'Audio Permission Pending Interaction'}
              </p>
              <p className="text-xs text-ink-secondary mt-0.5">
                {audioUnlocked
                  ? 'Critical sirens and High priority chimes will sound for newly arriving alerts.'
                  : 'Click Enable Alert Sounds below to grant browser audio playback permission. Visual alerts always remain active.'}
              </p>
            </div>
          </div>

          <Button
            variant={audioUnlocked ? 'secondary' : 'primary'}
            size="sm"
            onClick={async () => {
              const ok = await unlockAudio();
              pushToast({
                tone: ok ? 'success' : 'error',
                title: ok ? 'Alert sounds enabled' : 'Browser blocked audio',
                description: ok
                  ? 'Use the preview buttons below to verify Critical and High tones.'
                  : 'Check browser site permissions to allow audio playback.',
              });
            }}
          >
            <Volume2 size={14} />
            <span>{audioUnlocked ? 'Audio Enabled' : 'Enable Alert Sounds'}</span>
          </Button>
        </div>

        {/* Distinct Sound Previews */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-btn border border-severity-critical/35 bg-severity-critical/[0.06] p-4 space-y-3">
            <div>
              <span className="font-mono text-[11px] uppercase tracking-wider text-severity-critical">
                Critical Severity
              </span>
              <p className="text-sm font-medium text-ink-primary mt-0.5">
                Urgent Repeating SOC Siren
              </p>
              <p className="text-xs text-ink-secondary mt-1">
                Repeats every {policy.critical_repeat_seconds}s until acknowledged or silenced.
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => void testCriticalSound()}>
              <Volume2 size={14} />
              <span>Preview Critical Siren</span>
            </Button>
          </div>

          <div className="rounded-btn border border-severity-high/35 bg-severity-high/[0.06] p-4 space-y-3">
            <div>
              <span className="font-mono text-[11px] uppercase tracking-wider text-severity-high">
                High Severity
              </span>
              <p className="text-sm font-medium text-ink-primary mt-0.5">
                Short Priority Dual-Chime
              </p>
              <p className="text-xs text-ink-secondary mt-1">
                Plays once on arrival. Clearly distinct and less urgent than Critical.
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => void testHighSound()}>
              <Volume2 size={14} />
              <span>Preview High Tone</span>
            </Button>
          </div>
        </div>

        {/* Analyst Preferences */}
        <div className="space-y-4 pt-2 border-t border-white/[0.08]">
          <p className="font-mono text-[12px] uppercase tracking-wider text-cyan-electric">
            Personal Audio Preferences
          </p>

          <div className="space-y-3">
            <label className="flex items-center justify-between gap-4 text-sm text-ink-primary cursor-pointer">
              <span>Master Alert Sounds</span>
              <input
                type="checkbox"
                checked={preferences.master_enabled}
                onChange={(e) => void updatePreferences({ master_enabled: e.target.checked })}
                className="w-4 h-4 accent-lime-signal"
              />
            </label>

            <label className="flex items-center justify-between gap-4 text-sm text-ink-primary">
              <span className="flex items-center gap-2">
                <span>Critical Alert Siren</span>
                {policy.critical_mandatory_sound && (
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase px-2 py-0.5 rounded bg-lime-signal/10 border border-lime-signal/35 text-lime-signal">
                    <Lock size={10} />
                    Mandatory Policy
                  </span>
                )}
              </span>
              <input
                type="checkbox"
                disabled={policy.critical_mandatory_sound}
                checked={effective.critical_sound_active}
                onChange={(e) => void updatePreferences({ critical_enabled: e.target.checked })}
                className="w-4 h-4 accent-lime-signal disabled:opacity-60"
              />
            </label>

            <label className="flex items-center justify-between gap-4 text-sm text-ink-primary">
              <span>High Alert Priority Tone</span>
              <input
                type="checkbox"
                disabled={!policy.allow_analyst_mute_high}
                checked={preferences.high_enabled}
                onChange={(e) => void updatePreferences({ high_enabled: e.target.checked })}
                className="w-4 h-4 accent-lime-signal disabled:opacity-60"
              />
            </label>

            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs font-mono text-ink-secondary">
                <span>Playback Volume</span>
                <span>{Math.round(preferences.volume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={preferences.volume}
                onChange={(e) => void updatePreferences({ volume: Number(e.target.value) })}
                className="w-full accent-cyan-electric"
              />
            </div>

            <p className="font-mono text-[11px] text-ink-muted">
              Medium &amp; Low alerts: Strictly silent (visual notifications only).
            </p>
          </div>
        </div>

        {/* Admin Workspace Sound Policy */}
        {isAdmin && (
          <div className="space-y-3 pt-4 border-t border-white/[0.08]">
            <div className="flex items-center gap-2 font-mono text-[12px] uppercase tracking-wider text-lime-signal">
              <Shield size={14} />
              <span>Administrator Workspace Sound Policy</span>
            </div>

            <label className="flex items-center justify-between gap-4 text-sm text-ink-secondary cursor-pointer">
              <span>Require Critical Alert Alarm for all analysts</span>
              <input
                type="checkbox"
                checked={policy.critical_mandatory_sound}
                onChange={(e) =>
                  void updatePolicy({ critical_mandatory_sound: e.target.checked })
                }
                className="w-4 h-4 accent-lime-signal"
              />
            </label>

            <label className="flex items-center justify-between gap-4 text-sm text-ink-secondary cursor-pointer">
              <span>Allow analysts to mute High-severity tones</span>
              <input
                type="checkbox"
                checked={policy.allow_analyst_mute_high}
                onChange={(e) =>
                  void updatePolicy({ allow_analyst_mute_high: e.target.checked })
                }
                className="w-4 h-4 accent-lime-signal"
              />
            </label>

            <div className="flex items-center justify-between gap-4 text-sm text-ink-secondary">
              <span>Critical Siren Repeat Interval (seconds)</span>
              <select
                value={policy.critical_repeat_seconds}
                onChange={(e) =>
                  void updatePolicy({ critical_repeat_seconds: Number(e.target.value) })
                }
                className="rounded-btn border border-white/15 bg-navy-950 px-3 py-1.5 font-mono text-xs text-ink-primary"
              >
                {[4, 6, 8, 12, 15].map((sec) => (
                  <option key={sec} value={sec}>
                    Every {sec}s
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
