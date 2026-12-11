// src/pages/dashboard/admin/hooks/useAdminDashboard.ts
import { useState, useMemo, useEffect } from 'react';
import { message, Modal } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import { useAdminDashboardOverviewQuery } from '@/api/dashboard';
import { 
  useUsersQuery, 
  useUpdateUserMutation, 
  useCreateUserMutation,
  useUpdateUserAssignmentMutation,
  useDeleteUserMutation,
  usersKeys, 
  type UserEntity,
  toBackendRole,
  toE164Phone,
} from '@/api/users';
import { useProspectsQuery } from '@/api/prospects';
import { useCustomersQuery } from '@/api/customers';
import { usePaymentPlansQuery } from '@/api/paymentPlans';
import { useScopedAppointments } from '@/api/appointments';
import { usePropertiesQuery } from '@/api/properties';
import { useDeedsQuery } from '@/api/deeds';
import type { Role } from '@/types';
import type { User, SystemStats, ActivityLog } from '../types';
import { setPhoto } from '@/utils/userPhotoStorage';
import { useMockActivityFeed } from './useMockActivityFeed';
import { useAuth } from '@/contexts/AuthContext';
import { useActivityLogQuery } from '@/api/activityLog';
import {
  getStoredUserAssignment,
  setStoredUserAssignment,
  resolveDefaultDepartment,
  useAssignmentListener,
  addStaffToBranchRoster,
} from '@/utils/userAssignmentStorage';
import { getStoredEntityBranch, recordEntityBranch, getBranchCanonicalKey } from '@/utils/branchIsolation';

import { getStoredActivities } from '@/utils/activityNotificationEngine';
import { getCheckIns, visitorCategoryLabels, rehydrateCheckInsFromServer, useCheckIns } from '@/utils/visitorCheckIns';
import { useExpensesQuery } from '@/api/expenses';
import { computeMonthlyCustomerRevenue } from '@/utils/monthlyCustomerRevenue';
import '@/api/settings';

// There is no activity-log endpoint anywhere in this API — "recent
// activity" spanning attendance/payroll/prospects/appointments/properties/customers/deeds is
// built here by fetching real entity streams and merging them into one timeline, sorted by their actual timestamp.
type LiveActivityEntry = ActivityLog & { _sortKey: string };

const buildLiveActivityLog = (params: {
  prospects: Array<{ id: string; firstName: string; lastName: string; source: string; status: string; createdAt: string; updatedAt?: string }>;
  customers: Array<{ id: string; firstName: string; lastName: string; type: string; createdAt: string }>;
  appointments: Array<{ id: string; source: string; status: string; scheduledFor: string; createdAt: string; updatedAt?: string }>;
  properties: Array<{ id: string; houseNumber: string; offerNumber: string; createdAt: string }>;
  deeds: Array<{ id: string; generatedAt: string; createdAt?: string }>;
}): ActivityLog[] => {
  const formatTs = (iso: string) => iso ? iso.replace('T', ' ').slice(0, 19) : '';
  const wasUpdatedSinceCreation = (createdAt: string, updatedAt?: string) =>
    !!updatedAt && Math.abs(new Date(updatedAt).getTime() - new Date(createdAt).getTime()) > 60_000;

  const storedActivities = getStoredActivities().map((sa): LiveActivityEntry => ({
    id: sa.id,
    user: sa.user || 'System',
    action: sa.action,
    details: sa.details,
    timestamp: formatTs(sa.timestamp),
    type: sa.type,
    _sortKey: sa.timestamp,
  }));

  const entries: LiveActivityEntry[] = [
    ...storedActivities,
    ...params.prospects.map((p): LiveActivityEntry => ({
      id: `prospect-${p.id}`,
      user: 'System',
      action: 'New Prospect',
      details: `${p.firstName} ${p.lastName} — ${p.source.replace('_', ' ')} (${p.status.replace('_', ' ')})`,
      timestamp: formatTs(p.createdAt),
      type: 'info',
      _sortKey: p.createdAt,
    })),
    // Status changes, edits, etc.
    ...params.prospects
      .filter((p) => wasUpdatedSinceCreation(p.createdAt, p.updatedAt))
      .map((p): LiveActivityEntry => ({
        id: `prospect-updated-${p.id}-${p.updatedAt}`,
        user: 'System',
        action: 'Prospect Status Updated',
        details: `${p.firstName} ${p.lastName} — now ${p.status.replace('_', ' ')}`,
        timestamp: formatTs(p.updatedAt as string),
        type: p.status === 'purchased' ? 'success' : p.status === 'canceled' || p.status === 'suspended' ? 'warning' : 'info',
        _sortKey: p.updatedAt as string,
      })),
    ...params.customers.map((c): LiveActivityEntry => ({
      id: `customer-${c.id}`,
      user: 'System',
      action: 'New Customer',
      details: `${c.firstName} ${c.lastName} — ${c.type.replace('_', ' ')}`,
      timestamp: formatTs(c.createdAt),
      type: 'success',
      _sortKey: c.createdAt,
    })),
    ...params.appointments.map((a): LiveActivityEntry => ({
      id: `appointment-${a.id}`,
      user: 'System',
      action: 'Appointment Scheduled',
      details: `${a.source === 'website' ? 'Website booking' : 'Staff booking'} for ${formatTs(a.scheduledFor)}`,
      timestamp: formatTs(a.createdAt),
      type: 'info',
      _sortKey: a.createdAt,
    })),
    ...params.appointments
      .filter((a) => wasUpdatedSinceCreation(a.createdAt, a.updatedAt))
      .map((a): LiveActivityEntry => ({
        id: `appointment-updated-${a.id}-${a.updatedAt}`,
        user: 'System',
        action: 'Appointment Status Updated',
        details: `Now ${a.status.replace('_', ' ')} — was for ${formatTs(a.scheduledFor)}`,
        timestamp: formatTs(a.updatedAt as string),
        type: a.status === 'canceled' ? 'warning' : a.status === 'completed' ? 'success' : 'info',
        _sortKey: a.updatedAt as string,
      })),
    ...params.properties.map((p): LiveActivityEntry => ({
      id: `property-${p.id}`,
      user: 'System',
      action: 'Property Added',
      details: `${p.houseNumber} - ${p.offerNumber}`,
      timestamp: formatTs(p.createdAt),
      type: 'info',
      _sortKey: p.createdAt,
    })),
    ...params.deeds.map((d): LiveActivityEntry => ({
      id: `deed-${d.id}`,
      user: 'System',
      action: 'Deed Generated',
      details: `Deed document #${d.id.slice(0, 8).toUpperCase()} generated`,
      timestamp: formatTs(d.generatedAt || d.createdAt || ''),
      type: 'success',
      _sortKey: d.generatedAt || d.createdAt || '',
    })),
    ...getCheckIns().map((c): LiveActivityEntry => ({
      id: `checkin-${c.id}`,
      user: c.handledByName || 'Front Desk',
      action: c.status === 'completed' ? 'Visitor Checked Out' : c.status === 'in_premises' ? 'Visitor On Premises' : 'Visitor Checked In',
      details: `${c.visitorName} (${visitorCategoryLabels[c.category]?.label || c.category}) — ${c.purpose}${c.hostStaffName ? ` (Host: ${c.hostStaffName})` : ''}`,
      timestamp: formatTs(c.checkOutTime || c.checkInTime || c.createdAt),
      type: c.status === 'completed' ? 'success' : c.status === 'in_premises' ? 'info' : 'warning',
      _sortKey: c.checkOutTime || c.checkInTime || c.createdAt,
    })),
  ];

  return entries
    .filter((e) => e._sortKey)
    .sort((a, b) => (a._sortKey < b._sortKey ? 1 : -1))
    .slice(0, 40)
    .map(({ _sortKey, ...rest }) => rest);
};

// Maps backend UserEntity -> local User shape used by admin dashboard UI.
// `createdPasswords` is an in-memory (never persisted) map of userId -> the
// plaintext password set at creation time, for users created earlier in this
// browser session — the backend hashes passwords and never returns them, so
// this is the only way to let an admin view/copy what they just set.
const mapApiUserToLocalUser = (entity: UserEntity, createdPasswords: Record<string, string>): User => {
  const name =
    entity.name ??
    [entity.firstName, entity.lastName].filter(Boolean).join(' ').trim() ??
    entity.email;

  const phone =
    typeof entity.phone === 'string'
      ? entity.phone
      : (entity.phone as { number?: string; value?: string } | undefined)?.number ??
        (entity.phone as { number?: string; value?: string } | undefined)?.value ??
        entity.phoneNumber ??
        '';

  const assignment = getStoredUserAssignment(entity.id);
  const defaultDept = resolveDefaultDepartment(entity.role);
  const department =
    assignment?.departmentName ||
    assignment?.department ||
    entity.department ||
    defaultDept;
  const branchId =
    assignment?.branchId ||
    (entity as any).branchId ||
    (entity as any).branch ||
    getStoredEntityBranch(entity.id);
  const departmentId = assignment?.departmentId || (entity as any).departmentId;

  return {
    id: entity.id,
    name,
    firstName: entity.firstName,
    lastName: entity.lastName,
    email: entity.email,
    phone,
    role: entity.role,
    status: entity.isActive ? 'active' : 'inactive',
    department,
    departmentId,
    branchId,
    branch: branchId,
    joined: entity.createdAt?.split('T')[0] ?? '',
    lastActive: entity.updatedAt?.split('T')[0] ?? '',
    createdPassword: createdPasswords[entity.id],
  } as User;
};

export const useAdminDashboard = () => {
  const queryClient = useQueryClient();
  const assignmentTick = useAssignmentListener();

  // "Every branch is a unit on its own" — an admin assigned to a specific
  // branch (see src/mock/staffAssignments.ts) only sees that branch's own
  // cross-system activity here. An admin with no branch assignment (Head
  // Office / unassigned) still sees everything, matching the oversight
  // role the dedicated Head Office pages already provide.
  const { user: currentUser } = useAuth();
  const myAssignment = { branchId: currentUser?.branchId || currentUser?.branch };

  // ── Live API queries ────────────────────────────────────────────────────
  const { data: apiStats, isLoading: statsLoading } = useAdminDashboardOverviewQuery();
  const { data: apiUsers, isLoading: usersLoading, refetch: refetchUsers } = useUsersQuery();
  
  // Full dataset and marketing-specific prospects matching Director Overview & Marketing Prospects tally
  const { data: prospectsData, isLoading: prospectsLoading } = useProspectsQuery({
    pageSize: 100,
  });

  const { data: mktProspectsData } = useProspectsQuery({
    source: 'marketing',
    pageSize: 100,
  });

  const { data: csProspectsData, isLoading: csProspectsLoading } = useProspectsQuery({
    source: 'customer_service',
    pageSize: 100,
  });

  const { data: customersData, isLoading: customersLoading } = useCustomersQuery({
    page: 1,
    pageSize: 10,
  });

  const { data: paymentPlansData, isLoading: paymentPlansLoading } = usePaymentPlansQuery({ pageSize: 100 });

  // ── Additional live sources for the Recent Activity feed ────────────────
  // There is no activity-log endpoint in this API — these are the real,
  // most-recent rows from each entity type, merged below into one timeline.
  const { scopedAppointments: appointmentsList, isLoading: appointmentsLoading } = useScopedAppointments({ pageSize: 10 });
  const { data: propertiesData, isLoading: propertiesLoading } = usePropertiesQuery({ pageSize: 10 });
  const { data: deedsData, isLoading: deedsLoading } = useDeedsQuery({ pageSize: 10 });
  const { data: expensesData } = useExpensesQuery();
  const { records: syncedCheckIns } = useCheckIns();

  // There's no push/webhook mechanism in this API, so "live" for the
  // activity feed and its notification count means polling — refetch the
  // same real entity lists every 120s while this dashboard is visible.
  useEffect(() => {
    const interval = setInterval(() => {
      // Never trigger queries if the tab is hidden or user is elsewhere
      if (document.hidden) return;
      queryClient.invalidateQueries({ queryKey: ['prospects'], refetchType: 'active' });
      queryClient.invalidateQueries({ queryKey: ['customers'], refetchType: 'active' });
      queryClient.invalidateQueries({ queryKey: ['payment-plans'], refetchType: 'active' });
      queryClient.invalidateQueries({ queryKey: ['appointments'], refetchType: 'active' });
      queryClient.invalidateQueries({ queryKey: ['properties'], refetchType: 'active' });
      queryClient.invalidateQueries({ queryKey: ['deeds'], refetchType: 'active' });
    }, 120000);
    return () => clearInterval(interval);
  }, [queryClient]);

  // ── Mutations ───────────────────────────────────────────────────────────
  const createUserMutation = useCreateUserMutation();
  const updateUserMutation = useUpdateUserMutation();
  const updateUserAssignmentMutation = useUpdateUserAssignmentMutation();
  const deleteUserMutation = useDeleteUserMutation();

  // ── Local UI state ─────────────────────────────────────────────────────
  const [localActivityLogs, setLocalActivityLogs] = useState<ActivityLog[]>([]);
  const [searchText, setSearchText] = useState('');
  const [filterRole, setFilterRole] = useState<string>('all');
  // userId -> plaintext password, populated only when a user is created in
  // this session (see addUser below). Never persisted, never re-fetched.
  const [createdPasswords, setCreatedPasswords] = useState<Record<string, string>>({});

  // There's no backend concept of "notifications" for admin activity — this
  // is a live, honest substitute: count real activity entries (see
  // buildLiveActivityLog above) newer than the last time the admin
  // acknowledged them. Starts at "now" so it begins at 0 and only grows as
  // genuinely new prospects/appointments/etc. show up (including via the
  // 60s poll above), never fabricated.
  const [lastSeenActivityAt, setLastSeenActivityAt] = useState(() => new Date().toISOString().replace('T', ' ').slice(0, 19));
  const markActivitySeen = () => setLastSeenActivityAt(new Date().toISOString().replace('T', ' ').slice(0, 19));

  // Listen for real-time check-in creation / updates across branches and tabs
  const [checkInsRevision, setCheckInsRevision] = useState(0);
  useEffect(() => {
    const handleCheckInsChanged = () => {
      setCheckInsRevision((prev) => prev + 1);
    };
    window.addEventListener('omark-checkins-changed', handleCheckInsChanged);
    window.addEventListener('storage', handleCheckInsChanged);
    return () => {
      window.removeEventListener('omark-checkins-changed', handleCheckInsChanged);
      window.removeEventListener('storage', handleCheckInsChanged);
    };
  }, []);

  const loading =
    statsLoading ||
    usersLoading ||
    prospectsLoading ||
    csProspectsLoading ||
    customersLoading ||
    appointmentsLoading ||
    propertiesLoading ||
    deedsLoading ||
    paymentPlansLoading ||
    createUserMutation.isPending || updateUserMutation.isPending || deleteUserMutation.isPending;

  // ── Map live users list to local User shape ────────────────────────────
  // useUsersQuery now always resolves to a flat { items, total, page, pageSize }
  // shape (see src/api/users.ts), so no format-sniffing is needed here.
  const users: User[] = (apiUsers?.items ?? []).map((u) => mapApiUserToLocalUser(u, createdPasswords));

  // ── Extract prospects, customers and payment plans counts from API ──────
  const allProspectItems = prospectsData?.items ?? [];
  const mktFromList = allProspectItems.filter((p) => p.source === 'marketing' || !p.source).length;
  const csFromList = allProspectItems.filter((p) => p.source === 'customer_service').length;
  const marketingProspectsCount = mktProspectsData?.total ?? mktFromList;
  const csProspectsCount = csProspectsData?.total ?? csFromList;
  const totalProspects = (prospectsData?.total && prospectsData.total >= marketingProspectsCount + csProspectsCount)
    ? prospectsData.total
    : (marketingProspectsCount + csProspectsCount);
  const liveCustomersCount = Math.max(customersData?.total ?? 0, customersData?.items?.length ?? 0);
  const totalCustomers = liveCustomersCount > 0 ? liveCustomersCount : (apiStats?.totalCustomers ?? 0);

  const rawPaymentPlans = paymentPlansData?.items ?? [];
  const calculatedTotalPlans = paymentPlansData?.total ?? rawPaymentPlans.length;
  const calculatedActivePlans = rawPaymentPlans.filter((p: any) => p.status === 'active' || (p.balanceMinor && p.balanceMinor > 0)).length;
  const calculatedPlanRevenue = rawPaymentPlans.reduce(
    (sum: number, p: any) => sum + (p.monthlyAmountMinor || p.monthlyInstallmentMinor || 0),
    0
  );

  const totalPaymentPlans = Math.max(apiStats?.totalPaymentPlans ?? 0, calculatedTotalPlans);
  const activePaymentPlans = Math.max(apiStats?.activePaymentPlans ?? 0, calculatedActivePlans);

  // Real-time calculation of new customer monthly revenue
  const customerRevenueSummary = computeMonthlyCustomerRevenue({
    customers: customersData?.items ?? [],
    paymentPlans: rawPaymentPlans,
    properties: propertiesData?.items ?? [],
  });

  const effectiveMonthlyRevenue = customerRevenueSummary.currentMonthRevenueMinor > 0
    ? customerRevenueSummary.currentMonthRevenueMinor
    : ((apiStats?.monthlyRevenue && apiStats.monthlyRevenue > 0) ? apiStats.monthlyRevenue : calculatedPlanRevenue);

  // ── Map API stats to SystemStats shape ────────────────────────────────
  const stats: SystemStats = {
    totalUsers: apiStats?.totalUsers ?? users.length,
    activeUsers: apiStats?.activeUsers ?? users.filter(u => u.status === 'active').length,
    totalProspects: totalProspects,
    marketingProspects: marketingProspectsCount,
    csProspects: csProspectsCount,
    totalCustomers: totalCustomers,
    totalPaymentPlans: totalPaymentPlans,
    activePaymentPlans: activePaymentPlans,
    totalDeeds: apiStats?.totalDeeds ?? 0,
    totalNotifications: apiStats?.totalNotifications ?? 0,
    pendingNotifications: apiStats?.pendingNotifications ?? 0,
    monthlyRevenue: effectiveMonthlyRevenue,
    growthRate: customerRevenueSummary.growthRatePercent || apiStats?.growthRate || 0,
    conversionRate: apiStats?.conversionRate ?? 0,
  };

  console.log('📊 Final Stats Object:', stats);

  // Live activity assembled from real recent rows (prospects, customers,
  // appointments, properties, deeds), merged with this session's own
  // user-management actions (also real, just observed client-side since
  // they happened through this hook), sorted newest-first.
  // Accounts/Finance and other prototype-only activity (expenses, payroll
  // & bonuses, complaints, branch approvals) — no backend endpoint exists
  // for any of it, so it's assembled client-side from localStorage and
  // merged in here. Scoped to this admin's own branch if they're assigned
  // one; unassigned (Head Office) admins see everything, company-wide.
  // ── Aggregated Activity Log Feed API ────────────────────────────────────
  const { data: apiActivityFeed = [] } = useActivityLogQuery(20, currentUser?.role === 'admin');

  const isGlobalAdmin = String(currentUser?.role || '').toLowerCase() === 'admin';
  const { logs: mockActivityLogs, stats: mockActivityStats } = useMockActivityFeed(
    isGlobalAdmin ? undefined : myAssignment.branchId,
    expensesData?.items
  );

  const activityLogs: ActivityLog[] = useMemo(() => {
    const live = buildLiveActivityLog({
      prospects: prospectsData?.items ?? [],
      customers: customersData?.items ?? [],
      appointments: appointmentsList,
      properties: propertiesData?.items ?? [],
      deeds: deedsData?.items ?? [],
    });

    const mappedApiFeed: ActivityLog[] = apiActivityFeed.map((item) => ({
      id: item.refId ? `api-log-${item.refId}` : `api-log-${item.at}-${item.summary}`,
      user: item.performedBy ?? 'System',
      action: item.type ? item.type.toUpperCase() : 'ACTIVITY',
      details: item.summary,
      timestamp: item.at ? item.at.replace('T', ' ').slice(0, 19) : '',
      type: item.type === 'payment' || item.type === 'deed' ? 'success' : item.type === 'error' ? 'error' : 'info',
    }));

    return [...localActivityLogs, ...mappedApiFeed, ...live, ...mockActivityLogs]
      .sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1))
      .slice(0, 30);
  }, [prospectsData, customersData, appointmentsList, propertiesData, deedsData, localActivityLogs, mockActivityLogs, apiActivityFeed, checkInsRevision, syncedCheckIns]);

  const newActivityCount = useMemo(
    () => activityLogs.filter((a) => a.timestamp > lastSeenActivityAt).length,
    [activityLogs, lastSeenActivityAt]
  );

  // ── Helpers ──────────────────────────────────────────────────────────────
  const makeLog = (
    action: string,
    details: string,
    type: ActivityLog['type'] = 'info'
  ): ActivityLog => ({
    id: Date.now().toString(),
    user: 'Admin',
    action,
    details,
    timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
    type,
  });

  const downloadFile = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    message.success(`${fileName} downloaded successfully!`);
  };

  // ── CRUD ─────────────────────────────────────────────────────────────────
  const addUser = (userData: any) => {
    console.log('🔍 addUser received:', userData);

    // Extract fields - handle both naming conventions
    const firstName = userData.firstName || '';
    const lastName = userData.lastName || '';
    const fullName = userData.name || `${firstName} ${lastName}`.trim();
    
    // Get phone from either field
    const phone = userData.phoneNumber || userData.phone || '';

    // Validate required fields
    if (!firstName || firstName.trim() === '') {
      message.error('First name is required');
      return;
    }

    if (!lastName || lastName.trim() === '') {
      message.error('Last name is required');
      return;
    }

    if (!userData.email || userData.email.trim() === '') {
      message.error('Email is required');
      return;
    }

    if (!phone || phone.trim() === '') {
      message.error('Phone number is required');
      return;
    }

    // Generate a secure password
    const generateSecurePassword = () => {
      const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*';
      let password = '';
      for (let i = 0; i < 12; i++) {
        password += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      return password;
    };

    const password = userData.password || generateSecurePassword();

    // Map role to API format
    const roleMap: Record<string, string> = {
      'admin': 'admin',
      'marketing_director': 'marketing_director',
      'marketing_staff': 'marketing_staff',
      'customer_service': 'customer_service',
      'secretary': 'secretary',
      'accounts': 'accounts',
    };

    const role = (roleMap[userData.role] || 'marketing_staff') as Role;

    // Prototype-only branch/department assignment (see src/mock/staffAssignments.ts)
    // — the real POST /users has no branchId/departmentId fields at all, so
    // these never go in the API payload. Saved to the local mock store once
    // we have the new user's id, in onSuccess below.
    const branchId = userData.branchId as string | undefined;
    const departmentId = userData.departmentId as string | undefined;
    const department = (userData.department || resolveDefaultDepartment(role)) as string;
    // Prototype-only photo (see src/mock/photos.ts) — no upload endpoint
    // exists on the real API, so this never goes in the API payload either.
    const photo = userData.photo as string | undefined;

    // NOTE: `department` and `isActive` are intentionally NOT sent — POST /users
    // only accepts { firstName, lastName, email, phoneNumber?, password, role }.
    // The backend has no department concept, and isActive defaults server-side.
    const payload = {
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: userData.email.trim(),
      phoneNumber: phone.trim(),
      password: password,
      role,
    };

    createUserMutation.mutate(payload, {
      onSuccess: async (response) => {
        console.log('✅ Registration successful:', response);
        if (response?.id) {
          setCreatedPasswords(prev => ({ ...prev, [response.id]: password }));

          // Always persist assignment locally so newly created staff are NEVER unassigned
          const branchCanon = getBranchCanonicalKey(branchId);
          const branchName = userData.branchName || (branchCanon === 'accra' ? 'Accra Central' : undefined);

          setStoredUserAssignment(response.id, {
            branchId,
            branchName,
            departmentId,
            department,
            departmentName: department,
            role,
          });
          if (branchId) {
            recordEntityBranch('staff', response.id, branchId);
            addStaffToBranchRoster(branchId, response.id, branchName);
          }

          if (branchId || departmentId || department) {
            try {
              await updateUserAssignmentMutation.mutateAsync({
                userId: response.id,
                payload: { branchId, departmentId, department, departmentName: department },
              });
            } catch (assignErr) {
              console.warn('Server assignment sync caught, local assignment retained:', assignErr);
            }
          }
          if (photo) {
            setPhoto('staff', response.id, photo);
          }
        }
        setLocalActivityLogs(prev => [
          makeLog('User Created', `Created new user: ${fullName || firstName}`, 'success'),
          ...prev,
        ]);
        
        // Show password in success message (without JSX)
        const passwordMessage = `User ${fullName || firstName} added successfully!\n\nTemporary password: ${password}\n\nPlease share this password with the user. They can change it after first login.`;
        
        message.success({
          content: passwordMessage,
          duration: 10,
        });
        
        // Force refetch users with a delay to ensure backend has processed
        setTimeout(() => {
          refetchUsers();
          queryClient.invalidateQueries({ queryKey: usersKeys.lists() });
          queryClient.invalidateQueries({ queryKey: usersKeys.list() });
          queryClient.invalidateQueries({ queryKey: ['users'] });
          queryClient.invalidateQueries({ queryKey: ['users', 'list'] });
          queryClient.invalidateQueries({ queryKey: usersKeys.assignment(response.id) });
        }, 500);
      },
      onError: (err: any) => {
        console.error('❌ Registration error:', err);
        const errorData = err?.response?.data || err?.error || err;
        const msg = errorData?.message || 'Failed to create user';
        
        if (errorData?.errors) {
          const errorMessages = Object.values(errorData.errors).flat().join(', ');
          message.error(`Validation error: ${errorMessages}`);
        } else {
          message.error(msg);
        }
      },
    });
  };

  const editUser = (id: string, userData: any) => {
    const [firstName, ...rest] = (userData.name ?? '').split(' ');

    const payload: any = {};
    
    if (userData.name) {
      payload.firstName = firstName;
      payload.lastName = rest.join(' ');
    }
    if (userData.firstName) payload.firstName = userData.firstName;
    if (userData.lastName) payload.lastName = userData.lastName;
    if (userData.email) payload.email = userData.email;
    if (userData.phone || userData.phoneNumber) payload.phoneNumber = toE164Phone(userData.phone || userData.phoneNumber);
    if (userData.role) payload.role = toBackendRole(userData.role);
    if (userData.status) payload.isActive = userData.status === 'active';

    updateUserMutation.mutate(
      { id, payload },
      {
        onSuccess: async () => {
          if (userData.branchId !== undefined || userData.departmentId !== undefined || userData.department !== undefined) {
            const branchCanon = getBranchCanonicalKey(userData.branchId);
            const branchName = userData.branchName || (branchCanon === 'accra' ? 'Accra Central' : undefined);

            setStoredUserAssignment(id, {
              branchId: userData.branchId,
              branchName,
              departmentId: userData.departmentId,
              department: userData.department,
              departmentName: userData.department,
              role: userData.role,
            });
            if (userData.branchId) {
              recordEntityBranch('staff', id, userData.branchId);
              addStaffToBranchRoster(userData.branchId, id, branchName);
            }

            try {
              await updateUserAssignmentMutation.mutateAsync({
                userId: id,
                payload: {
                  branchId: userData.branchId,
                  branchName,
                  departmentId: userData.departmentId,
                  department: userData.department,
                  departmentName: userData.department,
                },
              });
            } catch (assignErr) {
              console.warn('Failed to update assignment on server, local assignment retained:', assignErr);
            }
          }
          setLocalActivityLogs(prev => [
            makeLog('User Updated', `Updated user: ${userData.name ?? 'Unknown'}`, 'info'),
            ...prev,
          ]);
          message.success('User updated successfully!');
          refetchUsers();
          queryClient.invalidateQueries({ queryKey: usersKeys.lists() });
          queryClient.invalidateQueries({ queryKey: usersKeys.detail(id) });
          queryClient.invalidateQueries({ queryKey: usersKeys.assignment(id) });
        },
        onError: (err: any) => {
          console.error('❌ Update error:', err);
          if (userData.branchId !== undefined || userData.departmentId !== undefined || userData.department !== undefined) {
            const branchCanon = getBranchCanonicalKey(userData.branchId);
            const branchName = userData.branchName || (branchCanon === 'accra' ? 'Accra Central' : undefined);

            setStoredUserAssignment(id, {
              branchId: userData.branchId,
              branchName,
              departmentId: userData.departmentId,
              department: userData.department,
              departmentName: userData.department,
              role: userData.role,
            });
            if (userData.branchId) {
              recordEntityBranch('staff', id, userData.branchId);
              addStaffToBranchRoster(userData.branchId, id, branchName);
            }
          }
          const errorData = err?.response?.data || err?.error || err;
          const msg = errorData?.message || 'Failed to update user';
          message.error(msg);
        },
      }
    );
  };

  const deleteUser = (id: string) => {
    const target = users.find(u => u.id === id);

    if (!target) {
      message.error('User not found');
      return;
    }

    // Confirm deletion with Modal
    Modal.confirm({
      title: 'Delete User',
      content: `Are you sure you want to permanently delete ${target.name}?\n\nWarning: This action cannot be undone. All associated data will be permanently removed.\n\nEmail: ${target.email}\nRole: ${target.role}`,
      okText: 'Yes, Delete Permanently',
      okType: 'danger',
      cancelText: 'Cancel',
      onOk: async () => {
        try {
          await deleteUserMutation.mutateAsync(id);
          setLocalActivityLogs(prev => [
            makeLog('User Deleted', `Permanently deleted user: ${target.name}`, 'error'),
            ...prev,
          ]);
          message.success(`User ${target.name} has been permanently deleted.`);
          
          // Refetch users to update the list
          setTimeout(() => {
            refetchUsers();
            queryClient.invalidateQueries({ queryKey: usersKeys.lists() });
            queryClient.invalidateQueries({ queryKey: usersKeys.list() });
            queryClient.invalidateQueries({ queryKey: ['users'] });
          }, 300);
        } catch (err: any) {
          console.error('❌ Delete error:', err);
          const errorData = err?.response?.data || err?.error || err;
          const msg = errorData?.message || 'Failed to delete user';
          message.error(msg);
        }
      },
    });
  };

  const toggleUserStatus = (id: string) => {
    const target = users.find(u => u.id === id);
    if (!target) {
      message.error('User not found');
      return;
    }

    const nextIsActive = target.status !== 'active';

    updateUserMutation.mutate(
      { id, payload: { isActive: nextIsActive } },
      {
        onSuccess: () => {
          message.success(`User ${nextIsActive ? 'activated' : 'deactivated'} successfully!`);
          setLocalActivityLogs(prev => [
            makeLog(
              'User Status Changed',
              `${target.name} set to ${nextIsActive ? 'active' : 'inactive'}`,
              'info'
            ),
            ...prev,
          ]);
          refetchUsers();
          queryClient.invalidateQueries({ queryKey: usersKeys.lists() });
        },
        onError: (err: any) => {
          console.error('❌ Status toggle error:', err);
          const errorData = err?.response?.data || err?.error || err;
          const msg = errorData?.message || 'Failed to update user status';
          message.error(msg);
        },
      }
    );
  };

  const addActivityLog = (log: Omit<ActivityLog, 'id' | 'timestamp'>) => {
    setLocalActivityLogs(prev => [
      {
        id: Date.now().toString(),
        ...log,
        timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
      },
      ...prev,
    ]);
  };

  // ── Export ────────────────────────────────────────────────────────────────
  const exportData = (format: 'excel' | 'csv' | 'pdf' | 'json') => {
    const fileName = `omark-export-${new Date().toISOString().split('T')[0]}`;

    const csvRows: string[][] = [
      ['Name', 'Email', 'Phone', 'Role', 'Status', 'Department'],
      ...users.map(u => [u.name, u.email, u.phone ?? '', u.role, u.status, u.department ?? '']),
    ];

    switch (format) {
      case 'json': {
        const blob = new Blob(
          [
            JSON.stringify(
              { users, activityLogs, stats, exportedAt: new Date().toISOString() },
              null,
              2
            ),
          ],
          { type: 'application/json' }
        );
        downloadFile(blob, `${fileName}.json`);
        break;
      }
      case 'csv': {
        const blob = new Blob([csvRows.map(row => row.join(',')).join('\n')], {
          type: 'text/csv',
        });
        downloadFile(blob, `${fileName}.csv`);
        break;
      }
      case 'excel': {
        const blob = new Blob([csvRows.map(row => row.join('\t')).join('\n')], {
          type: 'application/vnd.ms-excel',
        });
        downloadFile(blob, `${fileName}.xls`);
        break;
      }
      case 'pdf': {
        message.info('PDF export would generate a formatted report');
        break;
      }
    }

    setLocalActivityLogs(prev => [
      makeLog('Data Exported', `Exported data in ${format.toUpperCase()} format`, 'info'),
      ...prev,
    ]);
  };

  // ── Refresh ───────────────────────────────────────────────────────────────
  const refreshDashboard = () => {
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: usersKeys.lists() });
    queryClient.invalidateQueries({ queryKey: usersKeys.list() });
    queryClient.invalidateQueries({ queryKey: ['users'] });
    queryClient.invalidateQueries({ queryKey: ['prospects'] });
    queryClient.invalidateQueries({ queryKey: ['customers'] });
    queryClient.invalidateQueries({ queryKey: ['appointments'] });
    queryClient.invalidateQueries({ queryKey: ['properties'] });
    queryClient.invalidateQueries({ queryKey: ['deeds'] });
    queryClient.invalidateQueries({ queryKey: ['payment-plans'] });
    queryClient.invalidateQueries({ queryKey: ['expenses'] });
    rehydrateCheckInsFromServer(true).catch(() => {});
    refetchUsers();
    setLocalActivityLogs(prev => [
      makeLog('Dashboard Refreshed', 'Manual dashboard refresh', 'info'),
      ...prev,
    ]);
    markActivitySeen();
    message.success('Dashboard refreshed!');
  };

  // ── Filtered users ────────────────────────────────────────────────────────
  const filteredUsers = users.filter(u => {
    const q = searchText.toLowerCase();
    const matchSearch = u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
    const matchRole = filterRole === 'all' || u.role === filterRole;
    return matchSearch && matchRole;
  });

  return {
    users: filteredUsers,
    allUsers: users,
    activityLogs,
    newActivityCount,
    markActivitySeen,
    stats,
    mockActivityStats,
    loading,
    searchText,
    setSearchText,
    filterRole,
    setFilterRole,
    addUser,
    editUser,
    deleteUser,
    toggleUserStatus,
    addActivityLog,
    exportData,
    refreshDashboard,
    customerRevenueSummary,
  };
};