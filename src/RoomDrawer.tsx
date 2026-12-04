import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

type Props = { open: boolean; title: string; onClose: () => void; children: ReactNode };

export function RoomDrawer({ open, title, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);

  return <dialog id="room-drawer" ref={dialog} className="room-drawer" aria-labelledby={titleId} onClose={onClose}>
    <header className="room-drawer-heading">
      <h2 id={titleId}>{title}</h2>
      <button type="button" className="room-icon-button" aria-label={`Close ${title.toLowerCase()}`} autoFocus onClick={() => dialog.current?.close()}><X size={21} aria-hidden="true" /></button>
    </header>
    {children}
  </dialog>;
}
