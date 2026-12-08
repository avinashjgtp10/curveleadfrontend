import AutomationRecovery from '../components/lead/AutomationRecovery';
import AutomationTimeline from '../components/lead/AutomationTimeline';
import { isBookingType, notifyBookingWhatsApp } from '../utils/bookingMessages.js';
import { normalizePhone } from '../utils/leadData.js';
import { sourceLabel } from '../utils/leadData.js';
import { initials } from '../utils/leadData.js';
import { formatDateTime, toDateTimeInput, dateTimeInputToUTC } from '../utils/dateTime.js';
import { formatLeadTime, leadZone, sourceLabel as zoneSourceLabel, countryName } from '../utils/leadTime.js';
import LeadPlaceFields from '../components/lead/LeadPlaceFields.jsx';
import { LeadClockChip } from '../components/lead/LeadClock.jsx';
import LeadTimeHint from '../components/lead/LeadTimeHint.jsx';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import InboxComposer, { lastInboundAt } from '../components/whatsapp/InboxComposer';
import { useConfirmDialog } from '../components/ui/ConfirmDialog';
import { leadAPI, aiAPI, whatsappAPI, quotationsAPI, templateAPI, stageAPI, statusAPI, brochuresAPI, staffAPI, followupAPI, notesAPI, automationAPI } from '../services/api';
import LeadNotes from '../components/lead/LeadNotes';
import FinancePanel from '../components/lead/FinancePanel';
import { financeAPI } from '../services/api';
import LeadAttachments from '../components/lead/LeadAttachments';
import LeadRecordings from '../components/lead/LeadRecordings';
import LeadAiCalls from '../components/lead/LeadAiCalls';
import LeadIntentCard from '../components/lead/LeadIntentCard';
import ShareBrochureModal from '../components/lead/ShareBrochureModal';
import { useToast } from '../components/ui/Toast';
import DateTimePicker from '../components/ui/DateTimePicker';
import { ArrowLeft, Phone, MessageCircle, Mail, MapPin, Zap, Edit2, Check, CheckCheck, AlertCircle, Clock, X, Send, FileText, List, Calendar, ChevronDown, PhoneCall, MessageSquare, Navigation, StickyNote, GitBranch, UserCheck, Share2, Star, PlusCircle, Paperclip, Radio, CheckCircle, ChevronLeft, ChevronRight, Video, Gauge, Building2, Users, Workflow, PlayCircle, Ban, AlertTriangle, Globe } from 'lucide-react';
import { formatMoney, currencySymbol } from '../utils/locale';
import LeadCallButton from '../components/voice/LeadCallButton';
import LastCallLine from '../components/voice/LastCallLine';
import FailureReason from '../components/whatsapp/FailureReason';
import LeadCallsCard from '../components/voice/LeadCallsCard';
import { parseQueue } from '../utils/voiceCall';

// Mirrors WhatsApp's own delivery ticks for an outbound message.
const MessageStatus = ({ status }) => {
  if (status === 'failed') return <AlertCircle size={11} className="text-red-300" title="Failed to send" />;
  if (status === 'read') return <CheckCheck size={13} className="text-sky-300" title="Read" />;
  if (status === 'delivered') return <CheckCheck size={13} title="Delivered" />;
  if (status === 'sent') return <Check size={13} title="Sent" />;
  return <Clock size={11} title="Sending…" />;
};

const activityConfig = (type) => {
  const map = {
    call:                { Icon: PhoneCall,    bg: 'bg-blue-50',    color: 'text-blue-600' },
    whatsapp:            { Icon: MessageSquare,bg: 'bg-green-50',   color: 'text-green-600' },
    whatsapp_sent:       { Icon: MessageSquare,bg: 'bg-green-50',   color: 'text-green-600' },
    whatsapp_received:   { Icon: MessageSquare,bg: 'bg-green-50',   color: 'text-green-600' },
    visit:               { Icon: Navigation,   bg: 'bg-purple-50',  color: 'text-purple-600' },
    stage_change:        { Icon: GitBranch,    bg: 'bg-amber-50',   color: 'text-amber-600' },
    source_change:       { Icon: Radio,        bg: 'bg-sky-50',     color: 'text-sky-600' },
    note:                { Icon: StickyNote,   bg: 'bg-gray-50',    color: 'text-gray-500' },
    quotation:           { Icon: FileText,     bg: 'bg-indigo-50',  color: 'text-indigo-600' },
    followup_scheduled:  { Icon: Calendar,     bg: 'bg-brand-50',    color: 'text-brand-600' },
    demo:                { Icon: Video,        bg: 'bg-violet-50',  color: 'text-violet-600' },
    demo_scheduled:      { Icon: Video,        bg: 'bg-violet-50',  color: 'text-violet-600' },
    demo_completed:      { Icon: CheckCircle,  bg: 'bg-green-50',   color: 'text-green-600' },
    demo_cancelled:      { Icon: X,            bg: 'bg-red-50',     color: 'text-red-500' },
    followup_completed:  { Icon: CheckCircle,  bg: 'bg-green-50',   color: 'text-green-600' },
    followup_cancelled:  { Icon: X,            bg: 'bg-gray-50',    color: 'text-gray-400' },
    file_uploaded:       { Icon: Paperclip,    bg: 'bg-orange-50',  color: 'text-orange-600' },
    share_material:      { Icon: Share2,       bg: 'bg-teal-50',    color: 'text-teal-600' },
    enrolled:            { Icon: UserCheck,    bg: 'bg-green-50',   color: 'text-green-700' },
    lead_created:        { Icon: PlusCircle,   bg: 'bg-brand-50',   color: 'text-brand-600' },
    created:             { Icon: PlusCircle,   bg: 'bg-brand-50',   color: 'text-brand-600' },
    ai_scored:           { Icon: Star,         bg: 'bg-yellow-50',  color: 'text-yellow-600' },
    score_change:        { Icon: Gauge,        bg: 'bg-yellow-50',  color: 'text-yellow-600' },
    team_message:        { Icon: Users,        bg: 'bg-brand-50',    color: 'text-brand-600' },
    // Automation lifecycle events (written by automationTriggers.js / automationSequenceRunner.js)
    automation_triggered:        { Icon: Workflow,      bg: 'bg-brand-50',   color: 'text-brand-600' },
    sequence_started:            { Icon: PlayCircle,    bg: 'bg-green-50',   color: 'text-green-600' },
    automated_whatsapp:          { Icon: MessageSquare, bg: 'bg-green-50',   color: 'text-green-600' },
    automation_next_scheduled:   { Icon: Calendar,      bg: 'bg-cyan-50',    color: 'text-cyan-600' },
    sequence_completed:          { Icon: CheckCircle,   bg: 'bg-green-50',   color: 'text-green-600' },
    automation_cancelled:        { Icon: Ban,           bg: 'bg-red-50',     color: 'text-red-500' },
    automation_blocked:          { Icon: Ban,           bg: 'bg-red-50',     color: 'text-red-600' },
    automation_skipped:          { Icon: AlertTriangle, bg: 'bg-amber-50',   color: 'text-amber-600' },
    automation_ai_failed:        { Icon: AlertTriangle, bg: 'bg-amber-50',   color: 'text-amber-600' },
    automation_template_required:{ Icon: AlertTriangle, bg: 'bg-amber-50',   color: 'text-amber-600' },
    email:                       { Icon: Mail,          bg: 'bg-indigo-50',  color: 'text-indigo-600' },
    // Contact SLA breaches (written by jobs/leadSlaMonitor.js) — escalating severity.
    sla_risk:                    { Icon: AlertTriangle, bg: 'bg-amber-50',   color: 'text-amber-600' },
    sla_escalated:               { Icon: AlertTriangle, bg: 'bg-orange-50',  color: 'text-orange-600' },
    sla_missed:                  { Icon: AlertTriangle, bg: 'bg-red-50',     color: 'text-red-600' },
    sla_auto_reassigned:         { Icon: UserCheck,     bg: 'bg-amber-50',   color: 'text-amber-600' },
    no_followup_scheduled:       { Icon: AlertTriangle, bg: 'bg-amber-50',   color: 'text-amber-600' },
  };
  return map[type] || { Icon: StickyNote, bg: 'bg-gray-50', color: 'text-gray-400' };
};

// Enrolments the runner stopped because WhatsApp consent rules block the step's template.
const isBlockedEnrollment = (e) => e?.status === 'cancelled' && (e.cancelled_reason || '').startsWith('blocked');
const blockedLabel = (e) => (e.cancelled_reason === 'blocked_no_opt_in' ? 'Blocked – no opt-in' : 'Blocked – no consent');

// Older Meta leads have the form's raw JSON appended to their notes; keep it out of the way.
const LeadNoteText = ({ notes }) => {
  const [showRaw, setShowRaw] = useState(false);
  const idx = notes.indexOf('Raw Meta Field Data:');
  const readable = (idx >= 0 ? notes.slice(0, idx) : notes).trim();
  const raw = idx >= 0 ? notes.slice(idx + 'Raw Meta Field Data:'.length).trim() : '';
  return (
    <div>
      {readable && <p className="text-sm whitespace-pre-wrap">{readable}</p>}
      {raw && (
        <div className="mt-2">
          <button onClick={() => setShowRaw(v => !v)} className="text-xs font-semibold text-brand-600 hover:underline">{showRaw ? 'Hide raw form data' : 'View raw form data'}</button>
          {showRaw && <pre className="mt-1 text-[11px] bg-gray-50 border rounded-lg p-2 overflow-x-auto whitespace-pre-wrap break-all text-gray-600">{raw}</pre>}
        </div>
      )}
    </div>
  );
};

// Back-to-back identical entries (e.g. an automation skip logged every cycle) show as one
// line with a count instead of flooding the timeline. Activities arrive newest first.
const collapseRepeats = (list) => list.reduce((out, a) => {
  const prev = out[out.length - 1];
  const same = prev && prev.activity_type === a.activity_type && prev.title === a.title && prev.description === a.description
    && !a.old_value && !a.whatsapp_message && !prev.old_value && !prev.whatsapp_message;
  if (same) { prev.repeat += 1; prev.first_at = a.created_at; } else out.push({ ...a, repeat: 1, first_at: a.created_at });
  return out;
}, []);

const formatDuration = (date) => {
  const diff = Math.floor((Date.now() - new Date(date)) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)}d`;
  return `${Math.floor(diff / (86400 * 30))}mo`;
};

const scoreColors = {
  hot: 'bg-red-100 text-red-700',
  warm: 'bg-amber-100 text-amber-700',
  cold: 'bg-gray-100 text-gray-600',
};

// Custom-rendered dropdown — native <select> popups are OS-anchored and can overlap
// a modal's own header/content in odd ways, so this keeps the open list in normal page flow.
const InlineSelect = ({ value, onChange, options, disabled, placeholder, ringColor = 'focus:ring-brand-300', capitalize }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const onClick = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const selected = options.find(o => o.value === value);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(v => !v)}
        className={`w-full flex items-center justify-between px-3 py-2 border rounded-lg text-sm bg-white ${ringColor} focus:outline-none disabled:opacity-60 ${capitalize ? 'capitalize' : ''} ${!selected ? 'text-gray-400' : 'text-gray-800'}`}
      >
        <span className="truncate">{selected ? selected.label : (placeholder || 'Select...')}</span>
        <ChevronDown size={14} className={`text-gray-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute z-20 mt-1 w-full max-h-56 overflow-y-auto bg-white border border-gray-100 rounded-lg shadow-lg py-1">
          {options.map(opt => (
            <button
              key={opt.value}
              type="button"
              onClick={() => { onChange(opt.value); setOpen(false); }}
              className={`w-full text-left px-3 py-2 text-sm hover:bg-gray-50 transition-colors ${capitalize ? 'capitalize' : ''} ${opt.value === value ? 'bg-brand-50 text-brand-700 font-medium' : 'text-gray-700'}`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const LeadDetailPage = ({ leadId, onClose, onPrev, onNext, hasPrev, hasNext, autoCall, onOpenLead } = {}) => {
  const confirm = useConfirmDialog();
  const toast = useToast();
  const { id: routeId } = useParams();
  const id = leadId || routeId;
  const navigate = useNavigate();
  const location = useLocation();
  const [lead, setLead] = useState(null);
  const [activities, setActivities] = useState([]);
  const [messages, setMessages] = useState([]);
  const [quotations, setQuotations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [leadFormErrors, setLeadFormErrors] = useState({});
  const [form, setForm] = useState({});
  const [newMessage, setNewMessage] = useState('');
  const [templates, setTemplates] = useState([]);
  const [showTmplPicker, setShowTmplPicker] = useState(false);
  const [tmplsLoaded, setTmplsLoaded] = useState(false);
  const [brochures, setBrochures] = useState([]);
  const [brochuresLoaded, setBrochuresLoaded] = useState(false);
  const [shareTab, setShareTab] = useState('templates');
  const [showShareBrochure, setShowShareBrochure] = useState(false);
  const [sharingBrochureId, setSharingBrochureId] = useState(null);
  const [activeTab, setActiveTab] = useState('overview');
  // The payment ledger is switched on per workspace: the Finance tab exists only when the server says it does.
  const [financeOn, setFinanceOn] = useState(false);
  useEffect(() => {
    let alive = true;
    if (!id) return undefined;
    financeAPI.getLead(id).then(() => alive && setFinanceOn(true)).catch(() => alive && setFinanceOn(false));
    return () => { alive = false; };
  }, [id]);
  const [enrollment, setEnrollment] = useState(null);

  // Team Communication
  const [showTeamComm, setShowTeamComm] = useState(false);
  const [teamCommForm, setTeamCommForm] = useState({ recipient_id: '', method: 'internal', message: '' });
  const [teamCommError, setTeamCommError] = useState('');
  const [sendingTeamComm, setSendingTeamComm] = useState(false);

  // Stages, Statuses & Staff
  const [stages, setStages] = useState([]);
  const [stageSaving, setStageSaving] = useState(false);
  const [lostReasonModal, setLostReasonModal] = useState({ open: false, newStage: null, reason: '', customReason: '' });
  const closeLostModal = () => setLostReasonModal({ open: false, newStage: null, reason: '', customReason: '' });
  const [stageStatuses, setStageStatuses] = useState({});
  const [allStatuses, setAllStatuses] = useState([]);
  const [staff, setStaff] = useState([]);

  // Follow-up
  const [followups, setFollowups] = useState([]);
  const getLocalNow = () => toDateTimeInput(new Date());
  const getDateShortcut = (daysOffset, hour = 10) => { const d = new Date(toDateTimeInput(new Date()).slice(0, 10) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + daysOffset); return `${d.toISOString().slice(0, 10)}T${String(hour).padStart(2, '0')}:00`; };
  const [followupForm, setFollowupForm] = useState({
    next_followup_at: getLocalNow(),
    followup_type: 'call',
    notes: '',
    meeting_url: '',
    notify_lead: true,
  });
  const [savingFollowup, setSavingFollowup] = useState(false);
  const [callStartSignal, setCallStartSignal] = useState(0); // bumping it starts a call from the Call button
  const [searchParams, setSearchParams] = useSearchParams();
  const [retryQueue, setRetryQueue] = useState(() => { try { return parseQueue(sessionStorage.getItem('voiceRetryQueue')); } catch { return []; } });
  const autoCalled = useRef(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const actionsRef = useRef(null);
  const [callRefresh, setCallRefresh] = useState(0);
  const followupCardRef = useRef(null);

  useEffect(() => {
    if (!actionsOpen) return undefined;
    const onDown = (e) => { if (actionsRef.current && !actionsRef.current.contains(e.target)) setActionsOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setActionsOpen(false); };
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [actionsOpen]);

  const saveQueue = (q) => { setRetryQueue(q); try { sessionStorage.setItem('voiceRetryQueue', JSON.stringify(q)); } catch { /* storage unavailable */ } };

  // Open the Schedule Follow-up card with some fields filled in. The agent still presses Schedule: nothing is saved here.
  const prefillFollowup = (patch) => {
    setActiveTab('overview');
    setFollowupForm(f => ({ ...f, ...patch }));
    setTimeout(() => followupCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
  };

  // "Save & schedule follow-up" in the call panel: open the card with the call notes filled in.
  const handleRequestFollowup = ({ notes } = {}) =>
    prefillFollowup({ followup_type: 'call', notes: (notes || '').trim() || followupForm.notes, next_followup_at: followupForm.next_followup_at || getDateShortcut(1, 11) });

  // Suggestions after a call. Each only opens something for the agent to confirm; nothing changes a stage or status by itself.
  const handleNextStep = (key) => {
    if (key === 'retry') prefillFollowup({ followup_type: 'call', next_followup_at: toDateTimeInput(new Date(Date.now() + 2 * 3600 * 1000)), notes: followupForm.notes || 'Retry after no answer' });
    else if (key === 'demo') prefillFollowup({ followup_type: 'demo', next_followup_at: getDateShortcut(1, 11) });
    else if (key === 'whatsapp') window.open(`https://wa.me/${String(lead?.phone || '').replace(/\D/g, '')}`, '_blank', 'noopener,noreferrer');
    else if (key === 'brochure') setShowShareBrochure(true);
    else if (key === 'lost') {
      const lostStage = stages.find(st => st.is_lost);
      if (lostStage) handleStageChange(lostStage.name); // opens the usual "why was this lead lost?" confirmation
      else toast.error('No "lost" stage is set up in your pipeline.');
    }
  };

  const nowHour = parseInt(toDateTimeInput(new Date()).slice(11, 13), 10);
  const quickSlots = [
    { label: 'Today 4 pm', value: getDateShortcut(0, 16), disabled: nowHour >= 16 },
    { label: 'Tomorrow 11 am', value: getDateShortcut(1, 11) },
    { label: 'In 2 days', value: getDateShortcut(2, 10) },
    { label: 'Next week', value: getDateShortcut(7, 10) },
  ];

  // Deep link from the Calling page ("Retry"): /leads/:id?autocall=1 starts the call once, and drops this lead from the retry queue.
  useEffect(() => {
    const fromUrl = searchParams.get('autocall') === '1';
    if (!lead?.id || autoCalled.current || !(autoCall || fromUrl)) return;
    autoCalled.current = true;
    setCallStartSignal(n => n + 1);
    saveQueue(retryQueue.filter(q => q !== lead.id));
    if (fromUrl) { const next = new URLSearchParams(searchParams); next.delete('autocall'); setSearchParams(next, { replace: true }); }
  }, [lead?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Follow-up history with pagination
  const [followupHistory, setFollowupHistory] = useState([]);
  const [followupPage, setFollowupPage] = useState(1);
  const [followupPagination, setFollowupPagination] = useState({ total: 0, pages: 1 });
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [editingFollowupId, setEditingFollowupId] = useState(null);
  const [editFollowupForm, setEditFollowupForm] = useState({ next_followup_at: '', followup_type: 'call', notes: '', meeting_url: '' });
  const [savingFollowupEdit, setSavingFollowupEdit] = useState(false);
  const FOLLOWUP_LIMIT = 5;

  const loadedForId = useRef(null);
  useEffect(() => {
    if (loadedForId.current === id) return; // StrictMode dev double-invoke guard
    loadedForId.current = id;
    loadData(); loadStages(); loadTemplatesAndBrochures();
  }, [id]);
  useEffect(() => { if (id) loadFollowupHistory(); }, [id, followupPage]);

  // Reset ephemeral UI state when switching leads via Prev/Next — the component
  // stays mounted across the id change, so nothing here resets on its own.
  useEffect(() => {
    setActiveTab('overview');
    setEditing(false);
    setShowTmplPicker(false);
    setShareTab('templates');
    setFollowupPage(1);
    setHistoryExpanded(false);
    setEditingFollowupId(null);
    setNewMessage('');
    setStageSaving(false);
    setLostReasonModal({ open: false, newStage: null, reason: '', customReason: '' });
    setFollowupForm({ next_followup_at: getLocalNow(), followup_type: 'call', notes: '', meeting_url: '', notify_lead: true });
    setShowTeamComm(false);
    setTeamCommForm({ recipient_id: '', method: 'internal', message: '' });
    setTeamCommError('');
  }, [id]);

  const loadTemplatesAndBrochures = async () => {
    try {
      const [tmplRes, brochRes] = await Promise.all([
        templateAPI.getAll().catch(() => ({ data: { templates: [] } })),
        brochuresAPI.getAll().catch(() => ({ data: { brochures: [] } })),
      ]);
      setTemplates(tmplRes.data.templates || []);
      setTmplsLoaded(true);
      setBrochures(brochRes.data.brochures || []);
      setBrochuresLoaded(true);
    } catch (e) { console.error(e); }
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [leadRes, msgRes, quoteRes, enrollRes] = await Promise.all([
        leadAPI.getOne(id),
        whatsappAPI.getConversation(id).catch(() => ({ data: { messages: [] } })),
        quotationsAPI.getAll({ lead_id: id }).catch(() => ({ data: { quotations: [] } })),
        automationAPI.getEnrollments([id]).catch(() => ({ data: { enrollments: {} } })),
      ]);
      setLead(leadRes.data.lead);
      setFollowups(leadRes.data.followups || []);
      setActivities(leadRes.data.activities || []);
      setMessages(msgRes.data.messages || []);
      setQuotations(quoteRes.data.quotations || []);
      setEnrollment(enrollRes.data.enrollments?.[id] || null);
      setForm(leadRes.data.lead);
    } catch (e) {
      // A merged duplicate (old link, notification, bookmark): open the lead it was merged into.
      if (e.response?.data?.code === 'LEAD_MERGED' && e.response.data.merged_into_id) {
        toast.success('This lead was merged with a duplicate — showing the combined lead.');
        navigate(`/leads/${e.response.data.merged_into_id}`, { replace: true });
        return;
      }
      console.error(e);
    }
    finally { setLoading(false); }
  };

  const loadStages = async () => {
    try {
      const { data } = await statusAPI.byStage().catch(() => stageAPI.getAll().then(r => ({ data: { stages: (r.data.stages || []).map(s => ({ ...s, statuses: [] })) } })));
      const stgs = data.stages || [];
      setStages(stgs);
      const byStage = {};
      const all = [];
      stgs.forEach(s => {
        if (s.statuses?.length) {
          byStage[s.name?.toLowerCase()] = s.statuses;
          all.push(...s.statuses);
        }
      });
      setStageStatuses(byStage);
      setAllStatuses(all);
    } catch (e) { console.error(e); }
  };

  const loadStaff = async () => {
    if (staff.length > 0) return;
    try {
      const { data } = await staffAPI.getAll().catch(() => ({ data: { staff: [] } }));
      setStaff(data.staff || []);
    } catch (e) { console.error(e); }
  };

  const loadFollowupHistory = async () => {
    setHistoryLoading(true);
    try {
      const { data } = await followupAPI.getAll({ lead_id: id, status: 'all', page: followupPage, limit: FOLLOWUP_LIMIT });
      setFollowupHistory(data.followups || []);
      setFollowupPagination(data.pagination || { total: 0, pages: 1 });
    } catch (e) { console.error(e); }
    finally { setHistoryLoading(false); }
  };

  const handleSave = async () => {
    const errors = {};
    const phoneDigits = (form.phone || '').replace(/\D/g, '');
    if (!form.phone?.trim()) errors.phone = 'Phone number is required';
    else { try { normalizePhone(form.phone); } catch (error) { errors.phone = error.message; } }
    if (form.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = 'Enter a valid email address';
    setLeadFormErrors(errors);
    if (Object.keys(errors).length) return;
    try {
      const { stage, lead_status, ...updateFields } = form;
      await leadAPI.update(id, updateFields);
      let data;
      try {
        ({ data } = await leadAPI.getOne(id));
      } catch (fetchErr) {
        // The save succeeded, but the lead is no longer visible to this user —
        // it was reassigned to another staff member. Don't report that as an error.
        const reassigned = fetchErr.response?.status === 404 && (form.assigned_to || null) !== (lead?.assigned_to || null);
        if (!reassigned) throw fetchErr;
        toast.success('Lead reassigned');
        setEditing(false);
        setLeadFormErrors({});
        if (onClose) onClose(); else navigate('/leads');
        return;
      }
      setLead(data.lead);
      setForm(data.lead);
      setFollowups(data.followups || []);
      setActivities(data.activities || []);
      setEditing(false);
      setLeadFormErrors({});
    } catch (e) { toast.error(e.response?.data?.error || e.message || 'Failed to save'); }
  };

  const handleStageChange = async (newStage) => {
    const stageObj = stages.find(s => s.name.toLowerCase() === newStage.toLowerCase());
    if (stageObj?.is_lost) {
      setLostReasonModal({ open: true, newStage, reason: '', customReason: '' });
      return;
    }
    setStageSaving(true);
    try {
      await leadAPI.update(id, { stage: newStage, lead_status: '' });
      setLead(prev => ({ ...prev, stage: newStage, lead_status: '' }));
    } catch (e) { toast.error('Failed to update stage'); }
    finally { setStageSaving(false); }
  };

  const confirmLostStage = async () => {
    const finalReason = lostReasonModal.reason === 'Other'
      ? (lostReasonModal.customReason || 'Other')
      : lostReasonModal.reason;
    if (!finalReason) return;
    setStageSaving(true);
    try {
      await leadAPI.update(id, { stage: lostReasonModal.newStage, lead_status: '', lost_reason: finalReason });
      setLead(prev => ({ ...prev, stage: lostReasonModal.newStage, lead_status: '' }));
      closeLostModal();
      loadData();
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to update stage'); }
    finally { setStageSaving(false); }
  };

  const handleStatusChange = async (newStatus) => {
    try {
      await leadAPI.update(id, { lead_status: newStatus });
      setLead(prev => ({ ...prev, lead_status: newStatus }));
    } catch (e) { toast.error('Failed to update status'); }
  };

  const handleScheduleFollowup = async () => {
    if (!followupForm.next_followup_at) return toast.error('Please pick a date and time');
    setSavingFollowup(true);
    try {
      // Convert local datetime string to UTC ISO so the server (UTC) stores it correctly
      const utcAt = dateTimeInputToUTC(followupForm.next_followup_at);
      const { data } = await leadAPI.addFollowup(id, {
        ...followupForm,
        next_followup_at: utcAt,
        notes: (followupForm.notes || '').trim() || null,
      });
      notifyBookingWhatsApp(toast, data);
      setFollowupForm({ next_followup_at: '', followup_type: 'call', notes: '', meeting_url: '', notify_lead: true });
      setFollowupPage(1);
      loadData();
      loadFollowupHistory();
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to schedule follow-up'); }
    finally { setSavingFollowup(false); }
  };

  const toLocalInputValue = toDateTimeInput;

  const startEditFollowup = (f) => {
    setEditingFollowupId(f.id);
    setEditFollowupForm({
      next_followup_at: toLocalInputValue(f.next_followup_at),
      followup_type: f.followup_type || 'call',
      notes: f.notes || '',
      meeting_url: f.meeting_url || '',
    });
  };

  const cancelEditFollowup = () => setEditingFollowupId(null);

  const saveFollowupEdit = async () => {
    if (!editFollowupForm.next_followup_at) return toast.error('Please pick a date and time');
    setSavingFollowupEdit(true);
    try {
      const utcAt = dateTimeInputToUTC(editFollowupForm.next_followup_at);
      await followupAPI.update(editingFollowupId, {
        ...editFollowupForm,
        next_followup_at: utcAt,
        notes: (editFollowupForm.notes || '').trim() || null,
      });
      setEditingFollowupId(null);
      loadFollowupHistory();
      loadData();
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to update follow-up'); }
    finally { setSavingFollowupEdit(false); }
  };

  const handleAIScore = async () => {
    try {
      await aiAPI.scoreLead(id);
      loadData();
    } catch (e) { toast.error('AI scoring failed'); }
  };

  const handleMarkContacted = async () => {
    try {
      await leadAPI.markContacted(id);
      loadData();
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to mark as contacted'); }
  };

  const handleSendMessage = async () => {
    if (!newMessage.trim()) return;
    try {
      const { data } = await whatsappAPI.send(id, newMessage);
      setNewMessage('');
      // Show the sent message immediately — the backend already returns the saved
      // row, so don't wait on the full loadData() refetch (which can lag or race)
      // just to see what we ourselves just sent.
      if (data?.message) setMessages(prev => [...prev, data.message]);
      loadData();
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to send'); }
  };

  const handleOpenTmplPicker = async () => {
    if (!tmplsLoaded) {
      try {
        const { data } = await templateAPI.getAll();
        setTemplates(data.templates || []);
        setTmplsLoaded(true);
      } catch (e) { console.error(e); }
    }
    setShowTmplPicker(v => !v);
  };

  const handleSelectTemplate = async (tmpl) => {
    try {
      const { data } = await templateAPI.generate(tmpl.id, { lead_id: id });
      setNewMessage(data.message);
      setShowTmplPicker(false);
    } catch (e) { toast.error('Failed to generate message'); }
  };

  // Saved (free-text) templates only work inside WhatsApp's 24-hour window, and they go to
  // a real customer — so check the window first and show the filled-in text before sending.
  const handleSendTemplateWhatsApp = async (tmpl, e) => {
    e.stopPropagation();
    const last = lastInboundAt(messages);
    if (!last || Date.now() - last > 24 * 60 * 60 * 1000) {
      toast.error("It's been more than 24 hours since this lead's last message, so only an approved template can be sent. Use Templates in the chat composer.");
      return;
    }
    try {
      const { data } = await templateAPI.generate(tmpl.id, { lead_id: id });
      if (!await confirm({ title: `Send "${tmpl.name}" to ${lead.name}?`, message: data.message, confirmText: 'Send', destructive: false })) return;
      await whatsappAPI.send(id, data.message);
      setShowTmplPicker(false);
      await loadData();
      toast.success('Message sent.');
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to send message'); }
  };

  const handleShareBrochureWA = async (brochureId) => {
    if (sharingBrochureId) return;
    setSharingBrochureId(brochureId);
    try {
      const { data } = await brochuresAPI.shareWithLead(brochureId, id);
      if (!data.sent) toast.error(data.error || 'Message queued but delivery failed.');
      else toast.success('Brochure sent.');
      const shared = brochures.find(b => b.id === brochureId);
      await handleBrochureShared(shared);
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to share brochure'); }
    finally { setSharingBrochureId(null); }
  };

  const handleBrochureShared = async (brochure) => {
    await loadData();
    setActivities(prev => {
      const alreadyLogged = prev.some(a => a.activity_type === 'share_material' && brochure?.name && a.description?.includes(brochure.name));
      if (alreadyLogged) return prev;
      return [{
        id: `local-share-${Date.now()}`,
        activity_type: 'share_material',
        title: 'Brochure shared',
        description: brochure?.name ? `Shared "${brochure.name}" via WhatsApp` : 'Shared a brochure via WhatsApp',
        created_at: new Date().toISOString(),
      }, ...prev];
    });
  };

  const handleSendTeamComm = async () => {
    if (!teamCommForm.recipient_id) return setTeamCommError('Select who this is for');
    if (!teamCommForm.message.trim()) return setTeamCommError('Write a message first');
    const recipient = staff.find(s => String(s.id) === String(teamCommForm.recipient_id));

    if ((teamCommForm.method === 'call' || teamCommForm.method === 'whatsapp') && !recipient?.phone) {
      return setTeamCommError(`No phone number on file for ${recipient?.name || 'this staff member'}`);
    }
    setTeamCommError('');

    // Open the tab synchronously (inside the click gesture) so the browser's
    // popup blocker doesn't swallow it once we await the note creation below.
    let waWindow = null;
    if (teamCommForm.method === 'whatsapp') {
      waWindow = window.open('', '_blank');
      // Sever window.opener ourselves (same effect as the `noopener` feature flag)
      // without it nulling out the window reference we need to redirect below.
      if (waWindow) waWindow.opener = null;
    }

    setSendingTeamComm(true);
    try {
      const methodLabel = { internal: 'Internal note', call: 'Call', whatsapp: 'WhatsApp' }[teamCommForm.method];
      await notesAPI.create(id, {
        note: `[To ${recipient?.name || 'Team'} · ${methodLabel}] ${teamCommForm.message.trim()}`,
        note_type: teamCommForm.method === 'call' ? 'call' : 'general',
      });
      setActivities(prev => [{
        id: `local-team-msg-${Date.now()}`,
        activity_type: 'team_message',
        title: `${methodLabel} to ${recipient?.name || 'team'}`,
        description: teamCommForm.message.trim(),
        created_at: new Date().toISOString(),
      }, ...prev]);

      if (teamCommForm.method === 'call' && recipient?.phone) {
        window.open(`tel:${recipient.phone}`, '_self');
      } else if (teamCommForm.method === 'whatsapp' && recipient?.phone) {
        const waUrl = `https://wa.me/${recipient.phone.replace(/\D/g, '')}?text=${encodeURIComponent(teamCommForm.message.trim())}`;
        if (waWindow) waWindow.location.href = waUrl;
        else window.open(waUrl, '_blank', 'noopener,noreferrer');
      }

      toast.success('Sent to ' + (recipient?.name || 'team member'));
      setTeamCommForm({ recipient_id: '', method: 'internal', message: '' });
      setShowTeamComm(false);
    } catch (e) {
      if (waWindow) waWindow.close();
      toast.error(e.response?.data?.error || 'Failed to send');
    }
    finally { setSendingTeamComm(false); }
  };

  const nextFollowup = followups.find(f => !f.is_completed && f.next_followup_at);

  if (loading && !lead) {
    return (
      <div className="max-w-5xl mx-auto animate-pulse">
        <div className="border-b space-y-3 pb-3 pt-1">
          <div className="flex items-center justify-between">
            <div className="h-4 w-24 bg-gray-200 rounded" />
            <div className="h-8 w-28 bg-gray-200 rounded-lg" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-5 w-40 bg-gray-200 rounded" />
            <div className="h-4 w-14 bg-gray-200 rounded-full" />
          </div>
          <div className="flex gap-1.5">
            <div className="h-7 w-20 bg-gray-200 rounded-lg" />
            <div className="h-7 w-16 bg-gray-200 rounded-lg" />
            <div className="h-7 w-24 bg-gray-200 rounded-lg" />
            <div className="h-7 w-20 bg-gray-200 rounded-lg" />
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-4">
          <div className="space-y-4">
            <div className="h-48 bg-gray-100 rounded-2xl border" />
            <div className="h-32 bg-gray-100 rounded-2xl border" />
          </div>
          <div className="space-y-4">
            <div className="h-40 bg-gray-100 rounded-2xl border" />
            <div className="h-32 bg-gray-100 rounded-2xl border" />
          </div>
        </div>
      </div>
    );
  }
  if (!lead) return <p>Lead not found</p>;

  const isWon = stages.find(s => s.name.toLowerCase() === (lead.stage || '').toLowerCase())?.is_won;
  const balanceDue = Math.max(0, Number(lead.deal_value || 0) - Number(lead.advance_received || 0));
  const lastStageChange = activities.find(a => a.activity_type === 'stage_change');
  const stageSince = lastStageChange?.created_at || lead.created_at;

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'chat', label: 'Chat' },
    { id: 'notes', label: 'Notes & Files' },
    ...(financeOn ? [{ id: 'finance', label: 'Finance' }] : []),
    { id: 'automation', label: 'Automation' },
    { id: 'activity', label: 'Activity' },
  ];

  const fmtDateTime = (d) => d ? formatLeadTime(d, lead, { dateStyle: undefined, timeStyle: undefined,  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
  const automationStatusStyle = {
    active:    { label: 'Active',    cls: 'bg-blue-50 text-blue-700', dot: 'bg-blue-500' },
    completed: { label: 'Completed', cls: 'bg-teal-50 text-teal-700', dot: 'bg-teal-500' },
    blocked: { label: 'Blocked', cls: 'bg-red-50 text-red-700', dot: 'bg-red-500' },
    failed: { label: 'Failed', cls: 'bg-red-50 text-red-700', dot: 'bg-red-500' },
    uncertain: { label: 'Uncertain', cls: 'bg-amber-50 text-amber-800', dot: 'bg-amber-500' },
    human_review: { label: 'Needs review', cls: 'bg-amber-50 text-amber-800', dot: 'bg-amber-500' },
    awaiting_reply: { label: 'Awaiting reply', cls: 'bg-blue-50 text-blue-700', dot: 'bg-blue-500' },
    cancelled: { label: 'Cancelled', cls: 'bg-gray-100 text-gray-500', dot: 'bg-gray-400' },
  };

  return (
    <div className="max-w-5xl mx-auto relative">
      {loading && (
        <div className="absolute inset-0 z-30 bg-white/70 backdrop-blur-[1px] flex items-start justify-center pt-20 transition-opacity duration-150">
          <div className="w-8 h-8 border-3 border-brand-200 border-t-brand-600 rounded-full animate-spin" />
        </div>
      )}
      <div className="sticky -top-4 sm:-top-6 z-20 -mx-4 sm:-mx-6 px-4 sm:px-6 bg-white border-b space-y-2 pb-3 pt-5 sm:pt-7">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-1">
            {!onClose && (
              <button onClick={() => navigate(-1)} className="shrink-0 whitespace-nowrap flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700">
                <ArrowLeft size={16} /> Back
              </button>
            )}
            {(onPrev || onNext) && (
              <div className={`flex items-center gap-1 ${onClose ? '' : 'ml-2 pl-2 border-l'}`}>
                <button onClick={onPrev} disabled={!hasPrev || loading} title="Previous lead"
                  className="p-1.5 rounded-lg border hover:bg-gray-50 disabled:opacity-30 disabled:cursor-not-allowed">
                  <ChevronLeft size={15} />
                </button>
                <button onClick={onNext} disabled={!hasNext || loading} title="Next lead"
                  className="p-1.5 rounded-lg border hover:bg-gray-50 disabled:opacity-30 disabled:cursor-not-allowed">
                  <ChevronRight size={15} />
                </button>
              </div>
            )}
          </div>
          <div className="relative shrink-0" ref={actionsRef}>
            <button type="button" onClick={() => setActionsOpen(o => !o)} aria-haspopup="menu" aria-expanded={actionsOpen}
              className="whitespace-nowrap px-3 py-2 bg-gray-100 text-gray-700 rounded-lg text-sm font-medium flex items-center gap-1.5 hover:bg-gray-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
              Actions <ChevronDown size={14} className={`transition-transform ${actionsOpen ? 'rotate-180' : ''}`} />
            </button>
            {actionsOpen && (
              <div role="menu" className="absolute right-0 top-full mt-1 w-56 bg-white border rounded-lg shadow-lg z-30 py-1">
                <button role="menuitem" onClick={() => { setActionsOpen(false); setShowShareBrochure(true); }} className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex items-center gap-2">
                  <Share2 size={14} className="text-indigo-600" /> Share Brochure
                </button>
                <button role="menuitem" onClick={() => { setActionsOpen(false); navigate(`/quotations/new?lead_id=${id}`); }} className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex items-center gap-2">
                  <FileText size={14} className="text-purple-600" /> New Quotation
                </button>
                <button role="menuitem" onClick={() => { setActionsOpen(false); loadStaff(); setTeamCommError(''); setTeamCommForm(f => ({ ...f, recipient_id: lead?.assigned_to || '' })); setShowTeamComm(true); }} className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex items-center gap-2">
                  <Users size={14} className="text-brand-600" /> Team Communication
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          {lead.lead_number && (
            <span className="shrink-0 text-xs font-mono text-gray-400">{lead.lead_number}</span>
          )}
          <h2 className="text-base font-bold truncate">{lead.name}</h2>
          <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold ${scoreColors[lead.lead_score]}`}>
            {lead.lead_score?.toUpperCase()}
          </span>
          <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-600 capitalize">
            {lead.stage}
          </span>
          <LeadCallButton lead={lead} startSignal={callStartSignal} onLogged={() => { loadData(); setCallRefresh(k => k + 1); }} onRequestFollowup={handleRequestFollowup} onNextStep={handleNextStep} />
          <a href={`https://wa.me/${lead.phone}`} target="_blank" rel="noopener noreferrer" title="WhatsApp" aria-label="WhatsApp" className="shrink-0 p-2 bg-green-50 text-green-600 rounded-lg"><MessageCircle size={14} /></a>
        </div>
        <LastCallLine leadId={lead.id} refreshKey={callRefresh} />
        {retryQueue.length > 0 && (
          <div role="status" className="flex items-center justify-between gap-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs text-amber-900">
            <span>Retry queue: {retryQueue.length} more lead{retryQueue.length === 1 ? '' : 's'} to call.</span>
            <span className="flex gap-3 font-semibold">
              <button type="button" onClick={() => { const [next, ...rest] = retryQueue; saveQueue(rest); if (onOpenLead) onOpenLead(next); else navigate(`/leads/${next}?autocall=1`); }} className="underline">Next lead</button>
              <button type="button" onClick={() => saveQueue([])} className="underline">Stop</button>
            </span>
          </div>
        )}

        <div className="flex flex-wrap gap-1">
          {tabs.map(t => (
            <button key={t.id} onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                activeTab === t.id ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'overview' && (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-4">
       <div className="space-y-4">
        {/* Lead Intent */}
        <LeadIntentCard lead={lead} activities={activities} onRecalculate={handleAIScore} />

        {/* Recent calls (CurveLead Voice) — hidden when calling isn't enabled */}
        <LeadCallsCard leadId={id} lead={lead} refreshKey={callRefresh} />

        {/* Automation Sequence — only shown if this lead has ever been enrolled */}
        {enrollment && (
          <div className="bg-white rounded-2xl border p-5">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold flex items-center gap-1.5 text-gray-800">
                <Zap size={14} className="text-brand-500" /> Automation Sequence
              </h3>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                enrollment.status === 'active' ? 'bg-blue-50 text-blue-700'
                : enrollment.status === 'completed' ? 'bg-teal-50 text-teal-700'
                : isBlockedEnrollment(enrollment) ? 'bg-red-50 text-red-700'
                : 'bg-gray-100 text-gray-500'
              }`}>
                {enrollment.status === 'active' ? 'In Progress' : enrollment.status === 'completed' ? 'Completed' : isBlockedEnrollment(enrollment) ? blockedLabel(enrollment) : 'Cancelled'}
              </span>
            </div>
            <p className="text-sm font-medium text-gray-800">{enrollment.sequence_name}</p>
            <p className="text-xs text-gray-500 mt-0.5">
              Step {enrollment.current_step + 1} of {enrollment.steps?.length || 1}
            </p>
          </div>
        )}

        {/* Lead Info */}
        <div className="bg-white rounded-2xl border p-5">
            <div className="flex items-start justify-between mb-4">
              <div className="flex-1 min-w-0 pr-2">
                {lead.lead_number && (
                  <span className="block text-xs font-mono text-gray-400 mb-0.5">{lead.lead_number}</span>
                )}
                {editing ? (
                  <input value={form.name || ''} onChange={e => setForm({ ...form, name: e.target.value })}
                    placeholder="Full name"
                    className="text-xl font-bold w-full border-b focus:outline-none focus:border-brand-500" />
                ) : <h2 className="text-xl font-bold truncate">{lead.name}</h2>}
                <span className={`mt-1 inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${scoreColors[lead.lead_score]}`}>
                  {lead.lead_score?.toUpperCase()}
                </span>
              </div>
              <div className="flex gap-1 shrink-0">
                {editing && (
                  <button onClick={() => { setEditing(false); setForm(lead); setLeadFormErrors({}); }} className="p-2 hover:bg-gray-100 rounded-lg text-gray-400" title="Cancel">
                    <X size={16} />
                  </button>
                )}
                <button onClick={() => editing ? handleSave() : (setEditing(true), loadStaff(), setLeadFormErrors({}))} className="p-2 hover:bg-gray-100 rounded-lg" title={editing ? 'Save' : 'Edit'}>
                  {editing ? <Check size={16} className="text-brand-600" /> : <Edit2 size={16} />}
                </button>
              </div>
            </div>

            <div className="space-y-3 text-sm">
              {editing ? (
                <div key="edit" className="field-fade-in grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-xs text-gray-500">Phone <span className="text-red-500">*</span></label>
                    <input type="tel" value={form.phone || ''}
                      onChange={e => { setForm({ ...form, phone: e.target.value }); if (leadFormErrors.phone) setLeadFormErrors(er => ({ ...er, phone: undefined })); }}
                      className={`w-full mt-0.5 px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-300 ${leadFormErrors.phone ? 'border-red-500' : ''}`} />
                    {leadFormErrors.phone && <p className="text-xs text-red-500 mt-1">{leadFormErrors.phone}</p>}
                  </div>
                  <div>
                    <label className="text-xs text-gray-500">Email</label>
                    <input type="email" value={form.email || ''}
                      onChange={e => { setForm({ ...form, email: e.target.value }); if (leadFormErrors.email) setLeadFormErrors(er => ({ ...er, email: undefined })); }}
                      className={`w-full mt-0.5 px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-300 ${leadFormErrors.email ? 'border-red-500' : ''}`} />
                    {leadFormErrors.email && <p className="text-xs text-red-500 mt-1">{leadFormErrors.email}</p>}
                  </div>
                  <div><label className="block text-xs text-gray-600 mb-1">Product interest</label><input value={form.product || ''} onChange={e => setForm({ ...form, product: e.target.value })} className="w-full border rounded-lg p-2 text-sm" /></div>
                  <div>
                    <label className="text-xs text-gray-500">Business Name</label>
                    <input value={form.business_name || ''} onChange={e => setForm({ ...form, business_name: e.target.value })}
                      className="w-full mt-0.5 px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-300" />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500">City</label>
                    <input value={form.location || ''} onChange={e => setForm({ ...form, location: e.target.value })}
                      className="w-full mt-0.5 px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-300" />
                  </div>
                  <div className="col-span-2"><LeadPlaceFields value={form} onChange={patch => setForm(f => ({ ...f, ...patch }))} /></div>
                  <div className="col-span-2">
                    <label className="text-xs text-gray-500">Address</label>
                    <textarea value={form.address || ''} onChange={e => setForm({ ...form, address: e.target.value })}
                      rows={2} className="w-full mt-0.5 px-3 py-2 border rounded-lg text-sm resize-none focus:outline-none focus:ring-2 focus:ring-brand-300" />
                  </div>
                  <div>
                    <label className="text-xs text-gray-500">Source</label>
                    <select value={form.source || 'manual'} onChange={e => setForm({ ...form, source: e.target.value })}
                      className="w-full mt-0.5 px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-300">
                      <option value="manual">Manual</option>
                      <option value="meta_ads">Meta Ads</option>
                      <option value="google_ads">Google Ads</option>
                      <option value="whatsapp">WhatsApp</option>
                      <option value="referral">Referral</option>
                      <option value="website">Website</option>
                      <option value="walkin">Walk-in</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-gray-500">Assign To</label>
                    <select value={form.assigned_to || ''} onChange={e => setForm({ ...form, assigned_to: e.target.value || null })}
                      className="w-full mt-0.5 px-3 py-2 border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-300">
                      <option value="">Unassigned</option>
                      {staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-gray-500">Quoted Price ({currencySymbol()})</label>
                    <input type="number" min="0" value={form.deal_value || ''} onChange={e => setForm({ ...form, deal_value: e.target.value })}
                      placeholder="0"
                      className="w-full mt-0.5 px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-300" />
                  </div>
                  {isWon && !financeOn && (
                    <div>
                      <label className="text-xs text-gray-500">Advance Received ({currencySymbol()})</label>
                      <input type="number" min="0" value={form.advance_received || ''} onChange={e => setForm({ ...form, advance_received: e.target.value })}
                        placeholder="0"
                        className="w-full mt-0.5 px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-300" />
                    </div>
                  )}
                  <div className="col-span-2">
                    <label className="text-xs text-gray-500">Notes</label>
                    <textarea value={form.notes || ''} onChange={e => setForm({ ...form, notes: e.target.value })}
                      rows={2} className="w-full mt-0.5 px-3 py-2 border rounded-lg text-sm resize-none focus:outline-none focus:ring-2 focus:ring-brand-300" />
                  </div>
                </div>
              ) : (
                <div key="view" className="field-fade-in space-y-3">
                  <div className="flex items-center gap-2">
                    <Building2 size={14} className="text-gray-400 shrink-0" />
                    {lead.business_name ? (
                      <span className="truncate">{lead.business_name}</span>
                    ) : (
                      <button onClick={() => { setEditing(true); loadStaff(); }} className="text-xs text-brand-600 hover:underline">Add business name →</button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Phone size={14} className="text-gray-400 shrink-0" />
                    <a href={`tel:${lead.phone}`} onClick={() => leadAPI.logCall(lead.id).catch(() => {})} className="hover:text-brand-600">{lead.phone}</a>
                  </div>
                  {lead.email && (
                    <div className="flex items-center gap-2">
                      <Mail size={14} className="text-gray-400 shrink-0" />
                      <a href={`mailto:${lead.email}`} className="hover:text-brand-600 truncate">{lead.email}</a>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <MapPin size={14} className="text-gray-400 shrink-0" />
                    {lead.location || lead.state || lead.country ? (
                      <span>{[lead.location, lead.state, lead.country ? countryName(lead.country) : null].filter(Boolean).join(', ')}</span>
                    ) : (
                      <button onClick={() => { setEditing(true); loadStaff(); }} className="text-xs text-brand-600 hover:underline">Add city →</button>
                    )}
                  </div>
                  <div className="flex items-center gap-2" title="Lead's own local time">
                    <LeadClockChip lead={lead} />
                  </div>
                  <div className="flex items-start gap-2" data-testid="lead-timezone-setting">
                    <Globe size={14} className="text-gray-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-xs text-gray-500">Timezone</p>
                      <p className="font-medium break-words">{leadZone(lead).timezone} <span className="text-gray-400 font-normal">({leadZone(lead).abbreviation})</span></p>
                      <p className="text-[11px] text-gray-400">
                        {leadZone(lead).fallback ? 'Workspace timezone — lead location unknown' : zoneSourceLabel(leadZone(lead))}
                        {' · '}<button type="button" onClick={() => { setEditing(true); loadStaff(); }} className="text-brand-600 hover:underline">Change</button>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <Navigation size={14} className="text-gray-400 shrink-0 mt-0.5" />
                    {lead.address ? (
                      <span className="whitespace-pre-wrap">{lead.address}</span>
                    ) : (
                      <button onClick={() => { setEditing(true); loadStaff(); }} className="text-xs text-brand-600 hover:underline">Add address →</button>
                    )}
                  </div>
                  <div className="pt-2 border-t">
                    <p className="text-xs text-gray-500">Source</p>
                    <p className="capitalize font-medium">{sourceLabel(lead.source)}</p>
                  </div>
                  {(lead.campaign_name || lead.source_detail) && (
                    <div className="pt-2 border-t">
                      <p className="text-xs text-gray-500">Campaign</p>
                      {lead.campaign_name ? (
                        <button onClick={() => navigate(`/campaigns/${lead.campaign_id}`)} className="font-medium text-brand-600 hover:underline text-left">
                          {lead.campaign_name}
                        </button>
                      ) : (
                        <p className="font-medium">—</p>
                      )}
                      {lead.source_detail && <p className="text-xs text-gray-500 mt-0.5">Ad: {lead.source_detail}</p>}
                    </div>
                  )}
                  <div className="pt-2 border-t">
                    <p className="text-xs text-gray-500">Lead date</p>
                    <p className="font-medium flex items-center gap-1.5">
                      <Calendar size={13} className="text-gray-400" />
                      {formatLeadTime(lead.lead_date || lead.created_at, lead, { dateStyle: undefined, timeStyle: undefined,  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}
                    </p>
                    {/* The list shows when CurveLead saved the lead; say so when it differs from the lead date. */}
                    {lead.lead_date && lead.created_at && Math.abs(new Date(lead.lead_date) - new Date(lead.created_at)) > 60000 && (
                      <p className="text-[11px] text-gray-400 mt-0.5">Added to CurveLead {formatLeadTime(lead.created_at, lead, { dateStyle: undefined, timeStyle: undefined, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p>
                    )}
                  </div>
                  <div className="pt-2 border-t">
                    <p className="text-xs text-gray-500">Assigned To</p>
                    {lead.assigned_to_name ? (
                      <p className="font-medium">{lead.assigned_to_name}</p>
                    ) : (
                      <button onClick={() => { setEditing(true); loadStaff(); }} className="text-xs text-brand-600 hover:underline">Assign a staff member →</button>
                    )}
                  </div>
                  <div className="pt-2 border-t">
                    <p className="text-xs text-gray-500">Notes</p>
                    {lead.notes ? (
                      <LeadNoteText notes={lead.notes} />
                    ) : (
                      <button onClick={() => { setEditing(true); loadStaff(); }} className="text-xs text-brand-600 hover:underline">Add notes →</button>
                    )}
                  </div>
                  {(!!Number(lead.deal_value) || isWon) && (
                    <div className="pt-2 border-t flex flex-wrap gap-2">
                      {!!Number(lead.deal_value) && (
                        <div className="flex-1 min-w-[100px] bg-gray-50 rounded-lg px-3 py-2">
                          <p className="text-[10px] text-gray-500">Quoted Price</p>
                          <p className="text-sm font-bold">{formatMoney(Number(lead.deal_value))}</p>
                        </div>
                      )}
                      {isWon && financeOn && (
                        <button type="button" onClick={() => setActiveTab('finance')} className="flex-1 min-w-[100px] bg-green-50 rounded-lg px-3 py-2 text-left">
                          <p className="text-[10px] text-gray-500">Payments</p>
                          <p className="text-sm font-bold text-green-700">See the Finance tab</p>
                        </button>
                      )}
                      {isWon && !financeOn && (
                        <>
                          <div className="flex-1 min-w-[100px] bg-green-50 rounded-lg px-3 py-2">
                            <p className="text-[10px] text-gray-500">Advance Received</p>
                            <p className="text-sm font-bold text-green-700">{formatMoney(Number(lead.advance_received || 0))}</p>
                          </div>
                          <div className="flex-1 min-w-[100px] bg-amber-50 rounded-lg px-3 py-2">
                            <p className="text-[10px] text-gray-500">Balance Due</p>
                            <p className="text-sm font-bold text-amber-700">{formatMoney(balanceDue)}</p>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Stage Dropdown — always visible */}
              <div className={editing ? '' : 'pt-2 border-t'}>
                <p className="text-xs text-gray-500 mb-1">Stage</p>
                <InlineSelect
                  value={(lead.stage || '').toLowerCase()}
                  onChange={handleStageChange}
                  disabled={stageSaving}
                  capitalize
                  options={stages.length > 0
                    ? stages.map(s => ({ value: s.name.toLowerCase(), label: s.name }))
                    : [{ value: (lead.stage || '').toLowerCase(), label: lead.stage || 'Select stage' }]
                  }
                />
                {stageSince && (
                  <p className="text-[10px] text-gray-400 mt-1" title={formatLeadTime(stageSince, lead, { dateStyle: 'medium', timeStyle: 'short' })}>
                    In this stage for {formatDuration(stageSince)}
                  </p>
                )}
              </div>

              {/* Status Dropdown */}
              {(stageStatuses[lead.stage?.toLowerCase()]?.length > 0 || allStatuses.length > 0) && (
                <div>
                  <p className="text-xs text-gray-500 mb-1">Status</p>
                  <InlineSelect
                    value={lead.lead_status || ''}
                    onChange={handleStatusChange}
                    ringColor="focus:ring-indigo-300"
                    placeholder="— No status —"
                    options={[
                      { value: '', label: '— No status —' },
                      ...(stageStatuses[lead.stage?.toLowerCase()] || allStatuses).map(st => ({ value: st.name, label: st.name })),
                    ]}
                  />
                </div>
              )}

              {lead.score_reason && (
                <div>
                  <p className="text-xs text-gray-500">AI Reason</p>
                  <p className="text-xs">{lead.score_reason}</p>
                </div>
              )}
            </div>

            {!lead.first_response_at && (
              <button onClick={handleMarkContacted} className="mt-2 w-full py-2 bg-brand-50 text-brand-700 rounded-lg text-sm font-medium flex items-center justify-center gap-1">
                <CheckCircle size={14} /> Mark as Contacted
              </button>
            )}
          </div>
       </div>

       <div className="space-y-4">
          {/* Schedule Follow-up */}
          <div ref={followupCardRef} className="bg-white rounded-2xl border p-4">
            <h3 className="font-semibold mb-2 flex items-center gap-2 text-sm">
              <Calendar size={16} /> Schedule Follow-up
            </h3>

            {nextFollowup && (
              <div className={`mb-2 px-3 py-2 rounded-lg border ${nextFollowup.followup_type === 'demo' ? 'bg-violet-50 border-violet-200' : 'bg-amber-50 border-amber-200'}`}>
                <p className={`text-xs font-medium ${nextFollowup.followup_type === 'demo' ? 'text-violet-700' : 'text-amber-700'}`}>
                  {nextFollowup.followup_type === 'demo' ? '🎥 Demo scheduled:' : 'Next scheduled:'}
                </p>
                <p className={`text-xs mt-0.5 ${nextFollowup.followup_type === 'demo' ? 'text-violet-600' : 'text-amber-600'}`}>
                  {formatLeadTime(nextFollowup.next_followup_at, lead, { dateStyle: 'medium', timeStyle: 'short' })}
                  {' '}· <span className="capitalize">{nextFollowup.followup_type}</span>
                </p>
                {nextFollowup.followup_type === 'call' && lead?.phone && (
                  <button type="button" onClick={() => setCallStartSignal(n => n + 1)}
                    className="mt-1.5 px-2.5 py-1 bg-emerald-600 text-white rounded-md text-xs font-semibold flex items-center gap-1 hover:bg-emerald-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
                    <Phone size={11} /> Call now
                  </button>
                )}
              </div>
            )}

            <div className="space-y-2">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Date & Time <span className="text-red-500">*</span></label>
                <div className="flex flex-wrap gap-1.5 mb-2" role="group" aria-label="Quick times">
                  {quickSlots.map(q => (
                    <button key={q.label} type="button" disabled={q.disabled} title={q.disabled ? 'That time has passed' : undefined}
                      onClick={() => setFollowupForm({ ...followupForm, next_followup_at: q.value })} aria-pressed={followupForm.next_followup_at === q.value}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${followupForm.next_followup_at === q.value ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-gray-600 border-gray-300 hover:border-brand-400 hover:text-brand-700'}`}>
                      {q.label}
                    </button>
                  ))}
                </div>
                <DateTimePicker
                  value={followupForm.next_followup_at}
                  onChange={v => setFollowupForm({ ...followupForm, next_followup_at: v })}
                  min={getLocalNow()}
                  className="w-full" />
                <LeadTimeHint value={followupForm.next_followup_at} lead={lead} />
              </div>

              <div>
                <label className="block text-xs text-gray-500 mb-1">Type</label>
                <select value={followupForm.followup_type}
                  onChange={e => setFollowupForm({ ...followupForm, followup_type: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg text-sm bg-white capitalize">
                  {['call', 'whatsapp', 'visit', 'demo'].map(t => (
                    <option key={t} value={t}>{t === 'demo' ? '🎥 Demo' : t}</option>
                  ))}
                </select>
              </div>

              {followupForm.followup_type === 'demo' && (
                <div>
                  <label className="block text-xs text-gray-500 mb-1 flex items-center gap-1">
                    <Video size={11} /> Meeting Link (optional)
                  </label>
                  <input
                    type="url"
                    value={followupForm.meeting_url}
                    onChange={e => setFollowupForm({ ...followupForm, meeting_url: e.target.value })}
                    placeholder="https://meet.google.com/..."
                    className="w-full px-3 py-2 border rounded-lg text-sm border-violet-200 focus:ring-2 focus:ring-violet-300 focus:outline-none" />
                  {lead?.email && followupForm.meeting_url && (
                    <p className="text-[11px] text-violet-600 mt-1 flex items-center gap-1">
                      ✉️ Invite will be sent to {lead.email}
                    </p>
                  )}
                  {!lead?.email && followupForm.meeting_url && (
                    <p className="text-[11px] text-gray-400 mt-1">No email on file — invite won't be sent</p>
                  )}
                </div>
              )}

              {isBookingType(followupForm.followup_type) && (
                <label className="flex items-start gap-2 text-xs text-gray-600 cursor-pointer">
                  <input type="checkbox" checked={followupForm.notify_lead !== false}
                    onChange={e => setFollowupForm({ ...followupForm, notify_lead: e.target.checked })}
                    className="w-4 h-4 mt-0.5 rounded" />
                  <span>Send WhatsApp confirmation &amp; reminders to {lead?.name || 'the lead'}{!lead?.phone && <span className="text-amber-600"> (no phone number on file)</span>}</span>
                </label>
              )}

              <div>
                <input
                  type="text"
                  aria-label="Notes (optional)"
                  value={followupForm.notes}
                  onChange={e => setFollowupForm({ ...followupForm, notes: e.target.value })}
                  placeholder="Notes (optional) — e.g. discuss pricing"
                  className="w-full px-3 py-2 border rounded-lg text-sm" />
              </div>

              <button onClick={handleScheduleFollowup} disabled={savingFollowup}
                className={`w-full py-2 text-white rounded-lg text-sm font-semibold disabled:opacity-60 ${followupForm.followup_type === 'demo' ? 'bg-violet-600 hover:bg-violet-700' : 'bg-brand-600 hover:bg-brand-700'}`}>
                {savingFollowup ? 'Saving...' : followupForm.followup_type === 'demo' ? '🎥 Schedule Demo' : 'Schedule Follow-up'}
              </button>
            </div>
          </div>

          {/* Discussion Notes */}
          <LeadNotes leadId={id} lead={lead} onActivityAdded={loadData} />

          {/* Follow-up History */}
          {(followupHistory.length > 0 || historyLoading) && (
            <div className="bg-white rounded-2xl border p-5">
              <button onClick={() => setHistoryExpanded(v => !v)} className="w-full flex items-center gap-2 text-sm font-semibold">
                <Calendar size={16} /> Follow-up History
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-600">{followupPagination.total}</span>
                <ChevronDown size={14} className={`ml-auto text-gray-400 transition-transform ${historyExpanded ? 'rotate-180' : ''}`} />
              </button>

              {historyExpanded && (
              <div className="mt-3">
              {historyLoading ? (
                <div className="flex justify-center py-4"><div className="w-5 h-5 border-2 border-brand-200 border-t-brand-600 rounded-full animate-spin" /></div>
              ) : (
                <div className="space-y-2">
                  {followupHistory.map(f => (
                    editingFollowupId === f.id ? (
                      <div key={f.id} className="p-2.5 rounded-xl border border-brand-300 bg-brand-50/30 space-y-2">
                        <DateTimePicker value={editFollowupForm.next_followup_at}
                          onChange={v => setEditFollowupForm({ ...editFollowupForm, next_followup_at: v })}
                          className="w-full" />
                        <LeadTimeHint value={editFollowupForm.next_followup_at} lead={lead} />
                        <div className="flex gap-1">
                          {['call', 'whatsapp', 'visit', 'demo'].map(t => (
                            <button key={t} type="button" onClick={() => setEditFollowupForm({ ...editFollowupForm, followup_type: t })}
                              className={`flex-1 py-1 rounded-md text-[11px] font-medium capitalize border transition-colors ${editFollowupForm.followup_type === t ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
                              {t}
                            </button>
                          ))}
                        </div>
                        {editFollowupForm.followup_type === 'demo' && (
                          <input type="url" value={editFollowupForm.meeting_url}
                            onChange={e => setEditFollowupForm({ ...editFollowupForm, meeting_url: e.target.value })}
                            placeholder="Meeting link (optional)"
                            className="w-full px-2 py-1.5 border rounded-lg text-xs" />
                        )}
                        <input type="text" value={editFollowupForm.notes}
                          onChange={e => setEditFollowupForm({ ...editFollowupForm, notes: e.target.value })}
                          placeholder="Notes"
                          className="w-full px-2 py-1.5 border rounded-lg text-xs" />
                        <div className="flex gap-2">
                          <button onClick={cancelEditFollowup} className="flex-1 py-1.5 border rounded-lg text-xs font-medium hover:bg-gray-50">Cancel</button>
                          <button onClick={saveFollowupEdit} disabled={savingFollowupEdit}
                            className="flex-1 py-1.5 bg-brand-600 text-white rounded-lg text-xs font-semibold disabled:opacity-60">
                            {savingFollowupEdit ? 'Saving…' : 'Save'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div key={f.id} onClick={() => startEditFollowup(f)}
                        className={`p-2.5 rounded-xl border cursor-pointer hover:border-brand-300 transition-colors ${f.is_completed ? 'bg-gray-50' : 'bg-white'}`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {f.is_completed
                              ? <CheckCircle size={13} className="text-green-500 shrink-0" />
                              : <Calendar size={13} className="text-brand-500 shrink-0" />
                            }
                            <span className={`text-xs font-medium capitalize ${f.is_completed ? 'text-gray-400 line-through' : 'text-gray-700'}`}>
                              {f.followup_type}
                            </span>
                          </div>
                          {!f.is_completed && (
                            <button
                              onClick={async (e) => { e.stopPropagation(); await followupAPI.complete(f.id, { outcome: 'Done' }); setFollowupPage(1); loadFollowupHistory(); loadData(); }}
                              className="shrink-0 text-[10px] px-2 py-0.5 bg-green-50 text-green-600 rounded-md hover:bg-green-100">
                              Done
                            </button>
                          )}
                        </div>
                        {f.notes && <p className="text-xs text-gray-500 mt-1 truncate">{f.notes}</p>}
                        <p className="text-[10px] text-gray-400 mt-1">
                          {formatLeadTime(f.next_followup_at, lead, { dateStyle: undefined, timeStyle: undefined,  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                    )
                  ))}
                </div>
              )}

              {followupPagination.pages > 1 && (
                <div className="flex items-center justify-between mt-3 pt-3 border-t">
                  <span className="text-[10px] text-gray-400">
                    {(followupPage - 1) * FOLLOWUP_LIMIT + 1}–{Math.min(followupPage * FOLLOWUP_LIMIT, followupPagination.total)} of {followupPagination.total}
                  </span>
                  <div className="flex items-center gap-1">
                    <button onClick={() => setFollowupPage(p => p - 1)} disabled={followupPage === 1}
                      className="p-1 rounded border hover:bg-gray-50 disabled:opacity-40"><ChevronLeft size={13} /></button>
                    <span className="text-xs px-1">{followupPage} / {followupPagination.pages}</span>
                    <button onClick={() => setFollowupPage(p => p + 1)} disabled={followupPage === followupPagination.pages}
                      className="p-1 rounded border hover:bg-gray-50 disabled:opacity-40"><ChevronRight size={13} /></button>
                  </div>
                </div>
              )}
              </div>
              )}
            </div>
          )}

          {/* Quotations */}
          {quotations.length > 0 && (
            <div className="bg-white rounded-2xl border p-5">
              <h3 className="font-semibold mb-3 flex items-center gap-2">
                <FileText size={16} /> Quotations ({quotations.length})
              </h3>
              <div className="space-y-2">
                {quotations.map(q => (
                  <button key={q.id} onClick={() => navigate(`/quotations/${q.id}`)}
                    className="w-full text-left p-2.5 hover:bg-gray-50 rounded-lg border">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono">{q.quote_number}</span>
                      <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-semibold ${
                        q.status === 'accepted' ? 'bg-green-100 text-green-700' :
                        q.status === 'sent' ? 'bg-blue-100 text-blue-700' :
                        q.status === 'rejected' ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-700'
                      }`}>{q.status?.toUpperCase()}</span>
                    </div>
                    <p className="text-sm font-bold text-brand-600 mt-1">{formatMoney(parseFloat(q.total), q.currency)}</p>
                  </button>
                ))}
              </div>
            </div>
          )}
       </div>
      </div>
      )}

      {activeTab === 'chat' && (
      <div className="space-y-4 pt-4">
          {/* WhatsApp Conversation */}
          <div className="bg-white rounded-2xl border p-5">
            <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
              <h3 className="font-semibold flex items-center gap-2"><MessageCircle size={18} /> WhatsApp Conversation</h3>
              {lead.ai_paused && (
                <button
                  onClick={async () => { await leadAPI.update(id, { ai_paused: false }); setLead(prev => ({ ...prev, ai_paused: false })); }}
                  className="flex items-center gap-1.5 text-xs bg-amber-50 text-amber-700 px-2.5 py-1 rounded-full font-medium hover:bg-amber-100">
                  AI replies paused for this lead · Resume AI
                </button>
              )}
            </div>
            <div className="space-y-2 max-h-80 overflow-y-auto mb-3">
              {messages.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-4">No messages yet</p>
              ) : messages.map(m => (
                <div key={m.id} className={`flex ${m.direction === 'outbound' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[70%] px-3 py-2 rounded-2xl text-sm ${m.direction === 'outbound' ? 'bg-brand-600 text-white' : 'bg-gray-100'}`}>
                    <p className="whitespace-pre-wrap">{m.message}</p>
                    <p className={`text-[10px] mt-1 flex items-center gap-1 ${m.direction === 'outbound' ? 'text-white/70 justify-end' : 'text-gray-400'}`}>
                      {formatLeadTime(m.sent_at, lead, { dateStyle: undefined, timeStyle: undefined,  hour: 'numeric', minute: '2-digit' }, { zone: false })}
                      {m.direction === 'outbound' && <MessageStatus status={m.status} />}
                    </p>
                    {m.direction === 'outbound' && m.status === 'failed' && (
                      <p className="mt-1 text-[11px] font-medium text-red-100">Not delivered · <FailureReason detail={m.error_detail} chipClassName="bg-red-900/40 text-red-50" /></p>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Same composer as the inbox: 24-hour window banner, approved-template picker,
                free text locked when the window is closed. */}
            <div className="-mx-5 -mb-5 border-t">
              <InboxComposer leadId={id} leadName={lead.name} messages={messages} messagesLoading={false}
                setMessages={setMessages} onSent={() => setLead(prev => ({ ...prev, ai_paused: true }))} />
            </div>
          </div>

          {/* Share Materials */}
          <div className="bg-white rounded-2xl border p-5">
            <h3 className="font-semibold mb-3 flex items-center gap-2 text-sm">
              <Share2 size={16} /> Share Materials
            </h3>
            <div className="flex gap-1 mb-3">
              {['templates', 'brochures'].map(tab => (
                <button key={tab} onClick={() => setShareTab(tab)}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-medium border capitalize transition-colors ${shareTab === tab ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
                  {tab}
                </button>
              ))}
            </div>

            <div className="max-h-52 overflow-y-auto space-y-1.5">
              {shareTab === 'templates' ? (
                !tmplsLoaded ? (
                  <p className="text-xs text-gray-400 text-center py-3">Loading...</p>
                ) : templates.length === 0 ? (
                  <p className="text-xs text-gray-400 text-center py-3">No templates. Create them in Settings → Templates.</p>
                ) : templates.map(t => (
                  <div key={t.id} className="flex items-center gap-2 p-2 hover:bg-gray-50 rounded-lg border">
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium truncate">{t.name}</p>
                      <p className="text-[11px] text-gray-400 capitalize">{t.category?.replace(/_/g, ' ')}</p>
                    </div>
                    <button onClick={(e) => handleSendTemplateWhatsApp(t, e)}
                      className="shrink-0 px-2.5 py-1.5 bg-green-50 text-green-600 hover:bg-green-100 rounded-lg text-xs font-medium flex items-center gap-1">
                      <MessageCircle size={11} /> Send
                    </button>
                  </div>
                ))
              ) : (
                !brochuresLoaded ? (
                  <p className="text-xs text-gray-400 text-center py-3">Loading...</p>
                ) : brochures.length === 0 ? (
                  <p className="text-xs text-gray-400 text-center py-3">No brochures. Upload in Brochures page.</p>
                ) : brochures.map(b => (
                  <div key={b.id} className="flex items-center gap-2 p-2 hover:bg-gray-50 rounded-lg border">
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium truncate">{b.name}</p>
                      <p className="text-[11px] text-gray-400 capitalize">{b.category}</p>
                    </div>
                    <button onClick={() => handleShareBrochureWA(b.id)} disabled={sharingBrochureId === b.id}
                      className="shrink-0 px-2.5 py-1.5 bg-green-50 text-green-600 hover:bg-green-100 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg text-xs font-medium flex items-center gap-1">
                      <MessageCircle size={11} /> {sharingBrochureId === b.id ? 'Sending...' : 'Send'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
      </div>
      )}

      {activeTab === 'notes' && (
      <div className="space-y-4 pt-4">
          {/* Notes */}
          <LeadNotes leadId={id} lead={lead} onActivityAdded={loadData} />

          {/* Attachments */}
          <LeadAttachments leadId={id} lead={lead} onActivityAdded={loadData} />

          {/* Recordings */}
          <LeadRecordings leadId={id} lead={lead} />

          {/* AI Voice Calls */}
          <LeadAiCalls leadId={id} lead={lead} />
      </div>
      )}

      {activeTab === 'finance' && financeOn && (
        <div className="bg-white rounded-xl border p-4">
          <FinancePanel leadId={id} onChanged={loadData} />
        </div>
      )}

      {activeTab === 'automation' && (
      <div className="pt-4 max-w-2xl">
        {!enrollment ? (
          <div className="bg-white rounded-2xl border p-10 text-center text-gray-400">
            <Workflow size={32} className="mx-auto mb-3 text-gray-300" />
            <p className="text-sm">This lead hasn't been enrolled in any automation sequence yet.</p>
            <p className="text-xs text-gray-300 mt-1">Enrollment happens automatically when a trigger rule matches this lead.</p>
          </div>
        ) : (() => {
          const totalSteps = enrollment.steps?.length || 0;
          const status = isBlockedEnrollment(enrollment)
            ? { label: blockedLabel(enrollment), cls: 'bg-red-50 text-red-700', dot: 'bg-red-500' }
            : automationStatusStyle[enrollment.status] || automationStatusStyle.cancelled;
          const nextStep = enrollment.status === 'active' ? enrollment.steps?.[enrollment.current_step] : null;
          const progressPct = totalSteps ? Math.min(100, Math.round(((enrollment.status === 'completed' ? totalSteps : enrollment.current_step) / totalSteps) * 100)) : 0;
          return (
            <div className="bg-white rounded-2xl border overflow-hidden">
              <div className="p-5 border-b flex items-center justify-between">
                <h3 className="text-sm font-bold flex items-center gap-1.5 text-gray-800">
                  <Workflow size={15} className="text-brand-500" /> Automation
                </h3>
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${status.cls}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} /> {status.label}
                </span>
              </div>

              <AutomationTimeline leadId={id} lead={lead} />
              <div className="p-5"><AutomationRecovery enrollment={enrollment} onRecovered={async () => { const { data } = await automationAPI.getEnrollments([id]); setEnrollment(data.enrollments?.[id] || null); }} /></div>
              <div className="p-5 grid grid-cols-2 gap-x-4 gap-y-5">
                <div className="col-span-2">
                  <p className="text-[10px] uppercase tracking-wide text-gray-400 font-bold">Sequence</p>
                  <p className="text-sm font-semibold text-gray-800 mt-0.5">{enrollment.sequence_name}</p>
                </div>

                <div className="col-span-2">
                  <p className="text-[10px] uppercase tracking-wide text-gray-400 font-bold">Trigger Rule</p>
                  <p className="text-sm text-gray-700 mt-0.5">{enrollment.rule_name || 'Assignment rule'}</p>
                </div>

                <div className="col-span-2">
                  <p className="text-[10px] uppercase tracking-wide text-gray-400 font-bold">Progress</p>
                  <p className="text-sm text-gray-700 mt-0.5">
                    Step {Math.min(enrollment.current_step + 1, totalSteps || 1)} of {totalSteps}
                  </p>
                  <div className="w-full h-1.5 bg-gray-100 rounded-full mt-2 overflow-hidden">
                    <div className="h-full bg-brand-500 rounded-full transition-all" style={{ width: `${progressPct}%` }} />
                  </div>
                </div>

                <div>
                  <p className="text-[10px] uppercase tracking-wide text-gray-400 font-bold">Started</p>
                  <p className="text-sm text-gray-700 mt-0.5">{fmtDateTime(enrollment.enrolled_at)}</p>
                </div>

                {enrollment.status === 'completed' && (
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-gray-400 font-bold">Completed</p>
                    <p className="text-sm text-gray-700 mt-0.5">{fmtDateTime(enrollment.completed_at)}</p>
                  </div>
                )}

                {enrollment.status === 'cancelled' && isBlockedEnrollment(enrollment) && (
                  <div className="col-span-2 rounded-lg bg-red-50 border border-red-100 px-3 py-2">
                    <p className="text-xs font-semibold text-red-700">{blockedLabel(enrollment)} · stopped {fmtDateTime(enrollment.cancelled_at)}</p>
                    <p className="text-xs text-red-600 mt-0.5">
                      {enrollment.cancelled_reason === 'blocked_no_opt_in'
                        ? 'This step uses a Marketing template and the lead has no WhatsApp opt-in. It resumes automatically when they opt in (WhatsApp → Opt-ins, or they send START). Or switch the step to a Utility template.'
                        : "The lead hasn't opted in or asked to be contacted, so WhatsApp templates can't be sent yet."}
                    </p>
                  </div>
                )}

                {enrollment.status === 'cancelled' && !isBlockedEnrollment(enrollment) && (
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-gray-400 font-bold">Cancelled</p>
                    <p className="text-sm text-gray-700 mt-0.5">{fmtDateTime(enrollment.cancelled_at)}</p>
                    {enrollment.cancelled_reason && <p className="text-xs text-gray-400 mt-0.5 capitalize">{enrollment.cancelled_reason.replace(/_/g, ' ')}</p>}
                  </div>
                )}

                {enrollment.status === 'active' && (
                  <div className="col-span-2 pt-1 border-t">
                    <p className="text-[10px] uppercase tracking-wide text-gray-400 font-bold mt-4">Next Action</p>
                    <p className="text-sm font-medium text-gray-800 mt-0.5 capitalize">
                      {nextStep?.channel === 'email' ? 'Email' : 'WhatsApp Message'}
                    </p>
                    <p className="text-xs text-gray-400 mt-0.5">{fmtDateTime(enrollment.next_send_at)}</p>
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </div>
      )}

      {activeTab === 'activity' && (
      <div className="space-y-4 pt-4">
          {/* Activity Timeline */}
          <div className="bg-white rounded-2xl border p-5">
            <h3 className="font-semibold mb-4">Activity Timeline</h3>
            {activities.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-6">No activity yet</p>
            ) : (
              <div className="relative">
                <div className="absolute left-4 top-0 bottom-0 w-px bg-gray-100" />
                <div className="space-y-4">
                  {collapseRepeats(activities).map(a => {
                    const cfg = activityConfig(a.activity_type);
                    return (
                      <div key={a.id} className="flex gap-3 relative">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 z-10 ${cfg.bg}`}>
                          <cfg.Icon size={14} className={cfg.color} />
                        </div>
                        <div className="flex-1 pt-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-medium">{a.title}</p>
                            {a.repeat > 1 && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-600" title={`Repeated ${a.repeat} times, first ${formatDateTime(a.first_at, undefined, { dateStyle: 'medium', timeStyle: 'short' })}`}>×{a.repeat}</span>
                            )}
                            {a.created_by_name && (
                              <span className="text-[10px] text-gray-400">by {a.created_by_name}</span>
                            )}
                          </div>
                          {a.description && <p className="text-xs text-gray-500 mt-0.5">{a.metadata?.scheduled_at
                            ? `Scheduled for ${formatLeadTime(a.metadata.scheduled_at, lead)}${a.metadata.meeting_url ? ` · Link: ${a.metadata.meeting_url}` : ''}`
                            : a.description}</p>}
                          {a.old_value && a.new_value && (
                            <p className="text-xs text-gray-400 mt-0.5">
                              <span className="line-through">{a.old_value}</span>
                              {' → '}
                              <span className="font-medium text-brand-600">{a.new_value}</span>
                            </p>
                          )}
                          {a.whatsapp_message && (
                            <p className="text-xs text-gray-500 mt-1 bg-green-50 px-2 py-1 rounded-lg italic">"{a.whatsapp_message}"</p>
                          )}
                          <p className="text-[10px] text-gray-400 mt-1">
                            {formatLeadTime(a.created_at, lead, { dateStyle: 'medium', timeStyle: 'short' })}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
      </div>
      )}

      {/* ── Lost Reason Modal ── */}
      {/* Portal to document.body: this page can be nested inside the Leads-list modal, whose
          card has a scale transition (a CSS transform) — that makes it the containing block
          for any `fixed` descendant, breaking full-viewport overlay positioning unless we escape it. */}
      {lostReasonModal.open && createPortal(
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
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
                  disabled={stageSaving || !lostReasonModal.reason || (lostReasonModal.reason === 'Other' && !lostReasonModal.customReason)}
                  className="flex-1 px-4 py-2.5 bg-red-600 text-white rounded-lg text-sm font-semibold hover:bg-red-700 disabled:opacity-50">
                  {stageSaving ? 'Saving…' : 'Mark as Lost'}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {showShareBrochure && createPortal(
        <ShareBrochureModal
          leadId={id}
          onClose={() => setShowShareBrochure(false)}
          onShared={handleBrochureShared}
        />,
        document.body
      )}

      {/* ── Team Communication Modal ── */}
      {showTeamComm && createPortal(
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/40" onClick={() => setShowTeamComm(false)} />
          <div className="relative bg-white rounded-2xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between p-5 border-b">
              <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <Users size={18} className="text-brand-600" /> Team Communication
              </h2>
              <button onClick={() => setShowTeamComm(false)} className="p-1.5 hover:bg-gray-100 rounded-lg"><X size={18} /></button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-gray-400 -mt-1">Loop in the Admin or a team member on this lead's follow-up.</p>

              {/* Recipient */}
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Send to</label>
                {lead?.assigned_to ? (
                  <div className="w-full px-3 py-2.5 border rounded-lg text-sm bg-gray-50 flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center text-[11px] font-semibold flex-shrink-0">
                      {initials(lead.assigned_to_name, 1)}
                    </span>
                    <span className="font-medium text-gray-800">{lead.assigned_to_name || 'Assigned staff'}</span>
                    <span className="text-xs text-gray-400 ml-auto">Assigned to this lead</span>
                  </div>
                ) : (
                  <p className={`w-full px-3 py-2.5 border rounded-lg text-sm bg-gray-50 text-gray-400 ${teamCommError && !teamCommForm.recipient_id ? 'border-red-500' : ''}`}>
                    No staff assigned to this lead yet
                  </p>
                )}
              </div>

              {/* Method */}
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1.5">Via</label>
                <div className="flex gap-2">
                  {[
                    { id: 'internal', label: 'Internal Message', Icon: MessageSquare },
                    { id: 'call', label: 'Call', Icon: PhoneCall },
                    { id: 'whatsapp', label: 'WhatsApp', Icon: MessageCircle },
                  ].map(m => (
                    <button key={m.id} type="button" onClick={() => setTeamCommForm(f => ({ ...f, method: m.id }))}
                      className={`flex-1 flex flex-col items-center gap-1 px-2 py-2.5 rounded-lg border text-xs font-medium transition-colors ${
                        teamCommForm.method === m.id ? 'bg-brand-50 border-brand-300 text-brand-700' : 'border-gray-200 text-gray-500 hover:bg-gray-50'
                      }`}>
                      <m.Icon size={15} /> {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Message */}
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Message</label>
                <textarea
                  value={teamCommForm.message}
                  onChange={e => { setTeamCommForm(f => ({ ...f, message: e.target.value })); setTeamCommError(''); }}
                  rows={4}
                  placeholder="e.g. I called Rajkumar regarding the scheduled demo. Please follow up tomorrow."
                  className={`w-full px-3 py-2.5 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-300 ${teamCommError && !teamCommForm.message.trim() ? 'border-red-500' : ''}`}
                />
                <p className="text-[10px] text-gray-400 mt-1">This gets logged to the lead's Notes & Activity so the whole team can see it.</p>
              </div>

              {teamCommError && (
                <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{teamCommError}</div>
              )}

              <button onClick={handleSendTeamComm} disabled={sendingTeamComm}
                className="w-full py-2.5 bg-brand-600 text-white rounded-lg text-sm font-semibold hover:bg-brand-700 disabled:opacity-50 flex items-center justify-center gap-1.5">
                <Send size={14} /> {sendingTeamComm ? 'Sending…' : 'Send Message'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default LeadDetailPage;
