import { isBookingType, notifyBookingWhatsApp } from '../utils/bookingMessages.js';
import { allAppointmentPages } from '../utils/appointmentPages';
import PageLoader from '../components/ui/PageLoader';
import OverdueReview from '../components/workspace/OverdueReview';
import { initials } from '../utils/leadData.js';
import { formatLeadTime } from '../utils/leadTime.js';
import { appointmentStatus, toDateTimeInput, dateTimeInputToUTC } from '../utils/dateTime.js';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useLocation } from 'react-router-dom';
import { followupAPI, leadAPI, staffAPI } from '../services/api';
import { Calendar, Clock, AlertCircle, ChevronLeft, ChevronRight, RefreshCw, Plus, ChevronDown, Search, SlidersHorizontal, MoreVertical, Eye, CalendarClock, CheckCircle, XCircle, X } from 'lucide-react';
import { useConfirmDialog } from '../components/ui/ConfirmDialog';
import { useToast } from '../components/ui/Toast';
import DatePicker from '../components/ui/DatePicker';
import DateTimePicker from '../components/ui/DateTimePicker';
import LeadTimeHint from '../components/lead/LeadTimeHint.jsx';
import { AVATAR_COLORS, EMPTY_APPT_FILTERS, EMPTY_NEW_APPOINTMENT_FORM, TYPE_META, STATUS_META, APPOINTMENT_TABS, APPOINTMENTS_PAGE_LIMIT } from '../utils/constants';

const avatarColor = (name) => AVATAR_COLORS[(name || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_COLORS.length];

const localDay = dt => toDateTimeInput(dt).slice(0, 10);
const todayISO = () => localDay(new Date());
const getStatus = appointmentStatus;

const AppointmentsPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const confirm = useConfirmDialog();
  const toast = useToast();
  const [summary, setSummary] = useState({});
  const [appointments, setAppointments] = useState([]);
  const [loadError,setLoadError]=useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const initialScope = new URLSearchParams(location.search).get('scope');
  const [tab, setTab] = useState(APPOINTMENT_TABS.some(t => t.id === initialScope) ? initialScope : 'all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [anchorRect, setAnchorRect] = useState(null);
  const [menuPos, setMenuPos] = useState(null);
  const menuRef = useRef(null);
  const [rescheduleId, setRescheduleId] = useState(null);
  const [rescheduleAt, setRescheduleAt] = useState('');
  const [saving, setSaving] = useState(false);
  const [hideCompleted, setHideCompleted] = useState(false);
  const [showAllMenuOpen, setShowAllMenuOpen] = useState(false);

  const [showFilters, setShowFilters] = useState(false);
  const [apptFilters, setApptFilters] = useState(EMPTY_APPT_FILTERS);
  const [filterStaff, setFilterStaff] = useState([]);

  // Keeps the URL's `scope` param in sync with the active tab (replace, no extra history
  // entry) so that leaving to view a lead's details and closing that modal — which returns
  // here via browser back — restores the same tab instead of resetting to "All Appointments".
  const selectTab = (id) => {
    setTab(id);
    setPage(1);
    navigate(id === 'all' ? '/appointments' : `/appointments?scope=${id}`, { replace: true });
  };

  const [newModal, setNewModal] = useState(false);
  const [leadOptions, setLeadOptions] = useState([]);
  const [leadSearch, setLeadSearch] = useState('');
  const [leadSearchLoading, setLeadSearchLoading] = useState(false);
  // The results list opens on focus/typing and closes on Escape, outside click or a pick,
  // so it never sits over the other fields or their error messages.
  const [leadListOpen, setLeadListOpen] = useState(false);
  const [newForm, setNewForm] = useState(EMPTY_NEW_APPOINTMENT_FORM);
  const [newErrors, setNewErrors] = useState({});
  const [pageSize, setPageSize] = useState(100);
  const PAGE_SIZE_OPTIONS = [100, 200, 300, 400, 500];

  useEffect(() => { load(); }, []);

  // Follow ?scope= when it changes while this page is already open (e.g. a Dashboard link).
  useEffect(() => {
    const scope = new URLSearchParams(location.search).get('scope');
    const next = APPOINTMENT_TABS.some(t => t.id === scope) ? scope : 'all';
    setTab(next);
    setPage(1);
  }, [location.search]);

  // Escape closes whichever modal is open.
  useEffect(() => {
    if (!newModal && !rescheduleId) return;
    const onKey = (e) => { if (e.key === 'Escape') { setNewModal(false); setRescheduleId(null); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [newModal, rescheduleId]);

  useEffect(() => {
    staffAPI.getAll().then(({ data }) => setFilterStaff(data.staff || [])).catch(() => {});
  }, []);

  useEffect(() => {
    const closeMenu = () => { setOpenMenuId(null); setShowAllMenuOpen(false); };
    const handler = (e) => {
      if (!e.target.closest('[data-actions-menu]')) setOpenMenuId(null);
      if (!e.target.closest('[data-show-all-menu]')) setShowAllMenuOpen(false);
    };
    document.addEventListener('mousedown', handler);
    window.addEventListener('scroll', closeMenu, true);
    window.addEventListener('resize', closeMenu);
    return () => {
      document.removeEventListener('mousedown', handler);
      window.removeEventListener('scroll', closeMenu, true);
      window.removeEventListener('resize', closeMenu);
    };
  }, []);

  useEffect(() => {
    if (!newModal) return;
    const t = setTimeout(async () => {
      setLeadSearchLoading(true);
      try {
        const { data } = await leadAPI.getAll({ search: leadSearch, limit: 8 });
        setLeadOptions(data.leads || []);
      } catch (e) { console.error(e); }
      finally { setLeadSearchLoading(false); }
    }, 300);
    return () => clearTimeout(t);
  }, [leadSearch, newModal]);

  const load = async () => {
    setLoading(true);setLoadError('');
    try {
      const [rows,counts] = await Promise.all([allAppointmentPages(followupAPI.getAll),followupAPI.summary()]);
      setSummary(counts.data);setAppointments(rows);
    } catch (e) { setLoadError('Could not load appointments. Please retry.'); }
    finally { setLoading(false); }
  };

  const openNewModal = () => {
    setNewForm(EMPTY_NEW_APPOINTMENT_FORM);
    setLeadSearch('');
    setLeadOptions([]);
    setNewErrors({});
    setNewModal(true);
  };

  const handleCreateAppointment = async () => {
    const errors = {};
    if (!newForm.lead_id) errors.lead_id = 'Select a lead';
    if (!newForm.next_followup_at) errors.next_followup_at = 'Pick a date and time';
    else if (new Date(dateTimeInputToUTC(newForm.next_followup_at)) < new Date()) errors.next_followup_at = 'Pick a date and time in the future';
    setNewErrors(errors);
    if (Object.keys(errors).length) return;
    setSaving(true);
    try {
      const { data } = await leadAPI.addFollowup(newForm.lead_id, {
        next_followup_at: dateTimeInputToUTC(newForm.next_followup_at),
        followup_type: newForm.followup_type,
        reminder_minutes: newForm.reminder_minutes === 'none' ? null : Number(newForm.reminder_minutes),
        notes: newForm.notes.trim() || null,
        notify_lead: newForm.notify_lead !== false,
      });
      notifyBookingWhatsApp(toast, data);
      setNewModal(false);
      load();
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to create appointment'); }
    finally { setSaving(false); }
  };

  const handleComplete = async (id) => {
    setBusyId(id);
    try { await followupAPI.complete(id, { outcome: 'Completed' }); load(); }
    catch (e) { toast.error('Failed to mark done'); }
    finally { setBusyId(null); setOpenMenuId(null); }
  };

  const handleCancel = async (id) => {
    if (!await confirm({ title: 'Delete this appointment?', message: 'It will be removed from the list permanently.', confirmText: 'Delete Appointment' })) return;
    setBusyId(id);
    try { await followupAPI.delete(id); load(); }
    catch (e) { toast.error('Failed to delete appointment'); }
    finally { setBusyId(null); setOpenMenuId(null); }
  };

  const openReschedule = (a) => {
    setOpenMenuId(null);
    setRescheduleAt(toDateTimeInput(a.next_followup_at));
    setRescheduleId(a.id);
  };

  const handleReschedule = async () => {
    if (!rescheduleAt) { toast.error('Pick a new date and time.'); return; }
    if (new Date(dateTimeInputToUTC(rescheduleAt)) < new Date()) { toast.error('Pick a date and time in the future.'); return; }
    setSaving(true);
    try {
      await followupAPI.update(rescheduleId, { next_followup_at: dateTimeInputToUTC(rescheduleAt) });
      setRescheduleId(null);
      load();
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to reschedule'); }
    finally { setSaving(false); }
  };

  const toggleMenu = (id, e) => {
    if (openMenuId === id) { setOpenMenuId(null); return; }
    setAnchorRect(e.currentTarget.getBoundingClientRect());
    setMenuPos(null);
    setOpenMenuId(id);
  };

  // Position the menu after it renders, using its real (measured) height rather than
  // a guessed constant, so rows with fewer actions (e.g. completed appointments) don't
  // get flipped upward by a gap sized for the full menu.
  useLayoutEffect(() => {
    if (!openMenuId || !anchorRect || !menuRef.current) return;
    const menuWidth = 190;
    const menuHeight = menuRef.current.offsetHeight;
    const openUpward = anchorRect.bottom + menuHeight + 4 > window.innerHeight;
    setMenuPos({
      top: openUpward ? anchorRect.top - menuHeight - 4 : anchorRect.bottom + 4,
      left: Math.min(anchorRect.right - menuWidth, window.innerWidth - menuWidth - 8),
    });
  }, [openMenuId, anchorRect]);

  const upcomingCount = summary.upcoming || 0;
  const todayCount = summary.today || 0;
  const overdueCount = summary.overdue || 0;

  const searchLower = search.trim().toLowerCase();
  const filtered = appointments
    .filter(a => {
      if (tab === 'upcoming') return getStatus(a) === 'upcoming';
      if (tab === 'today') return a.actionable !== false && !a.dismissed_at && !a.is_completed && localDay(a.next_followup_at) === todayISO();
      if (tab === 'overdue') return getStatus(a) === 'overdue';
      if (tab === 'completed') return a.is_completed;
      return true;
    })
    .filter(a => (hideCompleted ? !a.is_completed : true))
    // Dismissed rows with no date are clutter unless you're searching for something specific.
    .filter(a => searchLower || a.next_followup_at || !a.dismissed_at)
    .filter(a => (apptFilters.type ? a.followup_type === apptFilters.type : true))
    .filter(a => (apptFilters.assigned_to ? a.assigned_to === apptFilters.assigned_to : true))
    // Unscheduled rows have no day, so they can never fall inside a date range.
    .filter(a => (apptFilters.date_from ? !!a.next_followup_at && localDay(a.next_followup_at) >= apptFilters.date_from : true))
    .filter(a => (apptFilters.date_to ? !!a.next_followup_at && localDay(a.next_followup_at) <= apptFilters.date_to : true))
    .filter(a => {
      if (!searchLower) return true;
      const hay = `${a.lead_name || ''} ${a.lead_phone || ''} ${TYPE_META[a.followup_type]?.label || ''} ${a.assigned_to_name || ''}`.toLowerCase();
      return hay.includes(searchLower);
    })
    // Unscheduled rows go last instead of sorting as 1970.
    .sort((a, b) => {
      if (!a.next_followup_at || !b.next_followup_at) return (a.next_followup_at ? 0 : 1) - (b.next_followup_at ? 0 : 1);
      return new Date(a.next_followup_at) - new Date(b.next_followup_at);
    });

  const activeFilterCount = Object.values(apptFilters).filter(Boolean).length;
  const dateRangeInvalid = !!(apptFilters.date_from && apptFilters.date_to && apptFilters.date_from > apptFilters.date_to);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pages);
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const pageNumbers = () => {
    if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
    if (currentPage <= 4) return [1, 2, 3, 4, 5, '…', pages];
    if (currentPage >= pages - 3) return [1, '…', pages - 4, pages - 3, pages - 2, pages - 1, pages];
    return [1, '…', currentPage - 1, currentPage, currentPage + 1, '…', pages];
  };

  useEffect(() => {
    if (page > pages) setPage(pages);
  }, [page, pages]);

  return (
    <div className="max-w-7xl mx-auto">
      <OverdueReview onChanged={load} onSelect={(row) => navigate('/leads', { state: { openLeadId: row.lead_id } })}/>
      {loadError && (
        <div role="alert" className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {loadError} <button onClick={load} className="underline font-medium">Retry</button>
        </div>
      )}
      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Appointments</h1>
          <p className="text-sm text-gray-500 mt-0.5">All scheduled sales appointments</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={load} className="p-2.5 border rounded-lg hover:bg-gray-50 text-gray-500" title="Refresh">
            <RefreshCw size={16} />
          </button>
          <button onClick={openNewModal}
            className="px-4 py-2.5 bg-brand-600 text-white rounded-lg text-sm font-semibold hover:bg-brand-700 flex items-center gap-1.5">
            <Plus size={16} /> New Appointment
          </button>
          <div className="relative" data-show-all-menu>
            <button onClick={() => setShowAllMenuOpen(v => !v)}
              className="px-3 py-2.5 border rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-50 flex items-center gap-1.5">
              {hideCompleted ? 'Hide Completed' : 'Show All'} <ChevronDown size={14} />
            </button>
            {showAllMenuOpen && (
              <div className="absolute right-0 top-full mt-1 w-44 bg-white border rounded-lg shadow-lg z-30 py-1 text-left">
                <button onClick={() => { setHideCompleted(false); setPage(1); setShowAllMenuOpen(false); }}
                  className={`w-full text-left px-3 py-2 text-sm hover:bg-gray-50 ${!hideCompleted ? 'text-brand-600 font-medium' : 'text-gray-700'}`}>
                  Show All
                </button>
                <button onClick={() => { setHideCompleted(true); if (tab === 'completed') selectTab('all'); else setPage(1); setShowAllMenuOpen(false); }}
                  className={`w-full text-left px-3 py-2 text-sm hover:bg-gray-50 ${hideCompleted ? 'text-brand-600 font-medium' : 'text-gray-700'}`}>
                  Hide Completed
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
        <div className="bg-violet-50 border border-violet-100 rounded-2xl p-4 flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-violet-100 flex items-center justify-center shrink-0">
            <Calendar size={18} className="text-violet-600" />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-violet-500 uppercase tracking-wide">Upcoming</p>
            <p className="text-2xl font-bold text-violet-700 leading-tight">{upcomingCount}</p>
            <p className="text-xs text-gray-500">appointments</p>
          </div>
        </div>
        <div className="bg-amber-50 border border-amber-100 rounded-2xl p-4 flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-amber-100 flex items-center justify-center shrink-0">
            <Clock size={18} className="text-amber-600" />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-amber-500 uppercase tracking-wide">Today</p>
            <p className="text-2xl font-bold text-amber-700 leading-tight">{todayCount}</p>
            <p className="text-xs text-gray-500">scheduled</p>
          </div>
        </div>
        <div className="bg-red-50 border border-red-100 rounded-2xl p-4 flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-red-100 flex items-center justify-center shrink-0">
            <AlertCircle size={18} className="text-red-600" />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-red-500 uppercase tracking-wide">Overdue</p>
            <p className="text-2xl font-bold text-red-700 leading-tight">{overdueCount}</p>
            <p className="text-xs text-gray-500">need follow-up</p>
          </div>
        </div>
      </div>

      <div id="appointments-table" className="bg-white border rounded-2xl overflow-hidden scroll-mt-4">
        <div className="flex items-center justify-between flex-wrap gap-3 px-4 pt-4">
          <div className="flex gap-1 flex-wrap">
            {APPOINTMENT_TABS.map(t => (
              <button key={t.id} onClick={() => selectTab(t.id)}
                className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
                  tab === t.id ? 'border-brand-600 text-brand-600' : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}>
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}
                placeholder="Search by lead, phone, type or sales person..."
                className="pl-8 pr-3 py-2 border rounded-lg text-sm w-full sm:w-72 focus:outline-none focus:ring-2 focus:ring-brand-300" />
            </div>
            <button onClick={() => setShowFilters(v => !v)}
              className={`px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5 transition-colors ${
                showFilters || activeFilterCount > 0 ? 'bg-brand-600 text-white border border-brand-600' : 'border text-gray-600 hover:bg-gray-50'
              }`}>
              <SlidersHorizontal size={14} /> Filters
              {activeFilterCount > 0 && (
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${showFilters ? 'bg-white text-brand-600' : 'bg-brand-600 text-white'}`}>
                  {activeFilterCount}
                </span>
              )}
              <ChevronDown size={13} className={`transition-transform ${showFilters ? 'rotate-180' : ''}`} />
            </button>
            {activeFilterCount > 0 && (
              <button onClick={() => { setApptFilters(EMPTY_APPT_FILTERS); setPage(1); }}
                className="px-2.5 py-2 flex items-center gap-1 text-xs font-semibold text-gray-600 hover:bg-gray-50 rounded-lg border border-gray-200">
                <X size={12} /> Clear
              </button>
            )}
          </div>
        </div>

        {showFilters && (
          <div className="px-4 pt-3 pb-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-gray-50 rounded-xl p-4 border">
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-gray-400 tracking-wide">Type</label>
                <select value={apptFilters.type} onChange={e => { setApptFilters(f => ({ ...f, type: e.target.value })); setPage(1); }}
                  className="w-full px-2.5 py-2 border rounded-lg text-sm bg-white">
                  <option value="">All types</option>
                  {Object.entries(TYPE_META).map(([key, m]) => <option key={key} value={key}>{m.label}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-gray-400 tracking-wide">Sales Person</label>
                <select value={apptFilters.assigned_to} onChange={e => { setApptFilters(f => ({ ...f, assigned_to: e.target.value })); setPage(1); }}
                  className="w-full px-2.5 py-2 border rounded-lg text-sm bg-white">
                  <option value="">All sales people</option>
                  {filterStaff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-gray-400 tracking-wide">From Date</label>
                <DatePicker value={apptFilters.date_from}
                  onChange={v => { setApptFilters(f => ({ ...f, date_from: v })); setPage(1); }}
                  className="w-full" />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase text-gray-400 tracking-wide">To Date</label>
                <DatePicker value={apptFilters.date_to}
                  onChange={v => { setApptFilters(f => ({ ...f, date_to: v })); setPage(1); }}
                  className="w-full" />
              </div>
            </div>
          </div>
        )}

        {dateRangeInvalid && <p role="alert" className="px-4 pb-2 text-xs text-red-500">"From Date" must be on or before "To Date".</p>}
        <div className="border-b mt-3" />

        {loading ? (
          <PageLoader message="Loading appointments"/>
        ) : pageRows.length === 0 ? (
          <div className="text-center py-16">
            <Calendar size={32} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500 font-medium">No appointments found</p>
            {(activeFilterCount > 0 || searchLower) ? (
              <button className="btn-primary mt-3" onClick={() => { setApptFilters(EMPTY_APPT_FILTERS); setSearch(''); setPage(1); }}>Clear filters</button>
            ) : (
              <button className="btn-primary mt-3" onClick={openNewModal}>Schedule appointment</button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] font-semibold text-gray-400 uppercase tracking-wide">
                  <th className="px-4 py-3">Lead / Customer</th>
                  <th className="px-4 py-3">Appointment</th>
                  <th className="px-4 py-3">Sales Person</th>
                  <th className="px-4 py-3">Date & Time</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {pageRows.map(a => {
                  const type = TYPE_META[a.followup_type] || TYPE_META.call;
                  const status = STATUS_META[getStatus(a)];
                  return (
                    <tr key={a.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${avatarColor(a.lead_name)}`}>
                            {initials(a.lead_name)}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-gray-900 truncate">{a.lead_name || 'Unknown'}</p>
                            {a.lead_phone && <p className="text-xs text-gray-400 truncate">{a.lead_phone}</p>}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <type.Icon size={16} className={type.color} />
                          <span className="font-medium text-gray-700">{type.label}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {a.assigned_to_name ? (
                          <div className="flex items-center gap-2">
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${avatarColor(a.assigned_to_name)}`}>
                              {initials(a.assigned_to_name)}
                            </div>
                            <span className="text-gray-700">{a.assigned_to_name}</span>
                          </div>
                        ) : <span className="text-gray-300">Unassigned</span>}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-gray-700">
                          <Calendar size={12} className="text-gray-400 shrink-0" />
                          {a.next_followup_at
                            ? formatLeadTime(a.next_followup_at, a, { dateStyle: undefined, timeStyle: undefined, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
                            : <span className="text-gray-400">Not scheduled</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${status.cls}`}>{status.label}</span>
                      </td>
                      <td className="px-4 py-3 text-right" data-actions-menu>
                        <button onClick={(e) => toggleMenu(a.id, e)} disabled={busyId === a.id}
                          className="p-2 border rounded-lg hover:bg-gray-50 text-gray-500 disabled:opacity-50">
                          <MoreVertical size={15} />
                        </button>
                        {openMenuId === a.id && createPortal(
                          <div ref={menuRef} data-actions-menu
                            style={{
                              position: 'fixed',
                              top: menuPos ? menuPos.top : anchorRect?.bottom + 4,
                              left: menuPos ? menuPos.left : anchorRect?.right - 190,
                              width: 190,
                              visibility: menuPos ? 'visible' : 'hidden',
                            }}
                            className="bg-white border rounded-lg shadow-lg z-50 py-1 text-left">
                            <button onClick={() => {
                                setOpenMenuId(null);
                                const leadSequence = [...new Set(pageRows.map(r => r.lead_id))];
                                navigate('/leads', { state: { openLeadId: a.lead_id, leadSequence } });
                              }}
                              className="w-full flex items-center gap-2 px-3 py-2 text-xs hover:bg-gray-50 text-gray-700">
                              <Eye size={13} /> View Details
                            </button>
                            {!a.is_completed && (
                              <button onClick={() => openReschedule(a)}
                                className="w-full flex items-center gap-2 px-3 py-2 text-xs hover:bg-gray-50 text-gray-700">
                                <CalendarClock size={13} /> Reschedule
                              </button>
                            )}
                            {!a.is_completed && (
                              <button onClick={() => handleComplete(a.id)}
                                className="w-full flex items-center gap-2 px-3 py-2 text-xs hover:bg-gray-50 text-green-600">
                                <CheckCircle size={13} /> Mark Completed
                              </button>
                            )}
                            {!a.is_completed && (
                              <button onClick={() => handleCancel(a.id)}
                                className="w-full flex items-center gap-2 px-3 py-2 text-xs hover:bg-red-50 text-red-500">
                                <XCircle size={13} /> Delete Appointment
                              </button>
                            )}
                          </div>,
                          document.body
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {filtered.length > 0 && (
          <div className="flex items-center justify-between px-4 py-3 border-t text-sm text-gray-500 gap-3 flex-wrap">
            <div className="flex items-center gap-3 flex-wrap">
              <span>Showing {(currentPage - 1) * pageSize + 1} to {Math.min(currentPage * pageSize, filtered.length)} of {filtered.length} appointments</span>
              <select
                value={pageSize}
                onChange={e => { setPage(1); setPageSize(Number(e.target.value)); }}
                className="px-2 py-1 border border-gray-200 rounded-lg text-xs bg-white"
              >
                {PAGE_SIZE_OPTIONS.map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={currentPage === 1}
                className="p-1.5 rounded hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed">
                <ChevronLeft size={16} />
              </button>
              {pageNumbers().map((p, i) =>
                p === '…' ? (
                  <span key={`ellipsis-${i}`} className="px-1 text-gray-400 text-sm select-none">…</span>
                ) : (
                  <button key={p} onClick={() => setPage(p)}
                    className={`w-8 h-8 rounded text-xs font-semibold transition-colors ${p === currentPage ? 'bg-brand-600 text-white' : 'hover:bg-gray-100 text-gray-700'}`}>
                    {p}
                  </button>
                )
              )}
              <button onClick={() => setPage(p => Math.min(pages, p + 1))} disabled={currentPage === pages}
                className="p-1.5 rounded hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed">
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>

      {rescheduleId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setRescheduleId(null)} />
          <div className="relative bg-white rounded-2xl w-full max-w-sm shadow-2xl p-5">
            <h3 className="font-bold text-base mb-3">Reschedule Appointment</h3>
            <label className="block text-xs text-gray-500 mb-1">New Date & Time</label>
            <DateTimePicker value={rescheduleAt} onChange={setRescheduleAt} className="w-full" />
            <LeadTimeHint value={rescheduleAt} lead={appointments.find(a => a.id === rescheduleId)} />
            <div className="flex gap-2 pt-4">
              <button onClick={() => setRescheduleId(null)} className="flex-1 px-4 py-2.5 border rounded-lg text-sm font-medium">Cancel</button>
              <button onClick={handleReschedule} disabled={saving}
                className="flex-1 px-4 py-2.5 bg-brand-600 text-white rounded-lg text-sm font-semibold disabled:opacity-60">
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {newModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={async () => {
            const typed = newForm.lead_id || newForm.notes.trim() || newForm.next_followup_at;
            if (typed && !await confirm({ title: 'Discard this appointment?', message: "What you've entered will be lost.", confirmText: 'Discard' })) return;
            setNewModal(false);
          }} />
          <div className="relative bg-white rounded-2xl w-full max-w-md shadow-2xl p-5 max-h-[85vh] overflow-y-auto">
            <h3 className="font-bold text-base mb-4">New Appointment</h3>

            <div className="space-y-3">
              <div>
                <label htmlFor="appt-lead" className="block text-xs font-medium text-gray-500 mb-1">Lead <span className="text-red-500">*</span></label>
                {newForm.lead_id ? (
                  <div className="flex items-center justify-between px-3 py-2.5 border rounded-lg text-sm bg-gray-50">
                    <span className="font-medium">{newForm.lead_name}</span>
                    <button onClick={() => setNewForm(f => ({ ...f, lead_id: '', lead_name: '' }))} className="text-xs text-gray-400 hover:text-gray-600">Change</button>
                  </div>
                ) : (
                  <div className="relative">
                    <input id="appt-lead" value={leadSearch}
                      onChange={e => { setLeadSearch(e.target.value); setLeadListOpen(true); if (newErrors.lead_id) setNewErrors(er => ({ ...er, lead_id: undefined })); }}
                      onFocus={() => setLeadListOpen(true)}
                      onBlur={() => setTimeout(() => setLeadListOpen(false), 150)}
                      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setLeadListOpen(false); } }}
                      placeholder="Search leads by name or phone..." aria-expanded={leadListOpen} aria-invalid={!!newErrors.lead_id}
                      className={`w-full px-3 py-2.5 border rounded-lg text-sm ${newErrors.lead_id ? 'border-red-500' : ''}`} />
                    {leadListOpen && (
                    <div className="absolute z-10 mt-1 w-full bg-white border rounded-lg shadow-lg max-h-48 overflow-y-auto">
                      {leadSearchLoading ? (
                        <p className="px-3 py-2 text-xs text-gray-400">Searching...</p>
                      ) : leadOptions.length === 0 ? (
                        <p className="px-3 py-2 text-xs text-gray-400">No leads found</p>
                      ) : leadOptions.map(l => (
                        <button key={l.id} type="button"
                          onMouseDown={e => e.preventDefault()}
                          onClick={() => { setNewForm(f => ({ ...f, lead_id: l.id, lead_name: l.name, lead_zone: l })); setLeadSearch(''); setLeadListOpen(false); setNewErrors(er => ({ ...er, lead_id: undefined })); }}
                          className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex items-center justify-between gap-2">
                          <span className="font-medium truncate">{l.name}</span>
                          <span className="text-xs text-gray-400 shrink-0">{l.phone}</span>
                        </button>
                      ))}
                    </div>
                    )}
                  </div>
                )}
                {newErrors.lead_id && <p className="text-xs text-red-500 mt-1">{newErrors.lead_id}</p>}
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Date & Time <span className="text-red-500">*</span></label>
                <DateTimePicker value={newForm.next_followup_at}
                  onChange={v => { setNewForm(f => ({ ...f, next_followup_at: v })); if (newErrors.next_followup_at) setNewErrors(er => ({ ...er, next_followup_at: undefined })); }}
                  className="w-full" />
                <LeadTimeHint value={newForm.next_followup_at} lead={newForm.lead_zone} />
                {newErrors.next_followup_at && <p className="text-xs text-red-500 mt-1">{newErrors.next_followup_at}</p>}
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Type</label>
                <div className="flex gap-2">
                  {['call', 'whatsapp', 'visit', 'demo'].map(t => (
                    <button key={t} type="button" onClick={() => setNewForm(f => ({ ...f, followup_type: t }))}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-medium border transition-colors ${newForm.followup_type === t ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
                      {TYPE_META[t].label}
                    </button>
                  ))}
                </div>
              </div>

              {isBookingType(newForm.followup_type) && (
                <label className="flex items-start gap-2 text-xs text-gray-600 cursor-pointer">
                  <input type="checkbox" checked={newForm.notify_lead !== false}
                    onChange={e => setNewForm(f => ({ ...f, notify_lead: e.target.checked }))}
                    className="w-4 h-4 mt-0.5 rounded" />
                  <span>Send WhatsApp confirmation &amp; reminders to the lead</span>
                </label>
              )}

              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Staff reminder</label>
                <select value={newForm.reminder_minutes} onChange={e => setNewForm(f => ({ ...f, reminder_minutes: e.target.value }))}
                  className="w-full px-3 py-2.5 border rounded-lg text-sm bg-white">
                  <option value="none">No reminder</option>
                  <option value="5">5 minutes before</option>
                  <option value="15">15 minutes before</option>
                  <option value="30">30 minutes before</option>
                  <option value="60">1 hour before</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Notes (optional)</label>
                <input value={newForm.notes} onChange={e => setNewForm(f => ({ ...f, notes: e.target.value }))}
                  placeholder="e.g. Discuss pricing"
                  className="w-full px-3 py-2.5 border rounded-lg text-sm" />
              </div>
            </div>

            <div className="flex gap-2 pt-4">
              <button onClick={() => setNewModal(false)} className="flex-1 px-4 py-2.5 border rounded-lg text-sm font-medium">Cancel</button>
              <button onClick={handleCreateAppointment} disabled={saving}
                className="flex-1 px-4 py-2.5 bg-brand-600 text-white rounded-lg text-sm font-semibold disabled:opacity-60">
                {saving ? 'Saving...' : 'Schedule'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AppointmentsPage;
