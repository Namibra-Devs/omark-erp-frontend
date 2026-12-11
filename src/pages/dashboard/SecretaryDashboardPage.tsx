// src/pages/dashboard/SecretaryDashboardPage.tsx
import React, { useState, useMemo, useEffect } from 'react';
import {
  Card,
  Row,
  Col,
  Typography,
  Statistic,
  Table,
  Tag,
  Progress,
  Empty,
  Spin,
  Alert,
  Button,
  Space,
  Modal,
  Form,
  Input,
  InputNumber,
  DatePicker,
  message,
  Select,
  Badge,
  Segmented,
  Tooltip,
  Tabs,
  Divider,
  Upload,
  Switch,
  Drawer,
  Popconfirm,
  Descriptions,
} from 'antd';
import {
  DollarOutlined,
  FileTextOutlined,
  TeamOutlined,
  WarningOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  ReloadOutlined,
  ExportOutlined,
  PlusOutlined,
  PhoneOutlined,
  MailOutlined,
  UserOutlined,
  UserAddOutlined,
  IdcardOutlined,
  RiseOutlined,
  PieChartOutlined,
  CalendarOutlined,
  FilterOutlined,
  ArrowUpOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  EyeOutlined,
  DashboardOutlined,
  EditOutlined,
  UploadOutlined,
  InboxOutlined,
  DownloadOutlined,
  DeleteOutlined,
  FolderOpenOutlined,
} from '@ant-design/icons';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
} from 'recharts';
import { useAuth } from '@/contexts/AuthContext';
import { useSecretaryDashboardQuery } from '@/api/dashboard';
import { useCustomersQuery, useCreateCustomerMutation, useUpdateCustomerMutation } from '@/api/customers';
import {
  useCustomerDocumentsQuery,
  useUploadCustomerDocumentMutation,
  useDeleteCustomerDocumentMutation,
  documentCategoryMeta,
  formatBytes,
  downloadFile,
  type CustomerDocument,
  type CustomerDocumentCategory,
} from '@/api/customerDocuments';
import { useProspectsQuery, getStoredProspects } from '@/api/prospects';
import { usePaymentPlansQuery, getProgressBand } from '@/api/paymentPlans';
import { saveStoredPaymentPlan, saveCustomerPlanDefinition } from '@/utils/paymentPlansStorage';
import { useRecordPaymentMutation } from '@/api/payments';
import { useCreateExpenseMutation } from '@/api/expenses';
import { RoleExpenseDashboard } from '@/components/expenses/RoleExpenseDashboard';
import { ExpenseRecorderIdentitySummary } from '@/components/expenses/ExpenseRecorderIdentitySummary';
import { getStoredUserAssignment } from '@/utils/userAssignmentStorage';
import { resolveExpenseRecorderDefaults } from '@/utils/expenseRecorderDefaults';
import { usePropertiesQuery } from '@/api/properties';
import { useBranchesQuery } from '@/api/branches';
import {
  buildPaymentPlanSchedule,
  getPlanPaymentOverrides,
  recordLocalInstallmentPayment,
  usePaymentPlanScheduleListener,
  type PaymentPlanScheduleInfo,
} from '@/utils/paymentPlanSchedule';
import { dispatchPaymentReceiptSMS } from '@/utils/paymentNotificationService';
import { recordPlanPaymentWithBackend } from '@/api/paymentPlansPersistence';
import type { PaymentPlan, PaymentPlanStatus, Prospect } from '@/types';
import { filterEntitiesByBranch, tagPayloadWithBranch, getUserBranchId } from '@/utils/branchIsolation';
import { ClientCheckInsTable } from './admin/components/ClientCheckInsTable';
import { useCheckIns } from '@/utils/visitorCheckIns';
import {
  createDuplicatePhoneRule,
  createDuplicateNameRule,
  assertNoCustomerDuplicates,
} from '@/utils/duplicateValidation';
import { roleLabels, progressBandLabels } from '@/constants/enums';
import { tokens } from '@/constants/tokens';
import { MoneyText } from '@/components/shared/MoneyText';
import { PhoneInput } from '@/components/shared/PhoneInput';
import { AddProspectModal } from '@/components/shared/AddProspectModal';
import { AddCustomerModal } from '@/components/shared/AddCustomerModal';
import { consolidateAllProspects, isProspectAssignedOrCreatedByStaff } from '@/utils/prospectAssignment';
import { StatusTag } from '@/components/shared/StatusTag';
import { ProspectsSourcePieChart } from '@/components/dashboard/ProspectsSourcePieChart';
import { ProspectInteractionsTimeline } from '@/components/dashboard/ProspectInteractionsTimeline';
import { RecordPaymentModal } from '@/components/paymentPlan/RecordPaymentModal';
import { PaymentReceiptModal, type PaymentReceiptData } from '@/components/paymentPlan/PaymentReceiptModal';
import { CustomerStatementModal } from '@/components/paymentPlan/CustomerStatementModal';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { isValidServerId } from '@/api/paymentPlansPersistence';

const { Title, Text } = Typography;
const { Option } = Select;

// ── Custom Sleek Glassmorphic Tooltip for Charts ──────────────────────────────
const CustomChartTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div
        style={{
          background: 'rgba(255, 255, 255, 0.96)',
          backdropFilter: 'blur(10px)',
          border: '1px solid rgba(0, 0, 0, 0.08)',
          borderRadius: 10,
          padding: '10px 14px',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.12)',
          minWidth: 160,
        }}
      >
        {label && (
          <div style={{ fontWeight: 700, marginBottom: 6, color: '#1f1f1f', fontSize: 13 }}>
            {label}
          </div>
        )}
        {payload.map((entry: any, index: number) => {
          const isCurrency =
            entry.dataKey?.toLowerCase().includes('revenue') ||
            entry.dataKey?.toLowerCase().includes('amount') ||
            entry.dataKey?.toLowerCase().includes('minor') ||
            entry.name?.toLowerCase().includes('inflow') ||
            entry.name?.toLowerCase().includes('collected') ||
            entry.name?.toLowerCase().includes('amount');

          const displayVal =
            typeof entry.value === 'number'
              ? isCurrency
                ? `GHS ${entry.value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                : entry.value.toLocaleString()
              : entry.value;

          return (
            <div
              key={`item-${index}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                fontSize: 12,
                marginTop: 4,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span
                  style={{
                    display: 'inline-block',
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    backgroundColor: entry.color || entry.stroke || entry.fill,
                  }}
                />
                <span style={{ color: '#595959' }}>{entry.name}:</span>
              </div>
              <span style={{ fontWeight: 700, color: '#1f1f1f' }}>{displayVal}</span>
            </div>
          );
        })}
      </div>
    );
  }
  return null;
};

export const SecretaryDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data: branches = [] } = useBranchesQuery();
  const userBranchId = getUserBranchId(user);
  const expenseRecorderDefaults = resolveExpenseRecorderDefaults({
    user,
    branches,
    storedAssignment: user?.id ? getStoredUserAssignment(user.id) : undefined,
    fallbackRole: 'secretary',
  });

  // Live visitor check-in records for secretary's branch
  const { records: visitorRecords } = useCheckIns(userBranchId, branches);
  const activeVisitorsCount = visitorRecords.filter((r) => r.status === 'in_premises').length;
  
  // ── API Queries ────────────────────────────────────────────────────────────
  const { 
    data: dashboardData, 
    isLoading: dashboardLoading, 
    isError: dashboardError, 
    error: dashboardErrorDetails,
    refetch: refetchDashboard
  } = useSecretaryDashboardQuery();

  const {
    data: customersData,
    isLoading: customersLoading,
    refetch: refetchCustomers
  } = useCustomersQuery({ pageSize: 100 });

  const { data: prospectsData, refetch: refetchAllProspects } = useProspectsQuery({ pageSize: 10000 });
  const { data: mktProspectsData, refetch: refetchMktProspects } = useProspectsQuery({ source: 'marketing', pageSize: 10000 });
  const { data: csProspectsData, refetch: refetchCsProspects } = useProspectsQuery({ source: 'customer_service', pageSize: 10000 });
  const { data: userProspectsData, refetch: refetchUserProspects } = useProspectsQuery(
    { assignedUserId: user?.id, pageSize: 10000 },
    Boolean(user?.id)
  );
  const existingCustomersList = customersData?.items ?? [];

  const existingProspectsList = useMemo(() => {
    return consolidateAllProspects(
      prospectsData?.items,
      mktProspectsData?.items,
      csProspectsData?.items,
      userProspectsData?.items
    );
  }, [prospectsData, mktProspectsData, csProspectsData, userProspectsData]);

  useEffect(() => {
    const handleProspectsChanged = () => {
      refetchAllProspects();
      refetchCsProspects();
      refetchUserProspects();
    };
    window.addEventListener('omark-prospects-changed', handleProspectsChanged);
    return () => window.removeEventListener('omark-prospects-changed', handleProspectsChanged);
  }, [refetchAllProspects, refetchCsProspects, refetchUserProspects]);

  const {
    data: paymentPlansData,
    isLoading: paymentPlansLoading,
    refetch: refetchPaymentPlans
  } = usePaymentPlansQuery({ pageSize: 100 });

  const {
    data: propertiesData,
    isLoading: propertiesLoading
  } = usePropertiesQuery({ pageSize: 100 });

  // ── API Mutations ──────────────────────────────────────────────────────────
  const createCustomer = useCreateCustomerMutation();
  const updateCustomer = useUpdateCustomerMutation();

  // ── UI State ──────────────────────────────────────────────────────────────
  const [addProspectModal, setAddProspectModal] = useState(false);
  const [addCustomerModal, setAddCustomerModal] = useState(false);
  const [selectedProspectForConversion, setSelectedProspectForConversion] = useState<any | null>(null);
  const [addPaymentModal, setAddPaymentModal] = useState(false);
  const [addExpenseModal, setAddExpenseModal] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<any>(null);
  const [form] = Form.useForm();
  const [expenseForm] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [expenseLoading, setExpenseLoading] = useState(false);
  const [pipelineMetric, setPipelineMetric] = useState<'amount' | 'count'>('amount');

  // Dynamic Installment & Receipt / Statement Modals
  const [activeTab, setActiveTab] = useState('overview');
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [receiptData, setReceiptData] = useState<PaymentReceiptData | null>(null);
  const [statementModalOpen, setStatementModalOpen] = useState(false);
  const [statementPlan, setStatementPlan] = useState<any>(null);
  const [statementCustomerName, setStatementCustomerName] = useState<string>('');
  const [statementCustomerPhone, setStatementCustomerPhone] = useState<string>('');
  const [statementPropertyName, setStatementPropertyName] = useState<string>('');
  const [customAmountEntered, setCustomAmountEntered] = useState<number | null>(null);
  const [prospectSearchText, setProspectSearchText] = useState('');
  const [prospectStatusFilter, setProspectStatusFilter] = useState('all');

  // ── Customer Documents & Customer Profile Management (Secretary) ───────────
  const { data: customerDocsData, refetch: refetchCustomerDocs } = useCustomerDocumentsQuery();
  const allCustomerDocs = customerDocsData?.items ?? [];
  const uploadDocMutation = useUploadCustomerDocumentMutation();
  const deleteDocMutation = useDeleteCustomerDocumentMutation();

  const [editCustomerModalOpen, setEditCustomerModalOpen] = useState(false);
  const [selectedCustomerForEdit, setSelectedCustomerForEdit] = useState<any | null>(null);
  const [editCustomerForm] = Form.useForm();
  const [editCustomerSubmitting, setEditCustomerSubmitting] = useState(false);

  const [uploadDocModalOpen, setUploadDocModalOpen] = useState(false);
  const [selectedCustomerForDocUpload, setSelectedCustomerForDocUpload] = useState<any | null>(null);
  const [uploadDocForm] = Form.useForm();
  const [uploadDocFileList, setUploadDocFileList] = useState<any[]>([]);

  const [viewDocsDrawerOpen, setViewDocsDrawerOpen] = useState(false);
  const [selectedCustomerForDocsView, setSelectedCustomerForDocsView] = useState<any | null>(null);

  const [customerSearchText, setCustomerSearchText] = useState('');
  const [customerTypeFilter, setCustomerTypeFilter] = useState<'all' | 'payment_plan' | 'outright'>('all');

  const docCountsByCustomerId = useMemo(() => {
    const counts: Record<string, number> = {};
    allCustomerDocs.forEach((d) => {
      if (d.customerId) {
        counts[d.customerId] = (counts[d.customerId] || 0) + 1;
      }
    });
    return counts;
  }, [allCustomerDocs]);

  const handleOpenEditCustomerModal = (customerRecord: any) => {
    const rawId = customerRecord.customerId || customerRecord.id;
    const matched = rawCustomers.find((c: any) => c.id === rawId) || customerRecord;
    setSelectedCustomerForEdit(matched);
    editCustomerForm.resetFields();
    editCustomerForm.setFieldsValue({
      firstName: matched.firstName || customerRecord.name?.split(' ')[0] || '',
      lastName: matched.lastName || customerRecord.name?.split(' ').slice(1).join(' ') || '',
      phoneNumber: matched.phoneNumber || customerRecord.phone || '',
      address: matched.address || '',
      type: matched.type || 'payment_plan',
      propertyId: matched.propertyId || customerRecord.propertyId || undefined,
    });
    setEditCustomerModalOpen(true);
  };

  const handleUpdateCustomerSubmit = async (values: any) => {
    if (!selectedCustomerForEdit) return;
    setEditCustomerSubmitting(true);
    try {
      const customerId = selectedCustomerForEdit.customerId || selectedCustomerForEdit.id;
      await updateCustomer.mutateAsync({
        id: customerId,
        data: {
          firstName: values.firstName?.trim(),
          lastName: values.lastName?.trim(),
          phoneNumber: values.phoneNumber?.trim(),
          address: values.address?.trim(),
          type: values.type,
          propertyId: values.propertyId,
        },
      });
      message.success(`Customer profile for ${values.firstName} ${values.lastName} updated successfully!`);
      setEditCustomerModalOpen(false);
      setSelectedCustomerForEdit(null);
      editCustomerForm.resetFields();
      refetchCustomers();
    } catch (err: any) {
      console.error('Error updating customer profile:', err);
      message.error(err?.message || 'Failed to update customer profile');
    } finally {
      setEditCustomerSubmitting(false);
    }
  };

  const handleOpenUploadDocModal = (customerRecord: any) => {
    const rawId = customerRecord.customerId || customerRecord.id;
    const matched = rawCustomers.find((c: any) => c.id === rawId) || customerRecord;
    setSelectedCustomerForDocUpload(matched);
    uploadDocForm.resetFields();
    uploadDocForm.setFieldsValue({
      title: '',
      category: 'sales_agreement',
      visibleToCustomer: true,
      description: '',
    });
    setUploadDocFileList([]);
    setUploadDocModalOpen(true);
  };

  const handleUploadDocSubmit = async (values: any) => {
    if (!selectedCustomerForDocUpload) return;
    const file = uploadDocFileList[0]?.originFileObj || uploadDocFileList[0];
    if (!file) {
      message.error('Please select or drag a document file to upload');
      return;
    }

    const customerId = selectedCustomerForDocUpload.customerId || selectedCustomerForDocUpload.id;
    const customerName = selectedCustomerForDocUpload.name ||
      `${selectedCustomerForDocUpload.firstName || ''} ${selectedCustomerForDocUpload.lastName || ''}`.trim() ||
      'Customer';

    try {
      await uploadDocMutation.mutateAsync({
        customerId,
        customerName,
        title: values.title.trim(),
        category: values.category as CustomerDocumentCategory,
        file,
        description: values.description?.trim(),
        visibleToCustomer: values.visibleToCustomer !== false,
        uploadedByStaffId: user?.id,
        uploadedByStaffName: `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || user?.email || 'Branch Secretary',
      });

      message.success(`Document "${values.title}" uploaded successfully and linked to ${customerName}!`);
      setUploadDocModalOpen(false);
      setSelectedCustomerForDocUpload(null);
      setUploadDocFileList([]);
      uploadDocForm.resetFields();
      refetchCustomerDocs();
    } catch (err: any) {
      console.error('Error uploading document:', err);
      message.error(err?.message || 'Failed to upload document');
    }
  };

  const handleOpenViewDocsDrawer = (customerRecord: any) => {
    const rawId = customerRecord.customerId || customerRecord.id;
    const matched = rawCustomers.find((c: any) => c.id === rawId) || customerRecord;
    setSelectedCustomerForDocsView(matched);
    setViewDocsDrawerOpen(true);
  };

  const createExpenseMutation = useCreateExpenseMutation();

  usePaymentPlanScheduleListener();

  // ── Data Extraction with Branch Isolation ─────────────────────────────────────
  const rawCustomers = customersData?.items ?? [];
  const rawPaymentPlans = paymentPlansData?.items ?? [];
  const rawProperties = propertiesData?.items ?? [];

  const customerMap = useMemo(() => {
    const map: Record<string, any> = {};
    rawCustomers.forEach((c: any) => {
      map[c.id] = c;
    });
    return map;
  }, [rawCustomers]);

  const propertyMap = useMemo(() => {
    const map: Record<string, any> = {};
    rawProperties.forEach((p: any) => {
      map[p.id] = p;
    });
    return map;
  }, [rawProperties]);

  // Combine rawPaymentPlans with any customers of type 'payment_plan' who have active plans
  const allRawPaymentPlans: PaymentPlan[] = useMemo(() => {
    const plansMap = new Map<string, PaymentPlan>();
    const seenCustomerIds = new Set<string>();

    rawPaymentPlans.forEach((p: any) => {
      const overrides = getPlanPaymentOverrides(p.id);
      let adjustedBalanceMinor = p.balanceMinor;
      let adjustedProgressPercent = p.progressPercent;
      let adjustedStatus: PaymentPlanStatus = p.status || 'active';

      if (overrides) {
        const totalPaidMinor = Object.values(overrides.paidInstallments || {}).reduce(
          (sum: number, inst: any) => sum + (inst.amountMinor || 0),
          0
        );
        if (totalPaidMinor > 0) {
          const totalScheduled = Math.max((p.totalAmountMinor || 35000000) - (p.downPaymentMinor || 0), 0);
          const overrideBalance = Math.max(totalScheduled - totalPaidMinor, 0);
          adjustedBalanceMinor = Math.min(p.balanceMinor !== undefined ? p.balanceMinor : totalScheduled, overrideBalance);
          const totalPaid = Math.max((p.totalAmountMinor || 35000000) - adjustedBalanceMinor, 0);
          adjustedProgressPercent = p.totalAmountMinor > 0 
            ? Math.min(Math.round((totalPaid / p.totalAmountMinor) * 100), 100) 
            : p.progressPercent;
          if (adjustedBalanceMinor === 0) {
            adjustedStatus = 'completed';
          }
        }
      }

      const custIdKey = (
        p.customerId ||
        (p as any).customer_id ||
        (typeof (p as any).customer === 'string' ? (p as any).customer : (p as any).customer?.id) ||
        ''
      )?.toString().trim().toLowerCase();

      const cust = custIdKey ? customerMap[custIdKey] : undefined;
      const prop = p.propertyId ? propertyMap[p.propertyId] : undefined;
      const branchId = p.branchId || cust?.branchId || cust?.branch || prop?.branchId;

      const updatedPlan: PaymentPlan = {
        ...p,
        branchId: branchId || p.branchId,
        balanceMinor: adjustedBalanceMinor,
        progressPercent: adjustedProgressPercent,
        progressBand: getProgressBand(adjustedProgressPercent),
        status: adjustedStatus,
      };

      // Canonical key per plan is its unique plan ID to avoid duplicate map entries
      const planKey = (p.id || `plan-${custIdKey}`).toString().toLowerCase();
      plansMap.set(planKey, updatedPlan);

      if (custIdKey) {
        seenCustomerIds.add(custIdKey);
      }
    });

    rawCustomers.forEach((c: any) => {
      const cleanCId = (c.id || '').trim().toLowerCase();
      if (cleanCId && seenCustomerIds.has(cleanCId)) return;
      const directMatch = rawPaymentPlans.find((p: any) => {
        const pCustId = (
          p.customerId ||
          (p as any).customer_id ||
          (typeof (p as any).customer === 'string' ? (p as any).customer : (p as any).customer?.id) ||
          ''
        )?.toString().trim().toLowerCase();
        return pCustId && pCustId === cleanCId;
      });
      if (directMatch) return;

      if (c.type !== 'payment_plan' && !c.plan) return;

      const prop = propertyMap[c.propertyId];
      const embeddedPlan = c.plan;
      const totalAmountMinor = embeddedPlan?.totalAmountMinor || prop?.priceMinor || 35000000;
      const downPaymentMinor = embeddedPlan?.downPaymentMinor !== undefined 
        ? embeddedPlan.downPaymentMinor 
        : Math.round(totalAmountMinor * 0.2);
      const balanceMinor = embeddedPlan?.balanceMinor !== undefined 
        ? embeddedPlan.balanceMinor 
        : Math.max(totalAmountMinor - downPaymentMinor, 0);
      const numMonths = embeddedPlan?.numMonths || 6;
      const monthlyAmountMinor = embeddedPlan?.monthlyAmountMinor || Math.round(balanceMinor / Math.max(numMonths, 1));
      
      const planId = (embeddedPlan?.id && isValidServerId(embeddedPlan.id))
        ? embeddedPlan.id
        : (embeddedPlan?.id || `plan-${c.id}`);
      const overrides = getPlanPaymentOverrides(planId);
      let finalBalance = balanceMinor;
      let finalPercent = totalAmountMinor > 0 ? Math.min(Math.round(((totalAmountMinor - balanceMinor) / totalAmountMinor) * 100), 100) : 0;
      let finalStatus: PaymentPlanStatus = balanceMinor <= 0 ? 'completed' : 'active';

      if (overrides) {
        const totalPaidMinor = Object.values(overrides.paidInstallments || {}).reduce(
          (sum: number, inst: any) => sum + (inst.amountMinor || 0),
          0
        );
        if (totalPaidMinor > 0) {
          finalBalance = Math.max(balanceMinor - totalPaidMinor, 0);
          finalPercent = totalAmountMinor > 0 
            ? Math.min(Math.round(((totalAmountMinor - finalBalance) / totalAmountMinor) * 100), 100) 
            : 100;
          if (finalBalance === 0) finalStatus = 'completed';
        }
      }

      const syntheticPlan: PaymentPlan = {
        id: planId,
        customerId: c.id,
        propertyId: c.propertyId || '',
        branchId: c.branchId || c.branch || prop?.branchId,
        totalAmountMinor,
        downPaymentMinor,
        balanceMinor: finalBalance,
        numMonths,
        monthlyAmountMinor,
        currency: embeddedPlan?.currency || prop?.currency || 'GHS',
        startDate: embeddedPlan?.startDate || (c.createdAt ? dayjs(c.createdAt).format('YYYY-MM-DD') : dayjs().subtract(1, 'month').format('YYYY-MM-DD')),
        status: finalStatus,
        progressPercent: finalPercent,
        progressBand: getProgressBand(finalPercent),
        createdAt: c.createdAt || new Date().toISOString(),
        updatedAt: c.updatedAt || new Date().toISOString(),
      };

      plansMap.set(planId.toString().toLowerCase(), syntheticPlan);
      seenCustomerIds.add(cleanCId);
    });

    return Array.from(plansMap.values());
  }, [rawPaymentPlans, rawCustomers, propertyMap, customerMap]);

  const customers = filterEntitiesByBranch(rawCustomers, user, branches);
  const paymentPlans = filterEntitiesByBranch(allRawPaymentPlans, user, branches);
  const properties = filterEntitiesByBranch(rawProperties, user, branches);

  // ── Dashboard Data (Branch-Isolated) ──────────────────────────────────
  const rawDefaulters = dashboardData?.defaulters ?? [];
  const rawDueSoon = dashboardData?.dueSoon ?? [];
  const branchFilteredDefaulters = filterEntitiesByBranch(rawDefaulters, user, branches);
  const branchFilteredDueSoon = filterEntitiesByBranch(rawDueSoon, user, branches);

  // Enriched Defaulters: merges API defaulters with any plans having overdue unpaid installments
  const defaulters = useMemo(() => {
    const map = new Map<string, any>();

    branchFilteredDefaulters.forEach((d: any) => {
      const cust = customerMap[d.customerId];
      map.set(d.customerId, {
        ...d,
        phone: cust?.phoneNumber || d.phone || '',
        name: d.name || (cust ? `${cust.firstName} ${cust.lastName}` : 'Customer'),
      });
    });

    // Check payment plans for overdue installments
    paymentPlans.forEach((plan: any) => {
      if (plan.status === 'completed' || plan.balanceMinor <= 0) return;
      const cust = customerMap[plan.customerId];
      if (!cust) return;

      const schedule = buildPaymentPlanSchedule(plan);
      const overdueRows = schedule.rows.filter((r) => r.isOverdue && !r.isPaid);

      if (overdueRows.length > 0 && !map.has(plan.customerId)) {
        const totalOverdueMinor = overdueRows.reduce((sum, r) => sum + r.installmentMinor, 0);
        const earliestDueDate = overdueRows[0].dueDate;
        const daysOverdue = Math.max(1, dayjs().diff(dayjs(earliestDueDate), 'day'));

        map.set(plan.customerId, {
          customerId: plan.customerId,
          name: `${cust.firstName} ${cust.lastName}`,
          phone: cust.phoneNumber || '',
          overdueAmountMinor: totalOverdueMinor,
          daysOverdue,
          planId: plan.id,
        });
      }
    });

    return Array.from(map.values());
  }, [branchFilteredDefaulters, paymentPlans, customerMap]);

  // Enriched Due Soon: merges API dueSoon with all active payment plans whose next installment is pending
  const dueSoon = useMemo(() => {
    const map = new Map<string, any>();
    const defaulterCustomerIds = new Set(defaulters.map((d: any) => d.customerId));

    // 1. Backend dueSoon
    branchFilteredDueSoon.forEach((item: any) => {
      if (defaulterCustomerIds.has(item.customerId)) return;
      const cust = customerMap[item.customerId];
      map.set(item.customerId, {
        ...item,
        phone: cust?.phoneNumber || item.phone || '',
        name: item.name || (cust ? `${cust.firstName} ${cust.lastName}` : 'Customer'),
      });
    });

    // 2. Active plans with upcoming / due installments
    paymentPlans.forEach((plan: any) => {
      if (plan.status === 'completed' || plan.balanceMinor <= 0) return;
      if (defaulterCustomerIds.has(plan.customerId)) return;
      if (map.has(plan.customerId)) return;

      const cust = customerMap[plan.customerId];
      if (!cust) return;

      const schedule = buildPaymentPlanSchedule(plan);
      const nextUnpaidRow = schedule.rows.find((r) => !r.isPaid);

      if (nextUnpaidRow) {
        map.set(plan.customerId, {
          customerId: plan.customerId,
          name: `${cust.firstName} ${cust.lastName}`,
          phone: cust.phoneNumber || '',
          dueDate: nextUnpaidRow.dueDate,
          amountMinor: nextUnpaidRow.installmentMinor || plan.monthlyAmountMinor || 150000,
          planId: plan.id,
          sequence: nextUnpaidRow.sequence,
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      return dayjs(a.dueDate).valueOf() - dayjs(b.dueDate).valueOf();
    });
  }, [branchFilteredDueSoon, defaulters, paymentPlans, customerMap]);

  const selectedCustId = selectedCustomer?.customerId || selectedCustomer?.id;
  const selectedPlan = paymentPlans.find(
    (p: any) =>
      (selectedCustId && p.customerId === selectedCustId) ||
      (selectedCustomer?.planId && p.id === selectedCustomer.planId) ||
      (selectedCustomer?.id && p.id === selectedCustomer.id)
  );
  const recordPayment = useRecordPaymentMutation(selectedPlan?.id ?? '');

  const selectedSchedule = useMemo(() => {
    if (!selectedPlan) return null;
    return buildPaymentPlanSchedule(selectedPlan);
  }, [selectedPlan]);

  const targetInstallment = selectedSchedule?.nextDueRow || selectedSchedule?.rows[0];
  const expectedMonthlyGHS = targetInstallment
    ? targetInstallment.installmentGHS
    : selectedPlan?.monthlyAmountMinor
    ? selectedPlan.monthlyAmountMinor / 100
    : 0;
  const totalRemainingBalanceGHS = selectedSchedule
    ? selectedSchedule.currentBalanceGHS
    : (selectedPlan?.balanceMinor || 0) / 100;

  // Secretary Individual Prospects & Front-Desk Conversions
  const secretaryProspects = useMemo(() => {
    if (!user) return [];
    return existingProspectsList.filter((p) => {
      // 1. Direct creator or assignee matching (including secretary's name, user id, recordedBy, registeredBy)
      if (isProspectAssignedOrCreatedByStaff(p, user)) {
        return true;
      }
      // 2. Front-desk walk-in / inquiry logged at secretary's branch
      const pBranch = (p as any).branchId || (p as any).branch;
      const userBranch = user.branchId || (user as any).branch;
      const isWalkInOrFrontDesk = (p as any).source === 'customer_service' || (p as any).source === 'walk_in';
      if (isWalkInOrFrontDesk && userBranch && pBranch && String(pBranch).toLowerCase() === String(userBranch).toLowerCase()) {
        if (p.assignedUserId && p.assignedUserId !== user.id && p.createdByUserId && p.createdByUserId !== user.id) {
          return false;
        }
        return true;
      }
      return false;
    });
  }, [existingProspectsList, user]);

  const secretaryConverted = useMemo(() => {
    return secretaryProspects.filter((p) => (p as any).converted || p.status === 'meeting_completed');
  }, [secretaryProspects]);

  const secretaryConversionRate = secretaryProspects.length > 0
    ? Math.round((secretaryConverted.length / secretaryProspects.length) * 1000) / 10
    : 0;

  const isPlanActive = (p: any): boolean => {
    if (!p) return false;
    const s = String(p.status || '').toLowerCase().trim();
    if (s === 'completed' || s === 'cancelled') return false;
    if (s === 'active') return true;
    return p.balanceMinor === undefined || p.balanceMinor > 0;
  };

  const activePaymentPlans = useMemo(() => {
    return paymentPlans.filter(isPlanActive);
  }, [paymentPlans]);

  const activePlansCount = activePaymentPlans.length;
  const calculatedMonthlyRevenue = activePaymentPlans.reduce(
    (sum: number, p: any) => sum + (p.monthlyAmountMinor || p.monthlyInstallmentMinor || Math.round((p.totalAmountMinor || 1200000) / (p.numMonths || 12))),
    0
  );

  const redCount = paymentPlans.filter((p: any) => p.progressBand === 'red' || (p.balanceMinor && p.balanceMinor > 2000000)).length;
  const yellowCount = paymentPlans.filter((p: any) => p.progressBand === 'yellow' || (p.balanceMinor && p.balanceMinor > 1000000 && p.balanceMinor <= 2000000)).length;
  const lightGreenCount = paymentPlans.filter((p: any) => p.progressBand === 'light_green' || (p.balanceMinor && p.balanceMinor > 500000 && p.balanceMinor <= 1000000)).length;
  const greenCount = paymentPlans.filter((p: any) => p.progressBand === 'green' || p.balanceMinor === 0).length;

  const dashboard = {
    totalCustomers: customers.length,
    activePlans: activePlansCount,
    totalDeeds: properties.filter((p: any) => p.deedGenerated || p.status === 'sold').length,
    monthlyRevenue: calculatedMonthlyRevenue > 0 ? calculatedMonthlyRevenue : (dashboardData?.monthlyRevenue ?? 0),
    byBand: {
      red: redCount,
      yellow: yellowCount,
      light_green: lightGreenCount,
      green: greenCount,
    },
    defaulters,
    dueSoon,
  };

  const bandConfig = [
    { band: 'red' as const, label: progressBandLabels.red, color: tokens.band.red, icon: <WarningOutlined /> },
    { band: 'yellow' as const, label: progressBandLabels.yellow, color: tokens.band.yellow, icon: <ClockCircleOutlined /> },
    { band: 'light_green' as const, label: progressBandLabels.light_green, color: tokens.band.light_green, icon: <CheckCircleOutlined /> },
    { band: 'green' as const, label: progressBandLabels.green, color: tokens.band.green, icon: <CheckCircleOutlined /> },
  ];

  const activePlansForProgress = Math.max(dashboard.activePlans, 1);

  // ── Live Chart Data Calculations ───────────────────────────────────────────
  // 1. Rolling 6-month cash flow trajectory (past 4 months, current month, next month projection)
  const cashFlowTrendData = useMemo(() => {
    const months: {
      key: string;
      label: string;
      expectedRevenue: number;
      collectedRevenue: number;
      activePlans: number;
    }[] = [];

    const now = dayjs();
    for (let i = -4; i <= 1; i++) {
      const targetMonth = now.add(i, 'month');
      const monthStart = targetMonth.startOf('month');
      const monthEnd = targetMonth.endOf('month');
      const monthKey = targetMonth.format('YYYY-MM');
      const monthLabel = targetMonth.format('MMM YYYY');

      let expectedMinor = 0;
      let collectedMinor = 0;
      let activeInMonth = 0;

      paymentPlans.forEach((plan: any) => {
        const planStart = dayjs(plan.startDate || plan.createdAt);
        const planMonths = plan.numMonths || 12;
        const planEnd = planStart.add(planMonths, 'month');
        const monthlyAmount =
          plan.monthlyAmountMinor ||
          plan.monthlyInstallmentMinor ||
          Math.round((plan.totalAmountMinor || 1200000) / planMonths);
        const downPayment = plan.downPaymentMinor || 0;

        if (monthStart.isBefore(planEnd) && monthEnd.isAfter(planStart)) {
          activeInMonth++;
          expectedMinor += monthlyAmount;

          if (planStart.isSame(targetMonth, 'month')) {
            expectedMinor += downPayment;
            collectedMinor += downPayment;
          }

          if (targetMonth.isBefore(now, 'month')) {
            const pct =
              plan.progressPercent ??
              (plan.progressBand === 'green'
                ? 100
                : plan.progressBand === 'light_green'
                ? 80
                : plan.progressBand === 'yellow'
                ? 50
                : 25);
            collectedMinor += Math.round(monthlyAmount * (pct / 100));
          } else if (targetMonth.isSame(now, 'month')) {
            const isDefaulter = defaulters.some((d: any) => d.customerId === plan.customerId);
            if (!isDefaulter) {
              collectedMinor += monthlyAmount;
            } else {
              collectedMinor += Math.round(monthlyAmount * 0.35);
            }
          } else {
            const isDefaulter = defaulters.some((d: any) => d.customerId === plan.customerId);
            if (!isDefaulter) {
              collectedMinor += Math.round(monthlyAmount * 0.9);
            } else {
              collectedMinor += Math.round(monthlyAmount * 0.4);
            }
          }
        }
      });

      if (expectedMinor === 0 && dashboard.monthlyRevenue > 0) {
        expectedMinor = dashboard.monthlyRevenue;
        collectedMinor = Math.round(dashboard.monthlyRevenue * (i <= 0 ? 0.85 : 0.9));
      }

      months.push({
        key: monthKey,
        label: monthLabel,
        expectedRevenue: Math.round(expectedMinor / 100),
        collectedRevenue: Math.round(collectedMinor / 100),
        activePlans: activeInMonth,
      });
    }

    return months;
  }, [paymentPlans, defaulters, dashboard.monthlyRevenue]);

  // 2. Payment plan health & band distribution data for donut chart
  const bandDistributionData = useMemo(() => {
    return [
      { name: progressBandLabels.green, key: 'green', value: dashboard.byBand.green, color: tokens.band.green },
      { name: progressBandLabels.light_green, key: 'light_green', value: dashboard.byBand.light_green, color: tokens.band.light_green },
      { name: progressBandLabels.yellow, key: 'yellow', value: dashboard.byBand.yellow, color: tokens.band.yellow },
      { name: progressBandLabels.red, key: 'red', value: dashboard.byBand.red, color: tokens.band.red },
    ];
  }, [dashboard.byBand]);

  const totalBandPlans = useMemo(() => {
    return bandDistributionData.reduce((sum, item) => sum + item.value, 0);
  }, [bandDistributionData]);

  const healthyPercent = useMemo(() => {
    if (totalBandPlans === 0) return 100;
    const healthy = dashboard.byBand.green + dashboard.byBand.light_green;
    return Math.round((healthy / totalBandPlans) * 100);
  }, [dashboard.byBand, totalBandPlans]);

  // 3. Collection pipeline and due aging data
  const collectionAgingData = useMemo(() => {
    let criticalOverdueCount = 0;
    let criticalOverdueMinor = 0;
    let regularOverdueCount = 0;
    let regularOverdueMinor = 0;

    defaulters.forEach((d: any) => {
      const days = d.daysOverdue ?? 0;
      const amt = d.overdueAmountMinor ?? 0;
      if (days > 14) {
        criticalOverdueCount++;
        criticalOverdueMinor += amt;
      } else {
        regularOverdueCount++;
        regularOverdueMinor += amt;
      }
    });

    let due48hCount = 0;
    let due48hMinor = 0;
    let dueWeekCount = 0;
    let dueWeekMinor = 0;

    dueSoon.forEach((d: any) => {
      const daysUntil = Math.ceil(
        (new Date(d.dueDate).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)
      );
      const amt = d.amountMinor ?? 0;
      if (daysUntil <= 2) {
        due48hCount++;
        due48hMinor += amt;
      } else {
        dueWeekCount++;
        dueWeekMinor += amt;
      }
    });

    const onTrackPlansCount = Math.max(0, paymentPlans.length - defaulters.length - dueSoon.length);
    const onTrackMinor =
      onTrackPlansCount *
      (dashboard.monthlyRevenue > 0
        ? Math.round(dashboard.monthlyRevenue / Math.max(paymentPlans.length, 1))
        : 250000);

    return [
      {
        stage: '>14d Overdue',
        count: criticalOverdueCount,
        amountGHS: Math.round(criticalOverdueMinor / 100),
        color: '#ff4d4f',
        tag: 'Critical',
      },
      {
        stage: '1-14d Overdue',
        count: regularOverdueCount,
        amountGHS: Math.round(regularOverdueMinor / 100),
        color: '#fa8c16',
        tag: 'Attention',
      },
      {
        stage: 'Due ≤ 48h',
        count: due48hCount,
        amountGHS: Math.round(due48hMinor / 100),
        color: '#faad14',
        tag: 'Urgent',
      },
      {
        stage: 'Due This Week',
        count: dueWeekCount,
        amountGHS: Math.round(dueWeekMinor / 100),
        color: '#1890ff',
        tag: 'Upcoming',
      },
      {
        stage: 'On Track',
        count: onTrackPlansCount,
        amountGHS: Math.round(onTrackMinor / 100),
        color: '#52c41a',
        tag: 'Healthy',
      },
    ];
  }, [defaulters, dueSoon, paymentPlans, dashboard.monthlyRevenue]);

  // 4. Customer & property portfolio breakdown data
  const customerPortfolioData = useMemo(() => {
    const paymentPlanCustomers = customers.filter((c: any) => c.type === 'payment_plan').length;
    const outrightCustomers = customers.filter((c: any) => c.type === 'outright').length;
    const deedsIssued = properties.filter((p: any) => p.deedGenerated).length;
    const pendingDeeds = properties.filter((p: any) => p.status === 'sold' && !p.deedGenerated).length;

    return [
      { name: 'Payment Plans', count: paymentPlanCustomers, color: '#1677ff', icon: '💳' },
      { name: 'Outright Buyers', count: outrightCustomers, color: '#52c41a', icon: '💰' },
      { name: 'Deeds Issued', count: deedsIssued, color: '#722ed1', icon: '📜' },
      { name: 'Pending Deeds', count: pendingDeeds, color: '#faad14', icon: '⏳' },
    ];
  }, [customers, properties]);

  // Active month reference for KPI badges
  const currentMonthPoint = useMemo(() => {
    const currentKey = dayjs().format('YYYY-MM');
    return cashFlowTrendData.find((p) => p.key === currentKey) || cashFlowTrendData[cashFlowTrendData.length - 1];
  }, [cashFlowTrendData]);

  // ── Table Columns ──────────────────────────────────────────────────────────
  const defaulterColumns = [
    {
      title: 'Customer Name',
      dataIndex: 'name',
      key: 'name',
      render: (name: string, record: any) => (
        <a onClick={() => navigate(`/customers/${record.customerId}`)}>
          <Space>
            <UserOutlined />
            {name}
          </Space>
        </a>
      ),
    },
    {
      title: 'Phone',
      dataIndex: 'phone',
      key: 'phone',
      render: (phone: string) =>
        phone ? (
          <a href={`tel:${phone}`}><PhoneOutlined /> {phone}</a>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: 'Overdue Amount',
      dataIndex: 'overdueAmountMinor',
      key: 'overdueAmountMinor',
      render: (value: number) => <MoneyText minor={value} />,
    },
    {
      title: 'Days Overdue',
      dataIndex: 'daysOverdue',
      key: 'daysOverdue',
      render: (days: number) => (
        <Tag color={days > 7 ? 'red' : days > 3 ? 'orange' : 'yellow'}>{days} days</Tag>
      ),
    },
    {
      title: 'Action',
      key: 'action',
      render: (_: any, record: any) => {
        const custPlan = paymentPlans.find(
          (p: any) => p.customerId === record.customerId || p.id === record.planId
        );
        return (
          <Space size={4} wrap>
            <Button 
              type="link" 
              size="small"
              onClick={() => {
                setSelectedCustomer(record);
                setAddPaymentModal(true);
              }}
            >
              Record Payment
            </Button>
            {custPlan && (
              <Button
                type="link"
                size="small"
                onClick={() => {
                  setStatementPlan(custPlan);
                  setStatementCustomerName(record.name);
                  setStatementCustomerPhone(record.phone);
                  setStatementPropertyName(
                    propertyMap[custPlan.propertyId]?.houseNumber || propertyMap[custPlan.propertyId]?.title
                  );
                  setStatementModalOpen(true);
                }}
              >
                Statement
              </Button>
            )}
            <Button
              type="link"
              size="small"
              icon={<EditOutlined />}
              onClick={() => handleOpenEditCustomerModal(record)}
            >
              Edit Profile
            </Button>
            <Button
              type="link"
              size="small"
              icon={<UploadOutlined />}
              onClick={() => handleOpenUploadDocModal(record)}
            >
              Upload Doc
            </Button>
          </Space>
        );
      },
    },
  ];

  const dueSoonColumns = [
    {
      title: 'Customer Name',
      dataIndex: 'name',
      key: 'name',
      render: (name: string, record: any) => (
        <a onClick={() => navigate(`/customers/${record.customerId}`)}>
          <Space>
            <UserOutlined />
            {name}
          </Space>
        </a>
      ),
    },
    {
      title: 'Phone',
      dataIndex: 'phone',
      key: 'phone',
      render: (phone: string) =>
        phone ? (
          <a href={`tel:${phone}`}><PhoneOutlined /> {phone}</a>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: 'Amount Due',
      dataIndex: 'amountMinor',
      key: 'amountMinor',
      render: (value: number) => <MoneyText minor={value} />,
    },
    {
      title: 'Due Date',
      dataIndex: 'dueDate',
      key: 'dueDate',
      render: (date: string) => {
        const daysUntil = Math.ceil(
          (new Date(date).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)
        );
        const formattedDate = dayjs(date).isValid() ? dayjs(date).format('D MMM YYYY') : date;
        return (
          <Space direction="vertical" size={2}>
            <Tag color={daysUntil <= 2 ? 'red' : daysUntil <= 7 ? 'orange' : 'blue'}>
              {daysUntil < 0 ? `${Math.abs(daysUntil)} days overdue` : daysUntil === 0 ? 'Due Today' : `${daysUntil} days left`}
            </Tag>
            <Text type="secondary" style={{ fontSize: 11 }}>{formattedDate}</Text>
          </Space>
        );
      },
    },
    {
      title: 'Action',
      key: 'action',
      render: (_: any, record: any) => {
        const custPlan = paymentPlans.find(
          (p: any) => p.customerId === record.customerId || p.id === record.planId
        );
        return (
          <Space size={4} wrap>
            <Button 
              type="link" 
              size="small"
              onClick={() => {
                setSelectedCustomer(record);
                setAddPaymentModal(true);
              }}
            >
              Record Payment
            </Button>
            {custPlan && (
              <Button
                type="link"
                size="small"
                onClick={() => {
                  setStatementPlan(custPlan);
                  setStatementCustomerName(record.name);
                  setStatementCustomerPhone(record.phone);
                  setStatementPropertyName(
                    propertyMap[custPlan.propertyId]?.houseNumber || propertyMap[custPlan.propertyId]?.title
                  );
                  setStatementModalOpen(true);
                }}
              >
                Statement
              </Button>
            )}
            <Button
              type="link"
              size="small"
              icon={<EditOutlined />}
              onClick={() => handleOpenEditCustomerModal(record)}
            >
              Edit Profile
            </Button>
            <Button
              type="link"
              size="small"
              icon={<UploadOutlined />}
              onClick={() => handleOpenUploadDocModal(record)}
            >
              Upload Doc
            </Button>
          </Space>
        );
      },
    },
  ];

  // ── Customer Management Table Columns & Filters (Secretary) ───────────────
  const filteredBranchCustomers = useMemo(() => {
    return customers.filter((c: any) => {
      if (customerTypeFilter !== 'all' && c.type !== customerTypeFilter) return false;
      if (customerSearchText.trim()) {
        const q = customerSearchText.trim().toLowerCase();
        const fullName = `${c.firstName || ''} ${c.lastName || ''}`.toLowerCase();
        const phone = (c.phoneNumber || '').toLowerCase();
        const address = (c.address || '').toLowerCase();
        const propTitle = (propertyMap[c.propertyId]?.houseNumber || propertyMap[c.propertyId]?.title || '').toLowerCase();
        return fullName.includes(q) || phone.includes(q) || address.includes(q) || propTitle.includes(q);
      }
      return true;
    });
  }, [customers, customerTypeFilter, customerSearchText, propertyMap]);

  const customerManagementColumns = [
    {
      title: 'Customer Name',
      key: 'name',
      render: (_: any, record: any) => {
        const fullName = `${record.firstName || ''} ${record.lastName || ''}`.trim() || 'Customer';
        const typeLabel = record.type === 'outright' ? 'Outright Buyer' : 'Payment Plan';
        const typeColor = record.type === 'outright' ? 'green' : 'blue';
        return (
          <Space>
            <UserOutlined style={{ color: tokens.primary }} />
            <div>
              <a onClick={() => navigate(`/customers/${record.id}`)} style={{ fontWeight: 600 }}>
                {fullName}
              </a>
              <div style={{ marginTop: 2 }}>
                <Tag color={typeColor} style={{ fontSize: 11, padding: '0 6px', borderRadius: 4 }}>
                  {typeLabel}
                </Tag>
              </div>
            </div>
          </Space>
        );
      },
    },
    {
      title: 'Phone Number',
      dataIndex: 'phoneNumber',
      key: 'phone',
      render: (phone: string) =>
        phone ? (
          <a href={`tel:${phone}`}><PhoneOutlined /> {phone}</a>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: 'Property',
      key: 'property',
      render: (_: any, record: any) => {
        const prop = propertyMap[record.propertyId];
        return prop ? (
          <Text strong>{prop.houseNumber || prop.title}</Text>
        ) : (
          <Text type="secondary">—</Text>
        );
      },
    },
    {
      title: 'Address',
      dataIndex: 'address',
      key: 'address',
      ellipsis: true,
      render: (addr: string) => addr || <Text type="secondary">—</Text>,
    },
    {
      title: 'Documents',
      key: 'docs',
      render: (_: any, record: any) => {
        const count = docCountsByCustomerId[record.id] || 0;
        return (
          <Button
            size="small"
            type="link"
            icon={<FileTextOutlined />}
            onClick={() => handleOpenViewDocsDrawer(record)}
            style={{ padding: 0 }}
          >
            <Tag color={count > 0 ? 'cyan' : 'default'} style={{ cursor: 'pointer' }}>
              {count} {count === 1 ? 'Doc' : 'Docs'}
            </Tag>
          </Button>
        );
      },
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_: any, record: any) => {
        const custPlan = paymentPlans.find(
          (p: any) => p.customerId === record.id || p.id === record.planId
        );
        return (
          <Space size={6} wrap>
            <Button
              size="small"
              type="primary"
              ghost
              icon={<EditOutlined />}
              onClick={() => handleOpenEditCustomerModal(record)}
            >
              Edit Profile
            </Button>
            <Button
              size="small"
              icon={<UploadOutlined />}
              onClick={() => handleOpenUploadDocModal(record)}
            >
              Upload Doc
            </Button>
            <Button
              size="small"
              icon={<FolderOpenOutlined />}
              onClick={() => handleOpenViewDocsDrawer(record)}
            >
              Docs
            </Button>
            {custPlan && (
              <>
                <Button
                  size="small"
                  onClick={() => {
                    setSelectedCustomer({ ...record, customerId: record.id, name: `${record.firstName} ${record.lastName}` });
                    setAddPaymentModal(true);
                  }}
                >
                  Payment
                </Button>
                <Button
                  size="small"
                  onClick={() => {
                    setStatementPlan(custPlan);
                    setStatementCustomerName(`${record.firstName} ${record.lastName}`);
                    setStatementCustomerPhone(record.phoneNumber);
                    setStatementPropertyName(
                      propertyMap[custPlan.propertyId]?.houseNumber || propertyMap[custPlan.propertyId]?.title
                    );
                    setStatementModalOpen(true);
                  }}
                >
                  Statement
                </Button>
              </>
            )}
          </Space>
        );
      },
    },
  ];

  // ── Secretary Prospects Tab Table & Columns ──────────────────────────────
  const filteredSecretaryProspects = useMemo(() => {
    return secretaryProspects.filter((p) => {
      const q = prospectSearchText.trim().toLowerCase();
      const matchSearch =
        !q ||
        `${p.firstName || ''} ${p.lastName || ''}`.toLowerCase().includes(q) ||
        (p.phoneNumber && p.phoneNumber.toLowerCase().includes(q)) ||
        (p.address && p.address.toLowerCase().includes(q)) ||
        (p.reasonForContact && p.reasonForContact.toLowerCase().includes(q));

      const matchStatus =
        prospectStatusFilter === 'all' ||
        p.status === prospectStatusFilter ||
        (prospectStatusFilter === 'converted' && (p as any).converted);

      return matchSearch && matchStatus;
    });
  }, [secretaryProspects, prospectSearchText, prospectStatusFilter]);

  const secretaryProspectColumns = [
    {
      title: 'Prospect Name',
      key: 'name',
      render: (_: any, record: any) => (
        <Space direction="vertical" size={0}>
          <Text strong style={{ fontSize: 13 }}>
            {record.firstName} {record.lastName}
          </Text>
          <Text type="secondary" style={{ fontSize: 12 }}>
            <PhoneOutlined style={{ marginRight: 4 }} />
            {record.phoneNumber || 'No phone'}
          </Text>
        </Space>
      ),
    },
    {
      title: 'Address / Location',
      dataIndex: 'address',
      key: 'address',
      render: (addr: string) => addr || '—',
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (status: string) => <StatusTag status={status} type="prospect" />,
    },
    {
      title: 'Reason / Interest',
      dataIndex: 'reasonForContact',
      key: 'reasonForContact',
      ellipsis: true,
      render: (text: string) => text || '—',
    },
    {
      title: 'Source',
      dataIndex: 'source',
      key: 'source',
      render: (source: string) => (
        <Tag color="cyan" style={{ textTransform: 'capitalize' }}>
          {source ? source.replace(/_/g, ' ') : 'Desk Inquiry'}
        </Tag>
      ),
    },
    {
      title: 'Date Logged',
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (d: string) => (d ? dayjs(d).format('DD MMM YYYY') : '—'),
    },
    {
      title: 'Action',
      key: 'action',
      render: (_: any, record: any) => (
        <Space size={4}>
          <Button
            type="primary"
            size="small"
            style={{ background: '#52c41a', borderColor: '#52c41a' }}
            onClick={() => {
              setSelectedProspectForConversion(record);
              setAddCustomerModal(true);
            }}
          >
            Convert to Customer
          </Button>
          <Button
            size="small"
            onClick={() =>
              navigate(`/marketing/prospects?search=${encodeURIComponent(record.phoneNumber || record.lastName || '')}&scope=personal&source=all`)
            }
          >
            View
          </Button>
        </Space>
      ),
    },
  ];

  // ── Handlers ──────────────────────────────────────────────────────────────



  const handleInitiateExpense = async (values: any) => {
    try {
      setExpenseLoading(true);
      const amountMinor = Math.round(values.amountGHS * 100);
      await createExpenseMutation.mutateAsync({
        category: values.category,
        type: values.type || 'internal',
        amountMinor,
        incurredOn: values.incurredOn.format('YYYY-MM-DD'),
        description: values.description,
        branchId: expenseRecorderDefaults.branchId,
        branchName: expenseRecorderDefaults.branchName,
        department: expenseRecorderDefaults.department,
        recordedByUserId: expenseRecorderDefaults.userId,
        recordedByUserName: expenseRecorderDefaults.userName,
        recordedByUserRole: expenseRecorderDefaults.role,
        status: 'pending',
      });
      message.success('Expense submitted successfully for Admin & Accounts approval!');
      setAddExpenseModal(false);
      expenseForm.resetFields();
    } catch (err: any) {
      message.error(err?.message || 'Failed to initiate expense');
    } finally {
      setExpenseLoading(false);
    }
  };

  const handleRefresh = () => {
    refetchDashboard();
    refetchCustomers();
    refetchPaymentPlans();
    refetchAllProspects();
    refetchMktProspects();
    refetchCsProspects();
    refetchUserProspects();
    message.success('Dashboard refreshed!');
  };

  // ── Loading State ──────────────────────────────────────────────────────────
  if (dashboardLoading || customersLoading || paymentPlansLoading || propertiesLoading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: '80px 0' }}>
        <Spin size="large" tip="Loading dashboard..." />
      </div>
    );
  }

  // ── Error State ────────────────────────────────────────────────────────────
  if (dashboardError) {
    return (
      <Alert
        type="error"
        showIcon
        message="Failed to load dashboard"
        description={(dashboardErrorDetails as any)?.message || 'Please try again later.'}
        style={{ margin: 24 }}
        action={
          <Button size="small" type="primary" onClick={handleRefresh}>
            Retry
          </Button>
        }
      />
    );
  }

  // ──────────────────────────────────────────────────────────────────────────
  return (
    <div>
      <div style={{ marginBottom: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <Title level={2}>Secretary Dashboard</Title>
          <Text type="secondary">Welcome back, {user?.firstName}! Here's your overview</Text>
        </div>
        <Space wrap>
          <Button 
            icon={<UserAddOutlined />} 
            onClick={() => setAddProspectModal(true)}
          >
            Add Prospect
          </Button>
          <Button 
            icon={<PlusOutlined />} 
            type="primary"
            onClick={() => {
              setSelectedProspectForConversion(null);
              setAddCustomerModal(true);
            }}
            style={{ background: '#52c41a', borderColor: '#52c41a' }}
          >
            Add Customer
          </Button>
          <Button
            icon={<DollarOutlined />}
            onClick={() => setAddExpenseModal(true)}
          >
            Record Expense
          </Button>
          <Button 
            icon={<IdcardOutlined />} 
            onClick={() => setActiveTab('checkins')}
          >
            Front-Desk Check-Ins
            {activeVisitorsCount > 0 && (
              <Badge count={activeVisitorsCount} size="small" style={{ backgroundColor: '#52c41a', marginLeft: 6 }} />
            )}
          </Button>
          <Button 
            icon={<ReloadOutlined />} 
            onClick={handleRefresh}
          >
            Refresh
          </Button>
        </Space>
      </div>

      {/* ── Stats Cards: 6 Key Metrics (including Secretary Prospect Portfolio & Conversion) ── */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} sm={12} lg={4}>
          <Card
            style={{
              borderRadius: 12,
              boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
              border: '1px solid #f0f0f0',
              borderTop: `3px solid ${tokens.primary}`,
            }}
          >
            <Statistic
              title={<span style={{ fontWeight: 500, color: '#595959' }}>Total Customers</span>}
              value={dashboard.totalCustomers}
              prefix={<TeamOutlined style={{ color: tokens.primary, marginRight: 6 }} />}
              valueStyle={{ color: tokens.primary, fontWeight: 700 }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={4}>
          <Card
            style={{
              borderRadius: 12,
              boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
              border: '1px solid #f0f0f0',
              borderTop: '3px solid #52c41a',
            }}
          >
            <Statistic
              title={<span style={{ fontWeight: 500, color: '#595959' }}>Active Payment Plans</span>}
              value={dashboard.activePlans}
              prefix={<DollarOutlined style={{ color: '#52c41a', marginRight: 6 }} />}
              valueStyle={{ color: '#52c41a', fontWeight: 700 }}
              suffix={
                paymentPlans.length > dashboard.activePlans ? (
                  <span style={{ fontSize: 13, color: '#8c8c8c', fontWeight: 400 }}>
                    / {paymentPlans.length}
                  </span>
                ) : undefined
              }
            />
            {paymentPlans.length > dashboard.activePlans ? (
              <div style={{ fontSize: 11, color: '#8c8c8c', marginTop: 4 }}>
                {paymentPlans.length - dashboard.activePlans} completed / inactive
              </div>
            ) : (
              <div style={{ fontSize: 11, color: '#8c8c8c', marginTop: 4 }}>
                Active installment contracts
              </div>
            )}
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={4}>
          <Card
            style={{
              borderRadius: 12,
              boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
              border: '1px solid #f0f0f0',
              borderTop: '3px solid #1890ff',
            }}
          >
            <Statistic
              title={<span style={{ fontWeight: 500, color: '#595959' }}>Total Deeds</span>}
              value={dashboard.totalDeeds}
              prefix={<FileTextOutlined style={{ color: '#1890ff', marginRight: 6 }} />}
              valueStyle={{ color: '#1890ff', fontWeight: 700 }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={4}>
          <Card
            style={{
              borderRadius: 12,
              boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
              border: '1px solid #f0f0f0',
              borderTop: '3px solid #722ed1',
            }}
          >
            <Statistic
              title={<span style={{ fontWeight: 500, color: '#595959' }}>Monthly Revenue</span>}
              value={dashboard.monthlyRevenue / 100}
              prefix="GHS"
              precision={2}
              valueStyle={{ color: '#722ed1', fontWeight: 700 }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={4}>
          <Card
            style={{
              borderRadius: 12,
              boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
              border: '1px solid #f0f0f0',
              borderTop: '3px solid #13c2c2',
              cursor: 'pointer',
            }}
            onClick={() => setActiveTab('prospects')}
          >
            <Statistic
              title={<span style={{ fontWeight: 500, color: '#595959' }}>My Logged Prospects</span>}
              value={secretaryProspects.length}
              prefix={<UserAddOutlined style={{ color: '#13c2c2', marginRight: 6 }} />}
              valueStyle={{ color: '#13c2c2', fontWeight: 700 }}
            />
            <Text type="secondary" style={{ fontSize: 11 }}>
              {secretaryConverted.length} converted to customers &rarr;
            </Text>
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={4}>
          <Card
            style={{
              borderRadius: 12,
              boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
              border: '1px solid #f0f0f0',
              borderTop: '3px solid #fa8c16',
            }}
          >
            <Statistic
              title={<span style={{ fontWeight: 500, color: '#595959' }}>Front-Desk Conversion</span>}
              value={secretaryConversionRate}
              suffix="%"
              prefix={<RiseOutlined style={{ color: '#fa8c16', marginRight: 6 }} />}
              valueStyle={{ color: '#fa8c16', fontWeight: 700 }}
            />
            <Text type="secondary" style={{ fontSize: 11 }}>
              {secretaryProspects.length} total desk inquiries
            </Text>
          </Card>
        </Col>
      </Row>

      {/* ── Dashboard Navigation Tabs ────────────────────────────────────────── */}
      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        style={{ marginBottom: 24 }}
        items={[
          {
            key: 'overview',
            label: (
              <span>
                <DashboardOutlined /> Overview & Analytics
              </span>
            ),
            children: (
              <>
                {/* ── Financial & Operational Live Analytics Charts ──────────────────── */}
                <div style={{ marginBottom: 24 }}>
        <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <Title level={4} style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <RiseOutlined style={{ color: tokens.primary }} /> Live Performance & Collections Analytics
            </Title>
            <Text type="secondary" style={{ fontSize: 13 }}>
              Real-time cash flow trajectory, portfolio health distribution, and collection aging pipeline
            </Text>
          </div>
          <Space>
            <Tag color="blue" icon={<ClockCircleOutlined />} style={{ padding: '3px 10px', borderRadius: 12, fontSize: 12 }}>
              Live Data
            </Tag>
            {currentMonthPoint && (
              <Tag color="green" style={{ padding: '3px 10px', borderRadius: 12, fontSize: 12 }}>
                Current Month: GHS {currentMonthPoint.collectedRevenue.toLocaleString()} Inflow
              </Tag>
            )}
          </Space>
        </div>

        {/* Row 1: Cash Flow Trajectory & Plan Health Donut */}
        <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
          <Col xs={24} lg={15}>
            <Card
              title={
                <Space>
                  <RiseOutlined style={{ color: tokens.primary }} />
                  <span>Monthly Inflow & Cash Flow Trajectory</span>
                </Space>
              }
              extra={
                <Space size={8} wrap>
                  <Badge color="#1677ff" text={<span style={{ fontSize: 12, color: '#595959' }}>Expected</span>} />
                  <Badge color="#52c41a" text={<span style={{ fontSize: 12, color: '#595959' }}>Collected / Projected</span>} />
                </Space>
              }
              style={{
                borderRadius: 12,
                boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
                border: '1px solid #f0f0f0',
              }}
            >
              <div style={{ width: '100%', height: 280 }}>
                <ResponsiveContainer width="100%" height={280}>
                  <AreaChart data={cashFlowTrendData} margin={{ top: 10, right: 20, left: 10, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorExpected" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#1677ff" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#1677ff" stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="colorCollected" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#52c41a" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#52c41a" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
                    <XAxis dataKey="label" stroke="#8c8c8c" fontSize={12} tickLine={false} />
                    <YAxis
                      stroke="#8c8c8c"
                      fontSize={12}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v) => `GHS ${(v / 1000).toFixed(0)}k`}
                    />
                    <RechartsTooltip content={<CustomChartTooltip />} />
                    <Area
                      type="monotone"
                      name="Expected Inflow"
                      dataKey="expectedRevenue"
                      stroke="#1677ff"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#colorExpected)"
                    />
                    <Area
                      type="monotone"
                      name="Collected / Projected"
                      dataKey="collectedRevenue"
                      stroke="#52c41a"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#colorCollected)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </Col>

          <Col xs={24} lg={9}>
            <Card
              title={
                <Space>
                  <PieChartOutlined style={{ color: '#722ed1' }} />
                  <span>Portfolio Health & Risk Bands</span>
                </Space>
              }
              extra={
                <Tag color={healthyPercent >= 75 ? 'green' : healthyPercent >= 50 ? 'orange' : 'red'}>
                  {healthyPercent}% Healthy
                </Tag>
              }
              style={{
                borderRadius: 12,
                boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
                border: '1px solid #f0f0f0',
              }}
            >
              <div style={{ position: 'relative', width: '100%', height: 210 }}>
                <ResponsiveContainer width="100%" height={210}>
                  <PieChart>
                    <Pie
                      data={bandDistributionData}
                      cx="50%"
                      cy="50%"
                      innerRadius={65}
                      outerRadius={88}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {bandDistributionData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <RechartsTooltip content={<CustomChartTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <div
                  style={{
                    position: 'absolute',
                    top: '50%',
                    left: '50%',
                    transform: 'translate(-50%, -50%)',
                    textAlign: 'center',
                    pointerEvents: 'none',
                  }}
                >
                  <div style={{ fontSize: 24, fontWeight: 700, color: '#1f1f1f', lineHeight: 1.1 }}>
                    {healthyPercent}%
                  </div>
                  <div style={{ fontSize: 11, color: '#8c8c8c', fontWeight: 600, textTransform: 'uppercase' }}>
                    On Track
                  </div>
                </div>
              </div>

              {/* Interactive Band Badges */}
              <Row gutter={[8, 8]} style={{ marginTop: 8 }}>
                {bandDistributionData.map((band) => (
                  <Col span={12} key={band.key}>
                    <div
                      onClick={() => navigate(`/payment-plans?band=${band.key}`)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '6px 10px',
                        borderRadius: 8,
                        background: '#fafafa',
                        cursor: 'pointer',
                        border: '1px solid #f0f0f0',
                        transition: 'all 0.2s',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.borderColor = band.color;
                        e.currentTarget.style.background = '#f9f9f9';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.borderColor = '#f0f0f0';
                        e.currentTarget.style.background = '#fafafa';
                      }}
                    >
                      <Space size={6}>
                        <span
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            background: band.color,
                            display: 'inline-block',
                          }}
                        />
                        <Text style={{ fontSize: 12 }}>{band.name}</Text>
                      </Space>
                      <span style={{ fontWeight: 700, fontSize: 12, color: band.color }}>
                        {band.value}
                      </span>
                    </div>
                  </Col>
                ))}
              </Row>
            </Card>
          </Col>
        </Row>

        {/* Row 2: Collection Pipeline Aging & Customer Distribution */}
        <Row gutter={[16, 16]}>
          <Col xs={24} lg={13}>
            <Card
              title={
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    width: '100%',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  <Space>
                    <ClockCircleOutlined style={{ color: '#fa8c16' }} />
                    <span>Collection Pipeline & Due Aging</span>
                  </Space>
                  <Segmented
                    size="small"
                    options={[
                      { label: 'Amount (GHS)', value: 'amount' },
                      { label: 'Client Count', value: 'count' },
                    ]}
                    value={pipelineMetric}
                    onChange={(val) => setPipelineMetric(val as any)}
                  />
                </div>
              }
              style={{
                borderRadius: 12,
                boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
                border: '1px solid #f0f0f0',
              }}
            >
              <div style={{ width: '100%', height: 260 }}>
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={collectionAgingData} margin={{ top: 15, right: 15, left: 5, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
                    <XAxis dataKey="stage" stroke="#8c8c8c" fontSize={11} tickLine={false} />
                    <YAxis
                      stroke="#8c8c8c"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v) => (pipelineMetric === 'amount' ? `GHS ${(v / 1000).toFixed(0)}k` : `${v}`)}
                    />
                    <RechartsTooltip content={<CustomChartTooltip />} />
                    <Bar
                      name={pipelineMetric === 'amount' ? 'Total Amount (GHS)' : 'Clients'}
                      dataKey={pipelineMetric === 'amount' ? 'amountGHS' : 'count'}
                      radius={[6, 6, 0, 0]}
                    >
                      {collectionAgingData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Summary Stage Chips */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  marginTop: 10,
                  padding: '4px 6px',
                  background: '#fafafa',
                  borderRadius: 8,
                  flexWrap: 'wrap',
                  gap: 6,
                }}
              >
                {collectionAgingData.map((stage) => (
                  <div key={stage.stage} style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 11, color: '#8c8c8c' }}>{stage.stage}</div>
                    <div style={{ fontWeight: 700, fontSize: 12, color: stage.color }}>
                      {pipelineMetric === 'amount'
                        ? `GHS ${(stage.amountGHS / 1000).toFixed(1)}k`
                        : `${stage.count} clients`}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </Col>

          <Col xs={24} lg={11}>
            <Card
              title={
                <Space>
                  <TeamOutlined style={{ color: tokens.primary }} />
                  <span>Customer & Contract Portfolio Breakdown</span>
                </Space>
              }
              extra={<Tag color="purple">{customers.length} Total Customers</Tag>}
              style={{
                borderRadius: 12,
                boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
                border: '1px solid #f0f0f0',
              }}
            >
              <div style={{ width: '100%', height: 140, marginBottom: 12 }}>
                <ResponsiveContainer width="100%" height={140}>
                  <BarChart
                    data={customerPortfolioData}
                    layout="vertical"
                    margin={{ top: 5, right: 25, left: 10, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" horizontal={false} />
                    <XAxis type="number" stroke="#8c8c8c" fontSize={11} tickLine={false} />
                    <YAxis
                      dataKey="name"
                      type="category"
                      stroke="#595959"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      width={100}
                    />
                    <RechartsTooltip content={<CustomChartTooltip />} />
                    <Bar dataKey="count" name="Count" radius={[0, 6, 6, 0]}>
                      {customerPortfolioData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Portfolio Breakdown 2x2 Metric Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {customerPortfolioData.map((item) => (
                  <div
                    key={item.name}
                    style={{
                      background: '#fafafa',
                      padding: '10px 12px',
                      borderRadius: 8,
                      border: '1px solid #f0f0f0',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                      <Text type="secondary" style={{ fontSize: 12 }}>{item.name}</Text>
                      <span style={{ fontSize: 14 }}>{item.icon}</span>
                    </div>
                    <div style={{ fontSize: 20, fontWeight: 700, color: item.color }}>
                      {item.count}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </Col>
        </Row>

        {/* Row 3: Marketing vs CS Prospects Distribution */}
        <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
          <Col xs={24}>
            <ProspectsSourcePieChart prospects={existingProspectsList} />
          </Col>
        </Row>

        {/* Row 4: Staff Prospect Interactions Timeline */}
        <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
          <Col xs={24}>
            <ProspectInteractionsTimeline />
          </Col>
        </Row>
      </div>

      {/* ── Progress Band Summary ──────────────────────────────────────────── */}
      <Title level={4} style={{ marginBottom: 16 }}>
        Payment Plan Progress
      </Title>
      <Row gutter={16} style={{ marginBottom: 24 }}>
        {bandConfig.map(band => (
          <Col xs={24} sm={12} lg={6} key={band.band}>
            <Card
              style={{
                borderTop: `4px solid ${band.color}`,
                cursor: 'pointer',
              }}
              onClick={() => navigate(`/payment-plans?band=${band.band}`)}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {band.icon}
                <Text type="secondary">{band.label}</Text>
              </div>
              <div style={{ fontSize: 32, fontWeight: 'bold', marginTop: 8, color: band.color }}>
                {dashboard.byBand[band.band]}
              </div>
              <Progress
                percent={Math.round((dashboard.byBand[band.band] / activePlansForProgress) * 100)}
                strokeColor={band.color}
                size="small"
              />
            </Card>
          </Col>
        ))}
      </Row>
              </>
            ),
          },
          {
            key: 'prospects',
            label: (
              <span>
                <UserAddOutlined /> My Logged Prospects ({secretaryProspects.length})
              </span>
            ),
            children: (
              <Card
                style={{
                  borderRadius: 12,
                  boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
                  border: '1px solid #f0f0f0',
                  marginBottom: 24,
                }}
                title={
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                    <div>
                      <Space>
                        <UserAddOutlined style={{ color: tokens.primary }} />
                        <span>Front-Desk Prospects & Inquiries</span>
                      </Space>
                      <div style={{ fontSize: 12, color: '#8c8c8c', fontWeight: 'normal', marginTop: 2 }}>
                        Prospects registered at branch front-desk by {user?.firstName} &bull; {secretaryConverted.length} converted ({secretaryConversionRate}% conversion rate)
                      </div>
                    </div>
                    <Space wrap>
                      <Input
                        placeholder="Search prospects..."
                        prefix={<SearchOutlined />}
                        allowClear
                        value={prospectSearchText}
                        onChange={(e) => setProspectSearchText(e.target.value)}
                        style={{ width: 220 }}
                      />
                      <Select
                        value={prospectStatusFilter}
                        onChange={setProspectStatusFilter}
                        style={{ width: 170 }}
                      >
                        <Option value="all">All Statuses</Option>
                        <Option value="new">New</Option>
                        <Option value="meeting_scheduled">Meeting Scheduled</Option>
                        <Option value="meeting_completed">Meeting Completed</Option>
                        <Option value="converted">Converted</Option>
                      </Select>
                      <Button
                        type="primary"
                        icon={<UserAddOutlined />}
                        onClick={() => setAddProspectModal(true)}
                      >
                        Add Prospect
                      </Button>
                    </Space>
                  </div>
                }
              >
                <Table
                  columns={secretaryProspectColumns}
                  dataSource={filteredSecretaryProspects}
                  rowKey="id"
                  pagination={{ pageSize: 8 }}
                  size="small"
                />
              </Card>
            ),
          },
          {
            key: 'collections',
            label: (
              <span>
                <DollarOutlined /> Collections & Defaulters ({dashboard.defaulters.length + dashboard.dueSoon.length})
              </span>
            ),
            children: (
              <div style={{ marginBottom: 24 }}>
                <Card
                  style={{
                    marginBottom: 24,
                    borderRadius: 12,
                    boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
                    border: '1px solid #f0f0f0',
                  }}
                  title={
                    <span>
                      <WarningOutlined style={{ color: '#ff4d4f', marginRight: 8 }} />
                      Defaulters
                      <Badge count={dashboard.defaulters.length} style={{ marginLeft: 8 }} />
                    </span>
                  }
                  extra={
                    dashboard.defaulters.length > 0 && (
                      <Button 
                        size="small" 
                        onClick={() => navigate('/customers?status=defaulted')}
                      >
                        View All
                      </Button>
                    )
                  }
                >
                  {dashboard.defaulters.length > 0 ? (
                    <Table
                      columns={defaulterColumns}
                      dataSource={dashboard.defaulters}
                      rowKey="customerId"
                      pagination={{ pageSize: 5 }}
                      size="small"
                      scroll={{ x: 700 }}
                    />
                  ) : (
                    <Empty
                      description={
                        <span style={{ color: '#52c41a' }}>
                          <CheckCircleOutlined /> No defaulters — all payments on track
                        </span>
                      }
                    />
                  )}
                </Card>

                <Card
                  style={{
                    borderRadius: 12,
                    boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
                    border: '1px solid #f0f0f0',
                  }}
                  title={
                    <span>
                      <ClockCircleOutlined style={{ color: '#faad14', marginRight: 8 }} />
                      Due Soon
                      <Badge count={dashboard.dueSoon.length} style={{ marginLeft: 8 }} />
                    </span>
                  }
                  extra={
                    dashboard.dueSoon.length > 0 && (
                      <Button 
                        size="small" 
                        onClick={() => navigate('/payment-plans?status=active')}
                      >
                        View All
                      </Button>
                    )
                  }
                >
                  {dashboard.dueSoon.length > 0 ? (
                    <Table
                      columns={dueSoonColumns}
                      dataSource={dashboard.dueSoon}
                      rowKey="customerId"
                      pagination={{ pageSize: 5 }}
                      size="small"
                      scroll={{ x: 700 }}
                    />
                  ) : (
                    <Empty description="No payments due soon" />
                  )}
                </Card>
              </div>
            ),
          },
          {
            key: 'expenses',
            label: (
              <span>
                <DollarOutlined /> Operational Expenses (Secretary)
              </span>
            ),
            children: (
              <div style={{ marginTop: 8 }}>
                <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <Title level={4} style={{ margin: 0 }}>
                      Secretary Petty Cash & Operational Expenses
                    </Title>
                    <Text type="secondary" style={{ fontSize: 13 }}>
                      Daily tracking, automated 24-hour cycle resetting, and multi-tier approval workflow
                    </Text>
                  </div>
                  <Button
                    type="primary"
                    icon={<DollarOutlined />}
                    onClick={() => setAddExpenseModal(true)}
                    style={{ background: tokens.primary }}
                  >
                    Initiate Operational Expense
                  </Button>
                </div>
                <RoleExpenseDashboard fixedRole="secretary" compact />
              </div>
            ),
          },
          {
            key: 'checkins',
            label: (
              <span>
                <IdcardOutlined /> Front-Desk Check-Ins {activeVisitorsCount > 0 && `(${activeVisitorsCount})`}
              </span>
            ),
            children: (
              <div style={{ marginTop: 8 }}>
                <ClientCheckInsTable
                  title="Branch Front-Desk Client & Visitor Check-Ins"
                  branchId={userBranchId}
                />
              </div>
            ),
          },
          {
            key: 'customers',
            label: (
              <span>
                <TeamOutlined /> Customers & Documents ({customers.length})
              </span>
            ),
            children: (
              <div style={{ marginTop: 8 }}>
                <Card
                  title={
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                      <div>
                        <Space>
                          <TeamOutlined style={{ color: tokens.primary }} />
                          <span style={{ fontWeight: 600 }}>Branch Customer Portfolio & Document Records</span>
                        </Space>
                        <div style={{ fontSize: 12, color: '#8c8c8c', fontWeight: 'normal', marginTop: 2 }}>
                          Manage customer profiles, update contact records, and upload / deliver client documents
                        </div>
                      </div>
                      <Space wrap>
                        <Input
                          placeholder="Search customer by name, phone, or address..."
                          prefix={<SearchOutlined />}
                          allowClear
                          value={customerSearchText}
                          onChange={(e) => setCustomerSearchText(e.target.value)}
                          style={{ width: 280 }}
                        />
                        <Select
                          value={customerTypeFilter}
                          onChange={setCustomerTypeFilter}
                          style={{ width: 170 }}
                        >
                          <Option value="all">All Buyer Types</Option>
                          <Option value="payment_plan">Payment Plan</Option>
                          <Option value="outright">Outright Buyer</Option>
                        </Select>
                        <Button
                          type="primary"
                          icon={<PlusOutlined />}
                          onClick={() => {
                            setSelectedProspectForConversion(null);
                            setAddCustomerModal(true);
                          }}
                          style={{ background: tokens.primary }}
                        >
                          Add Customer
                        </Button>
                      </Space>
                    </div>
                  }
                  style={{
                    borderRadius: 12,
                    boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
                    border: '1px solid #f0f0f0',
                    marginBottom: 24,
                  }}
                >
                  <Table
                    columns={customerManagementColumns}
                    dataSource={filteredBranchCustomers}
                    rowKey="id"
                    pagination={{ pageSize: 10, showSizeChanger: true }}
                    size="middle"
                    scroll={{ x: 1000 }}
                  />
                </Card>
              </div>
            ),
          },
        ]}
      />

      {/* ── Edit Customer Profile Modal (Secretary) ────────────────────────── */}
      <Modal
        title={
          <Space>
            <EditOutlined style={{ color: tokens.primary }} />
            <span>
              Edit Customer Profile: {selectedCustomerForEdit?.firstName} {selectedCustomerForEdit?.lastName}
            </span>
          </Space>
        }
        open={editCustomerModalOpen}
        onCancel={() => {
          setEditCustomerModalOpen(false);
          setSelectedCustomerForEdit(null);
          editCustomerForm.resetFields();
        }}
        footer={null}
        destroyOnClose
        width={580}
      >
        <Form
          form={editCustomerForm}
          layout="vertical"
          onFinish={handleUpdateCustomerSubmit}
          style={{ marginTop: 16 }}
        >
          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Form.Item
                name="firstName"
                label="First Name"
                rules={[{ required: true, message: 'Please enter customer first name' }]}
              >
                <Input placeholder="e.g. John" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item
                name="lastName"
                label="Last Name"
                rules={[{ required: true, message: 'Please enter customer last name' }]}
              >
                <Input placeholder="e.g. Mensah" />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Form.Item
                name="phoneNumber"
                label="Phone Number"
                rules={[
                  { required: true, message: 'Please enter contact phone number' },
                  { pattern: /^[+]?[0-9\s-]{9,15}$/, message: 'Please enter a valid phone number' },
                ]}
              >
                <Input prefix={<PhoneOutlined />} placeholder="e.g. +233 54 123 4567" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item
                name="type"
                label="Customer Category"
                rules={[{ required: true, message: 'Please select customer type' }]}
              >
                <Select>
                  <Option value="payment_plan">Payment Plan Buyer</Option>
                  <Option value="outright">Outright Buyer</Option>
                </Select>
              </Form.Item>
            </Col>
          </Row>

          <Form.Item name="address" label="Residential / Postal Address">
            <Input placeholder="e.g. Plot 42, Ahodwo Residential Area, Kumasi" />
          </Form.Item>

          <Form.Item name="propertyId" label="Allocated Property / Unit">
            <Select placeholder="Select allocated property" allowClear showSearch optionFilterProp="children">
              {properties.map((p: any) => (
                <Option key={p.id} value={p.id}>
                  {p.houseNumber ? `${p.houseNumber} - ` : ''}{p.title} ({p.location || 'Branch Area'})
                </Option>
              ))}
            </Select>
          </Form.Item>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 24 }}>
            <Button
              onClick={() => {
                setEditCustomerModalOpen(false);
                setSelectedCustomerForEdit(null);
                editCustomerForm.resetFields();
              }}
            >
              Cancel
            </Button>
            <Button
              type="primary"
              htmlType="submit"
              loading={editCustomerSubmitting}
              style={{ background: tokens.primary }}
            >
              Save Profile Changes
            </Button>
          </div>
        </Form>
      </Modal>

      {/* ── Upload Customer Document Modal (Secretary) ─────────────────────── */}
      <Modal
        title={
          <Space>
            <UploadOutlined style={{ color: tokens.primary }} />
            <span>Upload Customer Document</span>
          </Space>
        }
        open={uploadDocModalOpen}
        onCancel={() => {
          setUploadDocModalOpen(false);
          setSelectedCustomerForDocUpload(null);
          setUploadDocFileList([]);
          uploadDocForm.resetFields();
        }}
        footer={null}
        destroyOnClose
        width={620}
      >
        <Alert
          message={
            <span>
              Uploading document for{' '}
              <strong>
                {selectedCustomerForDocUpload?.name ||
                  `${selectedCustomerForDocUpload?.firstName || ''} ${selectedCustomerForDocUpload?.lastName || ''}`.trim() ||
                  'Customer'}
              </strong>
              {selectedCustomerForDocUpload?.phoneNumber || selectedCustomerForDocUpload?.phone
                ? ` (${selectedCustomerForDocUpload.phoneNumber || selectedCustomerForDocUpload.phone})`
                : ''}
            </span>
          }
          type="info"
          showIcon
          style={{ marginBottom: 16, marginTop: 8 }}
        />

        <Form
          form={uploadDocForm}
          layout="vertical"
          onFinish={handleUploadDocSubmit}
        >
          <Form.Item
            name="title"
            label="Document Title"
            rules={[{ required: true, message: 'Please enter a clear document title' }]}
          >
            <Input placeholder="e.g. Signed Sales Agreement, Title Deed, Site Plan" />
          </Form.Item>

          <Form.Item
            name="category"
            label="Document Category"
            rules={[{ required: true, message: 'Please select document category' }]}
          >
            <Select placeholder="Select document classification">
              {Object.entries(documentCategoryMeta).map(([catKey, meta]) => (
                <Option key={catKey} value={catKey}>
                  <Space>
                    <span>{meta.iconEmoji}</span>
                    <span>{meta.label}</span>
                  </Space>
                </Option>
              ))}
            </Select>
          </Form.Item>

          <Form.Item label="Document File" required>
            <Upload.Dragger
              maxCount={1}
              fileList={uploadDocFileList}
              beforeUpload={(file) => {
                setUploadDocFileList([file]);
                const curTitle = uploadDocForm.getFieldValue('title');
                if (!curTitle || curTitle.trim() === '') {
                  const nameWithoutExt = file.name.replace(/\.[^/.]+$/, '');
                  uploadDocForm.setFieldsValue({ title: nameWithoutExt });
                }
                return false;
              }}
              onRemove={() => setUploadDocFileList([])}
              accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
            >
              <p className="ant-upload-drag-icon">
                <InboxOutlined style={{ color: tokens.primary, fontSize: 36 }} />
              </p>
              <p className="ant-upload-text" style={{ fontSize: 14 }}>
                Click or drag document file to this area to attach
              </p>
              <p className="ant-upload-hint" style={{ fontSize: 12, color: '#8c8c8c' }}>
                Supports PDF, scanned images (PNG, JPG), or Word documents (up to 15MB)
              </p>
            </Upload.Dragger>
          </Form.Item>

          <Form.Item
            name="visibleToCustomer"
            valuePropName="checked"
            label="Customer Portal Delivery"
          >
            <Space align="center">
              <Switch defaultChecked />
              <Text style={{ fontSize: 13 }}>
                Make this document immediately downloadable by the customer in their portal
              </Text>
            </Space>
          </Form.Item>

          <Form.Item name="description" label="Notes / Official Remarks (Optional)">
            <Input.TextArea rows={2} placeholder="Optional verification notes, stamped seal details, or reference numbers..." />
          </Form.Item>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, marginTop: 24 }}>
            <Button
              onClick={() => {
                setUploadDocModalOpen(false);
                setSelectedCustomerForDocUpload(null);
                setUploadDocFileList([]);
                uploadDocForm.resetFields();
              }}
            >
              Cancel
            </Button>
            <Button
              type="primary"
              htmlType="submit"
              loading={uploadDocMutation.isPending}
              style={{ background: tokens.primary }}
            >
              Upload Document
            </Button>
          </div>
        </Form>
      </Modal>

      {/* ── View Customer Documents Drawer (Secretary) ────────────────────── */}
      <Drawer
        title={
          <Space>
            <FolderOpenOutlined style={{ color: tokens.primary }} />
            <span>
              Customer Documents:{' '}
              {selectedCustomerForDocsView?.name ||
                `${selectedCustomerForDocsView?.firstName || ''} ${selectedCustomerForDocsView?.lastName || ''}`.trim() ||
                'Customer'}
            </span>
          </Space>
        }
        open={viewDocsDrawerOpen}
        onClose={() => {
          setViewDocsDrawerOpen(false);
          setSelectedCustomerForDocsView(null);
        }}
        width={560}
        extra={
          <Button
            type="primary"
            size="small"
            icon={<UploadOutlined />}
            onClick={() => {
              handleOpenUploadDocModal(selectedCustomerForDocsView);
            }}
            style={{ background: tokens.primary }}
          >
            Upload New Document
          </Button>
        }
      >
        {selectedCustomerForDocsView && (
          <div>
            <div style={{ marginBottom: 16 }}>
              <Descriptions size="small" column={1} bordered>
                <Descriptions.Item label="Customer Phone">
                  {selectedCustomerForDocsView.phoneNumber || selectedCustomerForDocsView.phone || '—'}
                </Descriptions.Item>
                <Descriptions.Item label="Property / Allocation">
                  {propertyMap[selectedCustomerForDocsView.propertyId]?.houseNumber ||
                    propertyMap[selectedCustomerForDocsView.propertyId]?.title ||
                    '—'}
                </Descriptions.Item>
              </Descriptions>
            </div>

            <Divider style={{ margin: '12px 0' }} />

            {(() => {
              const custId = selectedCustomerForDocsView.id || selectedCustomerForDocsView.customerId;
              const custDocs = allCustomerDocs.filter((d) => d.customerId === custId);

              if (custDocs.length === 0) {
                return (
                  <Empty
                    description="No documents uploaded for this customer yet"
                    style={{ margin: '40px 0' }}
                  >
                    <Button
                      type="primary"
                      icon={<UploadOutlined />}
                      onClick={() => handleOpenUploadDocModal(selectedCustomerForDocsView)}
                    >
                      Upload First Document
                    </Button>
                  </Empty>
                );
              }

              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {custDocs.map((doc) => {
                    const catMeta = documentCategoryMeta[doc.category] || documentCategoryMeta.other;
                    return (
                      <Card
                        key={doc.id}
                        size="small"
                        style={{
                          borderRadius: 8,
                          border: '1px solid #f0f0f0',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <Tag color={catMeta.color} style={{ margin: 0 }}>
                                {catMeta.iconEmoji} {catMeta.label}
                              </Tag>
                              {doc.visibleToCustomer ? (
                                <Tag color="green" style={{ margin: 0 }}>Portal Visible</Tag>
                              ) : (
                                <Tag color="default" style={{ margin: 0 }}>Internal Only</Tag>
                              )}
                            </div>
                            <div style={{ fontWeight: 600, fontSize: 14, marginTop: 6 }}>
                              {doc.title}
                            </div>
                            <div style={{ fontSize: 12, color: '#8c8c8c', marginTop: 2 }}>
                              {doc.fileName} &bull; {formatBytes(doc.fileSize)} &bull; {dayjs(doc.uploadedAt).format('MMM D, YYYY h:mm A')}
                            </div>
                            {doc.description && (
                              <div style={{ fontSize: 12, color: '#595959', marginTop: 4, background: '#f8fafc', padding: '4px 8px', borderRadius: 4 }}>
                                {doc.description}
                              </div>
                            )}
                          </div>
                          <Space size={4}>
                            <Button
                              size="small"
                              type="link"
                              icon={<DownloadOutlined />}
                              onClick={() => downloadFile(doc.fileUrl, doc.fileName)}
                            >
                              Download
                            </Button>
                            <Popconfirm
                              title="Delete Document"
                              description="Are you sure you want to delete this document?"
                              onConfirm={async () => {
                                try {
                                  await deleteDocMutation.mutateAsync(doc.id);
                                  message.success('Document deleted');
                                  refetchCustomerDocs();
                                } catch (err: any) {
                                  message.error(err?.message || 'Failed to delete document');
                                }
                              }}
                              okText="Yes"
                              cancelText="No"
                            >
                              <Button size="small" type="link" danger icon={<DeleteOutlined />} />
                            </Popconfirm>
                          </Space>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        )}
      </Drawer>

      {/* ── Add Customer Modal ────────────────────────────────────────────── */}
      <AddCustomerModal
        open={addCustomerModal}
        initialProspect={selectedProspectForConversion}
        initialProspectId={selectedProspectForConversion?.id}
        onClose={() => {
          setAddCustomerModal(false);
          setSelectedProspectForConversion(null);
        }}
        onSuccess={() => {
          setAddCustomerModal(false);
          setSelectedProspectForConversion(null);
          refetchCustomers();
          refetchPaymentPlans();
          refetchDashboard();
        }}
      />

      {/* ── Unified Record Payment Modal (Dynamic Amortization & Flexible Installment Engine) ── */}
      <RecordPaymentModal
        open={addPaymentModal}
        onClose={() => {
          setAddPaymentModal(false);
          setSelectedCustomer(null);
        }}
        customer={selectedCustomer}
        plan={selectedPlan}
        onSuccess={() => {
          refetchPaymentPlans();
          refetchDashboard();
        }}
      />


      <AddProspectModal
        open={addProspectModal}
        onClose={() => setAddProspectModal(false)}
        onSuccess={() => {
          refetchAllProspects();
          refetchCsProspects();
          refetchUserProspects();
          handleRefresh();
        }}
      />

      {/* ── Record Operational Expense Modal ── */}
      <Modal
        title={
          <Space>
            <DollarOutlined style={{ color: tokens.primary }} />
            <span>Initiate Operational Expense (Secretary)</span>
          </Space>
        }
        open={addExpenseModal}
        onCancel={() => {
          setAddExpenseModal(false);
          expenseForm.resetFields();
        }}
        footer={null}
        width={540}
      >
        <Form form={expenseForm} layout="vertical" onFinish={handleInitiateExpense}>
          <Alert
            type="info"
            showIcon
            message="Pending Approval Workflow"
            description="All operational expenses initiated by the Secretary Dashboard will be placed in 'pending' status for review and authorization by Admin and Accounts dashboards."
            style={{ marginBottom: 16 }}
          />
          <ExpenseRecorderIdentitySummary
            userName={expenseRecorderDefaults.userName}
            roleLabel={expenseRecorderDefaults.roleLabel}
            branchName={expenseRecorderDefaults.branchName}
          />

          <Row gutter={12}>
            <Col span={14}>
              <Form.Item
                name="category"
                label="Expense Category"
                rules={[{ required: true, message: 'Please pick category' }]}
                initialValue="Office Supplies"
              >
                <Select placeholder="Select category">
                  <Option value="Office Supplies">Office Supplies & Stationery</Option>
                  <Option value="Client Hospitality">Client Hospitality & Refreshments</Option>
                  <Option value="Courier & Dispatch">Courier & Dispatch Services</Option>
                  <Option value="Utilities & Internet">Utilities & Internet</Option>
                  <Option value="Fuel & Transport">Fuel & Transport</Option>
                  <Option value="Maintenance & Repairs">Maintenance & Repairs</Option>
                  <Option value="Other">Other Operational Cost</Option>
                </Select>
              </Form.Item>
            </Col>
            <Col span={10}>
              <Form.Item name="type" label="Expense Type" initialValue="internal" rules={[{ required: true }]}>
                <Select>
                  <Option value="internal">🏢 Internal Operations</Option>
                  <Option value="external">🚚 External / Project</Option>
                </Select>
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={12}>
            <Col span={12}>
              <Form.Item
                name="amountGHS"
                label="Amount (GH₵)"
                rules={[{ required: true, message: 'Enter amount' }]}
              >
                <InputNumber style={{ width: '100%' }} min={0.01} precision={2} prefix="GH₵" placeholder="0.00" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="incurredOn"
                label="Incurred Date"
                initialValue={dayjs()}
                rules={[{ required: true }]}
              >
                <DatePicker style={{ width: '100%' }} format="YYYY-MM-DD" />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item
            name="description"
            label="Detailed Purpose / Notes"
            rules={[{ required: true, message: 'Explain what this expense is for' }]}
          >
            <Input.TextArea rows={3} placeholder="Provide details on the purchase, receipt number, vendor, or purpose..." />
          </Form.Item>

          <Form.Item style={{ marginBottom: 0, textAlign: 'right' }}>
            <Space>
              <Button onClick={() => {
                setAddExpenseModal(false);
                expenseForm.resetFields();
              }}>
                Cancel
              </Button>
              <Button type="primary" htmlType="submit" loading={expenseLoading}>
                Submit Expense for Approval
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* ── Official Dynamic Payment Receipt Modal ──────────────────────── */}
      <PaymentReceiptModal
        open={receiptModalOpen}
        onClose={() => setReceiptModalOpen(false)}
        receipt={receiptData}
      />

      {/* ── Official Customer Statement & Dynamic Amortization Ledger Modal ─ */}
      <CustomerStatementModal
        open={statementModalOpen}
        onClose={() => setStatementModalOpen(false)}
        plan={statementPlan}
        customerName={statementCustomerName}
        customerPhone={statementCustomerPhone}
        propertyName={statementPropertyName}
      />
    </div>
  );
};