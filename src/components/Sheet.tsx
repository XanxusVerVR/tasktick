import type { ReactNode } from "react";

type Props = {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
};

/** Bottom sheet dialog with a title and a close button. */
export function Sheet({ title, onClose, children }: Props) {
  return (
    <div className="overlay" role="dialog" aria-modal="true">
      <div className="sheet">
        <div className="sheet-handle" />
        <div className="sheet-head">
          <h3>{title}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
