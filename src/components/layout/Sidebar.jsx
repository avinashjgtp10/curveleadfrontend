import { initials } from '../../utils/leadData.js';
import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { whatsappAPI, cohortAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { ChevronDown, LogOut, X } from 'lucide-react';
import BrandLogo from '../ui/BrandLogo';
import { SIDEBAR_NAV_ITEMS, SIDEBAR_GROUPS } from './sidebar.constants';

const COLLAPSED_KEY = 'curvelead.sidebar.collapsed';

const Sidebar = ({ isOpen, onClose }) => {
  const { user, tenant, logout } = useAuth();
  const navigate = useNavigate();
  const role = user?.role === 'super_admin' ? 'admin' : user?.role;
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  // Revenue & ROI is shown only once the workspace has it turned on (the API answers 404 feature_off otherwise).
  const [revenueOn, setRevenueOn] = useState(false);
  useEffect(() => {
    if (role !== 'admin') return undefined;
    let live = true;
    cohortAPI.health().then(() => { if (live) setRevenueOn(true); }).catch(() => { if (live) setRevenueOn(false); });
    return () => { live = false; };
  }, [role, tenant?.id]);
  // Collapsed group labels, remembered per browser. Storage can be unavailable
  // (private mode, blocked site data), so fall back to everything expanded.
  const [collapsed, setCollapsed] = useState(() => {
    try { const saved = JSON.parse(localStorage.getItem(COLLAPSED_KEY)); return Array.isArray(saved) ? saved : []; }
    catch { return []; }
  });
  const toggleGroup = (label) => setCollapsed(prev => {
    const next = prev.includes(label) ? prev.filter(l => l !== label) : [...prev, label];
    try { localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next)); } catch { /* not persisted */ }
    return next;
  });

  const handleLogout = () => { logout(); navigate('/login'); };

  // Unread WhatsApp chats badge: refreshed on navigation, every 30s while the tab is
  // visible, and when the inbox marks a chat read ('whatsapp-unread-changed').
  const { pathname } = useLocation();
  const [unreadChats, setUnreadChats] = useState(0);
  useEffect(() => {
    if (!user) return;
    const load = () => {
      if (document.visibilityState !== 'visible') return;
      whatsappAPI.getUnreadCount().then(({ data }) => setUnreadChats(data.chats || 0)).catch(() => {});
    };
    load();
    const interval = setInterval(load, 30000);
    document.addEventListener('visibilitychange', load);
    window.addEventListener('whatsapp-unread-changed', load);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('whatsapp-unread-changed', load);
    };
  }, [user, pathname]);
  const badgeFor = (path) => (path === '/whatsapp' ? unreadChats : 0);
  const badgeText = (n) => (n > 99 ? '99+' : n);

  return (
    <>
      {isOpen && <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={onClose} />}
      <aside className={`fixed top-0 left-0 z-50 h-full w-60 bg-white border-r flex flex-col transform transition-transform lg:translate-x-0 lg:static ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex items-center justify-between h-14 px-4 border-b">
          <button className="flex items-center" onClick={() => navigate('/dashboard')}>
            <BrandLogo className="w-32 h-auto" />
          </button>
          <button onClick={onClose} className="lg:hidden p-1"><X size={18} /></button>
        </div>

        <div className="px-4 py-2.5 border-b">
          <p className="text-[10px] text-gray-400 uppercase tracking-wider">Workspace</p>
          <p className="text-xs font-semibold text-gray-700 truncate">{tenant?.name || 'My Business'}</p>
        </div>

        <nav className="flex-1 px-2 py-3 overflow-y-auto">
          {SIDEBAR_GROUPS.map(group => {
            const items = group.paths.map(path => SIDEBAR_NAV_ITEMS.find(item => item.path === path)).filter(item => item?.roles.includes(role) && (item.path !== '/revenue' || revenueOn));
            if (!items.length) return null;
            const isCollapsed = collapsed.includes(group.label);
            return <div key={group.label} className="mb-3">
              <button type="button" onClick={() => toggleGroup(group.label)} aria-expanded={!isCollapsed}
                className="w-full flex items-center justify-between px-3 py-1 text-xs font-semibold uppercase tracking-wide text-gray-400 hover:text-gray-600">
                <span className="flex items-center gap-1.5">
                  {group.label}
                  {isCollapsed && items.some(item => badgeFor(item.path) > 0) && <span className="w-1.5 h-1.5 rounded-full bg-green-500" title="Unread WhatsApp messages" />}
                </span>
                <ChevronDown size={14} className={`transition-transform ${isCollapsed ? '-rotate-90' : ''}`} />
              </button>
              {!isCollapsed && items.map(item => (
                <NavLink key={item.path} to={item.path} end={item.end} onClick={onClose}
                  className={({ isActive }) => `flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors mb-0.5 ${isActive ? 'bg-brand-50 text-brand-700' : 'text-gray-600 hover:bg-gray-50'}`}>
                  <item.icon size={18} /> {item.label}
                  {badgeFor(item.path) > 0 && (
                    <span className="ml-auto min-w-[20px] h-5 px-1.5 rounded-full bg-green-500 text-white text-[11px] font-semibold flex items-center justify-center"
                      title={`${badgeFor(item.path)} chat${badgeFor(item.path) === 1 ? '' : 's'} with unread messages`}>
                      {badgeText(badgeFor(item.path))}
                    </span>
                  )}
                </NavLink>
              ))}
            </div>;
          })}
        </nav>

        <div className="border-t p-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-brand-100 rounded-full flex items-center justify-center">
              <span className="text-brand-700 font-semibold text-xs">{initials(user?.name, 1) || 'U'}</span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{user?.name}</p>
              <p className="text-[10px] text-gray-500 capitalize">{user?.role}</p>
            </div>
            <button onClick={() => setShowLogoutConfirm(true)} className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg" title="Logout">
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      {showLogoutConfirm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50" onClick={() => setShowLogoutConfirm(false)}>
          <div className="bg-white rounded-2xl shadow-xl p-6 w-72 mx-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-center w-12 h-12 bg-red-100 rounded-full mx-auto mb-4">
              <LogOut size={22} className="text-red-500" />
            </div>
            <h3 className="text-center font-semibold text-gray-800 mb-1">Logout</h3>
            <p className="text-center text-sm text-gray-500 mb-5">Are you sure you want to logout?</p>
            <div className="flex gap-3">
              <button onClick={() => setShowLogoutConfirm(false)}
                className="flex-1 py-2 rounded-xl border text-sm font-medium text-gray-600 hover:bg-gray-50">
                Cancel
              </button>
              <button onClick={handleLogout}
                className="flex-1 py-2 rounded-xl bg-red-500 text-white text-sm font-medium hover:bg-red-600">
                Logout
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default Sidebar;
