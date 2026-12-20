import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";

export type SelectOption = {
  value: string;
  label: string;
  keywords?: string;
  disabled?: boolean;
};

export function Select({
  value,
  onChange,
  options,
  className,
  ariaLabel,
  placeholder = "Pilih",
  searchable,
  searchPlaceholder = "Cari pilihan...",
  emptyText = "Tidak ada pilihan cocok",
  disabled = false,
  id,
}: {
  value: string;
  onChange: (v: string) => void;
  options: SelectOption[];
  className?: string;
  ariaLabel?: string;
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  id?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [, setPosTick] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const prevOpenRef = useRef(false);
  const [menuH, setMenuH] = useState(0);
  const generatedId = useRef(`select-${Math.random().toString(36).slice(2, 8)}`);
  const triggerId = id || generatedId.current;
  const listboxId = `${triggerId}-listbox`;

  const showSearch = searchable ?? options.length >= 8;
  const current = options.find((o) => o.value === value);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => {
      const hay = `${o.label} ${o.keywords ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [options, query]);

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (justOpened) {
      setQuery("");
      const idx = options.findIndex((o) => o.value === value && !o.disabled);
      setActiveIndex(idx >= 0 ? idx : 0);
      // Jangan auto-focus search input di perangkat sentuh (Android/iOS),
      // agar keyboard virtual tidak langsung muncul saat dropdown baru dibuka.
      const isTouchDevice =
        typeof window !== "undefined" &&
        (window.matchMedia?.("(pointer: coarse)").matches ||
          ("ontouchstart" in window && window.innerWidth <= 900));
      if (showSearch && !isTouchDevice) {
        requestAnimationFrame(() => searchRef.current?.focus({ preventScroll: true }));
      }
    }
  }, [open, value, options, showSearch]);

  useEffect(() => {
    if (!open) return;
    setActiveIndex((prev) => {
      if (filteredOptions.length === 0) return -1;
      if (prev >= 0 && prev < filteredOptions.length) return prev;
      return 0;
    });
  }, [filteredOptions.length, open]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: PointerEvent) => {
      const target = e.target as Node;
      if (ref.current && !ref.current.contains(target) && !(menuRef.current && menuRef.current.contains(target))) {
        setOpen(false);
      }
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    // Reposisi menu saat viewport berubah (misal keyboard Android muncul atau scroll),
    // JANGAN tutup menu pada event resize agar dropdown tidak langsung ketutup di Android.
    const reposition = (e?: Event) => {
      if (e?.type === "scroll" && e.target instanceof Node && menuRef.current?.contains(e.target)) {
        return;
      }
      setPosTick((t) => t + 1);
    };
    const vv = window.visualViewport;
    document.addEventListener("pointerdown", handler);
    document.addEventListener("keydown", esc);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    vv?.addEventListener("resize", reposition);
    vv?.addEventListener("scroll", reposition);
    return () => {
      document.removeEventListener("pointerdown", handler);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
      vv?.removeEventListener("resize", reposition);
      vv?.removeEventListener("scroll", reposition);
    };
  }, [open]);

  useEffect(() => {
    if (open && menuRef.current) setMenuH(menuRef.current.offsetHeight);
  }, [open, filteredOptions]);

  const handleNavKey = (e: React.KeyboardEvent, isFromInput = false) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        if (!disabled) setOpen(true);
      } else {
        setActiveIndex((prev) => {
          const n = filteredOptions.length;
          if (n === 0) return -1;
          if (e.key === "ArrowDown") return prev < n - 1 ? prev + 1 : 0;
          return prev > 0 ? prev - 1 : n - 1;
        });
      }
    } else if (e.key === "Home" && !isFromInput) {
      e.preventDefault();
      if (open && filteredOptions.length > 0) setActiveIndex(0);
    } else if (e.key === "End" && !isFromInput) {
      e.preventDefault();
      if (open && filteredOptions.length > 0) setActiveIndex(filteredOptions.length - 1);
    } else if (e.key === "Enter" || (e.key === " " && !isFromInput)) {
      e.preventDefault();
      if (open && activeIndex >= 0 && filteredOptions[activeIndex] && !filteredOptions[activeIndex]!.disabled) {
        onChange(filteredOptions[activeIndex]!.value);
        setOpen(false);
      } else if (!disabled && !isFromInput) {
        setOpen((o) => !o);
      }
    }
  };

  const triggerRect = open ? ref.current?.getBoundingClientRect() : null;
  const vpHeight = typeof window !== "undefined" ? (window.visualViewport?.height ?? window.innerHeight) : 800;
  const vpWidth = typeof window !== "undefined" ? (window.visualViewport?.width ?? window.innerWidth) : 1200;
  const openUp = triggerRect ? triggerRect.bottom + menuH + 6 > vpHeight && triggerRect.top > menuH + 12 : false;
  const menuWidth = triggerRect ? Math.min(vpWidth - 16, Math.max(triggerRect.width, showSearch ? 220 : triggerRect.width)) : 0;
  const menuLeft = triggerRect
    ? Math.max(8, Math.min(triggerRect.left, vpWidth - menuWidth - 8))
    : 0;
  const menuTop = triggerRect && menuH
    ? Math.max(8, Math.min(openUp ? triggerRect.top - menuH - 6 : triggerRect.bottom + 6, Math.max(8, vpHeight - Math.min(menuH, 160) - 8)))
    : -9999;

  return (
    <div className={`select ${className ?? ""}`} data-open={open} ref={ref}>
      <button
        type="button"
        id={triggerId}
        className="select-trigger"
        disabled={disabled}
        onClick={() => {
          if (!disabled) setOpen((o) => !o);
        }}
        onKeyDown={(e) => handleNavKey(e, false)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={open && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined}
        aria-label={ariaLabel}
      >
        <span className={`select-trigger-label ${!current || current.value === "" ? "is-placeholder" : ""}`}>
          {current?.label ?? placeholder}
        </span>
        <ChevronDown size={14} className="select-chevron" />
      </button>
      {open && triggerRect && createPortal(
        <div
          ref={menuRef}
          className="select-menu"
          role="listbox"
          id={listboxId}
          aria-labelledby={triggerId}
          style={{
            position: "fixed",
            top: menuTop,
            left: menuLeft,
            width: menuWidth,
            maxHeight: Math.max(140, vpHeight - 16),
            display: "flex",
            flexDirection: "column",
            zIndex: 9999,
          }}
        >
          {showSearch && (
            <div className="select-search-wrap">
              <Search size={14} className="select-search-icon" />
              <input
                ref={searchRef}
                type="text"
                className="select-search-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => handleNavKey(e, true)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
              />
              {query && (
                <button
                  type="button"
                  className="select-search-clear"
                  onClick={() => {
                    setQuery("");
                    searchRef.current?.focus();
                  }}
                  aria-label="Hapus pencarian"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          )}
          <div className="select-options-list">
            {filteredOptions.length === 0 ? (
              <div className="select-empty">{emptyText}</div>
            ) : (
              filteredOptions.map((o, idx) => {
                const isSelected = o.value === value;
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={`${o.value}-${idx}`}
                    id={`${listboxId}-opt-${idx}`}
                    type="button"
                    role="option"
                    disabled={o.disabled}
                    aria-selected={isSelected}
                    className={`select-option ${isSelected ? "selected" : ""} ${isActive ? "is-active" : ""}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      if (o.disabled) return;
                      onChange(o.value);
                      setOpen(false);
                    }}
                  >
                    <span className="select-option-label">{o.label}</span>
                    {isSelected && <Check size={14} className="select-option-check" />}
                  </button>
                );
              })
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

export default Select;
