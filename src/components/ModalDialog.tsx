import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalDialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  preventLightDismiss?: boolean;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'modal' | 'sheet';
  children: ReactNode;
}

export function ModalDialog({
  open,
  title,
  onClose,
  preventLightDismiss = false,
  size = 'md',
  variant = 'modal',
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.returnValue = '';
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onCloseRef.current();
    };

    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  // Fallback light-dismiss for WebViews lacking HTMLDialogElement.prototype.closedBy
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || preventLightDismiss || 'closedBy' in HTMLDialogElement.prototype) {
      return;
    }

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [preventLightDismiss]);

  const sizeClass =
    variant === 'sheet'
      ? 'kw-dialog--sheet'
      : size === 'sm'
        ? 'w-[min(94vw,430px)]'
        : size === 'lg'
          ? 'w-[min(96vw,700px)]'
          : 'w-[min(94vw,540px)]';

  const closedByProp = {
    closedby: preventLightDismiss ? 'closerequest' : 'any',
  } as Record<string, string>;

  return (
    <dialog
      ref={dialogRef}
      className={`kw-dialog ${sizeClass}`}
      aria-labelledby={titleId}
      {...closedByProp}
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-black/[0.06] dark:border-white/10">
        <h1 id={titleId} className="text-base font-extrabold tracking-tight text-[#09090B] dark:text-white">
          {title}
        </h1>
        <button
          type="button"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#F4F5F7] dark:bg-[#1F1F24] hover:bg-zinc-200 dark:hover:bg-white/15 text-[#09090B] dark:text-zinc-100 cursor-pointer"
          aria-label="Tutup dialog"
          onClick={() => dialogRef.current?.close()}
        >
          <X size={17} />
        </button>
      </div>
      <div className="p-4 overflow-y-auto">{open ? children : null}</div>
    </dialog>
  );
}
