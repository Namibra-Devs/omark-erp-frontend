// src/pages/dashboard/admin/hooks/useMockActivityFeed.ts
//
// Live activity feed and operational summary stats for the Admin Dashboard.
import { useEffect, useState } from 'react';
import { getStoredActivities } from '@/utils/activityNotificationEngine';
import { getStoredApprovals } from '@/api/approvals';
import { getStoredExpenses, type ExpenseEntity } from '@/api/expenses';
import { getStoredStaffBonuses } from '@/api/bonuses';
import { getStoredComplaints } from '@/api/complaints';
import { getStoredPayrollRecords } from '@/api/payroll';
import { getStoredInteractions } from '@/utils/interactionStorage';
import { getCheckIns, visitorCategoryLabels } from '@/utils/visitorCheckIns';
import { getBranchCanonicalKey } from '@/utils/branchIsolation';
import type { ActivityLog } from '../types';

export interface MockActivityStats {
  totalExpensesMinor: number;
  internalExpensesMinor: number;
  externalExpensesMinor: number;
  totalBonusesMinor: number;
  pendingPayrollCount: number;
  openComplaintsCount: number;
  pendingApprovalsCount: number;
  activeCheckInsCount: number;
  totalCheckInsCount: number;
}

const matchesBranchScope = (itemBranchId?: string, itemBranchName?: string, targetBranchId?: string): boolean => {
  if (!targetBranchId) return true;
  if (!itemBranchId && !itemBranchName) return true;
  if (itemBranchId === targetBranchId) return true;
  const targetCanon = getBranchCanonicalKey(targetBranchId);
  const itemCanon = getBranchCanonicalKey(itemBranchName || itemBranchId);
  return Boolean(targetCanon && itemCanon && targetCanon === itemCanon);
};

export const buildActivityLogs = (branchId?: string, liveExpenses?: ExpenseEntity[]): ActivityLog[] => {
  const formatTs = (iso: string) => (iso ? iso.replace('T', ' ').slice(0, 19) : '');

  // 1. Stored system notification events
  const systemActivities: ActivityLog[] = getStoredActivities().map((a) => ({
    id: a.id,
    user: a.user || 'System',
    action: a.action,
    details: a.details,
    timestamp: formatTs(a.timestamp),
    type: a.type || 'info',
  }));

  // 2. Live Expenses
  const expensesSource = Array.isArray(liveExpenses) && liveExpenses.length > 0 ? liveExpenses : getStoredExpenses();
  const expenses = expensesSource
    .filter((e) => matchesBranchScope(e.branchId, e.branchName, branchId))
    .map((e): ActivityLog => ({
      id: `exp-${e.id}`,
      user: e.recordedByUserName || 'Staff Member',
      action: 'Expense Recorded',
      details: `${e.category}: GHS ${(e.amountMinor / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })} (${e.type === 'internal' ? 'Internal Ops' : 'External Project'}) — ${e.description || e.status}`,
      timestamp: formatTs(e.incurredOn || e.createdAt),
      type: e.status === 'approved' ? 'info' : 'warning',
    }));

  // 3. Live Staff Bonuses & Commissions
  const bonuses = getStoredStaffBonuses()
    .filter((b) => !branchId || !b.branchId || b.branchId === branchId)
    .map((b): ActivityLog => ({
      id: `bonus-${b.id}`,
      user: b.staffName || 'Staff Member',
      action: 'Bonus Awarded',
      details: `${b.ruleName || b.bonusType}: GHS ${((b.amountMinor || b.amountGHS * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })} awarded (${b.status}) — ${b.reason || ''}`,
      timestamp: formatTs(b.earnedAt),
      type: 'success',
    }));

  // 4. Live Customer Complaints & Service Tickets
  const complaints = getStoredComplaints().map((c): ActivityLog => ({
    id: `comp-${c.id}`,
    user: c.customerName || 'Client Ticket',
    action: 'Customer Complaint',
    details: `${c.subject} — Status: ${c.status.replace('_', ' ').toUpperCase()}`,
    timestamp: formatTs(c.createdAt),
    type: c.status === 'resolved' ? 'success' : 'warning',
  }));

  // 5. Live Branch Governance Approvals
  const approvals = getStoredApprovals()
    .filter((a) => !branchId || !a.branchId || a.branchId === branchId)
    .map((a): ActivityLog => ({
      id: `appr-${a.id}`,
      user: a.requestedBy || 'Branch Ops',
      action: 'Approval Request',
      details: `${a.title} ${a.amountMinor ? `(GHS ${(a.amountMinor / 100).toLocaleString()}) ` : ''}[${String(a.status).toUpperCase()}]`,
      timestamp: formatTs(a.createdAt),
      type: a.status === 'approved' ? 'success' : 'warning',
    }));

  // 6. Live Staff Prospect Interactions
  const interactions = getStoredInteractions().map((i): ActivityLog => ({
    id: `inter-${i.id}`,
    user: i.loggedByUserName || 'Staff Member',
    action: 'Prospect Contacted',
    details: `${i.prospectName || 'Prospect'} reached via ${i.channel.toUpperCase()}: "${(i.response || '').slice(0, 65)}${(i.response || '').length > 65 ? '...' : ''}"`,
    timestamp: formatTs(i.occurredAt || i.createdAt),
    type: 'info',
  }));

  // 7. Live Front-Desk Visitor Check-Ins & Check-Outs
  const checkIns = getCheckIns()
    .filter((c) => matchesBranchScope(c.branchId, c.branchName, branchId))
    .map((c): ActivityLog => ({
      id: `chk-${c.id}`,
      user: c.handledByName || 'Front Desk',
      action:
        c.status === 'completed'
          ? 'Visitor Checked Out'
          : c.status === 'in_premises'
          ? 'Visitor On Premises'
          : 'Visitor Checked In',
      details: `${c.visitorName} (${visitorCategoryLabels[c.category]?.label || c.category}) — ${c.purpose}${c.hostStaffName ? ` (Host: ${c.hostStaffName})` : ''}`,
      timestamp: formatTs(c.checkOutTime || c.checkInTime || c.createdAt),
      type: c.status === 'completed' ? 'success' : c.status === 'in_premises' ? 'info' : 'warning',
    }));

  return [
    ...systemActivities,
    ...expenses,
    ...bonuses,
    ...complaints,
    ...approvals,
    ...interactions,
    ...checkIns,
  ]
    .filter((log) => Boolean(log.timestamp))
    .sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1))
    .slice(0, 50);
};

export const buildStats = (branchId?: string, liveExpenses?: ExpenseEntity[]): MockActivityStats => {
  // 1. Live Expenses
  const expensesSource = Array.isArray(liveExpenses) && liveExpenses.length > 0 ? liveExpenses : getStoredExpenses();
  const expenses = expensesSource.filter(
    (e) => matchesBranchScope(e.branchId, e.branchName, branchId)
  );
  const totalExpensesMinor = expenses.reduce((sum, e) => sum + (e.amountMinor || 0), 0);
  const internalExpensesMinor = expenses
    .filter((e) => e.type === 'internal')
    .reduce((sum, e) => sum + (e.amountMinor || 0), 0);
  const externalExpensesMinor = expenses
    .filter((e) => e.type === 'external')
    .reduce((sum, e) => sum + (e.amountMinor || 0), 0);

  // 2. Live Bonuses
  const bonuses = getStoredStaffBonuses().filter(
    (b) => !branchId || !b.branchId || b.branchId === branchId
  );
  const totalBonusesMinor = bonuses.reduce(
    (sum, b) => sum + (b.amountMinor || Math.round((b.amountGHS || 0) * 100)),
    0
  );

  // 3. Live Complaints
  const complaints = getStoredComplaints();
  const openComplaintsCount = complaints.filter(
    (c) => c.status === 'open' || c.status === 'in_progress'
  ).length;

  // 4. Live Approvals
  const approvals = getStoredApprovals();
  const pendingApprovals = (Array.isArray(approvals) ? approvals : []).filter((a) => {
    const isPending = String(a?.status || '').trim().toLowerCase() === 'pending';
    if (!isPending) return false;
    if (branchId && a.branchId && a.branchId !== branchId) return false;
    return true;
  });

  // 5. Live Payroll
  const payroll = getStoredPayrollRecords().filter(
    (p) => !branchId || !p.branchId || p.branchId === branchId
  );
  const pendingPayrollCount = payroll.filter((p) => p.status === 'pending').length;

  // 6. Live Visitor Check-Ins
  const checkIns = getCheckIns().filter(
    (c) => matchesBranchScope(c.branchId, c.branchName, branchId)
  );
  const activeCheckInsCount = checkIns.filter((c) => c.status === 'in_premises').length;
  const totalCheckInsCount = checkIns.length;

  return {
    totalExpensesMinor,
    internalExpensesMinor,
    externalExpensesMinor,
    totalBonusesMinor,
    pendingPayrollCount,
    openComplaintsCount,
    pendingApprovalsCount: pendingApprovals.length,
    activeCheckInsCount,
    totalCheckInsCount,
  };
};

export const useMockActivityFeed = (branchId?: string, liveExpenses?: ExpenseEntity[]) => {
  const [logs, setLogs] = useState<ActivityLog[]>(() => buildActivityLogs(branchId, liveExpenses));
  const [stats, setStats] = useState<MockActivityStats>(() => buildStats(branchId, liveExpenses));

  useEffect(() => {
    const refresh = () => {
      setLogs(buildActivityLogs(branchId, liveExpenses));
      setStats(buildStats(branchId, liveExpenses));
    };
    refresh();

    window.addEventListener('omark-activity-changed', refresh);
    window.addEventListener('omark-approvals-changed', refresh);
    window.addEventListener('omark-expenses-changed', refresh);
    window.addEventListener('omark-bonuses-changed', refresh);
    window.addEventListener('omark-complaints-changed', refresh);
    window.addEventListener('omark-interactions-changed', refresh);
    window.addEventListener('omark-payroll-changed', refresh);
    window.addEventListener('omark-checkins-changed', refresh);
    window.addEventListener('storage', refresh);

    return () => {
      window.removeEventListener('omark-activity-changed', refresh);
      window.removeEventListener('omark-approvals-changed', refresh);
      window.removeEventListener('omark-expenses-changed', refresh);
      window.removeEventListener('omark-bonuses-changed', refresh);
      window.removeEventListener('omark-complaints-changed', refresh);
      window.removeEventListener('omark-interactions-changed', refresh);
      window.removeEventListener('omark-payroll-changed', refresh);
      window.removeEventListener('omark-checkins-changed', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [branchId, liveExpenses]);

  return { logs, stats };
};
