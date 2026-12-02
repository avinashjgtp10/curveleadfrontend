import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal } from 'lucide-react';

// items: [{ label, icon: Icon, onClick, danger }]
const ActionMenu = ({ items }) => {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);

  useLayoutEffect(() => {
    if (!open) return undefined;

    const updatePosition = () => {
      const anchor = buttonRef.current?.getBoundingClientRect();
      const menu = menuRef.current?.getBoundingClientRect();
      if (!anchor || !menu) return;

      const top = anchor.bottom + menu.height + 8 <= window.innerHeight
        ? anchor.bottom + 4
        : Math.max(8, anchor.top - menu.height - 4);
      const left = Math.max(8, Math.min(anchor.right - menu.width, window.innerWidth - menu.width - 8));
      setPosition({ top, left });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, items.length]);

  return (
    <div className="relative inline-block text-left" onClick={e => e.stopPropagation()}>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => { setPosition(null); setOpen(o => !o); }}
        className="p-1 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100"
      >
        <MoreHorizontal size={16} />
      </button>
      {open && (
        createPortal(
          <>
            <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
            <div
              ref={menuRef}
              role="menu"
              style={{
                position: 'fixed',
                top: position?.top ?? 0,
                left: position?.left ?? 0,
                visibility: position ? 'visible' : 'hidden',
              }}
              className="w-48 max-h-[calc(100vh-1rem)] overflow-y-auto bg-white border rounded-xl shadow-lg z-50 py-1"
            >
              {items.map(item => (
                <button key={item.label}
                  role="menuitem"
                  onClick={() => { setOpen(false); item.onClick(); }}
                  className={`w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50 ${item.danger ? 'text-red-600' : 'text-gray-700'}`}>
                  {item.icon && <item.icon size={14} />} {item.label}
                </button>
              ))}
            </div>
          </>,
          document.body,
        )
      )}
    </div>
  );
};

export default ActionMenu;
