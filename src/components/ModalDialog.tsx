import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalDialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  preventLightDismiss?: boolean;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'modal' | 'sheet' | 'bottom-sheet';
  frameless?: boolean;
  bodyScrollable?: boolean;
  children: ReactNode;
}

export function ModalDialog({
  open,
  title,
  onClose,
  preventLightDismiss = false,
  size = 'md',
  variant = 'modal',
  frameless = false,
  bodyScrollable = true,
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
    variant === 'bottom-sheet'
      ? 'kw-dialog--bottom-sheet'
      : variant === 'sheet'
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
      aria-labelledby={frameless ? undefined : titleId}
      aria-label={frameless ? title : undefined}
      {...closedByProp}
    >
      {frameless ? (
        <div className="w-full max-h-[92dvh] flex flex-col overflow-hidden rounded-[30px] overscroll-contain">
          {open ? children : null}
        </div>
      ) : (
        <div className="relative pt-[22px] flex flex-col max-h-[92dvh] w-full">
          <button
            type="button"
            className="absolute top-[4px] left-1/2 -translate-x-1/2 z-20 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white dark:bg-[#1D2024] text-[#0A0A0A] dark:text-[#F7F7F1] shadow-[0_6px_18px_rgba(10,10,10,0.18)] border border-[#C9D0D6]/60 dark:border-[#C9D0D6]/15 hover:scale-105 active:scale-95 transition-transform cursor-pointer"
            aria-label="Tutup dialog"
            onClick={() => dialogRef.current?.close()}
          >
            <X size={17} strokeWidth={2.25} />
          </button>

          <div className="flex flex-col min-h-0 drop-shadow-[0_20px_44px_rgba(10,10,10,0.24)]">
            {/* Concave Notch Top Cap (Popup.jpg Reference) */}
            <div className="flex w-full h-[32px] shrink-0">
              <div className="flex-1 -mr-[1px] bg-[#F7F7F1] dark:bg-[#141618] rounded-tl-[30px]" />
              <svg
                width="112"
                height="32"
                viewBox="0 0 112 32"
                aria-hidden="true"
                className="w-[112px] h-[32px] shrink-0 text-[#F7F7F1] dark:text-[#141618] block"
              >
                <path
                  d="M0 0 H14 C26 0 28 28 56 28 C84 28 86 0 98 0 H112 V32 H0 Z"
                  fill="currentColor"
                />
              </svg>
              <div className="flex-1 -ml-[1px] bg-[#F7F7F1] dark:bg-[#141618] rounded-tr-[30px]" />
            </div>

            <div
              className={`-mt-[1px] bg-[#F7F7F1] dark:bg-[#141618] flex flex-col min-h-0 overflow-hidden ${
                variant === 'bottom-sheet'
                  ? 'rounded-b-none pb-[env(safe-area-inset-bottom,0px)]'
                  : variant === 'sheet'
                    ? 'rounded-b-none md:rounded-b-[30px] pb-[env(safe-area-inset-bottom,0px)] md:pb-0'
                    : 'rounded-b-[30px]'
              }`}
            >
              <div className="px-5 pt-1 pb-3 text-center border-b border-[#C9D0D6]/50 dark:border-[#C9D0D6]/15">
                <h1
                  id={titleId}
                  className="text-base font-extrabold tracking-tight text-[#0A0A0A] dark:text-[#F7F7F1]"
                >
                  {title}
                </h1>
              </div>
              {bodyScrollable ? (
                <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain">
                  {open ? children : null}
                </div>
              ) : (
                <div className="flex flex-col flex-1 min-h-0 overflow-hidden overscroll-contain">
                  {open ? children : null}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
