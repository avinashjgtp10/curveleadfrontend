import { initials } from '../utils/leadData.js';
import { formatDateTime } from '../utils/dateTime.js';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { staffAPI, teamAPI, assignmentRuleAPI } from '../services/api';
import { Plus, UserCog, X, Trash2, Users, Edit2, Mail, Phone, Calendar, RotateCcw, RefreshCw, MessageCircle, KeyRound, ShieldCheck, MoreVertical, ChevronDown } from 'lucide-react';
import StaffAttendance from '../components/StaffAttendance.jsx';
import { useConfirmDialog } from '../components/ui/ConfirmDialog';
import { useToast } from '../components/ui/Toast';
import PhoneField from '../components/ui/PhoneField';
import { validatePhone, splitPhone, displayPhone, defaultPhoneCountry } from '../utils/phoneField';
import { workspaceCountry } from '../utils/locale';

// One line describing where new leads go, e.g. "Meta Ads → Neha · everything else → round-robin in Sales".
const assignmentSummary = (rules) => {
  const active = rules.filter(r => r.is_active !== false);
  if (!active.length) return 'stay unassigned until someone picks them up (no assignment rules).';
  const target = r => r.assign_to_user_name || (r.assign_to_team_name ? `round-robin in ${r.assign_to_team_name}` : 'nobody');
  const scope = r => (r.sources?.length ? r.sources.join(', ') : r.location_contains ? `location "${r.location_contains}"` : r.campaign_ids?.length ? 'selected campaigns' : 'all leads');
  return active.slice(0, 3).map(r => `${scope(r)} → ${target(r)}`).join(' · ') + (active.length > 3 ? ` · +${active.length - 3} more rules` : '');
};

const StaffPage = () => {
  const confirm = useConfirmDialog();
  const toast = useToast();
  const tab = useLocation().pathname.endsWith('/attendance') ? 'attendance' : 'management';
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', phone: '', role: 'staff', team_id: '' });
  const [inviteCountry, setInviteCountry] = useState(() => defaultPhoneCountry(workspaceCountry()));
  const [editCountry, setEditCountry] = useState(() => defaultPhoneCountry(workspaceCountry()));
  const [inviteErrors, setInviteErrors] = useState({});
  const [inviting, setInviting] = useState(false);

  const [teams, setTeams] = useState([]);
  const [teamModal, setTeamModal] = useState(false);
  const [editingTeam, setEditingTeam] = useState(null);
  const [teamForm, setTeamForm] = useState({ name: '' });

  const [invitations, setInvitations] = useState([]);
  const [openMenuStaffId, setOpenMenuStaffId] = useState(null);
  const [refreshingInvites, setRefreshingInvites] = useState(false);
  const [profileStaff, setProfileStaff] = useState(null);
  const [editStaffModal, setEditStaffModal] = useState(null); // { id }
  const [editStaffForm, setEditStaffForm] = useState({ name: '', email: '', phone: '', role: 'staff', team_id: '' });
  const [editStaffErrors, setEditStaffErrors] = useState({});

  const [myWhatsApp, setMyWhatsApp] = useState(null);
  const [assignmentRules, setAssignmentRules] = useState(null);
  const [myWaForm, setMyWaForm] = useState({ whatsapp_phone_number_id: '', whatsapp_access_token: '' });
  const [waModalStaff, setWaModalStaff] = useState(null); // { id, name } — admin editing someone else's number
  const [waForm, setWaForm] = useState({ whatsapp_phone_number_id: '', whatsapp_access_token: '' });

  const [pwModalStaff, setPwModalStaff] = useState(null); // { id, name }
  const [pwForm, setPwForm] = useState({ password: '', confirm: '' });

  const [permModalStaff, setPermModalStaff] = useState(null); // { id, name }
  const [permissions, setPermissions] = useState([]);
  const [permsLoading, setPermsLoading] = useState(false);

  useEffect(() => {
    loadData(); loadTeams(); loadInvitations();
    loadMyWhatsApp();
    assignmentRuleAPI.getAll().then(({ data }) => setAssignmentRules(data.rules || [])).catch(() => setAssignmentRules(null));
  }, []);

  const loadMyWhatsApp = async () => {
    try { const { data } = await staffAPI.getMyWhatsAppNumber(); setMyWhatsApp(data); }
    catch (e) { console.error(e); }
  };

  const handleSaveMyWhatsApp = async () => {
    try {
      await staffAPI.updateMyWhatsAppNumber(myWaForm);
      setMyWaForm({ whatsapp_phone_number_id: '', whatsapp_access_token: '' });
      loadMyWhatsApp();
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to save WhatsApp number'); }
  };

  const openStaffWhatsApp = async (s) => {
    setWaModalStaff(s);
    setWaForm({ whatsapp_phone_number_id: '', whatsapp_access_token: '' });
    try {
      const { data } = await staffAPI.getWhatsAppNumber(s.id);
      setWaForm({ whatsapp_phone_number_id: data.whatsapp_phone_number_id || '', whatsapp_access_token: '' });
    } catch (e) { console.error(e); }
  };

  const handleSaveStaffWhatsApp = async () => {
    try {
      await staffAPI.updateWhatsAppNumber(waModalStaff.id, waForm);
      setWaModalStaff(null);
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to save WhatsApp number'); }
  };

  const handleToggleActive = async (s) => {
    try { await staffAPI.update(s.id, { is_active: !s.is_active }); loadData(); }
    catch (e) { alert(e.response?.data?.error || 'Failed to update status'); }
  };

  const openPasswordModal = (s) => { setPwModalStaff(s); setPwForm({ password: '', confirm: '' }); };

  const handleSetPassword = async () => {
    if (!pwForm.password || pwForm.password.length < 6) return alert('Password must be at least 6 characters');
    if (pwForm.password !== pwForm.confirm) return alert('Passwords do not match');
    try {
      await staffAPI.setPassword(pwModalStaff.id, pwForm.password);
      setPwModalStaff(null);
    } catch (e) { alert(e.response?.data?.error || 'Failed to update password'); }
  };

  const openPermissionsModal = async (s) => {
    setPermModalStaff(s);
    setPermsLoading(true);
    try {
      const { data } = await staffAPI.getPermissions(s.id);
      setPermissions(data.permissions || []);
    } catch (e) { alert('Failed to load permissions'); setPermModalStaff(null); }
    finally { setPermsLoading(false); }
  };

  const togglePermission = (key) => {
    setPermissions(prev => prev.map(p => p.key === key ? { ...p, granted: !p.granted } : p));
  };

  const handleSavePermissions = async () => {
    try {
      const permsObj = Object.fromEntries(permissions.map(p => [p.key, p.granted]));
      await staffAPI.updatePermissions(permModalStaff.id, permsObj);
      setPermModalStaff(null);
    } catch (e) { alert(e.response?.data?.error || 'Failed to save permissions'); }
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const { data } = await staffAPI.getAll();
      setStaff(data.staff || []);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const loadTeams = async () => {
    try {
      const { data } = await teamAPI.getAll();
      setTeams(data.teams || []);
    } catch (e) { console.error(e); }
  };

  const openCreateTeam = () => { setEditingTeam(null); setTeamForm({ name: '' }); setTeamModal(true); };
  const openEditTeam = (t) => { setEditingTeam(t); setTeamForm({ name: t.name }); setTeamModal(true); };

  const handleSaveTeam = async () => {
    if (!teamForm.name.trim()) return toast.error('Team name is required');
    try {
      if (editingTeam) await teamAPI.update(editingTeam.id, teamForm);
      else await teamAPI.create(teamForm);
      setTeamModal(false);
      loadTeams();
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to save team'); }
  };

  const handleDeleteTeam = async (id) => {
    if (!await confirm({ title: 'Delete this team?', message: 'Members will be unassigned, not removed.' })) return;
    try { await teamAPI.delete(id); loadTeams(); loadData(); } catch (e) { toast.error('Failed to delete'); }
  };

  const handleAssignTeam = async (staffId, teamId) => {
    try {
      await staffAPI.update(staffId, { team_id: teamId });
      loadData();
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to assign team'); }
  };

  const loadInvitations = async () => {
    try {
      const { data } = await staffAPI.getInvitations();
      setInvitations(data.invitations || []);
    } catch (e) { console.error(e); }
  };

  const handleRefreshInvites = async () => {
    setRefreshingInvites(true);
    await Promise.all([loadData(), loadInvitations()]);
    setRefreshingInvites(false);
  };

  const handleInvite = async () => {
    const newErrors = {};
    if (!form.name.trim()) newErrors.name = 'Name is required';
    if (!form.email.trim()) newErrors.email = 'Email is required';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) newErrors.email = 'Enter a valid email address';
    const phoneCheck = validatePhone(form.phone, inviteCountry);
    if (phoneCheck.error) newErrors.phone = phoneCheck.error;
    setInviteErrors(newErrors);
    if (Object.keys(newErrors).length) return;
    if (inviting) return; // a double click must not send two invites
    setInviting(true);
    try {
      await staffAPI.invite({ ...form, phone: phoneCheck.number, team_id: form.team_id || undefined });
      setShowModal(false);
      setForm({ name: '', email: '', phone: '', role: 'staff', team_id: '' });
      setInviteCountry(defaultPhoneCountry(workspaceCountry()));
      setInviteErrors({});
      loadInvitations();
    } catch (e) {
      // Show the server's reason inside the form (e.g. the plan's team-size limit), where the user is looking.
      const message = e.response?.data?.error || 'Could not send the invite. Please try again.';
      setInviteErrors({ form: message, upgrade: e.response?.status === 403 && /limit/i.test(message) });
    } finally { setInviting(false); }
  };

  const handleResendInvite = async (id) => {
    try { await staffAPI.resendInvitation(id); loadInvitations(); toast.success('Invite resent.'); }
    catch (e) { toast.error(e.response?.data?.error || 'Failed to resend'); }
  };

  const handleRevokeInvite = async (id) => {
    if (!await confirm({ title: 'Revoke this invitation?', confirmText: 'Revoke' })) return;
    try { await staffAPI.revokeInvitation(id); loadInvitations(); }
    catch (e) { toast.error('Failed to revoke'); }
  };

  const handleDelete = async (id) => {
    if (!await confirm({ title: 'Remove this team member?', confirmText: 'Remove' })) return;
    try { await staffAPI.delete(id); loadData(); } catch (e) { toast.error('Failed'); }
  };

  const openEditStaff = (s) => {
    const { country, national } = splitPhone(s.phone, defaultPhoneCountry(workspaceCountry()));
    setEditCountry(country);
    setEditStaffForm({ name: s.name || '', email: s.email || '', phone: national, role: s.role || 'staff', team_id: s.team_id || '' });
    setEditStaffErrors({});
    setEditStaffModal(s);
    setProfileStaff(null);
  };

  const handleSaveEditStaff = async () => {
    const errs = {};
    if (!editStaffForm.name.trim()) errs.name = 'Name is required';
    // Phone is optional when editing; when filled it must be valid for the chosen country.
    const phoneCheck = validatePhone(editStaffForm.phone, editCountry, { required: false });
    if (phoneCheck.error) errs.phone = phoneCheck.error;
    setEditStaffErrors(errs);
    if (Object.keys(errs).length) return;
    try {
      await staffAPI.update(editStaffModal.id, { name: editStaffForm.name, phone: phoneCheck.number, role: editStaffForm.role, team_id: editStaffForm.team_id || null });
      setEditStaffModal(null);
      loadData();
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to update'); }
  };

  const handleDeleteFromProfile = async (s) => {
    if (!await confirm({ title: 'Remove this team member?', confirmText: 'Remove' })) return;
    try {
      await staffAPI.delete(s.id);
      setProfileStaff(null);
      loadData();
    } catch (e) { toast.error('Failed to remove'); }
  };


  const activeStaffCount = staff.filter(s => s.is_active !== false).length;

  if (tab === 'attendance') {
    return (
      <div className="max-w-5xl mx-auto space-y-5">
        <div>
          <h1 className="text-lg font-bold text-gray-900">Staff Attendance</h1>
          <p className="text-sm text-gray-500">View staff attendance records and manage weekly off</p>
        </div>
        <StaffAttendance staff={staff} />
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-lg font-bold text-gray-900">Staff</h1>
          <p className="text-sm text-gray-500">Manage staff, teams, and lead assignment</p>
        </div>
        <button onClick={() => { setInviteErrors({}); setShowModal(true); }}
          className="px-4 py-2.5 bg-brand-600 text-white rounded-xl text-sm font-semibold hover:bg-brand-700 flex items-center gap-2 shadow-sm">
          <Plus size={16} /> Add Staff
        </button>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white rounded-2xl border p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center"><UserCog size={18} /></div>
          <div>
            <p className="text-lg font-bold leading-none">{staff.length}</p>
            <p className="text-xs text-gray-400 mt-1">Members</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center"><ShieldCheck size={18} /></div>
          <div>
            <p className="text-lg font-bold leading-none">{activeStaffCount}</p>
            <p className="text-xs text-gray-400 mt-1">Active</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center"><Users size={18} /></div>
          <div>
            <p className="text-lg font-bold leading-none">{teams.length}</p>
            <p className="text-xs text-gray-400 mt-1">Teams</p>
          </div>
        </div>
      </div>

      {assignmentRules && (
        <div className="bg-white rounded-2xl border px-5 py-3 text-sm text-gray-700 flex items-center justify-between gap-3 flex-wrap">
          <span><span className="font-semibold">New leads:</span> {assignmentSummary(assignmentRules)}</span>
          <Link to="/settings?tab=assignment" className="text-xs font-semibold text-brand-600 hover:underline">Edit assignment rules</Link>
        </div>
      )}

      <div className="bg-white rounded-2xl border p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold flex items-center gap-2"><Users size={16} className="text-amber-600" /> Teams</h2>
          <button onClick={openCreateTeam} className="flex items-center gap-1.5 text-xs font-medium text-brand-600 hover:text-brand-700">
            <Plus size={13} /> New Team
          </button>
        </div>
        {teams.length === 0 ? (
          <div className="text-center py-8 border border-dashed rounded-xl">
            <Users size={28} className="mx-auto text-gray-300 mb-2" />
            <p className="text-xs text-gray-400">No teams yet — group staff by branch, location, or specialty.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {teams.map(t => (
              <div key={t.id} className="group relative flex flex-col gap-2 p-4 border rounded-xl hover:border-brand-300 hover:shadow-sm transition">
                <div className="w-9 h-9 rounded-lg bg-brand-50 flex items-center justify-center text-brand-600">
                  <Users size={16} />
                </div>
                <div>
                  <p className="text-sm font-semibold truncate">{t.name}</p>
                  <p className="text-xs text-gray-400">{t.member_count} member{t.member_count === '1' ? '' : 's'}</p>
                </div>
                <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition">
                  <button onClick={() => openEditTeam(t)} className="p-1 bg-white hover:bg-gray-100 rounded shadow-sm border"><Edit2 size={12} /></button>
                  <button onClick={() => handleDeleteTeam(t.id)} className="p-1 bg-white hover:bg-red-50 rounded shadow-sm border text-red-500"><Trash2 size={12} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {invitations.length > 0 && (
        <div className="bg-white rounded-2xl border p-5 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold flex items-center gap-2"><Mail size={16} className="text-brand-600" /> Pending Invitations</h2>
            <button onClick={handleRefreshInvites} disabled={refreshingInvites}
              className="flex items-center gap-1.5 text-xs font-medium text-brand-600 hover:text-brand-700 disabled:opacity-50">
              <RefreshCw size={13} className={refreshingInvites ? 'animate-spin' : ''} /> Refresh
            </button>
          </div>
          <div className="space-y-1.5">
            {invitations.map(inv => (
              <div key={inv.id} className="flex items-center justify-between px-3 py-2.5 border rounded-xl bg-gray-50/50">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 shrink-0 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center">
                    <Mail size={13} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{inv.name || inv.email}</p>
                    <p className="text-xs text-gray-400 truncate">{inv.email} · {inv.role}{inv.team_name ? ` · ${inv.team_name}` : ''} · expires {formatDateTime(inv.expires_at, undefined, { dateStyle: undefined, timeStyle: undefined, })}</p>
                  </div>
                </div>
                <div className="flex gap-1 shrink-0">
                  <button onClick={() => handleResendInvite(inv.id)} className="p-1.5 hover:bg-gray-100 rounded-lg" title="Resend"><RotateCcw size={13} /></button>
                  <button onClick={() => handleRevokeInvite(inv.id)} className="p-1.5 hover:bg-red-50 rounded-lg text-red-500" title="Revoke"><Trash2 size={13} /></button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border p-5 space-y-3">
        <h2 className="font-semibold flex items-center gap-2"><UserCog size={16} className="text-brand-600" /> Active Members</h2>
        {loading ? (
          <div className="flex items-center justify-center h-40"><div className="w-7 h-7 border-[3px] border-brand-200 border-t-brand-600 rounded-full animate-spin" /></div>
        ) : staff.length === 0 ? (
          <div className="text-center py-12 border border-dashed rounded-xl">
            <UserCog size={40} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500 text-sm">No staff yet</p>
          </div>
        ) : (
          <div className="space-y-2">
            {staff.map(s => (
              <div key={s.id} className="flex flex-wrap items-center gap-3 p-3.5 border rounded-xl hover:border-brand-200 hover:bg-gray-50/50 transition">
                <button onClick={() => setProfileStaff(s)} className="flex items-center gap-3 flex-1 min-w-[140px] text-left">
                  <div className="w-10 h-10 bg-brand-100 rounded-full flex items-center justify-center shrink-0">
                    <span className="text-brand-700 font-semibold text-sm">{initials(s.name, 1)}</span>
                  </div>
                  <div className="min-w-0">
                    <p className="font-medium text-sm truncate">{s.name}</p>
                    <p className="text-xs text-gray-500 truncate">{s.email}</p>
                  </div>
                </button>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-700 capitalize">{s.role}</span>
                <button onClick={() => handleToggleActive(s)}
                  className={`text-[10px] font-semibold px-2 py-1 rounded-full border ${s.is_active !== false ? 'bg-green-50 text-green-700 border-green-200' : 'bg-gray-100 text-gray-500 border-gray-200'}`}>
                  {s.is_active !== false ? 'Active' : 'Inactive'}
                </button>
                <select value={s.team_id || ''} onChange={e => handleAssignTeam(s.id, e.target.value)}
                  className="text-xs border rounded-lg px-2 py-1.5 bg-white text-gray-600 max-w-[140px]">
                  <option value="">No team</option>
                  {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                <div className="relative ml-auto">
                  <button onClick={() => setOpenMenuStaffId(openMenuStaffId === s.id ? null : s.id)}
                    className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-500" title="More options">
                    <MoreVertical size={16} />
                  </button>
                  {openMenuStaffId === s.id && (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setOpenMenuStaffId(null)} />
                      <div className="absolute right-0 top-full mt-1 w-44 bg-white border rounded-xl shadow-lg z-20 py-1">
                        <button onClick={() => { openStaffWhatsApp(s); setOpenMenuStaffId(null); }}
                          className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50">
                          <MessageCircle size={14} /> WhatsApp number
                        </button>
                        {s.role !== 'admin' && (
                          <button onClick={() => { openPermissionsModal(s); setOpenMenuStaffId(null); }}
                            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50">
                            <ShieldCheck size={14} /> Permissions
                          </button>
                        )}
                        <button onClick={() => { openPasswordModal(s); setOpenMenuStaffId(null); }}
                          className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50">
                          <KeyRound size={14} /> Change password
                        </button>
                        {s.role !== 'admin' && (
                          <button onClick={() => { setOpenMenuStaffId(null); handleDelete(s.id); }}
                            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50">
                            <Trash2 size={14} /> Remove member
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {profileStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setProfileStaff(null)} />
          <div className="relative bg-white rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden">
            <div className="bg-gradient-to-br from-brand-600 to-brand-500 px-5 py-5 relative flex items-center gap-3">
              <button onClick={() => setProfileStaff(null)}
                className="absolute top-4 right-4 p-1.5 hover:bg-white/20 rounded-lg text-white"><X size={18} /></button>
              <div className="w-14 h-14 rounded-full bg-white flex items-center justify-center shrink-0"
                style={{ color: '#4338ca' }}>
                <span className="font-bold text-xl">{initials(profileStaff.name, 1)}</span>
              </div>
              <div className="min-w-0 pr-6">
                <p className="font-bold text-lg text-white truncate">{profileStaff.name}</p>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/20 text-white capitalize">{profileStaff.role}</span>
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${profileStaff.is_active !== false ? 'bg-white text-green-700' : 'bg-white/20 text-white'}`}>
                    {profileStaff.is_active !== false ? 'Active' : 'Inactive'}
                  </span>
                </div>
              </div>
            </div>
            <div className="p-5">
              <div className="space-y-3 text-sm">
                <div className="flex items-center gap-2.5">
                  <Mail size={14} className="text-gray-400 shrink-0" />
                  <span className="text-gray-700 truncate">{profileStaff.email}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Phone size={14} className="text-gray-400 shrink-0" />
                  <span className="text-gray-700">{displayPhone(profileStaff.phone, defaultPhoneCountry(workspaceCountry()))}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Users size={14} className="text-gray-400 shrink-0" />
                  <span className="text-gray-700">{teams.find(t => t.id === profileStaff.team_id)?.name || 'No team'}</span>
                </div>
                {profileStaff.created_at && (
                  <div className="flex items-center gap-2.5">
                    <Calendar size={14} className="text-gray-400 shrink-0" />
                    <span className="text-gray-700">Joined {formatDateTime(profileStaff.created_at, undefined, { dateStyle: undefined, timeStyle: undefined, })}</span>
                  </div>
                )}
              </div>
              <div className="flex gap-2 pt-4 mt-4 border-t">
                <button onClick={() => openEditStaff(profileStaff)}
                  className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2.5 border rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50">
                  <Edit2 size={14} /> Edit
                </button>
                {profileStaff.role !== 'admin' && (
                  <button onClick={() => handleDeleteFromProfile(profileStaff)}
                    className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2.5 border border-red-200 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50">
                    <Trash2 size={14} /> Remove
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {editStaffModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setEditStaffModal(null)} />
          <div className="relative bg-white rounded-2xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between p-5 border-b">
              <h2 className="text-lg font-bold">Edit Team Member</h2>
              <button onClick={() => setEditStaffModal(null)} className="p-1.5 hover:bg-gray-100 rounded-lg"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Name <span className="text-red-500">*</span></label>
                <input type="text" value={editStaffForm.name}
                  onChange={e => { setEditStaffForm({ ...editStaffForm, name: e.target.value }); if (editStaffErrors.name) setEditStaffErrors(er => ({ ...er, name: undefined })); }}
                  className={`w-full px-3 py-2.5 border rounded-lg text-sm ${editStaffErrors.name ? 'border-red-500' : ''}`} />
                {editStaffErrors.name && <p className="text-xs text-red-500 mt-1">{editStaffErrors.name}</p>}
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Email</label>
                <input type="email" value={editStaffForm.email} disabled
                  className="w-full px-3 py-2.5 border rounded-lg text-sm bg-gray-50 text-gray-500 cursor-not-allowed" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Phone</label>
                <PhoneField country={editCountry} value={editStaffForm.phone} error={editStaffErrors.phone}
                  onCountry={c => { setEditCountry(c); setEditStaffErrors(er => ({ ...er, phone: undefined })); }}
                  onValue={v => { setEditStaffForm({ ...editStaffForm, phone: v }); setEditStaffErrors(er => ({ ...er, phone: undefined })); }} />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Role</label>
                <select value={editStaffForm.role} onChange={e => setEditStaffForm({ ...editStaffForm, role: e.target.value })}
                  className="w-full px-3 py-2.5 border rounded-lg text-sm bg-white">
                  <option value="staff">Staff</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Team</label>
                <select value={editStaffForm.team_id} onChange={e => setEditStaffForm({ ...editStaffForm, team_id: e.target.value })}
                  className="w-full px-3 py-2.5 border rounded-lg text-sm bg-white">
                  <option value="">No team</option>
                  {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
              <div className="flex gap-2 pt-2">
                <button onClick={() => setEditStaffModal(null)} className="flex-1 px-4 py-2.5 border rounded-lg text-sm font-medium">Cancel</button>
                <button onClick={handleSaveEditStaff} className="flex-1 px-4 py-2.5 bg-brand-600 text-white rounded-lg text-sm font-semibold">Save</button>
              </div>
            </div>
          </div>
        </div>
      )}

      <details className="bg-white rounded-2xl border p-5 group">
        <summary className="flex items-center justify-between cursor-pointer list-none">
          <span className="font-semibold flex items-center gap-2"><MessageCircle size={16} className="text-brand-600" /> Advanced: send from my own WhatsApp number</span>
          {myWhatsApp?.configured
            ? <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Connected</span>
            : <ChevronDown size={16} className="text-gray-400 transition-transform group-open:rotate-180" />}
        </summary>
        <div className="space-y-3 mt-3">
        <p className="text-xs text-gray-500">Optional. Most teams use the workspace's shared number (Integrations → WhatsApp). If you have your own WhatsApp Business number, messages to leads assigned to you can go from it instead. Find the <b>Phone number ID</b> in Meta WhatsApp Manager → Phone numbers, and create a permanent <b>access token</b> for a system user in Meta Business Settings.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input type="text" name="whatsapp_phone_number_id" autoComplete="off" inputMode="numeric" placeholder="Phone number ID"
            value={myWaForm.whatsapp_phone_number_id !== '' ? myWaForm.whatsapp_phone_number_id : (myWhatsApp?.whatsapp_phone_number_id || '')}
            onChange={e => setMyWaForm({ ...myWaForm, whatsapp_phone_number_id: e.target.value })}
            className="px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-200 focus:border-brand-400" />
          <input type="password" name="whatsapp_access_token" autoComplete="new-password" placeholder={myWhatsApp?.whatsapp_access_token ? 'Access token (saved — leave blank to keep)' : 'Access token'}
            value={myWaForm.whatsapp_access_token}
            onChange={e => setMyWaForm({ ...myWaForm, whatsapp_access_token: e.target.value })}
            className="px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-200 focus:border-brand-400" />
        </div>
        <button onClick={handleSaveMyWhatsApp} className="px-4 py-2 bg-brand-600 text-white rounded-lg text-xs font-semibold hover:bg-brand-700">Save</button>
        </div>
      </details>
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setShowModal(false)} />
          <div className="relative bg-white rounded-2xl w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between p-5 border-b">
              <h2 className="text-lg font-bold">Invite Staff</h2>
              <button onClick={() => setShowModal(false)} className="p-1.5 hover:bg-gray-100 rounded-lg"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs text-gray-500 -mt-1">They'll get an email with a link to set their own password.</p>
              {inviteErrors.form && (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
                  {inviteErrors.form}
                  {inviteErrors.upgrade && <Link to="/billing" className="ml-1 font-semibold underline hover:text-red-800">Upgrade plan</Link>}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Name <span className="text-red-500">*</span></label>
                <input type="text" value={form.name}
                  onChange={e => { setForm({ ...form, name: e.target.value }); if (inviteErrors.name) setInviteErrors(er => ({ ...er, name: undefined })); }}
                  className={`w-full px-3 py-2.5 border rounded-lg text-sm ${inviteErrors.name ? 'border-red-500' : ''}`} />
                {inviteErrors.name && <p className="text-xs text-red-500 mt-1">{inviteErrors.name}</p>}
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Email <span className="text-red-500">*</span></label>
                <input type="email" value={form.email}
                  onChange={e => { setForm({ ...form, email: e.target.value }); if (inviteErrors.email) setInviteErrors(er => ({ ...er, email: undefined })); }}
                  className={`w-full px-3 py-2.5 border rounded-lg text-sm ${inviteErrors.email ? 'border-red-500' : ''}`} />
                {inviteErrors.email && <p className="text-xs text-red-500 mt-1">{inviteErrors.email}</p>}
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Phone <span className="text-red-500">*</span></label>
                <PhoneField country={inviteCountry} value={form.phone} error={inviteErrors.phone}
                  onCountry={c => { setInviteCountry(c); if (inviteErrors.phone) setInviteErrors(er => ({ ...er, phone: undefined })); }}
                  onValue={v => { setForm({ ...form, phone: v }); if (inviteErrors.phone) setInviteErrors(er => ({ ...er, phone: undefined })); }} />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Role</label>
                <select value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}
                  className="w-full px-3 py-2.5 border rounded-lg text-sm bg-white">
                  <option value="staff">Staff</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Team</label>
                <select value={form.team_id} onChange={e => setForm({ ...form, team_id: e.target.value })}
                  className="w-full px-3 py-2.5 border rounded-lg text-sm bg-white">
                  <option value="">No team</option>
                  {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
              <div className="flex gap-2 pt-2">
                <button onClick={() => setShowModal(false)} className="flex-1 px-4 py-2.5 border rounded-lg text-sm font-medium">Cancel</button>
                <button onClick={handleInvite} disabled={inviting} className="flex-1 px-4 py-2.5 bg-brand-600 text-white rounded-lg text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed">{inviting ? 'Sending…' : 'Send Invite'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {teamModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setTeamModal(false)} />
          <div className="relative bg-white rounded-2xl w-full max-w-sm shadow-2xl">
            <div className="flex items-center justify-between p-5 border-b">
              <h2 className="text-lg font-bold">{editingTeam ? 'Rename Team' : 'New Team'}</h2>
              <button onClick={() => setTeamModal(false)} className="p-1.5 hover:bg-gray-100 rounded-lg"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-3">
              <input type="text" placeholder="Team name (e.g. Downtown Branch)" value={teamForm.name}
                onChange={e => setTeamForm({ name: e.target.value })}
                className="w-full px-3 py-2.5 border rounded-lg text-sm" />
              <div className="flex gap-2 pt-2">
                <button onClick={() => setTeamModal(false)} className="flex-1 px-4 py-2.5 border rounded-lg text-sm font-medium">Cancel</button>
                <button onClick={handleSaveTeam} className="flex-1 px-4 py-2.5 bg-brand-600 text-white rounded-lg text-sm font-semibold">
                  {editingTeam ? 'Save' : 'Create'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {waModalStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setWaModalStaff(null)} />
          <div className="relative bg-white rounded-2xl w-full max-w-sm shadow-2xl">
            <div className="flex items-center justify-between p-5 border-b">
              <h2 className="text-lg font-bold">{waModalStaff.name}'s WhatsApp Number</h2>
              <button onClick={() => setWaModalStaff(null)} className="p-1.5 hover:bg-gray-100 rounded-lg"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-3">
              <input type="text" name="whatsapp_phone_number_id" autoComplete="off" inputMode="numeric" placeholder="Phone number ID" value={waForm.whatsapp_phone_number_id}
                onChange={e => setWaForm({ ...waForm, whatsapp_phone_number_id: e.target.value })}
                className="w-full px-3 py-2.5 border rounded-lg text-sm" />
              <input type="password" name="whatsapp_access_token" autoComplete="new-password" placeholder="Access token (leave blank to keep existing)" value={waForm.whatsapp_access_token}
                onChange={e => setWaForm({ ...waForm, whatsapp_access_token: e.target.value })}
                className="w-full px-3 py-2.5 border rounded-lg text-sm" />
              <div className="flex gap-2 pt-2">
                <button onClick={() => setWaModalStaff(null)} className="flex-1 px-4 py-2.5 border rounded-lg text-sm font-medium">Cancel</button>
                <button onClick={handleSaveStaffWhatsApp} className="flex-1 px-4 py-2.5 bg-brand-600 text-white rounded-lg text-sm font-semibold">Save</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {pwModalStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setPwModalStaff(null)} />
          <div className="relative bg-white rounded-2xl w-full max-w-sm shadow-2xl">
            <div className="flex items-center justify-between p-5 border-b">
              <h2 className="text-lg font-bold">Change {pwModalStaff.name}'s Password</h2>
              <button onClick={() => setPwModalStaff(null)} className="p-1.5 hover:bg-gray-100 rounded-lg"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-3">
              <input type="password" placeholder="New password" value={pwForm.password}
                onChange={e => setPwForm({ ...pwForm, password: e.target.value })}
                className="w-full px-3 py-2.5 border rounded-lg text-sm" />
              <input type="password" placeholder="Confirm password" value={pwForm.confirm}
                onChange={e => setPwForm({ ...pwForm, confirm: e.target.value })}
                className="w-full px-3 py-2.5 border rounded-lg text-sm" />
              <div className="flex gap-2 pt-2">
                <button onClick={() => setPwModalStaff(null)} className="flex-1 px-4 py-2.5 border rounded-lg text-sm font-medium">Cancel</button>
                <button onClick={handleSetPassword} className="flex-1 px-4 py-2.5 bg-brand-600 text-white rounded-lg text-sm font-semibold">Save</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {permModalStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setPermModalStaff(null)} />
          <div className="relative bg-white rounded-2xl w-full max-w-sm shadow-2xl">
            <div className="flex items-center justify-between p-5 border-b">
              <h2 className="text-lg font-bold">{permModalStaff.name}'s Permissions</h2>
              <button onClick={() => setPermModalStaff(null)} className="p-1.5 hover:bg-gray-100 rounded-lg"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-2">
              {permsLoading ? (
                <div className="flex justify-center py-6"><div className="w-5 h-5 border-2 border-brand-200 border-t-brand-600 rounded-full animate-spin" /></div>
              ) : (
                permissions.map(p => (
                  <label key={p.key} className="flex items-center justify-between gap-2 px-3 py-2 border rounded-lg cursor-pointer">
                    <span className="text-sm">{p.label}</span>
                    <input type="checkbox" checked={p.granted} onChange={() => togglePermission(p.key)} className="w-4 h-4" />
                  </label>
                ))
              )}
              <div className="flex gap-2 pt-2">
                <button onClick={() => setPermModalStaff(null)} className="flex-1 px-4 py-2.5 border rounded-lg text-sm font-medium">Cancel</button>
                <button onClick={handleSavePermissions} disabled={permsLoading} className="flex-1 px-4 py-2.5 bg-brand-600 text-white rounded-lg text-sm font-semibold disabled:opacity-60">Save</button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

export default StaffPage;
