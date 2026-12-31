import React from "react";
import { Menu } from "lucide-react";

/** Phones only: the sidebar is always visible on larger screens. */
export const Header: React.FC<{ onToggleSidebar: () => void }> = ({ onToggleSidebar }) => (
  <header className="d-md-none d-flex align-items-center gap-3 bg-white border-bottom p-2 sticky-top">
    <button className="btn btn-outline-secondary" onClick={onToggleSidebar} aria-label="Open menu">
      <Menu size={20} />
    </button>
    <span className="fw-bold">AgentFlow</span>
  </header>
);
