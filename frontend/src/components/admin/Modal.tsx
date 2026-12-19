import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { X as IcoX } from "lucide-react";

export type ConfirmCloseOptions = {
  title?: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
};

const ModalCloseContext = createContext<(() => void) | null>(null);

export function useModalRequestClose(fallback: () => void): () => void {
  const ctx = useContext(ModalCloseContext);
  return ctx ?? fallback;
}

export default function Modal({
  title,
  onClose,
  children,
  maxWidth,
  className,
  confirmOnClose,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: number;
  className?: string;
  confirmOnClose?: boolean | ConfirmCloseOptions;
}) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const prevFocus = useRef<HTMLElement | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const confirmCfg: ConfirmCloseOptions | null = confirmOnClose
    ? typeof confirmOnClose === "object"
      ? confirmOnClose
      : {}
    : null;

  const confirmOpenRef = useRef(confirmOpen);
  confirmOpenRef.current = confirmOpen;

  const requestClose = useCallback(() => {
    if (confirmCfg) {
      setConfirmOpen(true);
    } else {
      onClose();
    }
  }, [confirmCfg, onClose]);

  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;

  useEffect(() => {
    prevFocus.current = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (confirmOpenRef.current) {
          setConfirmOpen(false);
        } else {
          requestCloseRef.current();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      prevFocus.current?.focus?.();
    };
  }, []);

  return (
    <ModalCloseContext.Provider value={requestClose}>
      <div className="modal-backdrop" onClick={requestClose}>
        <div
          className={`modal ${className ?? ""}`.trim()}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onClick={(e) => e.stopPropagation()}
          style={maxWidth ? { maxWidth } : undefined}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, gap: 12 }}>
            <strong className="modal-title" id={titleId}>
              {title}
            </strong>
            <button ref={closeRef} type="button" className="btn-close" aria-label="Tutup" onClick={requestClose}>
              <IcoX />
            </button>
          </div>
          {children}
        </div>
      </div>

      {confirmOpen && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 2000, background: "rgba(15, 23, 42, 0.55)" }}
          onClick={(e) => {
            e.stopPropagation();
            setConfirmOpen(false);
          }}
        >
          <div
            className="modal"
            role="alertdialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 380, padding: 20 }}
          >
            <strong style={{ display: "block", fontSize: 16, marginBottom: 8 }}>
              {confirmCfg?.title ?? "Tutup modal ini?"}
            </strong>
            <p className="muted" style={{ margin: "0 0 18px", fontSize: 13.5, lineHeight: 1.5 }}>
              {confirmCfg?.message ?? "Perubahan yang belum disimpan bisa hilang. Yakin ingin menutup?"}
            </p>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setConfirmOpen(false)}
              >
                {confirmCfg?.cancelLabel ?? "Batal"}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setConfirmOpen(false);
                  onClose();
                }}
              >
                {confirmCfg?.confirmLabel ?? "Ya, Tutup"}
              </button>
            </div>
          </div>
        </div>
      )}
    </ModalCloseContext.Provider>
  );
}
