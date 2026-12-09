import PageLoader from '../ui/PageLoader';
import { groupNotifications } from '../../utils/notifications';
import { parseTimestamp, formatDateTime } from '../../utils/dateTime';
import { useState, useEffect, useRef } from 'react';
import { Bell, CheckCheck, Calendar, Zap, Info, Video, AlertTriangle, UserCog, UserPlus, Settings, MessageCircle, Volume2, VolumeX } from 'lucide-react';
import { useToast } from '../ui/Toast';
import { notificationsAPI, authAPI } from '../../services/api';
import NotificationSettingsModal from './NotificationSettingsModal';
import { useNavigate } from 'react-router-dom';

const typeIcon = (type) => {
  if (type === 'new_lead')    return <UserPlus size={14} className="text-green-500" />;
  if (type === 'whatsapp')    return <MessageCircle size={14} className="text-emerald-500" />;
  if (type === 'demo_due')    return <Video    size={14} className="text-violet-500" />;
  if (type === 'followup_due') return <Calendar size={14} className="text-amber-500" />;
  if (type === 'ai_score')    return <Zap      size={14} className="text-purple-500" />;
  if (type === 'sla_risk')      return <AlertTriangle size={14} className="text-amber-500" />;
  if (type === 'sla_escalated') return <AlertTriangle size={14} className="text-red-500" />;
  if (type === 'sla_missed')    return <AlertTriangle size={14} className="text-red-700" />;
  if (type === 'sla_reassigned' || type === 'sla_reassigned_away') return <UserCog size={14} className="text-cyan-500" />;
  return <Info size={14} className="text-blue-500" />;
};

// Fires a real OS-level desktop notification (separate from the in-app bell dropdown).
// No-ops silently if the browser doesn't support it or the user hasn't granted permission.
// Returns true when a popup was shown, so the caller can fall back to an in-app message.
const showBrowserNotification = (n, onClick, desktopEnabled) => {
  if (!desktopEnabled || !('Notification' in window) || Notification.permission !== 'granted') return false;
  const popup = new Notification(n.title, { body: n.message || '', tag: n.id });
  popup.onclick = () => { window.focus(); onClick(n); popup.close(); };
  return true;
};

// A short two-tone chime made with the Web Audio API, so no sound file is needed.
// Browsers only allow audio after the user has interacted with the page once.
let audioCtx = null;
const playChime = () => {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audioCtx = audioCtx || new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    [[880, 0], [1175, 0.16]].forEach(([freq, delay]) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const t = audioCtx.currentTime + delay;
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t);
      osc.stop(t + 0.32);
    });
  } catch { /* audio unavailable */ }
};
const SOUND_KEY = 'notification_sound';
const readSoundPref = () => { try { return localStorage.getItem(SOUND_KEY) !== 'off'; } catch { return true; } };

const timeAgo = (date) => {
  const timestamp = parseTimestamp(date);
  if (!timestamp) return formatDateTime(date);
  const diff = Math.floor((Date.now() - timestamp.getTime()) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
};

const NotificationBell = () => {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const ref = useRef();
  const navigate = useNavigate();
  const seenIdsRef = useRef(null); // null until the first poll completes
  const [showSettings, setShowSettings] = useState(false);
  const [desktopEnabled, setDesktopEnabled] = useState(true);

  const toast = useToast();
  const [soundOn, setSoundOn] = useState(readSoundPref);
  const [permission, setPermission] = useState(() => ('Notification' in window ? Notification.permission : 'unsupported'));
  const current = useRef({open,desktopEnabled,soundOn}); current.current={open,desktopEnabled,soundOn};

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    try { localStorage.setItem(SOUND_KEY, next ? 'on' : 'off'); } catch { /* storage unavailable */ }
    if (next) playChime();
  };
  const enableDesktopAlerts = async () => {
    try { setPermission(await Notification.requestPermission()); } catch { /* unsupported */ }
  };
  const [error,setError]=useState('');
  const fetchAll = async () => {
    setLoading(true);
    try {
      const { data } = await notificationsAPI.getAll();
      setNotifications(data.notifications || []);
      await notificationsAPI.markVisible((data.notifications||[]).filter(n=>!n.is_read).map(n=>n.id));
      setNotifications((data.notifications||[]).map(n=>({...n,is_read:true})));
      setUnread((await notificationsAPI.getCount()).data.count||0);setError('');
    } catch { setError('Could not update notifications. Please retry.'); }
    finally { setLoading(false); }
  };

  // Poll every 30 seconds; fire a real desktop notification for anything new
  // since the last poll (skipped on the very first poll, so existing unread
  // items don't all pop up at once on page load).
  // Hidden tabs skip the poll so background tabs don't spend the user's rate limit.
  const pollNotifications = async () => {
    if (document.visibilityState !== 'visible') return;
    try {
      const { data } = await notificationsAPI.getAll();
      const list = data.notifications || [];
      setUnread(data.unreadCount || 0);

      if (seenIdsRef.current) {
        const fresh = list.filter(n => !n.is_read && !seenIdsRef.current.has(n.id));
        fresh.forEach(n => {
          // No desktop popup (not allowed or turned off): still tell the user in the app.
          if (!showBrowserNotification(n, handleMarkRead, current.current.desktopEnabled)) toast.info(n.title);
        });
        if (fresh.length && current.current.soundOn) playChime();
      }
      seenIdsRef.current = new Set(list.map(n => n.id));
      if (current.current.open) fetchAll();
    } catch { }
  };

  useEffect(() => {
    authAPI.getPreferences().then(({ data }) => {
      setDesktopEnabled(data.preferences?.desktop_notifications !== false);
    }).catch(() => {});
    pollNotifications();
    const interval = setInterval(pollNotifications, 30000);
    // Catch up straight away when the user returns to this tab instead of waiting for the next poll.
    const onVisible = () => { if (document.visibilityState === 'visible') pollNotifications(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', onVisible); };
  }, []);

  // Close on outside click
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleOpen = () => {
    setOpen(v => !v);
    if (!open) fetchAll();
  };

  const handleMarkRead = async (n) => {
    if (!n.is_read) {
      try { await notificationsAPI.markRead(n.id); await fetchAll(); }
      catch {setError('Could not mark notification read.');return;}
    }
    if (n.reference_type === 'lead' && n.reference_id) {
      setOpen(false);
      navigate('/leads', { state: { openLeadId: n.reference_id } });
    }
  };

  const handleMarkAll = async () => {
    try {await notificationsAPI.markAllRead();await fetchAll();}
    catch {setError('Could not mark all read. Please retry.');}
  };

  return (
    <div className="relative" ref={ref}>
      <button aria-label={`Notifications, ${unread} unread`} aria-expanded={open} onClick={handleOpen} className="relative p-2 hover:bg-gray-100 rounded-lg transition-colors">
        <Bell size={20} className="text-gray-600" />
        {unread > 0 && (
          <span className="absolute top-1 right-1 min-w-[16px] h-4 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center px-0.5">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-12 w-80 max-w-[calc(100vw-32px)] bg-white rounded-xl shadow-xl border z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b">
            <h3 className="font-semibold text-sm">Notifications</h3>
            <div className="flex items-center gap-3">
              {unread > 0 && (
                <button onClick={handleMarkAll} className="text-xs text-brand-600 hover:underline flex items-center gap-1">
                  <CheckCheck size={12} /> Mark all read
                </button>
              )}
              <button onClick={toggleSound} title={soundOn ? 'Sound on — click to mute' : 'Sound off — click to turn on'}
                aria-label={soundOn ? 'Mute notification sound' : 'Turn on notification sound'} className="p-1 text-gray-400 hover:text-gray-700 rounded">
                {soundOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
              </button>
              <button onClick={() => { setOpen(false); setShowSettings(true); }}
                title="Notification settings" className="p-1 text-gray-400 hover:text-gray-700 rounded">
                <Settings size={14} />
              </button>
            </div>
          </div>
          {permission === 'default' && (
            <button onClick={enableDesktopAlerts} className="w-full text-left px-4 py-2 text-xs bg-amber-50 text-amber-800 border-b hover:bg-amber-100">
              Turn on desktop alerts so new leads pop up even when this tab is in the background.
            </button>
          )}
          {permission === 'denied' && (
            <p className="px-4 py-2 text-xs bg-amber-50 text-amber-800 border-b">Desktop alerts are blocked in this browser. Allow notifications for this site in the browser's site settings.</p>
          )}

          <div className="max-h-96 overflow-y-auto">
            {error&&<button role="alert" onClick={fetchAll} className="p-3 text-sm text-red-600">{error}</button>}
            {loading ? (
              <PageLoader message="Loading notifications"/>
            ) : notifications.length === 0 ? (
              <p className="text-center text-sm text-gray-400 py-8">No notifications yet</p>
            ) : (
              groupNotifications(notifications).map(([type,items])=><details key={type} open={groupNotifications(notifications).length === 1}><summary className="px-4 py-2 text-xs font-semibold bg-gray-50 capitalize cursor-pointer">{type.replace(/_/g,' ')} <span className="text-gray-600">({items.length})</span></summary>{items.map(n => (
                <button key={n.id} onClick={() => handleMarkRead(n)}
                  className={`w-full text-left px-4 py-3 flex gap-3 hover:bg-gray-50 transition-colors border-b last:border-0 ${!n.is_read ? 'bg-blue-50/50' : ''}`}>
                  <div className="mt-0.5 shrink-0">{typeIcon(n.type)}</div>
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm ${!n.is_read ? 'font-semibold text-gray-800' : 'text-gray-700'}`}>{n.title}</p>
                    {n.message && <p className="text-xs text-gray-500 truncate">{n.message}</p>}
                    <p className="text-xs text-gray-600 mt-0.5">{timeAgo(n.created_at)}</p>
                  </div>
                  {!n.is_read && <span className="w-2 h-2 rounded-full bg-blue-500 mt-1.5 shrink-0" />}
                </button>
              ))}</details>)
            )}
          </div>
        </div>
      )}

      {showSettings && (
        <NotificationSettingsModal
          onClose={() => setShowSettings(false)}
          onSaved={(prefs) => setDesktopEnabled(prefs.desktop_notifications !== false)}
        />
      )}
    </div>
  );
};

export default NotificationBell;
