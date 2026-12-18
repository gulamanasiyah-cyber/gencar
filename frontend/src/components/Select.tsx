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
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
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
    if (open) {
      setQuery("");
      const idx = options.findIndex((o) => o.value === value && !o.disabled);
      setActiveIndex(idx >= 0 ? idx : 0);
      if (showSearch) {
        requestAnimationFrame(() => searchRef.current?.focus());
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
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      if (ref.current && !ref.current.contains(target) && !(menuRef.current && menuRef.current.contains(target))) {
        setOpen(false);
      }
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onResize = () => setOpen(false);
    document.addEventListener("mousedown", handler);
    document.addEventListener("keydown", esc);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("resize", onResize);
    };
  }, []);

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
  const openUp = triggerRect ? triggerRect.bottom + menuH + 6 > window.innerHeight && triggerRect.top > menuH + 12 : false;
  const menuWidth = triggerRect ? Math.max(triggerRect.width, showSearch ? 220 : triggerRect.width) : 0;
  const menuLeft = triggerRect
    ? Math.min(triggerRect.left, Math.max(8, window.innerWidth - menuWidth - 8))
    : 0;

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
        <span className={`select-trigger-label ${!current ? "is-placeholder" : ""}`}>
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
            top: menuH ? (openUp ? Math.max(8, triggerRect.top - menuH - 6) : triggerRect.bottom + 6) : -9999,
            left: menuLeft,
            width: menuWidth,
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
