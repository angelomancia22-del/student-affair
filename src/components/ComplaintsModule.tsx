import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Download,
  FilePlus2,
  Filter,
  Lock,
  Search,
  Trash2,
  X,
  CheckCircle2,
  Clock,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  clampText,
  generateSafeId,
  maskEmailAddress,
  recordAuditLog,
} from '../lib/audit';
import { exportComplaintsCsv, formatTimestamp } from '../lib/export';
import {
  ASSIGNABLE_OFFICES,
  COMPLAINT_CATEGORIES,
  COMPLAINT_PRIORITIES,
  COMPLAINT_STATUSES,
  ComplaintCategory,
  ComplaintPriority,
  ComplaintRecord,
  ComplaintStatus,
} from '../types/rbac';

function statusTextStyle(status: ComplaintStatus): string {
  switch (status) {
    case 'Resolved':
    case 'Closed':
      return 'text-emerald-700';
    case 'Investigating':
    case 'Action Taken':
      return 'text-blue-700';
    case 'Under Review':
      return 'text-amber-700';
    default:
      return 'text-slate-700';
  }
}

function priorityTextStyle(priority: ComplaintPriority): string {
  switch (priority) {
    case 'Urgent':
      return 'text-red-700 font-semibold';
    case 'High':
      return 'text-amber-700 font-medium';
    default:
      return 'text-slate-600';
  }
}

export function ComplaintsModule({
  initialOpenCreate = false,
  onCloseInitialCreate,
}: {
  initialOpenCreate?: boolean;
  onCloseInitialCreate?: () => void;
}) {
  const { firebaseUser, profile, hasPermission, isAdmin, isStaff, isAuditor } = useAuth();
  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ComplaintStatus>('All');
  const [categoryFilter, setCategoryFilter] = useState<'All' | ComplaintCategory>('All');
  const [showCreateModal, setShowCreateModal] = useState(initialOpenCreate);
  const [selectedComplaint, setSelectedComplaint] = useState<ComplaintRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Create form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ComplaintCategory>('Student Services');
  const [priority, setPriority] = useState<ComplaintPriority>('Medium');
  const [assignedOffice, setAssignedOffice] = useState<string>(ASSIGNABLE_OFFICES[0]);
  const [isConfidential, setIsConfidential] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Update form state (for selected complaint)
  const [editStatus, setEditStatus] = useState<ComplaintStatus>('Submitted');
  const [editPriority, setEditPriority] = useState<ComplaintPriority>('Medium');
  const [editOffice, setEditOffice] = useState<string>(ASSIGNABLE_OFFICES[0]);
  const [editResolutionNote, setEditResolutionNote] = useState('');
  const [updating, setUpdating] = useState(false);
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);

  useEffect(() => {
    if (initialOpenCreate) {
      setShowCreateModal(true);
    }
  }, [initialOpenCreate]);

  const canReadAll =
    isAdmin || isStaff || isAuditor || hasPermission('complaints:read_all');
  const canCreate = hasPermission('complaints:create');
  const canUpdateStatus =
    isAdmin || isStaff || hasPermission('complaints:update_status');
  const canAssign = isAdmin || isStaff || hasPermission('complaints:assign');
  const canDelete = isAdmin || hasPermission('complaints:delete');
  const canExport =
    isAdmin || isStaff || isAuditor || hasPermission('reports:generate');

  useEffect(() => {
    if (!firebaseUser?.uid || !profile) return;

    setLoading(true);
    const colRef = collection(db, 'complaints');
    const q = canReadAll
      ? query(colRef, orderBy('createdAt', 'desc'), limit(100))
      : query(
          colRef,
          where('authorUid', '==', firebaseUser.uid),
          orderBy('createdAt', 'desc'),
          limit(100),
        );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as ComplaintRecord);
        setComplaints(list);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'complaints');
      },
    );

    return () => unsubscribe();
  }, [firebaseUser?.uid, profile, canReadAll]);

  useEffect(() => {
    if (selectedComplaint) {
      const fresh = complaints.find((c) => c.id === selectedComplaint.id);
      if (fresh) {
        setSelectedComplaint(fresh);
        setEditStatus(fresh.status);
        setEditPriority(fresh.priority);
        setEditOffice(fresh.assignedOffice);
        setEditResolutionNote(fresh.resolutionNote || '');
      }
    }
  }, [complaints, selectedComplaint]);

  const filteredComplaints = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return complaints.filter((c) => {
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      if (categoryFilter !== 'All' && c.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        c.referenceCode.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.assignedOffice.toLowerCase().includes(q)
      );
    });
  }, [complaints, searchQuery, statusFilter, categoryFilter]);

  const handleCloseCreate = () => {
    setShowCreateModal(false);
    setFormError(null);
    onCloseInitialCreate?.();
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;

    const cleanTitle = clampText(title, 160);
    const cleanDesc = clampText(description, 3000);
    if (cleanTitle.length < 4) {
      setFormError('Concern title must be at least 4 characters.');
      return;
    }
    if (cleanDesc.length < 10) {
      setFormError('Please provide at least 10 characters describing your concern.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    const id = generateSafeId('cmp');
    const randCode = Math.floor(1000 + Math.random() * 9000);
    const referenceCode = `SAS-${new Date().getFullYear()}-${randCode}`;

    try {
      await setDoc(doc(db, 'complaints', id), {
        id,
        referenceCode,
        authorUid: firebaseUser.uid,
        authorEmailMasked: maskEmailAddress(firebaseUser.email || 'user@portal.edu'),
        title: cleanTitle,
        description: cleanDesc,
        category,
        priority,
        status: 'Submitted',
        isConfidential,
        assignedOffice,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const notifId = generateSafeId('ntf');
      await setDoc(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientUid: firebaseUser.uid,
        complaintId: id,
        referenceCode,
        title: 'Concern Recorded',
        message: `Your concern (${referenceCode}) has been logged and routed to ${assignedOffice}.`,
        isRead: false,
        createdAt: serverTimestamp(),
      });

      await recordAuditLog({
        actorRole: profile.role,
        actionType: 'COMPLAINT_CREATED',
        resourceType: 'complaint',
        resourceId: id,
        summary: `Submitted ${category} concern ${referenceCode} (${priority} priority)`,
        newState: `status=Submitted; office=${assignedOffice}`,
        severity: priority === 'Urgent' ? 'warning' : 'info',
      });

      setTitle('');
      setDescription('');
      setIsConfidential(false);
      handleCloseCreate();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `complaints/${id}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenDetail = (c: ComplaintRecord) => {
    setSelectedComplaint(c);
    setEditStatus(c.status);
    setEditPriority(c.priority);
    setEditOffice(c.assignedOffice);
    setEditResolutionNote(c.resolutionNote || '');
    setUpdateMessage(null);
    setConfirmDeleteId(null);
  };

  const handleUpdateComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedComplaint || !firebaseUser || !profile) return;

    setUpdating(true);
    setUpdateMessage(null);
    const c = selectedComplaint;
    const prevState = `status=${c.status}; office=${c.assignedOffice}; priority=${c.priority}`;
    const nextState = `status=${editStatus}; office=${editOffice}; priority=${editPriority}`;

    try {
      const updatePayload: Record<string, unknown> = {
        status: editStatus,
        priority: editPriority,
        assignedOffice: canAssign ? editOffice : c.assignedOffice,
        resolutionNote: clampText(editResolutionNote, 1500),
        updatedAt: serverTimestamp(),
      };
      if (canAssign) {
        updatePayload.assignedToUid = firebaseUser.uid;
      }

      await updateDoc(doc(db, 'complaints', c.id), updatePayload);

      if (c.status !== editStatus || editResolutionNote.trim() !== (c.resolutionNote || '')) {
        const notifId = generateSafeId('ntf');
        await setDoc(doc(db, 'notifications', notifId), {
          id: notifId,
          recipientUid: c.authorUid,
          complaintId: c.id,
          referenceCode: c.referenceCode,
          title: `Status Update: ${editStatus}`,
          message: `Case ${c.referenceCode} moved to ${editStatus}${
            editResolutionNote.trim() ? ' with an updated officer note.' : '.'
          }`,
          isRead: false,
          createdAt: serverTimestamp(),
        });
      }

      await recordAuditLog({
        actorRole: profile.role,
        actionType: 'COMPLAINT_STATUS_CHANGED',
        resourceType: 'complaint',
        resourceId: c.id,
        summary: `Updated case ${c.referenceCode} from ${c.status} to ${editStatus}`,
        previousState: prevState,
        newState: nextState,
        severity: editStatus === 'Closed' || editStatus === 'Resolved' ? 'info' : 'warning',
      });

      setUpdateMessage('Case record updated and audited.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `complaints/${c.id}`);
    } finally {
      setUpdating(false);
    }
  };

  const handleDeleteComplaint = async (c: ComplaintRecord) => {
    if (!profile || !canDelete) return;
    try {
      await deleteDoc(doc(db, 'complaints', c.id));
      await recordAuditLog({
        actorRole: profile.role,
        actionType: 'COMPLAINT_DELETED',
        resourceType: 'complaint',
        resourceId: c.id,
        summary: `Removed complaint record ${c.referenceCode} (${c.category})`,
        previousState: `status=${c.status}; title=${c.title.slice(0, 60)}`,
        severity: 'critical',
      });
      setSelectedComplaint(null);
      setConfirmDeleteId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `complaints/${c.id}`);
    }
  };

  const handleExportCsv = async () => {
    if (!profile) return;
    exportComplaintsCsv(filteredComplaints);
    await recordAuditLog({
      actorRole: profile.role,
      actionType: 'REPORT_EXPORTED',
      resourceType: 'report',
      resourceId: 'complaints_csv',
      summary: `Exported CSV summary of ${filteredComplaints.length} complaint records`,
      severity: 'info',
    });
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold text-slate-900">
            {canReadAll ? 'Concern & Complaint Registry' : 'My Submitted Concerns'}
          </h2>
          <p className="text-sm text-slate-600">
            {canReadAll
              ? 'Centralized case queue with ISO 10002 lifecycle tracking and automated notifications.'
              : 'Submit school-related concerns and monitor real-time resolution updates.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {canExport && filteredComplaints.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              Submit Concern
            </button>
          )}
        </div>
      </div>

      {/* Filters Row */}
      <div className="bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by reference code, title, category, or office..."
              className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-2 text-xs text-slate-500 mr-1">
              <Filter className="w-3.5 h-3.5" />
              <span>Category</span>
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'All' | ComplaintCategory)}
              aria-label="Filter by category"
              className="min-h-[40px] px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-600"
            >
              <option value="All">All Categories</option>
              {COMPLAINT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Segmented Status Filter */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(['All', ...COMPLAINT_STATUSES] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === st
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Records List: Loading / Empty / Responsive Grid+Table */}
      <div className="bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-11 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filteredComplaints.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="font-display text-base font-semibold text-slate-900">
              No concern records match the current filter
            </p>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Submitted student concerns and administrative updates appear here in real time.
            </p>
            {canCreate && (
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer"
              >
                <FilePlus2 className="w-4 h-4" />
                Submit First Concern
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop & Tablet Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Reference</th>
                    <th className="py-3 px-4">Concern Title</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Assigned Office</th>
                    <th className="py-3 px-4">Priority</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filteredComplaints.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => handleOpenDetail(c)}
                      className="hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                        {c.referenceCode}
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <div className="flex items-center gap-2">
                          {c.isConfidential && (
                            <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-label="Confidential" />
                          )}
                          <span className="font-medium text-slate-900 truncate">{c.title}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {c.category}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-[180px] truncate">
                        {c.assignedOffice}
                      </td>
                      <td className={`py-3 px-4 text-xs whitespace-nowrap ${priorityTextStyle(c.priority)}`}>
                        {c.priority}
                      </td>
                      <td className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${statusTextStyle(c.status)}`}>
                        {c.status}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 font-mono tabular-nums text-right whitespace-nowrap">
                        {formatTimestamp(c.updatedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Rows */}
            <div className="md:hidden divide-y divide-slate-200">
              {filteredComplaints.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleOpenDetail(c)}
                  className="w-full text-left p-4 hover:bg-slate-50 transition-colors space-y-2 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-mono tabular-nums text-slate-700">
                      {c.referenceCode}
                    </span>
                    <span className={`font-medium ${statusTextStyle(c.status)}`}>
                      {c.status}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900 line-clamp-2">
                    {c.title}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                    <span>{c.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className={priorityTextStyle(c.priority)}>{c.priority}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{c.assignedOffice}</span>
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Create Concern Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Submit Student Concern or Complaint
                </h3>
                <p className="text-xs text-slate-500">
                  Logged immediately with a tracking code and routed to the selected office
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseCreate}
                className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                aria-label="Close submission dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {formError}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Subject / Title
                </label>
                <input
                  type="text"
                  required
                  minLength={4}
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Concise summary of the concern"
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ComplaintCategory)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-600"
                  >
                    {COMPLAINT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Priority Level
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as ComplaintPriority)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-600"
                  >
                    {COMPLAINT_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Target Office
                </label>
                <select
                  value={assignedOffice}
                  onChange={(e) => setAssignedOffice(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-600"
                >
                  {ASSIGNABLE_OFFICES.map((office) => (
                    <option key={office} value={office}>
                      {office}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Detailed Description
                </label>
                <textarea
                  required
                  minLength={10}
                  maxLength={3000}
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe dates, location, affected service, and requested action..."
                  className="w-full p-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
                <p className="text-xs text-slate-400 text-right tabular-nums">
                  {description.length} / 3000
                </p>
              </div>

              <label className="flex items-start gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={isConfidential}
                  onChange={(e) => setIsConfidential(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                <span className="text-xs text-slate-600 leading-relaxed">
                  <strong className="text-slate-900 font-medium block">
                    Mark as Confidential Submission
                  </strong>
                  Masks complainant account reference from general office views in compliance
                  with student privacy standards.
                </span>
              </label>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={handleCloseCreate}
                  className="min-h-[40px] px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[40px] px-5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {submitting ? 'Submitting...' : 'Submit Concern'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Case Detail & Officer Update Modal */}
      {selectedComplaint && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono tabular-nums font-semibold text-slate-800">
                    {selectedComplaint.referenceCode}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedComplaint.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className={priorityTextStyle(selectedComplaint.priority)}>
                    {selectedComplaint.priority} Priority
                  </span>
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  {selectedComplaint.title}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setSelectedComplaint(null)}
                className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                aria-label="Close case details"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Workflow Status Stepper */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-500">Case Resolution Stage</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {COMPLAINT_STATUSES.map((step, idx) => {
                  const currentIdx = COMPLAINT_STATUSES.indexOf(selectedComplaint.status);
                  const reached = idx <= currentIdx;
                  const isCurrent = idx === currentIdx;
                  return (
                    <div
                      key={step}
                      className={`px-2.5 py-2 rounded-lg border text-xs flex items-center gap-1.5 ${
                        isCurrent
                          ? 'bg-blue-50 border-blue-200 text-blue-800 font-semibold'
                          : reached
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-slate-50 border-slate-200 text-slate-400'
                      }`}
                    >
                      {reached ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate">{step}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Details */}
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                <div>
                  <span className="text-slate-400 block">Responsible Office</span>
                  <span className="font-medium text-slate-800">
                    {selectedComplaint.assignedOffice}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Complainant Privacy</span>
                  <span className="font-medium text-slate-800">
                    {selectedComplaint.isConfidential
                      ? 'Confidential (Identity Masked)'
                      : selectedComplaint.authorEmailMasked}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Submitted Timestamp</span>
                  <span className="font-mono tabular-nums text-slate-800">
                    {formatTimestamp(selectedComplaint.createdAt)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Last Updated</span>
                  <span className="font-mono tabular-nums text-slate-800">
                    {formatTimestamp(selectedComplaint.updatedAt)}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-slate-500">Description</p>
                <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed bg-white border border-slate-200 rounded-lg p-3.5">
                  {selectedComplaint.description}
                </p>
              </div>

              {selectedComplaint.resolutionNote && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-slate-500">
                    Official Response &amp; Action Note
                  </p>
                  <p className="text-sm text-slate-800 whitespace-pre-wrap bg-blue-50/50 border border-blue-200 rounded-lg p-3.5">
                    {selectedComplaint.resolutionNote}
                  </p>
                </div>
              )}
            </div>

            {/* Officer / Admin Action Controls */}
            {canUpdateStatus &&
              (selectedComplaint.status !== 'Closed' || isAdmin) && (
                <form
                  onSubmit={handleUpdateComplaint}
                  className="border-t border-slate-200 pt-5 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-display text-sm font-semibold text-slate-900">
                      Administrative Review &amp; Status Update
                    </h4>
                    {selectedComplaint.status === 'Closed' && isAdmin && (
                      <span className="text-xs text-amber-700 inline-flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Admin Terminal Override
                      </span>
                    )}
                  </div>

                  {updateMessage && (
                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700">
                      {updateMessage}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-slate-700">
                        Status
                      </label>
                      <select
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value as ComplaintStatus)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        {COMPLAINT_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-slate-700">
                        Priority
                      </label>
                      <select
                        value={editPriority}
                        onChange={(e) => setEditPriority(e.target.value as ComplaintPriority)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        {COMPLAINT_PRIORITIES.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-slate-700">
                        Assigned Office
                      </label>
                      <select
                        value={editOffice}
                        disabled={!canAssign}
                        onChange={(e) => setEditOffice(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white disabled:bg-slate-100"
                      >
                        {ASSIGNABLE_OFFICES.map((o) => (
                          <option key={o} value={o}>
                            {o}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700">
                      Resolution / Investigation Note
                    </label>
                    <textarea
                      rows={3}
                      maxLength={1500}
                      value={editResolutionNote}
                      onChange={(e) => setEditResolutionNote(e.target.value)}
                      placeholder="Record review findings, actions taken, or instructions sent to the student..."
                      className="w-full p-2.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      {canDelete && (
                        <>
                          {confirmDeleteId === selectedComplaint.id ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleDeleteComplaint(selectedComplaint)}
                                className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                              >
                                Confirm Permanent Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[36px] px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(selectedComplaint.id)}
                              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete Record
                            </button>
                          )}
                        </>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={updating}
                      className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
                    >
                      {updating ? 'Saving & Notifying...' : 'Save Status Update'}
                    </button>
                  </div>
                </form>
              )}
          </div>
        </div>
      )}
    </div>
  );
}
