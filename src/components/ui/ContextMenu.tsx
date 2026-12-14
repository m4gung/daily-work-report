import { useEffect, useRef, type ReactNode } from "react";

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  dividerBefore?: boolean;
  onSelect: () => void;
}

interface ContextMenuProps {
  open: boolean;
  x: number;
  y: number;
  title?: string;
  items: ContextMenuItem[];
  onClose: () => void;
}

export function ContextMenu({
  open,
  x,
  y,
  title,
  items,
  onClose,
}: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", onClose, true);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", onClose, true);
    };
  }, [open, onClose]);

  if (!open) return null;

  const estimatedWidth = 236;
  const estimatedHeight = items.length * 34 + (title ? 30 : 12);
  const clampedX = Math.max(
    8,
    Math.min(x, (typeof window !== "undefined" ? window.innerWidth : 1280) - estimatedWidth - 8),
  );
  const clampedY = Math.max(
    8,
    Math.min(y, (typeof window !== "undefined" ? window.innerHeight : 820) - estimatedHeight - 8),
  );

  return (
    <div
      ref={menuRef}
      role="menu"
      style={{ left: clampedX, top: clampedY }}
      className="fixed z-50 min-w-[228px] max-w-[280px] rounded-md border bg-card p-1 text-card-foreground shadow-lg"
    >
      {title && (
        <div className="truncate border-b px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground">
          {title}
        </div>
      )}
      <div className="py-0.5">
        {items.map((item) => (
          <div key={item.id}>
            {item.dividerBefore && <div className="my-1 border-t border-border/70" />}
            <button
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                if (item.disabled) return;
                onClose();
                item.onSelect();
              }}
              className={`flex w-full items-center justify-between gap-3 rounded-sm px-2.5 py-1.5 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                item.danger
                  ? "text-destructive hover:bg-destructive/10"
                  : "text-foreground hover:bg-accent"
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                {item.icon && <span className="shrink-0 opacity-80">{item.icon}</span>}
                <span className="truncate font-medium">{item.label}</span>
              </span>
              {item.hint && (
                <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                  {item.hint}
                </span>
              )}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
