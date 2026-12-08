import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal } from 'lucide-react';

// items: [{ label, icon: Icon, onClick, danger }]
const ActionMenu = ({ items }) => {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !menuRef.current) return;

    const triggerRect = triggerRef.current.getBoundingClientRect();
    const menuRect = menuRef.current.getBoundingClientRect();
    const menuWidth = Math.min(menuRect.width, window.innerWidth - 16);
    const menuHeight = menuRect.height;
    const spaceBelow = window.innerHeight - triggerRect.bottom - 8;
    const spaceAbove = triggerRect.top - 8;
    const openAbove = menuHeight > spaceBelow && spaceAbove > spaceBelow;

    setPosition({
      top: openAbove
        ? Math.max(8, triggerRect.top - menuHeight - 4)
        : Math.min(triggerRect.bottom + 4, window.innerHeight - menuHeight - 8),
      left: Math.max(8, Math.min(triggerRect.right - menuWidth, window.innerWidth - menuWidth - 8)),
    });
  }, [open, items.length]);

  useEffect(() => {
    if (!open) return undefined;

    const closeOnOutsideClick = (event) => {
      if (triggerRef.current?.contains(event.target) || menuRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const closeMenu = () => setOpen(false);
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    window.addEventListener('scroll', closeMenu, true);
    window.addEventListener('resize', closeMenu);
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('scroll', closeMenu, true);
      window.removeEventListener('resize', closeMenu);
    };
  }, [open]);

  return (
    <div className="relative inline-block text-left" onClick={e => e.stopPropagation()}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => { setPosition(null); setOpen(o => !o); }}
        className="p-1 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100"
      >
        <MoreHorizontal size={16} />
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          role="menu"
          style={{
            position: 'fixed',
            top: position?.top ?? 0,
            left: position?.left ?? 0,
            width: '12rem',
            maxWidth: 'calc(100vw - 1rem)',
            maxHeight: 'calc(100vh - 1rem)',
            visibility: position ? 'visible' : 'hidden',
          }}
          className="bg-white border rounded-xl shadow-lg z-50 py-1 overflow-y-auto"
        >
            {items.map(item => (
              <button key={item.label} type="button" role="menuitem"
                onClick={() => { setOpen(false); item.onClick(); }}
                className={`w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50 ${item.danger ? 'text-red-600' : 'text-gray-700'}`}>
                {item.icon && <item.icon size={14} />} {item.label}
              </button>
            ))}
        </div>,
        document.body
      )}
    </div>
  );
};

export default ActionMenu;
