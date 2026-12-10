import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  ArrowRight,
  BellRing,
  Check,
  CheckCheck,
  Clock,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { formatRelativeTime, formatTimestamp } from '../../services/api';
import type { NotificationItem } from '../../types/sentinel';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { SeverityBadge } from '../ui/SeverityBadge';
import { SimulatedBadge } from '../ui/StatusBadge';

interface GroupedAssignmentItem {
  primary: NotificationItem;
  notificationIds: number[];
}

export function AnalystAssignmentModal() {
  const { user, isAdmin } = useAuth();
  const {
    unacknowledgedAssignments,
    hasLoaded,
    acknowledge,
    acknowledgeAllAssignments,
    pushToast,
  } = useNotifications();
  const navigate = useNavigate();

  // Tracks notification IDs temporarily hidden in the current browser session ONLY
  // (never marks them read or acknowledged in SQLite). Any newly arriving ID opens the modal again.
  const [sessionHiddenIds, setSessionHiddenIds] = useState<Set<number>>(new Set());
  const [busyId, setBusyId] = useState<number | null>(null);
  const [acknowledgingAll, setAcknowledgingAll] = useState(false);

  // Reset session-hidden tracking on sign-out or account switch
  useEffect(() => {
    setSessionHiddenIds(new Set());
  }, [user?.id]);

  // Strict Analyst-only guard (Admins never receive this Analyst dashboard modal)
  const isAnalyst = Boolean(user && !isAdmin && user.role === 'ANALYST');

  // Filter strictly to unread, unacknowledged ASSIGNMENT notifications (never REASSIGNED_AWAY)
  const eligibleAssignments = useMemo(() => {
    if (!isAnalyst || !hasLoaded) return [];
    return unacknowledgedAssignments.filter(
      (n) =>
        n.category === 'ASSIGNMENT' &&
        !n.is_read &&
        !n.acknowledged_at &&
        n.alert_id !== null
    );
  }, [isAnalyst, hasLoaded, unacknowledgedAssignments]);

  // Group by alert_id so multiple notifications for the same alert never create duplicate cards
  const groupedItems = useMemo<GroupedAssignmentItem[]>(() => {
    const byAlert = new Map<number, GroupedAssignmentItem>();
    for (const item of eligibleAssignments) {
      const key = item.alert_id!;
      const existing = byAlert.get(key);
      if (existing) {
        existing.notificationIds.push(item.id);
      } else {
        byAlert.set(key, { primary: item, notificationIds: [item.id] });
      }
    }
    return Array.from(byAlert.values());
  }, [eligibleAssignments]);

  // Open whenever at least one unread assignment notification is NOT hidden in the current session
  const hasUnhiddenAssignment = eligibleAssignments.some((n) => !sessionHiddenIds.has(n.id));
  const isOpen = isAnalyst && hasLoaded && groupedItems.length > 0 && hasUnhiddenAssignment;

  function hideTemporarilyWithoutMarkingRead() {
    setSessionHiddenIds((prev) => {
      const next = new Set(prev);
      eligibleAssignments.forEach((n) => next.add(n.id));
      return next;
    });
  }

  function handleViewAssignedAlerts() {
    // Navigate to Analyst's assigned Alert Centre without marking notifications as read/acknowledged
    hideTemporarilyWithoutMarkingRead();
    navigate('/app/alerts');
  }

  async function handleAcknowledgeGroup(group: GroupedAssignmentItem) {
    setBusyId(group.primary.id);
    try {
      await Promise.all(group.notificationIds.map((id) => acknowledge(id)));
      pushToast({
        tone: 'success',
        title: `Acknowledged ${group.primary.alert_code ?? 'assigned alert'}`,
      });
    } catch {
      pushToast({
        tone: 'error',
        title: 'Unable to acknowledge notification',
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleOpenAlert(group: GroupedAssignmentItem) {
    setBusyId(group.primary.id);
    try {
      // Explicitly acknowledge this alert's assignment notification when the Analyst opens it
      await Promise.all(group.notificationIds.map((id) => acknowledge(id)));
    } catch {
      // Proceed to alert even if network hiccups
    } finally {
      setBusyId(null);
    }
    // Temporarily hide remaining items while inspecting this alert (without marking them read)
    hideTemporarilyWithoutMarkingRead();
    navigate(group.primary.target_route);
  }

  async function handleAcknowledgeAll() {
    setAcknowledgingAll(true);
    try {
      await acknowledgeAllAssignments();
      pushToast({
        tone: 'success',
        title: `Acknowledged ${groupedItems.length} assigned alert notification${groupedItems.length === 1 ? '' : 's'}`,
      });
    } catch {
      pushToast({
        tone: 'error',
        title: 'Unable to acknowledge assignment notifications',
      });
    } finally {
      setAcknowledgingAll(false);
    }
  }

  if (!isOpen) return null;

  const hasCritical = groupedItems.some((g) => g.primary.severity === 'CRITICAL');
  const count = groupedItems.length;

  return (
    <Modal
      open={isOpen}
      onClose={hideTemporarilyWithoutMarkingRead}
      title="New Security Alerts Assigned to You"
      subtitle={`${count} unread security alert${count === 1 ? ' has' : 's have'} been assigned to your analyst queue. Acknowledge or open an alert below to begin investigation.`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        {/* Summary Callout Strip */}
        <div
          className={`rounded-btn border px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 ${
            hasCritical
              ? 'border-severity-critical/45 bg-severity-critical/12'
              : 'border-cyan-electric/35 bg-cyan-electric/[0.08]'
          }`}
        >
          <div className="flex items-center gap-3">
            <span
              className={`grid place-items-center w-9 h-9 rounded-[9px] border shrink-0 ${
                hasCritical
                  ? 'border-severity-critical/50 bg-severity-critical/15 text-severity-critical'
                  : 'border-cyan-electric/45 bg-cyan-electric/15 text-cyan-electric'
              }`}
            >
              {hasCritical ? (
                <AlertOctagon size={18} className="animate-sentinel-pulse" aria-hidden="true" />
              ) : (
                <BellRing size={18} aria-hidden="true" />
              )}
            </span>
            <div>
              <p className="font-mono text-[12px] font-semibold uppercase tracking-[0.14em] text-ink-primary">
                {count} New Assigned Alert{count === 1 ? '' : 's'} Awaiting Acknowledgement
              </p>
              <p className="text-xs text-ink-secondary mt-0.5">
                Displaying this alert summary does not mark notifications as read. Acknowledge explicitly or open an alert to clear it.
              </p>
            </div>
          </div>
        </div>

        {/* Assigned Alerts List */}
        <div className="space-y-3 max-h-[42vh] overflow-y-auto pr-1">
          {groupedItems.map((group) => {
            const item = group.primary;
            const assignedTimestamp = item.assigned_at ?? item.created_at;
            const displayTitle = item.alert_title || item.title;
            const isBusy = busyId === item.id || acknowledgingAll;

            return (
              <div
                key={item.id}
                className="rounded-btn border border-white/[0.10] bg-navy-950/80 p-4 space-y-3 hover:border-cyan-electric/35 transition-colors"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {item.alert_code && (
                        <span className="font-mono text-[12px] font-semibold text-cyan-electric">
                          {item.alert_code}
                        </span>
                      )}
                      <SeverityBadge severity={item.severity} className="text-[11px] px-2 py-0.5" />
                      {item.alert_is_simulated && <SimulatedBadge />}
                    </div>

                    <p className="font-display text-[16px] font-semibold text-ink-primary leading-snug">
                      {displayTitle}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[12px] text-ink-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock size={12} className="text-cyan-electric" aria-hidden="true" />
                        <span>
                          Assigned {formatRelativeTime(assignedTimestamp)} ({formatTimestamp(assignedTimestamp)})
                        </span>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-white/[0.07] flex flex-wrap items-center justify-end gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isBusy}
                    onClick={() => void handleAcknowledgeGroup(group)}
                  >
                    <Check size={14} aria-hidden="true" />
                    <span>{busyId === item.id ? 'Acknowledging...' : 'Acknowledge'}</span>
                  </Button>

                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isBusy}
                    onClick={() => void handleOpenAlert(group)}
                  >
                    <span>Open Alert</span>
                    <ExternalLink size={13} aria-hidden="true" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Modal Footer */}
        <div className="pt-4 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <Button
            variant="outline"
            size="sm"
            disabled={acknowledgingAll}
            onClick={() => void handleAcknowledgeAll()}
          >
            <CheckCheck size={15} aria-hidden="true" />
            <span>
              {acknowledgingAll
                ? 'Acknowledging...'
                : count === 1
                  ? 'Acknowledge Notification'
                  : `Acknowledge All (${count})`}
            </span>
          </Button>

          <Button
            variant="primary"
            size="md"
            onClick={handleViewAssignedAlerts}
          >
            <span>View Assigned Alerts</span>
            <ArrowRight size={15} aria-hidden="true" />
          </Button>
        </div>
      </div>
    </Modal>
  );
}
