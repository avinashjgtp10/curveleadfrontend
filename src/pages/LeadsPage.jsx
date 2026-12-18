import { stageBadgeClass } from '../utils/stageStyles';
import PageLoader from '../components/ui/PageLoader';
import {IMPORT_FIELDS,presetMapping} from '../utils/importPresets';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { DEFAULT_HIDDEN_STAGES, normalizeHiddenStages, withDuplicateHidden, effectiveHiddenStages, createLatestRequest, effectiveSearch, MIN_SEARCH_LENGTH } from '../utils/leadSearch';
import { findDuplicateStage, DUPLICATE_STAGE } from '../utils/duplicateStage';
import { isRequestCancelled } from '../services/queryCache';
import SearchHighlight from '../components/ui/SearchHighlight';
import { sourceLabel } from '../utils/leadData.js';
import { parsePhoneNumberFromString, getCountryCallingCode, getCountries } from 'libphonenumber-js';
import { workspaceCountry } from '../utils/locale';
import { formatDateTime, toDateTimeInput, parseTimestamp } from '../utils/dateTime.js';
import { formatLeadTime, leadZone, countryName, countryFlag } from '../utils/leadTime.js';
import LeadPlaceFields from '../components/lead/LeadPlaceFields.jsx';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { automationAPI, leadAPI, aiAPI, stageAPI, staffAPI, leadImportAPI, statusAPI, followupAPI, integrationsAPI, campaignAPI, authAPI } from '../services/api';
import { useAuth } from '../context/AuthContext';
import LeadDetailPage from './LeadDetailPage';
import WhatsAppBroadcastModal from '../components/lead/WhatsAppBroadcastModal';
import { Plus, Search, Phone, MessageCircle, Trash2, Edit2, Zap, X, ChevronLeft, ChevronRight, Clock, SlidersHorizontal, ChevronDown, ChevronUp, ChevronsUpDown, User, CheckSquare, Square, GitBranch, UserCheck, Upload, FileSpreadsheet, CheckCircle, AlertCircle, Download, Flame, Sun, Snowflake, Settings, Copy, MoreVertical, RotateCcw } from 'lucide-react';
import { computeFollowupHealth, FOLLOWUP_HEALTH_STYLES } from '../utils/followupHealth';
import { useConfirmDialog } from '../components/ui/ConfirmDialog';
import { useToast } from '../components/ui/Toast';
import DatePicker from '../components/ui/DatePicker';
import DateTimePicker from '../components/ui/DateTimePicker';

const scoreColors = {
  hot: 'bg-red-100 text-red-700',
  warm: 'bg-amber-100 text-amber-700',
  cold: 'bg-gray-100 text-gray-600',
};

const scoreIcons = { hot: Flame, warm: Sun, cold: Snowflake };

const timeAgo = (date) => {
  if (!date) return null;
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
};

// Closes whatever the ref is attached to when a mousedown lands outside it.
const useClickOutside = (ref, onOutside) => {
  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onOutside();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [ref, onOutside]);
};

// Custom filter dropdown that always opens downward — a native <select> can
// flip upward and overlap the tabs above when there isn't room below it.
const FilterDropdown = ({ value, onChange, options, className }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const selected = options.find(o => o.value === value);

  useClickOutside(ref, () => setOpen(false));

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className={`${className} flex items-center justify-between`}>
        <span className="truncate">{selected?.label ?? value}</span>
        <ChevronDown size={14} className="text-gray-600 shrink-0 ml-1" />
      </button>
      {open && (
        <div className="absolute left-0 right-0 top-full mt-1 z-20 bg-white border border-gray-200 rounded-lg shadow-lg max-h-60 overflow-y-auto">
          {options.map(o => (
            <div
              key={o.value}
              onClick={() => { onChange(o.value); setOpen(false); }}
              className={`px-3 py-2 text-sm cursor-pointer hover:bg-gray-100 ${o.value === value ? 'bg-gray-100 font-semibold text-gray-900' : 'text-gray-700'}`}>
              {o.label}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const EMPTY_FILTERS = { metric:'',from:'',to:'',activity:'',include_all_stages:'', search: '', stage: '', lead_status: '', source: '', score: '', followup_health: '', sla_status: '', assigned_to: '', country: '', date_field: '', date_from: '', date_to: '' };
const FOLLOWUP_HEALTH_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'good', label: '🟢 Good' },
  { value: 'delayed', label: '🟡 Delayed' },
  { value: 'missed', label: '🔴 Missed' },
  { value: 'critical', label: '🚨 Critical' },
];
const SLA_STATUS_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'uncontacted', label: 'Uncontacted' },
  { value: 'new', label: '🟢 New' },
  { value: 'sla_risk', label: '🟡 SLA Risk' },
  { value: 'sla_breached', label: '🔴 SLA Breached' },
  { value: 'missed_lead', label: '🚨 Missed Lead' },
  { value: 'responded_5min', label: '✅ Responded ≤5 min' },
];
// Six columns by default (name + phone, source, stage, follow-up health, owner,
// created); the rest are one click away in the column picker.
const LEADS_COLUMNS = [
  { key: 'lead_id', label: 'Lead ID', defaultOn: false },
  { key: 'date', label: 'Created', defaultOn: true },
  { key: 'phone', label: 'Phone (own column)', defaultOn: false },
  { key: 'location', label: 'City', defaultOn: true },
  { key: 'country', label: 'Country', defaultOn: true },
  { key: 'source', label: 'Source', defaultOn: true },
  { key: 'campaign', label: 'Campaign', defaultOn: true },
  { key: 'score', label: 'Score', defaultOn: false },
  { key: 'stage', label: 'Stage', defaultOn: true },
  { key: 'status', label: 'Status', defaultOn: false },
  { key: 'followup_health', label: 'Follow-up health', defaultOn: true },
  { key: 'assigned_to', label: 'Owner', defaultOn: true },
];
// Country picker for Add lead; the workspace's own country is listed first.
const PHONE_COUNTRIES = ['IN', 'AE', 'SA', 'QA', 'OM', 'KW', 'BH', 'US', 'GB', 'CA', 'AU', 'SG', 'MY', 'NP', 'LK', 'BD'];
// Every country for the Leads filter: the common ones first, then the rest A-Z.
const FILTER_COUNTRIES = [...PHONE_COUNTRIES, ...getCountries().filter(c => !PHONE_COUNTRIES.includes(c)).sort((a, b) => countryName(a).localeCompare(countryName(b)))]
  .map(c => ({ value: c, label: `${countryFlag(c)} ${countryName(c)}${c === 'AE' ? ' (Dubai, Abu Dhabi)' : ''}`.trim() }));
const LEADS_COLUMNS_STORAGE_KEY = 'leadsTableVisibleColumns.v3';
const LEGACY_LEADS_COLUMNS_STORAGE_KEY = 'leadsTableVisibleColumns.v2';
const loadVisibleColumns = () => {
  const defaults = Object.fromEntries(LEADS_COLUMNS.map(c => [c.key, c.defaultOn]));
  try {
    const saved = JSON.parse(localStorage.getItem(LEADS_COLUMNS_STORAGE_KEY));
    if (saved && typeof saved === 'object') return { ...defaults, ...saved };
    const legacy = JSON.parse(localStorage.getItem(LEGACY_LEADS_COLUMNS_STORAGE_KEY));
    if (legacy && typeof legacy === 'object') return { ...defaults, ...legacy, location: true, campaign: true };
  } catch { /* ignore invalid/missing value */ }
  return defaults;
};
const LEADS_HIDDEN_STAGES_STORAGE_KEY = 'leadsHiddenStages';
const loadHiddenStages = (key) => {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(saved)) return normalizeHiddenStages(saved);
  } catch { /* ignore invalid/missing value */ }
  return [...DEFAULT_HIDDEN_STAGES];
};
const SLA_STATUS_LABELS = {
  uncontacted: 'Uncontacted',
  new: 'New',
  sla_risk: 'SLA Risk',
  sla_breached: 'SLA Breached',
  missed_lead: 'Missed Lead',
  responded_5min: 'Responded ≤5 min',
};
// One line: "Today 3:30 pm · 3h late", "Tomorrow 10:00 am", "8 Oct, 4:00 pm".
// Shown in the LEAD's own time and calendar day (the follow-up carries lead_timezone), with the zone named: "Tomorrow 10:00 am IST".
const dueLabel = (iso, lead) => {
  if (!iso) return '—';
  const zone = leadZone(lead);
  const due = new Date(iso), now = new Date();
  const day = (d) => Date.parse(`${toDateTimeInput(d, zone.timezone).slice(0, 10)}T00:00:00Z`);
  const diffDays = Math.round((day(due) - day(now)) / 86400000);
  const time = formatLeadTime(iso, lead, { dateStyle: undefined, timeStyle: undefined, hour: 'numeric', minute: '2-digit' });
  const when = diffDays === 0 ? `Today ${time}` : diffDays === 1 ? `Tomorrow ${time}` : diffDays === -1 ? `Yesterday ${time}`
    : formatLeadTime(iso, lead, { dateStyle: undefined, timeStyle: undefined, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const lateMs = now - due;
  if (lateMs <= 0) return when;
  const mins = Math.round(lateMs / 60000);
  const late = mins < 60 ? `${mins}m` : mins < 1440 ? `${Math.round(mins / 60)}h` : `${Math.round(mins / 1440)}d`;
  return `${when} · ${late} late`;
};
const EMPTY_FU_FILTERS = { search: '', type: '', date_from: '', date_to: '', scope: '', category: '' };

const getQueryConfig = (search, state = {}) => {
  const routeState = state || {};
  const params = new URLSearchParams(search);
  const view = params.get('view') || routeState.view || 'list';
  const filters = { ...EMPTY_FILTERS };
  const fuFilters = { ...EMPTY_FU_FILTERS };
  const sortState = { sort: params.get('sort') || '', dir: params.get('dir') || '' };
  const openLeadId = routeState.openLeadId || params.get('open') || null;
  const leadSequence = routeState.leadSequence || null;

  Object.keys(filters).forEach(key => {
    const value = params.get(key);
    if (value !== null) filters[key] = value;
  });
  if ((filters.date_from || filters.date_to) && !params.get('date_field')) filters.date_field = 'created_at';

  Object.keys(fuFilters).forEach(key => {
    const value = params.get(key);
    if (value !== null) fuFilters[key] = value;
  });

  return { view, filters, fuFilters, sortState, openLeadId, leadSequence };
};

const isSameLocalDay = (value,day) => !!value && toDateTimeInput(value).slice(0,10)===day;

const filterFollowupsForScope = (items, filters) => {
  const today = filters.date_from || toDateTimeInput(new Date()).slice(0,10);

  return items.filter(f => {
    if (filters.scope === 'critical' && parseTimestamp(f.next_followup_at)?.getTime() >= Date.now()-120*3600000) return false;
    if (filters.scope === 'today' && !isSameLocalDay(f.next_followup_at, today)) return false;
    if (filters.scope === 'overdue' && parseTimestamp(f.next_followup_at) >= new Date()) return false;
    if (filters.category === 'followup' && f.followup_type === 'demo') return false;
    return true;
  });
};

const getFollowupApiFilters = ({ scope, category, ...apiFilters }) => apiFilters;

const compactParams = (params) => Object.fromEntries(
  Object.entries(params).filter(([, value]) => value !== '' && value !== null && value !== undefined)
);

const SortTh = ({ sortKey, label, sortState, onSort, align = 'left', sticky = false }) => {
  const active = sortState.sort === sortKey;
  const Icon = active ? (sortState.dir === 'asc' ? ChevronUp : ChevronDown) : ChevronsUpDown;
  return (
    <th className={`px-3 py-3 text-${align} ${sticky ? 'sticky left-0 z-[1] bg-white' : ''}`}>
      <button onClick={() => onSort(sortKey)}
        className={`inline-flex items-center gap-1 font-medium whitespace-nowrap hover:text-gray-900 ${active ? 'text-gray-900 font-semibold' : ''}`}>
        {label}
        <Icon size={12} className={active ? 'text-gray-700' : 'text-gray-300'} />
      </button>
    </th>
  );
};

const LeadsPage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const confirm = useConfirmDialog();
  const toast = useToast();
  const queryConfig = getQueryConfig(location.search, location.state);
  const { user, tenant } = useAuth();
  const preferenceKey = `${LEADS_HIDDEN_STAGES_STORAGE_KEY}:${tenant?.id || user?.tenant_id}:${user?.id}`;
  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';
  const [leads, setLeads] = useState([]);
  const [stages, setStages] = useState([]);
  const [stageStatuses, setStageStatuses] = useState({}); // { stageName: [status, ...] }
  const [allStatuses, setAllStatuses] = useState([]);
  const [staff, setStaff] = useState([]);
  const [editingStatusId, setEditingStatusId] = useState(null);
  const [filters, setFilters] = useState(queryConfig.filters);
  const [showFilters, setShowFilters] = useState(Object.values(queryConfig.filters).some(Boolean));
  const [visibleColumns, setVisibleColumns] = useState(loadVisibleColumns);
  const [hiddenStages, setHiddenStages] = useState(() => loadHiddenStages(preferenceKey));
  const [preferencesReady, setPreferencesReady] = useState(false);
  const preferenceOwner = useRef(preferenceKey);
  const [savingHiddenStages, setSavingHiddenStages] = useState(false);
  const [showColumnSettings, setShowColumnSettings] = useState(false);
  const columnSettingsRef = useRef(null);
  const [view, setView] = useState(queryConfig.view);
  const [followups, setFollowups] = useState([]);
  const [fuFilters, setFuFilters] = useState(queryConfig.fuFilters);
  const [sortState, setSortState] = useState(queryConfig.sortState);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, pages: 1 });
  const [searchMode, setSearchMode] = useState('none');
  const [displayedSearch, setDisplayedSearch] = useState('');
  const [loadError, setLoadError] = useState('');
  const requestManager = useRef(null);
  if (!requestManager.current) requestManager.current = createLatestRequest();
  const rawSearch = view === 'followups' ? fuFilters.search : filters.search;
  const debouncedSearch = useDebouncedValue(rawSearch);
  const searchPending = rawSearch !== debouncedSearch;
  const activeSearch = effectiveSearch(debouncedSearch); // under 3 characters the list is not filtered
  const searchTooShort = !!String(rawSearch || '').trim() && String(rawSearch).trim().length < MIN_SEARCH_LENGTH;

  const [editingStageId, setEditingStageId] = useState(null);
  const [editingAssignId, setEditingAssignId] = useState(null);
  const [openActionMenuId, setOpenActionMenuId] = useState(null);
  const [actionMenuPos, setActionMenuPos] = useState({ top: 0, left: 0 });

  useEffect(() => {
    const handler = (e) => {
      if (!e.target.closest('[data-actions-menu]')) setOpenActionMenuId(null);
    };
    const closeMenu = () => setOpenActionMenuId(null);
    document.addEventListener('mousedown', handler);
    window.addEventListener('scroll', closeMenu, true);
    window.addEventListener('resize', closeMenu);
    return () => {
      document.removeEventListener('mousedown', handler);
      window.removeEventListener('scroll', closeMenu, true);
      window.removeEventListener('resize', closeMenu);
    };
  }, []);

  const toggleActionMenu = (id, e) => {
    if (openActionMenuId === id) { setOpenActionMenuId(null); return; }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 176, menuHeight = 118;
    const openUpward = rect.bottom + menuHeight > window.innerHeight;
    setActionMenuPos({
      top: openUpward ? rect.top - menuHeight - 4 : rect.bottom + 4,
      left: Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8),
    });
    setOpenActionMenuId(id);
  };
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkStage, setBulkStage] = useState('');
  const [bulkAssign, setBulkAssign] = useState('');
  const [bulkLoading, setBulkLoading] = useState(false);
  const [showBroadcastModal, setShowBroadcastModal] = useState(false);
  const [sequences, setSequences] = useState([]);
  const [bulkSequence, setBulkSequence] = useState('');
  const [pageSize, setPageSize] = useState(100);
  const PAGE_SIZE_OPTIONS = [100, 200, 300, 400, 500];
  const getDefaultDate = () => { const d = new Date(); d.setSeconds(0, 0); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
  const [newLead, setNewLead] = useState({ name: '', phone: '', email: '', location: '', country: '', state: '', timezone: '', business_name: '', address: '', product: '', source: 'manual', campaign_id: '', notes: '', lead_date: getDefaultDate(), whatsapp_opt_in: false });
  const [newLeadErrors, setNewLeadErrors] = useState({});
  const [addingLead, setAddingLead] = useState(false);
  const newLeadNameRef = useRef(null);
  const newLeadPhoneRef = useRef(null);
  const newLeadEmailRef = useRef(null);
  const [newLeadCountry, setNewLeadCountry] = useState(() => (PHONE_COUNTRIES.includes(workspaceCountry()) ? workspaceCountry() : 'IN'));
  const [campaigns, setCampaigns] = useState([]);

  // Import state
  const [showImport, setShowImport] = useState(false);
  const [importFile, setImportFile] = useState(null);
  const [importPreview, setImportPreview] = useState(null); // { headers, rows }
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [skipInvalidRows, setSkipInvalidRows] = useState(true);
  const [importDragOver, setImportDragOver] = useState(false);

  // Manual Facebook lead sync (mirrors Integrations > Sync Leads, same endpoint)
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [syncStatus, setSyncStatus] = useState('loading');
  const [, setSyncClock] = useState(0);
  useEffect(() => {
    let active = true;
    const refresh = () => document.visibilityState !== 'visible' ? Promise.resolve() : integrationsAPI.facebookSyncStatus().then(({ data }) => { // hidden tabs skip the poll
      if (!active) return;
      setLastSyncedAt(data.last_synced_at ? new Date(data.last_synced_at) : null);
      setSyncStatus(data.configured ? 'connected' : 'disconnected');
    }).catch(() => { if (active) setSyncStatus('unavailable'); });
    refresh();
    const timer = setInterval(() => { setSyncClock(v => v + 1); refresh(); }, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => { active = false; clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, []);

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      const { data } = await integrationsAPI.facebookSyncLeads();
      setLastSyncedAt(data.last_synced_at ? new Date(data.last_synced_at) : null);
      setSyncStatus('connected');
      toast.success(data.message || 'Leads synced.');
      if (data.created) fetchLeads();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  // More Actions dropdown (Export / Import / Duplicates)
  const [showMoreActions, setShowMoreActions] = useState(false);
  const moreActionsRef = useRef(null);
  useEffect(() => {
    const onClick = (e) => { if (moreActionsRef.current && !moreActionsRef.current.contains(e.target)) setShowMoreActions(false); };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  // Duplicate leads state
  const [showDuplicates, setShowDuplicates] = useState(false);
  const [duplicateGroups, setDuplicateGroups] = useState([]);
  const [duplicatesLoading, setDuplicatesLoading] = useState(false);
  const [duplicateKeepChoice, setDuplicateKeepChoice] = useState({}); // { norm_phone: leadId }
  const [mergingPhone, setMergingPhone] = useState(null);
  const [markingPhone, setMarkingPhone] = useState(null);

  // Lost reason modal state
  const [lostReasonModal, setLostReasonModal] = useState({ open: false, leadId: null, newStage: null, reason: '', customReason: '' });
  const closeLostModal = () => setLostReasonModal({ open: false, leadId: null, newStage: null, reason: '', customReason: '' });

  // Lead detail modal state — opened in place so filters/pagination are never lost.
  // Other pages (e.g. Campaign Detail) can deep-link into it via
  // navigate('/leads', { state: { openLeadId, leadSequence } }) — leadSequence is the
  // ordered list of lead IDs from that page's own list, so Prev/Next in the modal walks
  // through the same set the user clicked in from, not this page's unrelated table.
  const [openLeadId, setOpenLeadId] = useState(queryConfig.openLeadId || null);
  const [renderedLeadId, setRenderedLeadId] = useState(null); // stays set during the exit fade
  const [modalEntered, setModalEntered] = useState(false);     // drives enter/exit transition classes
  const [externalSequence, setExternalSequence] = useState(queryConfig.leadSequence || null);
  // True while the modal was opened via a deep link (e.g. from Appointments/Dashboard/
  // Followups navigating here with state.openLeadId) rather than by clicking a row in
  // this page's own table — closing it should then return to that originating page
  // instead of stranding the user on the Leads list.
  const [cameFromDeepLink, setCameFromDeepLink] = useState(!!location.state?.openLeadId);
  const closeTimerRef = useRef(null);
  const closeLeadModal = () => {
    setOpenLeadId(null);
    setExternalSequence(null);
    fetchLeads();
    if (cameFromDeepLink) {
      setCameFromDeepLink(false);
      navigate(-1);
    }
  };

  // Keep the open lead in the address bar (?open=<id>) so it can be shared, bookmarked or
  // reloaded. replaceState: no extra history entries and no router re-parse.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (openLeadId) url.searchParams.set('open', openLeadId); else url.searchParams.delete('open');
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
  }, [openLeadId]);

  useEffect(() => {
    if (openLeadId) {
      clearTimeout(closeTimerRef.current);
      setRenderedLeadId(openLeadId);
      const raf = requestAnimationFrame(() => setModalEntered(true));
      const onKeyDown = (e) => { if (e.key === 'Escape') closeLeadModal(); };
      window.addEventListener('keydown', onKeyDown);
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        cancelAnimationFrame(raf);
        window.removeEventListener('keydown', onKeyDown);
        document.body.style.overflow = prevOverflow;
      };
    } else if (renderedLeadId) {
      setModalEntered(false);
      closeTimerRef.current = setTimeout(() => setRenderedLeadId(null), 200);
      return () => clearTimeout(closeTimerRef.current);
    }
  }, [openLeadId]);

  const leadSequenceIds = externalSequence || leads.map(l => l.id);
  const openLeadIndex = renderedLeadId != null ? leadSequenceIds.indexOf(renderedLeadId) : -1;
  const prevLeadId = openLeadIndex > 0 ? leadSequenceIds[openLeadIndex - 1] : null;
  const nextLeadId = (openLeadIndex >= 0 && openLeadIndex < leadSequenceIds.length - 1) ? leadSequenceIds[openLeadIndex + 1] : null;
  const hasPrev = prevLeadId != null;
  const hasNext = nextLeadId != null;
  const goPrevLead = () => { if (prevLeadId) setOpenLeadId(prevLeadId); };
  const goNextLead = () => { if (nextLeadId) setOpenLeadId(nextLeadId); };

  const appliedHiddenStages = view === 'list' && filters.include_all_stages !== '1' ? effectiveHiddenStages(hiddenStages, filters.stage) : [];
  // Hidden stages are a saved view preference with their own visible toggle, not a filter.
  const activeFilterCount = Object.entries(filters).filter(([k, v]) => !['search', 'date_field', 'from', 'to', 'include_all_stages'].includes(k) && v).length;
  const hidesClosed = ['unqualified', 'lost'].every(st => hiddenStages.includes(st));
  const duplicateStage = findDuplicateStage(stages);
  // Workspaces created before the Duplicate stage existed don't have it yet: create it on first use.
  const ensureDuplicateStage = async () => {
    if (duplicateStage) return duplicateStage;
    const { data } = await stageAPI.create({ name: DUPLICATE_STAGE, color: 'gray', is_won: false, is_lost: false, meta_event_name: '' });
    const created = data?.stage || { name: DUPLICATE_STAGE };
    setStages(prev => [...prev, created]);
    return created;
  };
  const toggleHideClosed = () => saveHiddenStages(hidesClosed
    ? hiddenStages.filter(st => !DEFAULT_HIDDEN_STAGES.includes(st))
    : [...new Set([...hiddenStages, ...DEFAULT_HIDDEN_STAGES])]);
  const toggleColumn = (key) => setVisibleColumns(v => ({ ...v, [key]: !v[key] }));
  const saveHiddenStages = async (value) => {
    if (!preferencesReady || savingHiddenStages) return;
    const previous = hiddenStages;
    const next = normalizeHiddenStages(value);
    requestManager.current.cancel();
    setPage(1); setHiddenStages(next); setSavingHiddenStages(true);
    try { await authAPI.updatePreferences({ hidden_lead_stages: next }); }
    catch { setHiddenStages(previous); toast.error('Could not save hidden stages.'); }
    finally { setSavingHiddenStages(false); }
  };
  const toggleHiddenStage = stageName => {
    const key = stageName.toLowerCase();
    return saveHiddenStages(hiddenStages.includes(key) ? hiddenStages.filter(s => s !== key) : [...hiddenStages, key]);
  };

  useEffect(() => {
    localStorage.setItem(LEADS_COLUMNS_STORAGE_KEY, JSON.stringify(visibleColumns));
  }, [visibleColumns]);
  useEffect(() => {
    if (preferencesReady && preferenceOwner.current === preferenceKey) localStorage.setItem(preferenceKey, JSON.stringify(hiddenStages));
  }, [hiddenStages, preferencesReady, preferenceKey]);
  useEffect(() => {
    let active = true;
    setPreferencesReady(false);
    preferenceOwner.current = preferenceKey;
    authAPI.getPreferences().then(({ data }) => {
      if (!active) return;
      let hidden = normalizeHiddenStages(data?.preferences?.hidden_lead_stages);
      // Once per browser: people who already hide unqualified + lost also hide the new Duplicate stage.
      try {
        const flag = `leadsDuplicateHidden:${preferenceKey}`;
        if (!localStorage.getItem(flag)) {
          localStorage.setItem(flag, '1');
          const upgraded = withDuplicateHidden(hidden);
          if (upgraded !== hidden) { hidden = upgraded; authAPI.updatePreferences({ hidden_lead_stages: upgraded }).catch(() => {}); }
        }
      } catch { /* storage unavailable: keep what was saved */ }
      setHiddenStages(hidden);
    }).catch(() => { if (active) setHiddenStages(loadHiddenStages(preferenceKey)); })
      .finally(() => { if (active) setPreferencesReady(true); });
    return () => { active = false; };
  }, [preferenceKey]);

  useClickOutside(columnSettingsRef, () => setShowColumnSettings(false));

  const routeKey = JSON.stringify([location.search, location.state]);
  const previousRoute = useRef(routeKey);
  useEffect(() => {
    if (previousRoute.current === routeKey) return;
    previousRoute.current = routeKey;
    requestManager.current.cancel();
    const next = getQueryConfig(location.search, location.state);
    setView(next.view);
    setFilters(next.filters);
    setFuFilters(next.fuFilters);
    setSortState(next.sortState);
    setShowFilters(Object.values(next.filters).some(Boolean));
    setPage(1);
    if (next.openLeadId) {
      setOpenLeadId(next.openLeadId);
      setExternalSequence(next.leadSequence || null);
      setCameFromDeepLink(!!location.state?.openLeadId);
    }
  }, [routeKey]);

  // Load stages, statuses & staff once on mount
  useEffect(() => {
    Promise.all([
      stageAPI.getAll().catch(() => ({ data: { stages: [] } })),
      staffAPI.getAll().catch(() => ({ data: { staff: [] } })),
      statusAPI.byStage().catch(() => ({ data: { stages: [] } })),
      campaignAPI.getAll().catch(() => ({ data: { campaigns: [] } })),
    ]).then(([stagesRes, staffRes, statusRes, campaignsRes]) => {
      setStages(stagesRes.data.stages || []);
      setStaff(staffRes.data.staff || []);
      setCampaigns(campaignsRes.data.campaigns || []);
      const byStage = {};
      const all = [];
      for (const s of (statusRes.data.stages || [])) {
        byStage[s.name?.toLowerCase()] = s.statuses || [];
        all.push(...(s.statuses || []));
      }
      setStageStatuses(byStage);
      setAllStatuses(all);
    });
  }, []);

  const activeDates = view === 'followups' ? fuFilters : filters;
  const dateRangeInvalid = !!(activeDates.date_from && activeDates.date_to && activeDates.date_from > activeDates.date_to);

  const requestKey = JSON.stringify([preferenceKey, view, { ...filters, search: activeSearch }, { ...fuFilters, search: activeSearch }, page, pageSize, sortState, appliedHiddenStages]);
  useEffect(() => {
    if (preferencesReady && !searchPending) fetchLeads();
    return () => requestManager.current.cancel();
  }, [requestKey, preferencesReady, searchPending]);

  // `silent` is the background refresh: no spinner, selection kept, and failures stay quiet.
  const fetchLeads = async (silent = false) => {
    silent = silent === true;
    if (!preferencesReady || searchPending) return;
    if (dateRangeInvalid) { setLoading(false); return; }
    const request = requestManager.current.begin();
    if (!silent) { setSelectedIds(new Set()); setLoading(true); setLoadError(''); }
    try {
      if (view === 'followups') {
        const currentFilters = { ...fuFilters, search: activeSearch };
        const res = await leadAPI.getFollowupsToday(compactParams(getFollowupApiFilters(currentFilters)), { signal: request.signal });
        if (!request.isCurrent()) return;
        setFollowups(filterFollowupsForScope(res.data.followups || [], currentFilters));
        setSearchMode('none');
      } else {
        const limit = view === 'pipeline' ? 500 : pageSize;
        const params = compactParams({ ...filters, search: activeSearch, ...sortState, page, limit, hide_stages: appliedHiddenStages.join(',') });
        const res = await leadAPI.getAll(params, { signal: request.signal });
        if (!request.isCurrent()) return;
        const incoming = res.data.leads || [];
        if (silent && page === 1) {
          const known = new Set(leadsRef.current.map(l => l.id));
          const added = incoming.filter(l => !known.has(l.id)).length;
          if (added && known.size) toast.info(`${added} new lead${added > 1 ? 's' : ''} added`);
        }
        setLeads(incoming);
        setSearchMode(res.data.search_mode || 'none');
        const pages = res.data.pagination?.pages || 1;
        setPagination({ total: res.data.pagination?.total || 0, pages });
        if (page > pages) setPage(pages); // e.g. the last lead on the last page was deleted
      }
      setDisplayedSearch(activeSearch);
    } catch (error) {
      if (!silent && request.isCurrent() && !isRequestCancelled(error)) {
        setLoadError(error.response?.data?.error || 'Could not load leads. Please retry.');
        // Don't leave the previous filter's rows on screen beside an error: they would look like this filter's results.
        if (view === 'followups') setFollowups([]); else { setLeads([]); setPagination({ total: 0, pages: 1 }); }
      }
    } finally { if (request.isCurrent()) setLoading(false); }
  };

  const loadData = () => fetchLeads();

  // New leads (e.g. from the SalonOx Book Demo form) appear on their own: refresh every 15 seconds and when the
  // tab is shown again. It pauses while someone is selecting, editing or has a lead or form open, so the list
  // never changes under their hands.
  const leadsRef = useRef([]); leadsRef.current = leads;
  const autoRefreshRef = useRef(null);
  autoRefreshRef.current = () => {
    if (document.visibilityState !== 'visible' || loading) return;
    if (selectedIds.size || openActionMenuId || editingStatusId || editingStageId || editingAssignId || showAddModal || openLeadId) return;
    fetchLeads(true);
  };
  useEffect(() => {
    const tick = () => autoRefreshRef.current?.();
    const timer = setInterval(tick, 15000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
  }, []);

  const handleCompleteFollowup = async (id) => {
    try { await followupAPI.complete(id, { outcome: 'Completed' }); fetchLeads(); }
    catch (e) { toast.error('Failed to mark follow-up as done'); }
  };

  const handleFilterChange = (updater) => { requestManager.current.cancel(); setPage(1); setFilters(updater); };
  const handleSort = (key) => {
    setPage(1);
    setSortState(prev => prev.sort === key
      ? { sort: key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
      : { sort: key, dir: 'asc' });
  };
  // Hidden stages are a saved preference with their own toggle, so clearing filters leaves them alone.
  const clearFilters = () => handleFilterChange({ ...EMPTY_FILTERS });

  const pageNumbers = () => {
    const t = pagination.pages;
    if (t <= 7) return Array.from({ length: t }, (_, i) => i + 1);
    if (page <= 4) return [1, 2, 3, 4, 5, '…', t];
    if (page >= t - 3) return [1, '…', t - 4, t - 3, t - 2, t - 1, t];
    return [1, '…', page - 1, page, page + 1, '…', t];
  };

  // "3 follow-ups due today or overdue" — pluralise the noun, not the end of the sentence.
  const followupSummary = (n) => {
    const noun = n === 1 ? 'follow-up' : 'follow-ups';
    return fuFilters.scope === 'today' ? `${n} ${noun} due today`
      : fuFilters.scope === 'overdue' ? `${n} overdue ${noun}`
      : `${n} ${noun} due today or overdue`;
  };

  const downloadTemplate = async () => {
    try {
      const { data } = await leadImportAPI.downloadTemplate();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      a.download = 'curvelead_import_template.xlsx';
      a.click();
    } catch {
      toast.error('Failed to download template.');
    }
  };

  const [previewing,setPreviewing]=useState(false);
  const [importCheck,setImportCheck]=useState(null),[importMapping,setImportMapping]=useState({}),[importHeaders,setImportHeaders]=useState([]);
  const importVersion=useRef(0);
  const previewImport=async(file,mapping)=>{
    const version=++importVersion.current;setImportCheck(null);setPreviewing(true);
    try{const {data}=await leadImportAPI.import(file,{dryRun:true,mapping});if(version!==importVersion.current)return;setImportCheck(data);setImportHeaders(data.headers);setImportMapping(data.mapping);}
    catch(e){if(version===importVersion.current)toast.error(e.response?.data?.error||'Preview failed.');}
    finally{if(version===importVersion.current)setPreviewing(false);}
  };
  const handleImportFile = (file) => {
    if (!file) return;
    const allowed = /\.(csv|xlsx|xls)$/i.test(file.name);
    if (!allowed) return toast.error('Only CSV (.csv) and Excel (.xlsx, .xls) files allowed.');
    setImportFile(file);
    setImportResult(null);
    setImportPreview(null);setImportMapping({});setImportHeaders([]);
    previewImport(file);
  };

  const handleImport = async (forceSkip = false) => {
    if (!importFile) return;
    setImporting(true);
    try {
      // Rows with a bad phone number are skipped (and listed afterwards) unless the person
      // unticked "skip invalid rows", in which case the file is refused whole.
      const { data } = await leadImportAPI.import(importFile,{mapping:importMapping,skipInvalid:forceSkip === true || skipInvalidRows});
      setImportResult(data);
      setImportFile(null);
      setImportPreview(null);
      fetchLeads();
    } catch (e) {
      const d = e.response?.data;
      setImportResult({ error: d?.error || 'Import failed. Please check your file.', rows: d?.errors || [], canSkip: !!d?.can_skip, invalidCount: d?.invalid_count || 0 });
    } finally {
      setImporting(false);
    }
  };

  const closeImport = () => {
    importVersion.current++;setPreviewing(false);setImportCheck(null);setImportMapping({});setImportHeaders([]);
    setShowImport(false);
    setImportFile(null);
    setImportPreview(null);
    setImportResult(null);
  };

  // Leaving the form with something typed asks first, so a stray click doesn't lose it.
  const closeAddModal = async () => {
    const typed = ['name', 'phone', 'email', 'location', 'business_name', 'address', 'notes'].some(k => String(newLead[k] || '').trim());
    if (typed && !await confirm({ title: 'Discard this lead?', message: "What you've typed will be lost.", confirmText: 'Discard' })) return;
    setShowAddModal(false);
    setNewLeadErrors({});
  };

  // Show the "this mobile number already exists" validation inline under the phone field.
  const DUPLICATE_PHONE_MESSAGE = 'This mobile number already exists.';
  const showDuplicatePhone = () => setNewLeadErrors(er => ({ ...er, phone: DUPLICATE_PHONE_MESSAGE }));

  // Runs when the user leaves the phone field, so a duplicate is flagged before they fill in the rest.
  // The server re-checks on save, so a failure here is harmless.
  const checkPhoneDuplicate = async () => {
    const raw = newLead.phone.trim();
    if (!raw) return;
    const parsed = parsePhoneNumberFromString(raw, { defaultCountry: newLeadCountry });
    if (!parsed?.isValid()) return; // the normal phone validation reports this on save
    try {
      const { data } = await leadAPI.checkDuplicate(parsed.number);
      if (data.duplicate) showDuplicatePhone();
    } catch { /* ignore */ }
  };

  // handleAdd({ asDuplicate: true }) saves the lead anyway, in the Duplicate stage (no welcome message, alerts or automation).
  const handleAdd = async (opts) => {
    const asDuplicate = opts?.asDuplicate === true;
    // All errors at once, whitespace trimmed, focus on the first problem field.
    const errors = {};
    const lead = { ...newLead, name: newLead.name.trim(), email: newLead.email.trim() };
    if (!lead.name) errors.name = 'Name is required';
    if (!newLead.phone.trim()) errors.phone = 'Phone is required';
    else if (/[a-z]/i.test(newLead.phone)) errors.phone = 'Use digits only (spaces and + are fine).';
    else {
      const parsed = parsePhoneNumberFromString(newLead.phone.trim(), { defaultCountry: newLeadCountry });
      if (!parsed?.isValid()) errors.phone = `That isn't a valid ${newLeadCountry} number. Check the digits or the country code.`;
      else lead.phone = parsed.number;
    }
    if (lead.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(lead.email)) errors.email = 'Enter a valid email address, like name@example.com';
    setNewLeadErrors(errors);
    if (Object.keys(errors).length > 0) {
      const ref = errors.name ? newLeadNameRef : errors.phone ? newLeadPhoneRef : newLeadEmailRef;
      ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      ref.current?.focus();
      return;
    }
    if (addingLead) return; // a double click must not send two requests
    setAddingLead(true);
    try {
      if (asDuplicate) await ensureDuplicateStage();
      await leadAPI.create(asDuplicate ? { ...lead, mark_as_duplicate: true } : lead);
      if (asDuplicate) toast.success('Added as a duplicate.');
      setShowAddModal(false);
      setNewLead({ name: '', phone: '', email: '', location: '', country: '', state: '', timezone: '', business_name: '', address: '', product: '', source: 'manual', campaign_id: '', notes: '', lead_date: getDefaultDate(), whatsapp_opt_in: false });
      setNewLeadErrors({});
      loadData();
    } catch (e) {
      if (e.response?.status === 409 && e.response.data?.code === 'DUPLICATE_LEAD') {
        // Same mobile number already exists: nothing is saved; explain it inline on the phone field.
        showDuplicatePhone();
        newLeadPhoneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        newLeadPhoneRef.current?.focus();
      } else {
        toast.error(e.response?.data?.error || e.message || 'Failed');
      }
    } finally { setAddingLead(false); }
  };

  const handleDelete = async (id) => {
    const ok = await confirm({ title: 'Delete this lead?' });
    if (!ok) return;
    try { await leadAPI.delete(id); loadData(); } catch (e) { toast.error('Failed'); }
  };

  const handleAIScore = async (id) => {
    try {
      await aiAPI.scoreLead(id);
      loadData();
    } catch (e) { toast.error(e.response?.data?.error || 'AI scoring failed'); }
  };

  const handleStageChange = async (leadId, newStage) => {
    setEditingStageId(null);
    const stageObj = stages.find(s => s.name.toLowerCase() === newStage.toLowerCase());
    if (stageObj?.is_lost) {
      setLostReasonModal({ open: true, leadId, newStage, reason: '', customReason: '' });
      return;
    }
    try {
      await leadAPI.update(leadId, { stage: newStage, lead_status: '' });
      setLeads(prev => prev.map(l => l.id === leadId ? { ...l, stage: newStage, lead_status: '' } : l));
    } catch (e) { toast.error('Failed to update stage'); }
  };

  const confirmLostStage = async () => {
    const finalReason = lostReasonModal.reason === 'Other'
      ? (lostReasonModal.customReason || 'Other')
      : lostReasonModal.reason;
    if (!finalReason) return;
    try {
      await leadAPI.update(lostReasonModal.leadId, {
        stage: lostReasonModal.newStage, lead_status: '', lost_reason: finalReason,
      });
      setLeads(prev => prev.map(l => l.id === lostReasonModal.leadId
        ? { ...l, stage: lostReasonModal.newStage, lead_status: '' }
        : l
      ));
      closeLostModal();
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to update stage'); }
  };

  const handleExport = async () => {
    try {
      const params = Object.fromEntries(
        Object.entries({...filters,search:activeSearch,hide_stages:appliedHiddenStages.join(',')}).filter(([, v]) => v)
      );
      const response = await leadAPI.export(params);
      const blob = response.data instanceof Blob
        ? response.data
        : new Blob([response.data], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `leads_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Export error:', err);
      // If server returned an error as blob, read it as text to surface the real message
      if (err.response?.data instanceof Blob) {
        const text = await err.response.data.text().catch(() => '');
        try { const parsed = JSON.parse(text); toast.error('Export failed: ' + (parsed.error || text)); return; } catch {}
        toast.error('Export failed: ' + (text || err.message));
      } else {
        toast.error('Export failed: ' + (err.response?.data?.error || err.message || 'Unknown error'));
      }
    }
  };

  const handleStatusChange = async (leadId, newStatus) => {
    setEditingStatusId(null);
    try {
      await leadAPI.update(leadId, { lead_status: newStatus });
      setLeads(prev => prev.map(l => l.id === leadId ? { ...l, lead_status: newStatus } : l));
    } catch (e) { toast.error('Failed to update status'); }
  };

  const handleAssignChange = async (leadId, staffId) => {
    setEditingAssignId(null);
    try {
      await leadAPI.update(leadId, { assigned_to: staffId || null });
      const member = staff.find(s => s.id === staffId);
      setLeads(prev => prev.map(l => l.id === leadId
        ? { ...l, assigned_to: staffId || null, assigned_to_name: member?.name || null }
        : l
      ));
    } catch (e) { toast.error('Failed to update assignment'); }
  };

  const toggleSelect = (id) => setSelectedIds(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const toggleSelectAll = () => {
    if (selectedIds.size === leads.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(leads.map(l => l.id)));
    }
  };

  const clearSelection = () => { setSelectedIds(new Set()); setBulkStage(''); setBulkAssign(''); };

  const handleBulkStage = async (stage) => {
    if (!stage || !selectedIds.size) return;
    if (stages.find(s => s.name.toLowerCase() === stage)?.is_lost) {
      setBulkStage('');
      toast.error('Move leads to a lost stage one at a time so a lost reason can be recorded.');
      return;
    }
    setBulkLoading(true);
    try {
      await leadAPI.bulkUpdate({ ids: [...selectedIds], stage });
      clearSelection();
      loadData();
    } catch (e) { setBulkStage(''); toast.error(e.response?.data?.error || 'Failed to change stage'); }
    finally { setBulkLoading(false); }
  };

  const handleBulkAssign = async (staffId) => {
    setBulkLoading(true);
    try {
      await leadAPI.bulkUpdate({ ids: [...selectedIds], assigned_to: staffId || null });
      clearSelection();
      loadData();
    } catch (e) { setBulkAssign(''); toast.error(e.response?.data?.error || 'Failed to assign leads'); }
    finally { setBulkLoading(false); }
  };

  useEffect(() => {
    automationAPI.getSequences()
      .then(({ data }) => setSequences((data.sequences || []).filter(sq => sq.is_active && sq.steps?.length)))
      .catch(() => {});
  }, []);

  const handleBulkSequence = async (sequenceId) => {
    if (!sequenceId || !selectedIds.size) return;
    const name = sequences.find(sq => sq.id === sequenceId)?.name;
    const ok = await confirm({ title: `Apply "${name}" to ${selectedIds.size} lead${selectedIds.size > 1 ? 's' : ''}?`, message: 'Leads already enrolled in this sequence, opted out, or marked unresponsive are skipped.', confirmText: 'Apply', destructive: false });
    if (!ok) { setBulkSequence(''); return; }
    setBulkLoading(true);
    try {
      const { data } = await automationAPI.enrollBulk([...selectedIds], sequenceId);
      toast.success(`Enrolled ${data.enrolled} lead${data.enrolled === 1 ? '' : 's'}${data.skipped ? `, ${data.skipped} skipped` : ''}.`);
      clearSelection();
      setBulkSequence('');
      loadData();
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to apply sequence'); setBulkSequence(''); }
    finally { setBulkLoading(false); }
  };

  const handleBulkDelete = async () => {
    const ok = await confirm({ title: `Delete ${selectedIds.size} lead${selectedIds.size > 1 ? 's' : ''}?` });
    if (!ok) return;
    setBulkLoading(true);
    try {
      await leadAPI.bulkDelete([...selectedIds]);
      clearSelection();
      loadData();
    } catch (e) { toast.error('Failed'); }
    finally { setBulkLoading(false); }
  };

  const openDuplicates = async () => {
    setShowDuplicates(true);
    setDuplicatesLoading(true);
    try {
      const { data } = await leadAPI.findDuplicates();
      setDuplicateGroups(data.groups || []);
      // The oldest lead is always retained, matching the merge API.
      const defaults = {};
      for (const g of data.groups || []) {
        defaults[g.norm_phone] = g.leads[0].id;
      }
      setDuplicateKeepChoice(defaults);
    } catch (e) {
      toast.error(e.response?.data?.error || 'Failed to load duplicate leads.');
    } finally {
      setDuplicatesLoading(false);
    }
  };

  const handleMergeGroup = async (group) => {
    const keepId = duplicateKeepChoice[group.norm_phone];
    const removeIds = group.leads.map(l => l.id).filter(id => id !== keepId);
    if (!removeIds.length) return;
    const ok = await confirm({
      title: `Merge ${removeIds.length} duplicate lead${removeIds.length > 1 ? 's' : ''}?`,
      message: 'Notes, calls and follow-ups will be carried over; duplicate records will be deleted.',
      confirmText: 'Merge',
    });
    if (!ok) return;

    setMergingPhone(group.norm_phone);
    try {
      await leadAPI.mergeDuplicates(keepId, removeIds);
      setDuplicateGroups(prev => prev.filter(g => g.norm_phone !== group.norm_phone));
      loadData();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Failed to merge duplicates.');
    } finally {
      setMergingPhone(null);
    }
  };

  // Keep the selected lead as it is and move the others to the Duplicate stage instead of merging them away.
  const handleMarkGroupDuplicate = async (group) => {
    const keepId = duplicateKeepChoice[group.norm_phone];
    const markIds = group.leads.map(l => l.id).filter(id => id !== keepId);
    if (!markIds.length) return;
    const ok = await confirm({
      title: `Mark ${markIds.length} lead${markIds.length > 1 ? 's' : ''} as duplicate?`,
      message: 'They move to the Duplicate stage, are hidden from the main list and get no automated messages. Nothing is deleted.',
      confirmText: 'Mark as duplicate',
    });
    if (!ok) return;
    setMarkingPhone(group.norm_phone);
    try {
      const dupStage = await ensureDuplicateStage();
      await leadAPI.bulkUpdate({ ids: markIds, stage: dupStage.name });
      setDuplicateGroups(prev => prev.filter(g => g.norm_phone !== group.norm_phone));
      loadData();
    } catch (e) {
      toast.error(e.response?.data?.error || 'Failed to mark duplicates.');
    } finally {
      setMarkingPhone(null);
    }
  };

  const selectClass = "h-10 w-full appearance-none bg-white border border-gray-200 rounded-lg px-3 text-sm font-medium text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent";
  const inputClass = "h-10 w-full bg-white border border-gray-200 rounded-lg px-3 text-sm font-medium text-gray-700 placeholder:text-gray-600 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent";

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase text-brand-600">Global lead workspace</p>
          <p className="mt-1 text-xs text-gray-600">
            {syncStatus === 'loading' ? 'Checking Facebook sync status…' : syncStatus === 'unavailable' ? 'Facebook sync status unavailable' : syncStatus === 'disconnected' ? 'Facebook is not connected' : lastSyncedAt ? `Facebook leads last synced ${timeAgo(lastSyncedAt)}` : 'Facebook leads have not synced yet'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handleManualSync} disabled={syncing} title="Pull latest leads from Facebook" aria-label="Sync leads from Facebook"
            className="inline-flex items-center gap-2 border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 rounded-lg disabled:opacity-50">
            <RotateCcw size={15} className={syncing ? 'animate-spin' : ''} />
            <span className="hidden sm:inline">{syncing ? 'Syncing…' : 'Sync leads'}</span>
          </button>
          <div className="relative" ref={moreActionsRef}>
            <button onClick={() => setShowMoreActions(v => !v)}
              className="inline-flex items-center gap-2 border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 rounded-lg">
              More <ChevronDown size={15} className={`transition-transform ${showMoreActions ? 'rotate-180' : ''}`} />
            </button>
            {showMoreActions && (
              <div className="absolute right-0 z-30 mt-1.5 w-52 bg-white border border-gray-100 rounded-lg shadow-lg py-1">
                <button onClick={() => { setShowMoreActions(false); handleExport(); }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-gray-700 hover:bg-gray-50">
                  <Download size={15} /> Export
                </button>
                {isAdmin && (
                  <button onClick={() => { setShowMoreActions(false); setShowImport(true); }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-gray-700 hover:bg-gray-50">
                    <Upload size={15} /> Import CSV
                  </button>
                )}
                {isAdmin && (
                  <button onClick={() => { setShowMoreActions(false); openDuplicates(); }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-gray-700 hover:bg-gray-50">
                    <Copy size={15} /> Duplicates
                  </button>
                )}
              </div>
            )}
          </div>
          <button onClick={() => { setShowAddModal(true); setNewLeadErrors({}); }}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700">
            <Plus size={18} /> Add lead
          </button>
        </div>
      </div>

      <div className="bg-white shadow-sm">
        {/* Tabs */}
        <div className="flex flex-wrap border-b border-gray-200 px-5">
          {[
            { id: 'list', label: 'All Leads' },
            { id: 'pipeline', label: 'Pipeline' },
            { id: 'followups', label: 'Follow Ups' },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => { setView(tab.id); setPage(1); }}
              className={`mr-7 border-b-2 py-4 text-sm font-extrabold ${view === tab.id ? 'border-gray-900 text-gray-950' : 'border-transparent text-gray-900 hover:text-brand-700'}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Follow-ups filter bar */}
        {view === 'followups' && (
          <div className="flex flex-wrap items-center gap-3 p-4 border-b border-gray-100">
            <div className="relative min-w-[220px] flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-600" />
              <input type="text" placeholder="Search by name or phone..."
                value={fuFilters.search} onChange={e => { requestManager.current.cancel(); setFuFilters(f => ({ ...f, search: e.target.value })); }}
                className={`${inputClass} pl-9`} />
            </div>
            <select value={fuFilters.type} onChange={e => setFuFilters(f => ({ ...f, type: e.target.value }))}
              className="h-10 appearance-none bg-white border border-gray-200 rounded-lg px-3 text-sm font-medium text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-500 min-w-[150px]">
              <option value="">All types</option>
              <option value="call">Call</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="visit">Visit</option>
              <option value="email">Email</option>
              <option value="demo">Demo</option>
            </select>
            <DatePicker value={fuFilters.date_from}
              onChange={v => setFuFilters(f => ({ ...f, date_from: v }))}
              className="w-36" />
            <span className="text-gray-600 text-sm">–</span>
            <DatePicker value={fuFilters.date_to}
              onChange={v => setFuFilters(f => ({ ...f, date_to: v }))}
              className="w-36" />
            {(fuFilters.search || fuFilters.type || fuFilters.date_from || fuFilters.date_to || fuFilters.scope || fuFilters.category) && (
              <button onClick={() => setFuFilters(EMPTY_FU_FILTERS)}
                className="h-10 px-3 flex items-center gap-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 rounded-lg border border-gray-200">
                <X size={13} /> Clear
              </button>
            )}
          </div>
        )}

        {/* Main filter bar */}
        {view !== 'followups' && (
          <div className="border-b border-gray-100">
            {/* Search row */}
            <div className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="relative w-full sm:flex-1 sm:max-w-sm">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-600" />
                <input type="text" placeholder="Name, phone or lead ID (min. 3 characters)"
                  value={filters.search} onChange={e => handleFilterChange(f => ({ ...f, search: e.target.value }))}
                  className={`${inputClass} pl-9`} />
              </div>
              <button
                onClick={() => setShowFilters(v => !v)}
                className={`inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm font-semibold transition-colors ${showFilters || activeFilterCount > 0 ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-gray-600 border-gray-200 hover:border-brand-400 hover:text-brand-600'}`}
              >
                <SlidersHorizontal size={15} />
                Filters
                {activeFilterCount > 0 && (
                  <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${showFilters ? 'bg-white text-brand-600' : 'bg-brand-600 text-white'}`}>
                    {activeFilterCount}
                  </span>
                )}
                <ChevronDown size={14} className={`transition-transform ${showFilters ? 'rotate-180' : ''}`} />
              </button>
              {activeFilterCount > 0 && (
                <button onClick={clearFilters}
                  className="h-10 px-3 flex items-center gap-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 rounded-lg border border-gray-200">
                  <X size={13} /> Clear filters
                </button>
              )}
              {view === 'list' && (
              <div className="relative ml-auto" ref={columnSettingsRef}>
                <button
                  onClick={() => setShowColumnSettings(v => !v)}
                  title="Leads settings"
                  className={`inline-flex items-center gap-2 h-10 px-3 rounded-lg border text-sm font-semibold transition-colors ${showColumnSettings ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-gray-600 border-gray-200 hover:border-brand-400 hover:text-brand-600'}`}
                >
                  <Settings size={15} />
                </button>
                {showColumnSettings && (
                  <div className="absolute right-0 top-12 w-56 bg-white rounded-xl shadow-xl border z-50 overflow-hidden">
                    <div className="px-4 py-3 border-b">
                      <h3 className="font-semibold text-sm">Table columns</h3>
                    </div>
                    <div className="p-2 max-h-80 overflow-y-auto">
                      {LEADS_COLUMNS.map(col => (
                        <label key={col.key} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-gray-50 cursor-pointer text-sm text-gray-700">
                          <input type="checkbox" checked={visibleColumns[col.key]} onChange={() => toggleColumn(col.key)}
                            className="rounded border-gray-300 text-brand-600 focus:ring-brand-500" />
                          {col.label}
                        </label>
                      ))}
                    </div>
                    <div className="px-4 py-3 border-t bg-gray-50">
                      <h3 className="font-semibold text-sm">Hide stages</h3>
                    </div>
                    <div className="p-2 max-h-60 overflow-y-auto">
                      {stages.map(s => (
                        <label key={s.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-gray-50 cursor-pointer text-sm text-gray-700">
                          <input type="checkbox" disabled={!preferencesReady || savingHiddenStages} checked={hiddenStages.includes(s.name.toLowerCase())} onChange={() => toggleHiddenStage(s.name)}
                            className="rounded border-gray-300 text-brand-600 focus:ring-brand-500" />
                          {s.name}
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              )}
            </div>

            {/* Expanded filter panel */}
            {showFilters && (
              <div className="px-4 pb-4">
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 bg-gray-50 rounded-xl p-4 border border-gray-200">

                  {/* Stage */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold uppercase text-gray-600 tracking-wide">Stage</label>
                    <FilterDropdown
                      value={filters.stage}
                      onChange={v => handleFilterChange(f => ({ ...f, stage: v, lead_status: '' }))}
                      className={selectClass}
                      options={[
                        { value: '', label: 'All stages' },
                        ...stages.map(s => ({ value: s.name, label: s.name })),
                      ]}
                    />
                  </div>

                  {/* Status */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold uppercase text-gray-600 tracking-wide">Status</label>
                    <FilterDropdown
                      value={filters.lead_status}
                      onChange={v => handleFilterChange(f => ({ ...f, lead_status: v }))}
                      className={selectClass}
                      options={[
                        { value: '', label: 'All statuses' },
                        ...(filters.stage
                          ? (stageStatuses[filters.stage?.toLowerCase()] || [])
                          : allStatuses
                        ).map(st => ({ value: st.name, label: st.name })),
                      ]}
                    />
                  </div>

                  {/* Score */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold uppercase text-gray-600 tracking-wide">Score</label>
                    <FilterDropdown
                      value={filters.score}
                      onChange={v => handleFilterChange(f => ({ ...f, score: v }))}
                      className={selectClass}
                      options={[
                        { value: '', label: 'All scores' },
                        { value: 'hot', label: '🔥 Hot' },
                        { value: 'warm', label: '🌤 Warm' },
                        { value: 'cold', label: '❄️ Cold' },
                      ]}
                    />
                  </div>

                  {/* Follow-up Health */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold uppercase text-gray-600 tracking-wide">Follow-up Health</label>
                    <FilterDropdown
                      value={filters.followup_health}
                      onChange={v => handleFilterChange(f => ({ ...f, followup_health: v }))}
                      className={selectClass}
                      options={FOLLOWUP_HEALTH_OPTIONS}
                    />
                  </div>

                  {/* Response SLA */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold uppercase text-gray-600 tracking-wide">Response SLA</label>
                    <FilterDropdown
                      value={filters.sla_status}
                      onChange={v => handleFilterChange(f => ({ ...f, sla_status: v }))}
                      className={selectClass}
                      options={SLA_STATUS_OPTIONS}
                    />
                  </div>

                  {/* Source */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold uppercase text-gray-600 tracking-wide">Source</label>
                    <FilterDropdown
                      value={filters.source}
                      onChange={v => handleFilterChange(f => ({ ...f, source: v }))}
                      className={selectClass}
                      options={[
                        { value: '', label: 'All sources' },
                        { value: 'meta_ads', label: 'Meta Ads' },
                        { value: 'google_ads', label: 'Google Ads' },
                        { value: 'whatsapp', label: 'WhatsApp' },
                        { value: 'referral', label: 'Referral' },
                        { value: 'manual', label: 'Manual' },
                        { value: 'website', label: 'Website' },
                        { value: 'walkin', label: 'Walk-in' },
                      ]}
                    />
                  </div>

                  {/* Assigned To */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold uppercase text-gray-600 tracking-wide">Assigned To</label>
                    <FilterDropdown
                      value={filters.assigned_to}
                      onChange={v => handleFilterChange(f => ({ ...f, assigned_to: v }))}
                      className={selectClass}
                      options={[
                        { value: '', label: 'All staff' },
                        { value: 'unassigned', label: 'Unassigned' },
                        ...staff.map(s => ({ value: s.id, label: s.name })),
                      ]}
                    />
                  </div>

                  {/* Country */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold uppercase text-gray-600 tracking-wide">Country</label>
                    <FilterDropdown
                      value={filters.country}
                      onChange={v => handleFilterChange(f => ({ ...f, country: v }))}
                      className={selectClass}
                      options={[
                        { value: '', label: 'All countries' },
                        ...FILTER_COUNTRIES,
                      ]}
                    />
                  </div>

                  {/* Lead Date Range */}
                  <div className="space-y-1 col-span-2">
                    <label className="text-xs font-bold uppercase text-gray-600 tracking-wide">Date</label>
                    <select value={filters.date_field || 'lead_date'} onChange={e => handleFilterChange(f => ({ ...f, date_field: e.target.value }))}
                      className="mb-1 h-9 w-full appearance-none bg-white border border-gray-200 rounded-lg px-2 text-xs font-medium text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-500">
                      <option value="lead_date">Lead date</option>
                      <option value="created_at">Created date</option>
                    </select>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="min-w-[9rem]"><span className="block text-xs text-gray-600 mb-0.5">From</span>
                        <DatePicker value={filters.date_from}
                          onChange={v => handleFilterChange(f => ({ ...f, date_from: v }))}
                          className="w-full" /></div>
                      <div className="min-w-[9rem]"><span className="block text-xs text-gray-600 mb-0.5">To</span>
                        <DatePicker value={filters.date_to}
                          onChange={v => handleFilterChange(f => ({ ...f, date_to: v }))}
                          className="w-full" /></div>
                    </div>
                  </div>

                </div>


              </div>
            )}
          </div>
        )}

        {view === 'list' && filters.include_all_stages !== '1' && !filters.stage && (
          <label className="flex items-center gap-2 px-4 pt-3 text-xs text-gray-600 cursor-pointer w-fit">
            <input type="checkbox" checked={hidesClosed} onChange={toggleHideClosed} disabled={savingHiddenStages || !preferencesReady}
              className="rounded border-gray-300 text-brand-600 focus:ring-brand-500" />
            Hide unqualified, lost and duplicate leads
          </label>
        )}
        {view !== 'followups' && (activeFilterCount > 0 || filters.search || appliedHiddenStages.length > 0) && (
          <div className="flex flex-wrap gap-2 px-4 py-3" aria-label="Active lead filters">
            {Object.entries(filters).filter(([key, value]) => !['date_field','from','to','include_all_stages'].includes(key) && value).map(([key, value]) => (
              <span key={key} className="inline-flex items-center gap-1 bg-brand-50 text-brand-700 border border-brand-200 text-xs px-2.5 py-1 rounded-full">
                {key === 'metric' ? `Period: ${value === 'won' ? 'Won' : 'Created'} · ${formatDateTime(filters.from)} – ${formatDateTime(filters.to)} (end exclusive)` : key === 'activity' ? `Activity: ${value.replace(/_/g,' ')}` : `${key === 'date_from' ? 'From' : key === 'date_to' ? 'To' : key.replace(/_/g, ' ')}: ${key === 'source' ? sourceLabel(value) : key === 'assigned_to' ? staff.find(s => s.id === value)?.name || value : key === 'country' ? countryName(value) : value}`}
                <button aria-label={`Remove ${key.replace(/_/g, ' ')} filter`} onClick={() => handleFilterChange(f => ({ ...f, [key]: '', ...(key==='metric'?{from:'',to:''}:{}) }))}><X size={11} /></button>
              </span>
            ))}
            {appliedHiddenStages.map(stage => (
              <span key={stage} className="inline-flex items-center gap-1 bg-gray-100 text-gray-700 border text-xs px-2.5 py-1 rounded-full">
                Hidden stage: {stage}
                <button disabled={savingHiddenStages || !preferencesReady} aria-label={`Show ${stage} leads`} onClick={() => toggleHiddenStage(stage)}><X size={11} /></button>
              </span>
            ))}
          </div>
        )}
        {dateRangeInvalid && <p role="alert" className="px-4 py-2 text-sm text-red-600">"From" date must be on or before "To" date.</p>}
        {loadError && <div role="alert" className="mx-4 my-3 text-sm text-red-700">{loadError} <button onClick={fetchLeads} className="underline">Retry loading leads</button></div>}
        {searchMode === 'fuzzy' && !searchPending && <p role="status" className="px-4 py-2 text-sm text-gray-500">No direct matches. Showing similar names.</p>}
        {searchTooShort && <p role="status" className="px-4 py-2 text-sm text-gray-500">Type at least {MIN_SEARCH_LENGTH} characters to search.</p>}
        {searchPending && !searchTooShort && <p role="status" className="px-4 py-2 text-sm text-gray-500">Waiting for search…</p>}

        {view === 'list' ? (
          <div className="overflow-hidden px-5 pb-5 relative">
            {loading && leads.length > 0 && (
              <div className="absolute inset-0 z-10 bg-white/60 backdrop-blur-[1px] flex items-start justify-center pt-10 transition-opacity">
                <div className="w-6 h-6 border-2 border-gray-200 border-t-brand-500 rounded-full animate-spin" />
              </div>
            )}
            {loading && leads.length === 0 ? (
              <PageLoader message="Loading leads"/>
            ) : leads.length === 0 ? (
              <div className="border-t border-gray-200 p-12 text-center text-gray-600">
                <p>{activeSearch ? `No leads match “${activeSearch.trim()}”. Check the spelling or try fewer letters.` : 'No leads found. Try adjusting your filters or add your first lead.'}</p><button onClick={clearFilters} className="btn-primary mt-3">Clear filters</button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                {/* Bulk action toolbar */}
                {selectedIds.size > 0 && (
                  <div className="flex items-center gap-3 px-3 py-2.5 mb-2 bg-brand-50 border border-brand-200 rounded-xl flex-wrap">
                    <span className="text-sm font-bold text-brand-700">{selectedIds.size} selected</span>
                    <div className="flex items-center gap-1.5">
                      <GitBranch size={14} className="text-gray-500" />
                      <select
                        value={bulkStage}
                        onChange={e => { setBulkStage(e.target.value); handleBulkStage(e.target.value); }}
                        disabled={bulkLoading}
                        className="h-8 border border-gray-200 rounded-lg px-2 text-xs font-medium bg-white focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:opacity-50">
                        <option value="">Change Stage…</option>
                        {stages.map(s => <option key={s.id} value={s.name.toLowerCase()}>{s.name}</option>)}
                      </select>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <UserCheck size={14} className="text-gray-500" />
                      <select
                        value={bulkAssign}
                        onChange={e => { setBulkAssign(e.target.value); handleBulkAssign(e.target.value === 'unassigned' ? '' : e.target.value); }}
                        disabled={bulkLoading}
                        className="h-8 border border-gray-200 rounded-lg px-2 text-xs font-medium bg-white focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:opacity-50">
                        <option value="">Assign To…</option>
                        <option value="unassigned">Unassign</option>
                        {staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </div>
                    {sequences.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        <Zap size={14} className="text-gray-500" />
                        <select
                          value={bulkSequence}
                          onChange={e => { setBulkSequence(e.target.value); handleBulkSequence(e.target.value); }}
                          disabled={bulkLoading}
                          className="h-8 border border-gray-200 rounded-lg px-2 text-xs font-medium bg-white focus:outline-none focus:ring-2 focus:ring-brand-500 disabled:opacity-50">
                          <option value="">Apply Sequence…</option>
                          {sequences.map(sq => <option key={sq.id} value={sq.id}>{sq.name}</option>)}
                        </select>
                      </div>
                    )}
                    <button
                      onClick={() => setShowBroadcastModal(true)}
                      disabled={bulkLoading}
                      className="flex items-center gap-1.5 h-8 px-3 bg-green-50 text-green-700 border border-green-200 rounded-lg text-xs font-semibold hover:bg-green-100 disabled:opacity-50">
                      <MessageCircle size={13} /> WhatsApp Broadcast
                    </button>
                    <button
                      onClick={handleBulkDelete}
                      disabled={bulkLoading}
                      className="flex items-center gap-1.5 h-8 px-3 bg-red-50 text-red-600 border border-red-200 rounded-lg text-xs font-semibold hover:bg-red-100 disabled:opacity-50">
                      <Trash2 size={13} /> Delete
                    </button>
                    <button onClick={clearSelection} className="ml-auto text-xs text-gray-500 hover:text-gray-700 flex items-center gap-1">
                      <X size={13} /> Clear
                    </button>
                  </div>
                )}

                <div className="md:hidden space-y-3">{leads.map(lead=><article key={lead.id} className="border rounded-xl p-3">
                  <button onClick={()=>setOpenLeadId(lead.id)} className="w-full text-left space-y-1"><p className="font-semibold break-words">{lead.name}</p><p className="text-sm text-gray-500">{lead.phone||'No phone'}</p><p className="text-xs"><span className={`inline-flex rounded-full px-2 py-0.5 font-semibold capitalize ${stageBadgeClass(lead.stage)}`}>{lead.stage || '—'}</span></p><p className="text-xs text-gray-500">Next follow-up: {lead.next_followup_at?formatDateTime(lead.next_followup_at):'Not scheduled'}</p></button>
                  <div className="flex items-center justify-between mt-2">
                    <label className="text-xs flex gap-2"><input type="checkbox" checked={selectedIds.has(lead.id)} onChange={()=>toggleSelect(lead.id)}/>Select lead</label>
                    {lead.phone && (
                      <div className="flex gap-2">
                        <a href={`tel:${lead.phone}`} onClick={() => leadAPI.logCall(lead.id).catch(() => {})} aria-label={`Call ${lead.name}`}
                          className="w-9 h-9 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center"><Phone size={16} /></a>
                        <a href={`https://wa.me/${String(lead.phone).replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${lead.name}`}
                          className="w-9 h-9 rounded-full bg-green-50 text-green-600 flex items-center justify-center"><MessageCircle size={16} /></a>
                      </div>
                    )}
                  </div>
                </article>)}</div>
                <table className="hidden md:table w-full text-sm">
                  <thead className="border-y border-gray-200 text-xs text-gray-500">
                    <tr>
                      <th className="px-3 py-3 w-8">
                        <button onClick={toggleSelectAll} className="text-gray-600 hover:text-brand-600">
                          {selectedIds.size === leads.length && leads.length > 0
                            ? <CheckSquare size={16} className="text-brand-600" />
                            : <Square size={16} />}
                        </button>
                      </th>
                      {visibleColumns.lead_id && <SortTh sortKey="lead_id" label="Lead ID" sortState={sortState} onSort={handleSort} />}
                      <SortTh sortKey="name" label="Name" sortState={sortState} onSort={handleSort} sticky />
                      {visibleColumns.date && <SortTh sortKey="date" label="Created" sortState={sortState} onSort={handleSort} />}
                      {visibleColumns.phone && <SortTh sortKey="phone" label="Phone" sortState={sortState} onSort={handleSort} />}
                      {visibleColumns.location && <th className="px-3 py-3 text-left font-medium whitespace-nowrap">City</th>}
                      {visibleColumns.country && <th className="px-3 py-3 text-left font-medium whitespace-nowrap">Country</th>}
                      {visibleColumns.source && <SortTh sortKey="source" label="Source" sortState={sortState} onSort={handleSort} />}
                      {visibleColumns.campaign && <th className="px-3 py-3 text-left font-medium whitespace-nowrap">Campaign</th>}
                      {visibleColumns.score && <SortTh sortKey="score" label="Score" sortState={sortState} onSort={handleSort} />}
                      {visibleColumns.stage && <SortTh sortKey="stage" label="Stage" sortState={sortState} onSort={handleSort} />}
                      {visibleColumns.status && <SortTh sortKey="status" label="Status" sortState={sortState} onSort={handleSort} />}
                      {visibleColumns.followup_health && <th className="px-3 py-3 text-left font-medium whitespace-nowrap">Follow-up health</th>}
                      {visibleColumns.assigned_to && <SortTh sortKey="assigned_to" label="Owner" sortState={sortState} onSort={handleSort} />}
                      <th className="text-right px-3 py-3 font-medium sticky right-0 bg-white">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leads.map(l => (
                      <tr key={l.id} className={`border-b border-gray-200/70 hover:bg-gray-50 ${selectedIds.has(l.id) ? 'bg-brand-50/50' : ''}`}>
                        <td className="px-3 py-3" onClick={e => e.stopPropagation()}>
                          <button onClick={() => toggleSelect(l.id)} className="text-gray-600 hover:text-brand-600">
                            {selectedIds.has(l.id)
                              ? <CheckSquare size={16} className="text-brand-600" />
                              : <Square size={16} />}
                          </button>
                        </td>
                        {visibleColumns.lead_id && (
                        <td className="px-3 py-3 text-xs font-mono text-gray-500 whitespace-nowrap cursor-pointer" onClick={() => setOpenLeadId(l.id)}>
                          <SearchHighlight value={l.lead_number || '—'} search={displayedSearch} />
                        </td>
                        )}
                        <td className={`px-3 py-3 cursor-pointer sticky left-0 z-[1] ${selectedIds.has(l.id) ? 'bg-brand-50' : 'bg-white'}`} onClick={() => setOpenLeadId(l.id)}>
                          <span className="block font-bold text-gray-900"><SearchHighlight value={l.name} search={displayedSearch} /></span>
                          {!visibleColumns.phone && <span className="block text-xs text-gray-500"><SearchHighlight value={l.phone} search={displayedSearch} phone /></span>}
                        </td>
                        {visibleColumns.date && (
                        <td className="px-3 py-3 text-xs text-gray-500 whitespace-nowrap">
                          {l.created_at ? (
                            <>
                              <span className="block">{formatLeadTime(l.created_at, l, { dateStyle: undefined, timeStyle: undefined, day: 'numeric', month: 'short', year: '2-digit' }, { zone: false })}</span>
                              <span className="block text-xs text-gray-600">{formatLeadTime(l.created_at, l, { dateStyle: undefined, timeStyle: undefined, hour: 'numeric', minute: '2-digit' })}</span>
                            </>
                          ) : '—'}
                        </td>
                        )}
                        {visibleColumns.phone && <td className="px-3 py-3 text-gray-700"><SearchHighlight value={l.phone} search={displayedSearch} phone /></td>}
                        {visibleColumns.location && <td className="px-3 py-3 text-gray-600">{l.location || '—'}</td>}
                        {visibleColumns.country && (() => {
                          const z = leadZone(l);
                          const iso = l.country || z.country;
                          return <td className="px-3 py-3 text-gray-700 whitespace-nowrap">{iso ? countryName(iso) : <span className="text-gray-400">—</span>}
                            {iso && !z.fallback && <span className="block text-[11px] text-gray-400" title={z.timezone}>{z.abbreviation}</span>}</td>;
                        })()}
                        {visibleColumns.source && <td className="px-3 py-3 text-gray-600 capitalize">{sourceLabel(l.source)}</td>}
                        {visibleColumns.campaign && <td className="px-3 py-3 text-gray-600">{l.campaign_name || campaigns.find(c => String(c.id) === String(l.campaign_id))?.name || '—'}</td>}
                        {visibleColumns.score && (
                        <td className="px-3 py-3">
                          {l.lead_score ? (
                            <span
                              title={l.score_reason || ''}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${scoreColors[l.lead_score] || 'bg-gray-100 text-gray-600'}`}>
                              {(() => { const Icon = scoreIcons[l.lead_score]; return Icon ? <Icon size={10} /> : null; })()}
                              {l.lead_score.toUpperCase()}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-600">N/A</span>
                          )}
                        </td>
                        )}
                        {visibleColumns.stage && (
                        <td className="px-3 py-3">
                          {editingStageId === l.id ? (
                            <select
                              autoFocus
                              defaultValue={(l.stage || '').toLowerCase()}
                              onBlur={() => setEditingStageId(null)}
                              onChange={e => handleStageChange(l.id, e.target.value)}
                              className="border border-brand-400 rounded px-2 py-1 text-xs font-medium bg-white text-left focus:outline-none focus:ring-2 focus:ring-brand-500"
                            >
                              {stages.map(s => (
                                <option key={s.id} value={s.name.toLowerCase()}>{s.name}</option>
                              ))}
                            </select>
                          ) : (
                            <button
                              onClick={() => setEditingStageId(l.id)}
                              className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold capitalize hover:ring-2 hover:ring-brand-300 cursor-pointer ${stageBadgeClass(l.stage)}`}
                              title="Click to change stage"
                            >
                              {l.stage || '—'}
                            </button>
                          )}
                        </td>
                        )}
                        {visibleColumns.status && (
                        <td className="px-3 py-3">
                          {editingStatusId === l.id ? (
                            <select
                              autoFocus
                              defaultValue={l.lead_status || ''}
                              onBlur={() => setEditingStatusId(null)}
                              onChange={e => handleStatusChange(l.id, e.target.value)}
                              className="border border-indigo-400 rounded px-2 py-1 text-xs bg-white text-left focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            >
                              <option value="">— No status —</option>
                              {(stageStatuses[l.stage?.toLowerCase()] || allStatuses).map(st => (
                                <option key={st.id} value={st.name}>{st.name}</option>
                              ))}
                            </select>
                          ) : (
                            <button
                              onClick={() => setEditingStatusId(l.id)}
                              className="text-xs text-indigo-600 hover:text-indigo-800 hover:underline cursor-pointer"
                              title="Click to change status"
                            >
                              {l.lead_status || <span className="text-gray-300">—</span>}
                            </button>
                          )}
                        </td>
                        )}
                        {visibleColumns.followup_health && (
                        <td className="px-3 py-3">
                          {(() => {
                            const health = computeFollowupHealth(l.next_followup_at);
                            const style = FOLLOWUP_HEALTH_STYLES[health];
                            return (
                              <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${style.cls}`}>
                                {style.label}
                              </span>
                            );
                          })()}
                        </td>
                        )}
                        {visibleColumns.assigned_to && (
                        <td className="px-3 py-3 text-xs">
                          {editingAssignId === l.id ? (
                            <select
                              autoFocus
                              defaultValue={l.assigned_to || ''}
                              onBlur={() => setEditingAssignId(null)}
                              onChange={e => handleAssignChange(l.id, e.target.value)}
                              className="border border-brand-400 rounded px-2 py-1 text-xs bg-white text-left focus:outline-none focus:ring-2 focus:ring-brand-500"
                            >
                              <option value="">Unassigned</option>
                              {staff.map(s => (
                                <option key={s.id} value={s.id}>{s.name}</option>
                              ))}
                            </select>
                          ) : (
                            <button
                              onClick={() => setEditingAssignId(l.id)}
                              className="inline-flex items-center gap-1 text-gray-500 hover:text-brand-700 hover:underline cursor-pointer"
                              title="Click to reassign"
                            >
                              <User size={12} className="text-gray-600" />
                              {l.assigned_to_name || <span className="text-gray-300">—</span>}
                            </button>
                          )}
                        </td>
                        )}
                        <td className={`px-3 py-3 text-right sticky right-0 ${selectedIds.has(l.id) ? 'bg-brand-50' : 'bg-white'}`}>
                          <div className="flex justify-end items-center gap-1" data-actions-menu>
                            {l.phone && <a href={`tel:${l.phone}`} onClick={() => leadAPI.logCall(l.id).catch(() => {})} className="p-1.5 hover:bg-blue-50 rounded text-blue-500" title="Call"><Phone size={14} /></a>}
                            {l.phone && <a href={`https://wa.me/${String(l.phone).replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer" className="p-1.5 hover:bg-green-50 rounded text-green-500" title="WhatsApp"><MessageCircle size={14} /></a>}
                            <button onClick={(e) => toggleActionMenu(l.id, e)} className="p-1.5 hover:bg-gray-100 rounded text-gray-500" title="More actions"><MoreVertical size={14} /></button>
                            {openActionMenuId === l.id && createPortal(
                              <div data-actions-menu style={{ position: 'fixed', top: actionMenuPos.top, left: actionMenuPos.left, width: 176 }}
                                className="bg-white border rounded-lg shadow-lg z-50 py-1 text-left">
                                <button onClick={() => { handleAIScore(l.id); setOpenActionMenuId(null); }} className="w-full flex items-center gap-2 px-3 py-2 text-xs hover:bg-gray-50 text-purple-600"><Zap size={13} /> Recalculate Intent</button>
                                <button onClick={() => { setOpenLeadId(l.id); setOpenActionMenuId(null); }} className="w-full flex items-center gap-2 px-3 py-2 text-xs hover:bg-gray-50 text-gray-700"><Edit2 size={13} /> Edit</button>
                                <button onClick={() => { handleDelete(l.id); setOpenActionMenuId(null); }} className="w-full flex items-center gap-2 px-3 py-2 text-xs hover:bg-red-50 text-red-500"><Trash2 size={13} /> Delete</button>
                              </div>,
                              document.body
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination */}
            {pagination.total > 0 && (
              <div className="flex items-center justify-between mt-4 pt-4 border-t border-gray-100 flex-wrap gap-3">
                <div className="flex items-center gap-3 flex-wrap">
                  <p className="text-xs text-gray-500">
                    Showing {Math.min((page - 1) * pageSize + 1, pagination.total)}–{Math.min(page * pageSize, pagination.total)} of <span className="font-semibold text-gray-700">{pagination.total}</span> leads
                  </p>
                  <select
                    value={pageSize}
                    onChange={e => { setPage(1); setPageSize(Number(e.target.value)); }}
                    className="px-2 py-1 border border-gray-200 rounded-lg text-xs bg-white"
                  >
                    {PAGE_SIZE_OPTIONS.map(n => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
                {pagination.pages > 1 && (
                  <div className="flex items-center gap-1">
                    <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
                      className="p-1.5 rounded hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed">
                      <ChevronLeft size={16} />
                    </button>
                    {pageNumbers().map((n, i) =>
                      n === '…' ? (
                        <span key={`ellipsis-${i}`} className="px-1 text-gray-600 text-sm select-none">…</span>
                      ) : (
                        <button key={n} onClick={() => setPage(n)}
                          className={`w-8 h-8 rounded text-xs font-semibold transition-colors ${page === n ? 'bg-brand-600 text-white' : 'hover:bg-gray-100 text-gray-700'}`}>
                          {n}
                        </button>
                      )
                    )}
                    <button onClick={() => setPage(p => Math.min(pagination.pages, p + 1))} disabled={page === pagination.pages}
                      className="p-1.5 rounded hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed">
                      <ChevronRight size={16} />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : view === 'followups' ? (
          <div className="overflow-hidden px-5 pb-5 relative">
            {loading && followups.length > 0 && (
              <div className="absolute inset-0 z-10 bg-white/60 backdrop-blur-[1px] flex items-start justify-center pt-10 transition-opacity">
                <div className="w-6 h-6 border-2 border-gray-200 border-t-brand-500 rounded-full animate-spin" />
              </div>
            )}
            {loading && followups.length === 0 ? (
              <div className="flex items-center justify-center h-48 gap-3 text-gray-600">
                <div className="w-6 h-6 border-2 border-gray-200 border-t-brand-500 rounded-full animate-spin" />
                <span className="text-sm font-medium">Loading follow-ups…</span>
              </div>
            ) : followups.length === 0 ? (
              <div className="border-t border-gray-200 p-12 text-center text-gray-600">
                <Clock size={32} className="mx-auto mb-3 opacity-30" />
                <p className="font-medium">No pending follow-ups</p>
                <p className="text-sm mt-1">All caught up! Schedule follow-ups from lead detail pages.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <p className="text-xs text-gray-500 mb-3 pt-1">{followupSummary(followups.length)}</p>
                <table className="w-full text-sm">
                  <thead className="border-y border-gray-200 text-xs text-gray-500">
                    <tr>
                      <th className="text-left px-3 py-3">Lead</th>
                      <th className="text-left px-3 py-3">Phone</th>
                      <th className="text-left px-3 py-3">Stage</th>
                      <th className="text-left px-3 py-3">Type</th>
                      <th className="text-left px-3 py-3">Due</th>
                      <th className="text-left px-3 py-3">Notes</th>
                      <th className="text-right px-3 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {followups.map(f => {
                      const health = computeFollowupHealth(f.next_followup_at, f.is_completed);
                      const healthStyle = FOLLOWUP_HEALTH_STYLES[health];
                      return (
                        <tr key={f.id} className="border-b border-gray-200 hover:bg-gray-50">
                          <td className="px-3 py-3 font-extrabold cursor-pointer" onClick={() => setOpenLeadId(f.lead_id)}><SearchHighlight value={f.lead_name} search={displayedSearch} /></td>
                          <td className="px-3 py-3 text-gray-700">{f.lead_phone}</td>
                          <td className="px-3 py-3 text-gray-600 capitalize">{f.lead_stage}</td>
                          <td className="px-3 py-3">
                            <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-700 capitalize">
                              {(f.followup_type || 'call').replace(/_/g, ' ')}
                            </span>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap" title={healthStyle.label}>
                            <span className={`text-xs font-semibold ${health === 'good' ? 'text-gray-700' : 'text-red-600'}`}>{dueLabel(f.next_followup_at, f)}</span>
                          </td>
                          <td className="px-3 py-3 text-gray-500 text-xs max-w-[200px] truncate">{f.notes || '—'}</td>
                          <td className="px-3 py-3 text-right">
                            <div className="flex justify-end gap-1">
                              <a href={`tel:${f.lead_phone}`} onClick={() => leadAPI.logCall(f.lead_id).catch(() => {})} className="p-1.5 hover:bg-blue-50 rounded text-blue-500" title="Call"><Phone size={14} /></a>
                              <a href={`https://wa.me/${(f.lead_phone || '').replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer" className="p-1.5 hover:bg-green-50 rounded text-green-500" title="WhatsApp"><MessageCircle size={14} /></a>
                              <button onClick={() => handleCompleteFollowup(f.id)} className="p-1.5 hover:bg-emerald-50 rounded text-emerald-600" title="Mark as done"><CheckCircle size={14} /></button>
                              <button onClick={() => setOpenLeadId(f.lead_id)} className="p-1.5 hover:bg-gray-100 rounded" title="Open lead"><Edit2 size={14} /></button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto px-5 pb-5">
            <div className="flex gap-3 min-w-max">
              {stages.map(stage => {
                const stageLeads = leads.filter(l => l.stage?.toLowerCase() === stage.name?.toLowerCase());
                return (
                  <div key={stage.id} className="w-72 shrink-0 bg-gray-50 rounded-xl border">
                    <div className="px-3 py-2.5 bg-white border-b rounded-t-xl flex items-center justify-between">
                      <p className="text-sm font-semibold">{stage.name}</p>
                      <span className="text-xs font-bold bg-gray-200 rounded-full px-2 py-0.5">{stageLeads.length}</span>
                    </div>
                    <div className="p-2 space-y-1.5 max-h-[600px] overflow-y-auto">
                      {stageLeads.map(lead => (
                        <button key={lead.id} onClick={() => setOpenLeadId(lead.id)}
                          className="w-full p-2.5 bg-white rounded-lg hover:shadow-md transition border text-left">
                          <p className="text-sm font-medium truncate"><SearchHighlight value={lead.name} search={displayedSearch} /></p>
                          <p className="text-xs text-gray-600">{lead.phone}</p>
                          {lead.lead_score && <span className={`mt-1 inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${scoreColors[lead.lead_score] || 'bg-gray-100 text-gray-600'}`}>{lead.lead_score.toUpperCase()}</span>}
                        </button>
                      ))}
                      {stageLeads.length === 0 && <p className="text-xs text-gray-600 text-center py-4">No leads</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Add Lead Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={closeAddModal} />
          <div className="relative bg-white rounded-2xl w-full max-w-md max-h-[90vh] flex flex-col shadow-2xl">
            <div className="flex items-center justify-between p-5 border-b shrink-0">
              <h2 className="text-lg font-bold">Add New Lead</h2>
              <button onClick={closeAddModal} className="p-1.5 hover:bg-gray-100 rounded-lg"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-3 overflow-y-auto">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Lead Date & Time</label>
                <DateTimePicker value={newLead.lead_date}
                  onChange={v => setNewLead({ ...newLead, lead_date: v })}
                  className="w-full" />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Name <span className="text-red-500">*</span></label>
                <input ref={newLeadNameRef} type="text" placeholder="Name" value={newLead.name}
                  onChange={e => { setNewLead({ ...newLead, name: e.target.value.replace(/[^a-zA-Z ]/g, '') }); setNewLeadErrors(er => ({ ...er, name: undefined })); }}
                  className={`w-full px-3 py-2.5 border rounded-lg text-sm ${newLeadErrors.name ? 'border-red-400' : ''}`} />
                {newLeadErrors.name && <p className="text-xs text-red-500 mt-1">{newLeadErrors.name}</p>}
              </div>
              <div>
                <label htmlFor="new-lead-phone" className="block text-xs text-gray-500 mb-1">Phone <span className="text-red-500">*</span></label>
                <div className="flex gap-2">
                  <select aria-label="Country code" value={newLeadCountry} onChange={e => { setNewLeadCountry(e.target.value); setNewLeadErrors(er => ({ ...er, phone: undefined })); }}
                    className="px-2 py-2.5 border rounded-lg text-sm bg-white w-28 shrink-0">
                    {PHONE_COUNTRIES.map(c => <option key={c} value={c}>{c} +{getCountryCallingCode(c)}</option>)}
                  </select>
                  <input id="new-lead-phone" ref={newLeadPhoneRef} type="tel" inputMode="tel" placeholder="98765 43210" value={newLead.phone}
                    onChange={e => { setNewLead({ ...newLead, phone: e.target.value }); setNewLeadErrors(er => ({ ...er, phone: undefined })); }}
                    onBlur={checkPhoneDuplicate}
                    aria-invalid={!!newLeadErrors.phone}
                    className={`flex-1 min-w-0 px-3 py-2.5 border rounded-lg text-sm ${newLeadErrors.phone ? 'border-red-400' : ''}`} />
                </div>
                {newLeadErrors.phone
                  ? (
                    <div className="mt-1" role="alert">
                      <p className="text-xs text-red-500">{newLeadErrors.phone}</p>
                      {newLeadErrors.phone === DUPLICATE_PHONE_MESSAGE && (
                        <button type="button" onClick={() => handleAdd({ asDuplicate: true })} disabled={addingLead}
                          className="mt-1 text-xs font-semibold text-brand-700 hover:underline disabled:opacity-60">
                          Add anyway as a duplicate
                        </button>
                      )}
                    </div>
                  )
                  : <p className="text-xs text-gray-600 mt-1">Pick the country, then type the number. A number starting with + uses its own code.</p>}
                <label className="mt-2 flex items-start gap-2 text-xs text-gray-600 cursor-pointer">
                  <input type="checkbox" checked={!!newLead.whatsapp_opt_in} onChange={e => setNewLead({ ...newLead, whatsapp_opt_in: e.target.checked })}
                    className="mt-0.5 rounded border-gray-300 text-brand-600 focus:ring-brand-500" />
                  <span><b>Customer agreed to receive WhatsApp messages</b> (they asked you to message them, or agreed in person, by phone or on a form). Needed for marketing templates; leave unticked if unsure.</span>
                </label>
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Email</label>
                <input ref={newLeadEmailRef} type="email" placeholder="Email" value={newLead.email} onChange={e => setNewLead({ ...newLead, email: e.target.value })}
                  className={`w-full px-3 py-2.5 border rounded-lg text-sm ${newLeadErrors.email ? 'border-red-400' : ''}`} />
                {newLeadErrors.email && <p className="text-xs text-red-500 mt-1">{newLeadErrors.email}</p>}
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Business Name</label>
                <input type="text" placeholder="Business Name" value={newLead.business_name} onChange={e => setNewLead({ ...newLead, business_name: e.target.value })}
                  className="w-full px-3 py-2.5 border rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">City</label>
                <input type="text" placeholder="City" value={newLead.location} onChange={e => setNewLead({ ...newLead, location: e.target.value })}
                  className="w-full px-3 py-2.5 border rounded-lg text-sm" />
              </div>
              <LeadPlaceFields value={newLead} onChange={patch => setNewLead(n => ({ ...n, ...patch }))} />
              <div>
                <label className="block text-xs text-gray-500 mb-1">Address</label>
                <textarea placeholder="Address" value={newLead.address} onChange={e => setNewLead({ ...newLead, address: e.target.value })}
                  rows={2} className="w-full px-3 py-2.5 border rounded-lg text-sm" />
              </div>
              <div><label className="block text-xs text-gray-600 mb-1">Product interest</label><input value={newLead.product || ''} onChange={e => setNewLead({ ...newLead, product: e.target.value })} className="w-full border rounded-lg px-3 py-2.5 text-sm" /></div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Source</label>
                <select value={newLead.source} onChange={e => setNewLead({ ...newLead, source: e.target.value })}
                  className="w-full px-3 py-2.5 border rounded-lg text-sm bg-white">
                  <option value="manual">Manual</option>
                  <option value="meta_ads">Meta Ads</option>
                  <option value="google_ads">Google Ads</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="referral">Referral</option>
                  <option value="website">Website</option>
                  <option value="walkin">Walk-in</option>
                </select>
              </div>
              {campaigns.length > 0 && (
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Campaign</label>
                  <select value={newLead.campaign_id} onChange={e => setNewLead({ ...newLead, campaign_id: e.target.value })}
                    className="w-full px-3 py-2.5 border rounded-lg text-sm bg-white">
                    <option value="">No campaign</option>
                    {campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs text-gray-500 mb-1">Notes</label>
                <textarea placeholder="Notes" value={newLead.notes} onChange={e => setNewLead({ ...newLead, notes: e.target.value })}
                  rows={3} className="w-full px-3 py-2.5 border rounded-lg text-sm" />
              </div>
              <div className="flex gap-2 pt-2">
                <button onClick={closeAddModal} className="flex-1 px-4 py-2.5 border rounded-lg text-sm font-medium">Cancel</button>
                <button onClick={handleAdd} disabled={addingLead} className="flex-1 px-4 py-2.5 bg-brand-600 text-white rounded-lg text-sm font-semibold hover:bg-brand-700 disabled:opacity-60 disabled:cursor-not-allowed">{addingLead ? 'Adding…' : 'Add Lead'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Import CSV/Excel Modal ── */}
      {/* ── Lost Reason Modal ── */}
      {lostReasonModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={closeLostModal} />
          <div className="relative bg-white rounded-2xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between p-5 border-b">
              <h2 className="text-lg font-bold text-gray-900">Why is this lead lost?</h2>
              <button onClick={closeLostModal} className="p-1.5 hover:bg-gray-100 rounded-lg"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-sm text-gray-500">A reason is required to track why deals aren't converting.</p>
              <select value={lostReasonModal.reason}
                onChange={e => setLostReasonModal(m => ({ ...m, reason: e.target.value }))}
                className="w-full px-3 py-2.5 border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-red-300">
                <option value="">— Select a reason —</option>
                <option value="Not interested">Not interested</option>
                <option value="Budget constraint">Budget constraint</option>
                <option value="Chose competitor">Chose competitor</option>
                <option value="Bad timing">Bad timing</option>
                <option value="No response">No response</option>
                <option value="Requirement mismatch">Requirement mismatch</option>
                <option value="Other">Other</option>
              </select>
              {lostReasonModal.reason === 'Other' && (
                <textarea placeholder="Describe the reason…"
                  value={lostReasonModal.customReason}
                  onChange={e => setLostReasonModal(m => ({ ...m, customReason: e.target.value }))}
                  rows={3}
                  className="w-full px-3 py-2.5 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-300" />
              )}
              <div className="flex gap-2 pt-1">
                <button onClick={closeLostModal}
                  className="flex-1 px-4 py-2.5 border rounded-lg text-sm font-medium hover:bg-gray-50">Cancel</button>
                <button onClick={confirmLostStage}
                  disabled={!lostReasonModal.reason || (lostReasonModal.reason === 'Other' && !lostReasonModal.customReason)}
                  className="flex-1 px-4 py-2.5 bg-red-600 text-white rounded-lg text-sm font-semibold hover:bg-red-700 disabled:opacity-50">
                  Mark as Lost
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {renderedLeadId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8">
          <div
            className={`fixed inset-0 bg-black/50 transition-opacity duration-200 ${modalEntered ? 'opacity-100' : 'opacity-0'}`}
            onClick={closeLeadModal}
          />
          <div
            className={`relative w-full max-w-6xl max-h-[90vh] transition-all duration-200 ${
              modalEntered ? 'opacity-100 scale-100' : 'opacity-0 scale-95'
            }`}
          >
            <button
              onClick={closeLeadModal}
              className="absolute top-3 right-3 sm:top-4 sm:right-4 z-[60] p-2 bg-white hover:bg-gray-100 rounded-full shadow border"
              title="Close"
            >
              <X size={18} />
            </button>
            <div className="bg-white rounded-2xl max-h-[90vh] overflow-y-auto shadow-2xl p-4 sm:p-6">
              <LeadDetailPage
                leadId={renderedLeadId}
                onClose={closeLeadModal}
                onPrev={goPrevLead}
                onNext={goNextLead}
                hasPrev={hasPrev}
                hasNext={hasNext}
              />
            </div>
          </div>
        </div>
      )}

      {showImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={closeImport}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b shrink-0">
              <h2 className="font-bold text-gray-900 flex items-center gap-2">
                <FileSpreadsheet size={18} className="text-emerald-600" /> Import Leads
              </h2>
              <button onClick={closeImport} className="p-1.5 hover:bg-gray-100 rounded-lg"><X size={16} /></button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto">
              {/* Result state */}
              {importResult ? (
                <div className="space-y-4">
                  {importResult.error ? (
                    <>
                      <div className="flex gap-3 p-4 bg-red-50 border border-red-200 rounded-xl">
                        <AlertCircle size={18} className="text-red-500 shrink-0 mt-0.5" />
                        <p className="text-sm text-red-700">{importResult.error}</p>
                      </div>
                      {importResult.rows?.length > 0 && (
                        <div className="border rounded-xl overflow-hidden">
                          <p className="px-4 py-2 text-xs font-semibold text-gray-700 bg-gray-50 border-b">
                            Rows to fix{importResult.invalidCount > importResult.rows.length ? ` (first ${importResult.rows.length} of ${importResult.invalidCount})` : ''}. Row numbers match your spreadsheet, where row 1 is the header.
                          </p>
                          <div className="max-h-56 overflow-y-auto divide-y">
                            {importResult.rows.map((r, i) => (
                              <div key={i} className="px-4 py-2 text-xs">
                                <p className="font-medium text-gray-800">Row {r.row}{r.name ? ` · ${r.name}` : ''}{r.phone ? ` · "${r.phone}"` : ''}</p>
                                <p className="text-gray-500">{r.error}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {importResult.canSkip && (
                        <button onClick={() => handleImport(true)} disabled={importing || !importFile}
                          className="w-full py-2.5 border border-emerald-300 text-emerald-700 rounded-xl text-sm font-semibold hover:bg-emerald-50 disabled:opacity-50">
                          {importing ? 'Importing…' : `Skip these ${importResult.invalidCount} and import the rest`}
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="flex gap-3 p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
                        <CheckCircle size={18} className="text-emerald-500 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-semibold text-emerald-800">{importResult.message}</p>
                          <div className="flex gap-4 mt-1 text-sm text-emerald-700">
                            <span>✅ {importResult.inserted} added</span>
                            <span>⏭️ {importResult.skipped} skipped</span>
                          </div>
                        </div>
                      </div>
                      {importResult.errors?.length > 0 && (
                        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
                          <p className="text-xs font-semibold text-amber-700 mb-2">Row errors (first 20):</p>
                          <div className="space-y-1 max-h-32 overflow-y-auto">
                            {importResult.errors.map((e, i) => (
                              <p key={i} className="text-xs text-amber-700">Row {e.row}: {e.name} — {e.error}</p>
                            ))}
                          </div>
                        </div>
                      )}
                      {importResult.skip_reasons?.length > 0 && (
                        <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
                          <p className="text-xs font-semibold text-gray-700 mb-2">Skipped rows (first 20):</p>
                          <div className="space-y-1 max-h-32 overflow-y-auto">
                            {importResult.skip_reasons.map((s, i) => (
                              <p key={i} className="text-xs text-gray-600">Row {s.row}: {s.name || 'Untitled'} — {s.reason}</p>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                  <div className="flex gap-2">
                    <button onClick={() => { setImportResult(null); setImportFile(null); setImportPreview(null); setImportCheck(null); }}
                      className="flex-1 py-2.5 border rounded-xl text-sm font-medium hover:bg-gray-50">{importResult.error ? 'Choose another file' : 'Import Another'}</button>
                    <button onClick={closeImport}
                      className="flex-1 py-2.5 bg-brand-600 text-white rounded-xl text-sm font-semibold hover:bg-brand-700">Done</button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Template download */}
                  <button onClick={downloadTemplate}
                    className="w-full flex items-center justify-center gap-2 py-2 border border-dashed border-gray-300 rounded-xl text-sm text-gray-600 hover:border-brand-400 hover:text-brand-600 hover:bg-brand-50 transition-colors">
                    <Download size={14} /> Download CSV Template
                  </button>

                  {/* Drop zone */}
                  <div
                    onDragOver={e => { e.preventDefault(); setImportDragOver(true); }}
                    onDragLeave={() => setImportDragOver(false)}
                    onDrop={e => { e.preventDefault(); setImportDragOver(false); handleImportFile(e.dataTransfer.files[0]); }}
                    onClick={() => document.getElementById('csv-file-input').click()}
                    className={`cursor-pointer rounded-xl border-2 border-dashed p-8 text-center transition-colors ${importDragOver ? 'border-brand-400 bg-brand-50' : importFile ? 'border-emerald-400 bg-emerald-50' : 'border-gray-200 hover:border-gray-300'}`}>
                    <input id="csv-file-input" type="file" accept=".csv,.xlsx,.xls" className="hidden"
                      onChange={e => handleImportFile(e.target.files[0])} />
                    {importFile ? (
                      <>
                        <FileSpreadsheet size={28} className="mx-auto text-emerald-500 mb-2" />
                        <p className="font-semibold text-emerald-700 text-sm">{importFile.name}</p>
                        <p className="text-xs text-emerald-600 mt-0.5">{(importFile.size / 1024).toFixed(1)} KB · Click to change</p>
                      </>
                    ) : (
                      <>
                        <Upload size={28} className="mx-auto text-gray-300 mb-2" />
                        <p className="text-sm font-medium text-gray-500">Drop your CSV or Excel file here</p>
                        <p className="text-xs text-gray-600 mt-1">or click to browse · Max 5 MB · 2000 rows</p>
                      </>
                    )}
                  </div>

                  {/* CSV Preview */}
                  {importFile && importHeaders.length>0 && <div className="space-y-3"><label className="text-sm font-medium">Column mapping preset<select className="border rounded-lg p-2 ml-2" defaultValue="auto" onChange={e=>{setImportMapping(presetMapping(importHeaders,e.target.value));setImportCheck(null);}}>{['auto','privyr','aisensy','interakt'].map(x=><option key={x} value={x}>{x==='auto'?'Auto-detect':`Import from ${x==='privyr'?'Privyr':x==='aisensy'?'AiSensy':'Interakt'}`}</option>)}</select></label>{importHeaders.map(h=><label key={h} className="flex items-center gap-3 text-sm">{h}<select className="border rounded-lg p-2 ml-auto" value={importMapping[h]||''} onChange={e=>{const m={...importMapping};if(e.target.value)m[h]=e.target.value;else delete m[h];setImportMapping(m);setImportCheck(null);}}><option value="">Ignore</option>{IMPORT_FIELDS.map(f=><option key={f} value={f}>{f.replaceAll('_',' ')}</option>)}</select></label>)}<button disabled={previewing || importing} className="text-brand-600 text-sm" onClick={()=>previewImport(importFile,importMapping)}>Validate mapping & preview duplicates</button>{importCheck&&<><p className="text-sm">{importCheck.total} rows · {importCheck.duplicates} duplicates to merge · <span className={importCheck.invalid>0?'font-semibold text-red-600':''}>{importCheck.invalid} invalid</span></p>{importCheck.invalid>0&&<label className="flex items-start gap-2 text-xs text-gray-700 bg-amber-50 border border-amber-200 rounded-lg p-2.5 cursor-pointer"><input type="checkbox" className="mt-0.5" checked={skipInvalidRows} onChange={e=>setSkipInvalidRows(e.target.checked)}/><span><b>Skip the {importCheck.invalid} invalid row{importCheck.invalid===1?'':'s'} and import the rest.</b> Untick to import nothing until every row is fixed. Skipped rows are listed afterwards so you can correct them.</span></label>}<div className="max-h-48 overflow-auto">{[...importCheck.preview].sort((a,b)=>(b.error?1:0)-(a.error?1:0)).slice(0,100).map(r=><p className={`text-xs py-1 ${r.error?'text-red-600':''}`} key={r.row}>Row {r.row}: {r.name} · {r.phone} · {r.error||r.action}</p>)}</div></>}</div>}
                  {importPreview && (
                    <div className="rounded-xl border overflow-hidden">
                      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide px-3 py-2 bg-gray-50 border-b">
                        Preview (first 3 rows)
                      </p>
                      <div className="overflow-x-auto">
                        <table className="text-xs w-full">
                          <thead>
                            <tr className="border-b bg-gray-50">
                              {importPreview.headers.map((h, i) => (
                                <th key={i} className="px-3 py-2 text-left font-semibold text-gray-600 whitespace-nowrap">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {importPreview.rows.map((row, i) => (
                              <tr key={i} className="border-b last:border-0">
                                {row.map((cell, j) => (
                                  <td key={j} className="px-3 py-2 text-gray-600 whitespace-nowrap max-w-[120px] truncate">{cell}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  <p className="text-xs text-gray-600">
                    Columns detected automatically. Required: <strong>Name</strong>. Also supports: Phone, Email, Source, Stage, Notes, Quoted Price, City.
                  </p>

                  <div className="flex gap-2">
                    <button onClick={closeImport} className="flex-1 py-2.5 border rounded-xl text-sm font-medium hover:bg-gray-50">Cancel</button>
                    <button onClick={() => handleImport()} disabled={!importFile || importing || previewing || !importCheck || importCheck.total - importCheck.invalid <= 0 || (importCheck.invalid > 0 && !skipInvalidRows)}
                      className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2">
                      {previewing ? 'Validating…' : importing
                        ? <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Importing...</>
                        : <><Upload size={15} /> Import Leads</>}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {showDuplicates && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowDuplicates(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b shrink-0">
              <h2 className="font-bold text-gray-900 flex items-center gap-2">
                <Copy size={18} className="text-brand-600" /> Duplicate Leads
              </h2>
              <button onClick={() => setShowDuplicates(false)} className="p-1.5 hover:bg-gray-100 rounded-lg"><X size={16} /></button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto">
              <p className="text-xs text-gray-500">
                Leads with the same phone number are grouped below, regardless of formatting (e.g. with or without a +91 prefix).
                Pick which record to keep in each group — its notes, calls, follow-ups and other history stay; the rest are merged in and removed.
              </p>

              {duplicatesLoading ? (
                <div className="py-10 flex justify-center">
                  <span className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : duplicateGroups.length === 0 ? (
                <div className="py-10 text-center text-sm text-gray-500">
                  <CheckCircle size={24} className="mx-auto mb-2 text-emerald-500" />
                  No duplicate leads found.
                </div>
              ) : (
                duplicateGroups.map(group => (
                  <div key={group.norm_phone} className="border border-gray-200 rounded-xl p-4 space-y-3">
                    <p className="text-xs font-semibold text-gray-500">Duplicate group · oldest lead will be kept</p>
                    <div className="space-y-2">
                      {group.leads.map(lead => (
                        <label key={lead.id}
                          className={`flex items-center gap-3 p-2.5 rounded-lg border cursor-pointer ${duplicateKeepChoice[group.norm_phone] === lead.id ? 'border-brand-500 bg-brand-50' : 'border-gray-200'}`}>
                          <input type="radio" name={`keep-${group.norm_phone}`}
                            checked={duplicateKeepChoice[group.norm_phone] === lead.id}
                            disabled aria-label="Oldest lead is kept"
                            className="accent-brand-600" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-gray-900 truncate">{lead.name} <span className="font-normal text-gray-600">#{lead.lead_number}</span>
                              <span className={`ml-2 inline-flex rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${stageBadgeClass(lead.stage)}`}>{lead.stage}</span></p>
                            <p className="text-xs text-gray-500">{lead.phone} · {sourceLabel(lead.source)} · {formatDateTime(lead.created_at, undefined, { dateStyle: undefined, timeStyle: undefined, day: 'numeric', month: 'short', year: 'numeric' })}</p>
                          </div>
                        </label>
                      ))}
                    </div>
                    <button onClick={() => handleMergeGroup(group)} disabled={mergingPhone === group.norm_phone}
                      className="w-full py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2">
                      {mergingPhone === group.norm_phone
                        ? <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Merging...</>
                        : `Keep selected, remove ${group.leads.length - 1} duplicate${group.leads.length - 1 > 1 ? 's' : ''}`}
                    </button>
                    {(
                      <button onClick={() => handleMarkGroupDuplicate(group)} disabled={markingPhone === group.norm_phone || mergingPhone === group.norm_phone}
                        className="w-full py-2 border border-gray-300 hover:bg-gray-50 text-gray-700 rounded-lg text-sm font-semibold disabled:opacity-50">
                        {markingPhone === group.norm_phone ? 'Marking…' : `Keep selected, mark ${group.leads.length - 1} as Duplicate`}
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {showBroadcastModal && (
        <WhatsAppBroadcastModal
          leads={leads.filter(l => selectedIds.has(l.id))}
          onClose={() => setShowBroadcastModal(false)}
          onSent={() => { setShowBroadcastModal(false); clearSelection(); loadData(); }}
        />
      )}
    </div>
  );
};

export default LeadsPage;
