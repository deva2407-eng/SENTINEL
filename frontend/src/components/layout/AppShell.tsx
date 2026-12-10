import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Check,
  CheckCheck,
  ClipboardCheck,
  Cpu,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Menu,
  Server,
  Settings,
  Shield,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { useSound } from '../../context/SoundContext';
import { apiRequest, formatRelativeTime } from '../../services/api';
import { PriorityAlertBanner } from '../audio/PriorityAlertBanner';
import { SoundControlsModal } from '../audio/SoundControlsModal';
import { AnalystAssignmentModal } from '../notifications/AnalystAssignmentModal';
import { SeverityBadge } from '../ui/SeverityBadge';
import { IntelligencePulse } from './IntelligencePulse';

interface NavItem {
  label: string;
  to: string;
  Icon: typeof LayoutDashboard;
  badge?: string;
}

const CORE_NAV_ITEMS: NavItem[] = [
  { label: 'Overview', to: '/app/overview', Icon: LayoutDashboard },
  { label: 'Alert Centre', to: '/app/alerts', Icon: AlertTriangle },
  { label: 'AI Intelligence', to: '/app/analyses', Icon: Cpu },
  { label: 'Asset Intelligence', to: '/app/assets', Icon: Server },
  { label: 'Analyst Review', to: '/app/reviews', Icon: ClipboardCheck },
  { label: 'Reports & Intelligence', to: '/app/reports', Icon: BarChart3 },
];

const ADMIN_NAV_ITEMS: NavItem[] = [
  { label: 'Analyst Oversight', to: '/app/oversight', Icon: Users },
  { label: 'Prompt Lab', to: '/app/prompt-lab', Icon: FlaskConical },
  { label: 'Settings', to: '/app/settings', Icon: Settings },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { user, isAdmin, logout } = useAuth();
  const {
    notifications,
    unreadCount,
    pulse,
    toasts,
    markRead,
    markAllRead,
    dismissToast,
  } = useNotifications();
  const { audioUnlocked, audioBlocked, setSettingsOpen, soundState } = useSound();
  const navigate = useNavigate();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [analystsCanViewReports, setAnalystsCanViewReports] = useState(true);

  useEffect(() => {
    if (!user || isAdmin) return;
    apiRequest<{ analysts_can_view_reports: boolean }>('/api/workspace/context')
      .then((res) => setAnalystsCanViewReports(res.analysts_can_view_reports))
      .catch(() => {});
  }, [user, isAdmin]);

  const visibleCoreNav = CORE_NAV_ITEMS.filter(
    (item) => isAdmin || item.to !== '/app/reports' || analystsCanViewReports
  );

  async function handleSignOut() {
    await logout();
    navigate('/sign-in', { replace: true });
  }

  async function handleNotificationClick(id: number, targetRoute: string, isRead: boolean) {
    setNotifOpen(false);
    if (!isRead) {
      await markRead(id).catch(() => {});
    }
    navigate(targetRoute);
  }

  const soundEnabled = Boolean(soundState?.preferences.master_enabled && audioUnlocked && !audioBlocked);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-navy-950 border-r border-white/[0.08]">
      {/* Brand Header */}
      <div className="h-[72px] px-5 flex items-center justify-between border-b border-white/[0.08]">
        <Link
          to="/app/overview"
          className="inline-flex items-center gap-3"
          aria-label="SENTINEL Overview"
        >
          <span className="grid place-items-center w-8 h-8 rounded-[9px] border border-lime-signal/45 bg-lime-signal/[0.07] text-lime-signal">
            <Shield size={17} aria-hidden="true" />
          </span>
          <span className="font-display text-[17px] font-bold tracking-[0.2em] text-ink-primary">
            SENTINEL<span className="text-lime-signal">.</span>
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close sidebar"
          className="lg:hidden text-ink-muted hover:text-ink-primary"
        >
          <X size={20} />
        </button>
      </div>

      {/* Workspace Navigation */}
      <nav aria-label="Application navigation" className="flex-1 px-3 py-5 space-y-5 overflow-y-auto">
        <div className="space-y-1">
          <p className="px-3 pb-2 font-mono text-[11px] uppercase tracking-[0.16em] text-ink-subtle">
            {isAdmin ? 'Security Operations' : 'Assigned Workflow'}
          </p>
          {visibleCoreNav.map(({ label, to, Icon, badge }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `relative flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-btn text-sm font-medium transition-colors duration-micro ${
                  isActive
                    ? 'bg-cyan-electric/[0.11] text-ink-primary border border-cyan-electric/30'
                    : 'text-ink-secondary border border-transparent hover:text-ink-primary hover:bg-white/[0.03]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-lime-signal"
                      aria-hidden="true"
                    />
                  )}
                  <span className="inline-flex items-center gap-3 min-w-0">
                    <Icon
                      size={17}
                      className={isActive ? 'text-cyan-electric shrink-0' : 'text-ink-muted shrink-0'}
                      aria-hidden="true"
                    />
                    <span className="truncate">{label}</span>
                  </span>
                  {badge && (
                    <span className="font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/[0.05] text-ink-muted shrink-0">
                      {badge}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          ))}
        </div>

        {isAdmin && (
          <div className="space-y-1 pt-3 border-t border-white/[0.07]">
            <p className="px-3 pb-2 font-mono text-[11px] uppercase tracking-[0.16em] text-lime-signal/80">
              Administration &amp; Oversight
            </p>
            {ADMIN_NAV_ITEMS.map(({ label, to, Icon }) => (
              <NavLink
                key={to}
                to={to}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `relative flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-btn text-sm font-medium transition-colors duration-micro ${
                    isActive
                      ? 'bg-lime-signal/[0.10] text-ink-primary border border-lime-signal/35'
                      : 'text-ink-secondary border border-transparent hover:text-ink-primary hover:bg-white/[0.03]'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span
                        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-lime-signal"
                        aria-hidden="true"
                      />
                    )}
                    <span className="inline-flex items-center gap-3 min-w-0">
                      <Icon
                        size={17}
                        className={isActive ? 'text-lime-signal shrink-0' : 'text-ink-muted shrink-0'}
                        aria-hidden="true"
                      />
                      <span className="truncate">{label}</span>
                    </span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        )}
      </nav>

      {/* Signed-in User Card */}
      <div className="p-4 border-t border-white/[0.08] bg-navy-900/50 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink-primary truncate">
              {user?.full_name}
            </p>
            <p className="font-mono text-[12px] text-ink-muted truncate">
              {user?.email}
            </p>
          </div>
          <span
            className={`px-2 py-0.5 rounded font-mono text-[11px] uppercase tracking-wider border shrink-0 ${
              isAdmin
                ? 'border-lime-signal/40 bg-lime-signal/10 text-lime-signal'
                : 'border-cyan-electric/35 bg-cyan-electric/10 text-cyan-electric'
            }`}
          >
            {user?.role}
          </span>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          className="w-full inline-flex items-center justify-center gap-2 rounded-btn border border-white/10 bg-navy-950/80 px-3 py-2 text-xs font-medium text-ink-secondary hover:text-ink-primary hover:border-white/25 transition-colors cursor-pointer"
        >
          <LogOut size={14} aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-navy-900 text-ink-primary flex">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {sidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="w-[272px] max-w-[85vw] h-full">{sidebarContent}</div>
          <div
            className="flex-1 bg-navy-950/75 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-[72px] px-4 sm:px-8 border-b border-white/[0.08] bg-navy-950/85 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden grid place-items-center w-9 h-9 rounded-btn border border-white/15 text-ink-primary"
            >
              <Menu size={18} />
            </button>
            <div className="hidden sm:block min-w-0">
              <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-ink-muted">
                Authorized Workspace · {user?.department}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3.5">
            <IntelligencePulse pulse={pulse} />

            {/* SOC Alert Sound Controls Trigger */}
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Alert sound settings and previews"
              title={
                soundEnabled
                  ? 'SOC Alert Sounds Active — Click to configure or preview'
                  : 'SOC Alert Sounds Paused / Pending Permission — Click to enable'
              }
              className={`grid place-items-center w-10 h-10 rounded-btn border transition-colors cursor-pointer ${
                soundEnabled
                  ? 'border-lime-signal/35 bg-lime-signal/[0.08] text-lime-signal hover:border-lime-signal'
                  : audioBlocked
                    ? 'border-amber-400/40 bg-amber-500/10 text-amber-300'
                    : 'border-white/12 bg-navy-900 text-ink-secondary hover:border-cyan-electric/45 hover:text-ink-primary'
              }`}
            >
              {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </button>

            {/* Notification Bell + Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
                aria-expanded={notifOpen}
                className="relative grid place-items-center w-10 h-10 rounded-btn border border-white/12 bg-navy-900 hover:border-cyan-electric/45 text-ink-secondary hover:text-ink-primary transition-colors cursor-pointer"
              >
                <Bell size={18} />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-lime-signal text-navy-950 font-mono text-[11px] font-bold grid place-items-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setNotifOpen(false)}
                  />
                  <div className="absolute right-0 mt-2.5 z-40 w-[360px] max-w-[92vw] rounded-card border border-white/15 bg-navy-950 shadow-panel overflow-hidden">
                    <div className="px-4 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
                      <span className="font-display text-sm font-semibold text-ink-primary">
                        Notifications ({unreadCount} unread)
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={() => void markAllRead()}
                          className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-cyan-electric hover:text-lime-signal transition-colors cursor-pointer"
                        >
                          <CheckCheck size={13} />
                          <span>Mark all read</span>
                        </button>
                      )}
                    </div>

                    <div className="max-h-[380px] overflow-y-auto divide-y divide-white/[0.06]">
                      {notifications.length === 0 ? (
                        <p className="p-6 text-center text-sm text-ink-muted">
                          No notifications yet.
                        </p>
                      ) : (
                        notifications.slice(0, 12).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() =>
                              void handleNotificationClick(
                                item.id,
                                item.target_route,
                                item.is_read
                              )
                            }
                            className={`w-full text-left px-4 py-3.5 hover:bg-navy-900/90 transition-colors cursor-pointer ${
                              !item.is_read ? 'bg-cyan-electric/[0.04]' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <SeverityBadge severity={item.severity} className="text-[11px] px-2 py-0.5" />
                              <span className="font-mono text-[11px] text-ink-muted">
                                {formatRelativeTime(item.created_at)}
                              </span>
                            </div>
                            <p className="text-sm font-medium text-ink-primary line-clamp-1">
                              {item.title}
                            </p>
                            <p className="mt-0.5 text-xs text-ink-secondary line-clamp-2">
                              {item.message}
                            </p>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Audio Onboarding & Live Critical/High Priority Alert Queue Banner */}
        <PriorityAlertBanner />

        {/* Page Container */}
        <main className="flex-1 px-4 sm:px-8 lg:px-10 py-7 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Sound Policy & Preferences Modal */}
      <SoundControlsModal />

      {/* Analyst-Only Prominent Login & Live Assignment Overlay */}
      <AnalystAssignmentModal />

      {/* Live Toast Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 w-[340px] max-w-[92vw]"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`rounded-card border px-4 py-3.5 shadow-panel backdrop-blur-md flex items-start justify-between gap-3 animate-sentinel-fade-up ${
                toast.tone === 'success'
                  ? 'border-lime-signal/40 bg-navy-950/95'
                  : toast.tone === 'error'
                    ? 'border-severity-critical/45 bg-navy-950/95'
                    : 'border-cyan-electric/35 bg-navy-950/95'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {toast.tone === 'success' && (
                  <Check size={16} className="mt-0.5 text-lime-signal shrink-0" />
                )}
                <div>
                  <p className="text-sm font-semibold text-ink-primary">{toast.title}</p>
                  {toast.description && (
                    <p className="mt-0.5 text-xs text-ink-secondary">{toast.description}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="text-ink-muted hover:text-ink-primary cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
