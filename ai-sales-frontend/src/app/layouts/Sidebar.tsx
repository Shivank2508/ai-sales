import React from "react";
import { NavLink } from "react-router-dom";
import { BookOpen, FileText, Megaphone, Phone, LogOut, Settings, Users } from "lucide-react";

import { VoiceWave } from "../../components/common/VoiceWave";
import { axiosInstance } from "../../services/api/apiClient";
import { endSession, getUser, isTestUser } from "../../modules/auth/session";

const MAIN = [
  { label: "Campaigns", path: "/campaigns", icon: Megaphone },
  { label: "Leads", path: "/leads", icon: Users },
  { label: "Call", path: "/call", icon: Phone },
  { label: "Reports", path: "/reports", icon: FileText },
];

const SETUP = [
  { label: "Knowledge base", path: "/knowledge", icon: BookOpen },
  { label: "Settings", path: "/settings", icon: Settings },
];

const logOut = async () => {
  await axiosInstance.post("/api/auth/logout").catch(() => {});
  endSession();
};

export const Sidebar: React.FC<{ isOpen: boolean; onCloseMobile?: () => void }> = ({ isOpen, onCloseMobile }) => {
  const links = (items: typeof MAIN) =>
    items.map(({ label, path, icon: Icon }) => (
      <NavLink key={path} to={path} onClick={onCloseMobile} className="side-link">
        <Icon size={18} />
        {label}
      </NavLink>
    ));

  return (
    <nav className={`app-sidebar ${isOpen ? "open" : ""}`} aria-label="Main menu">
      <NavLink to="/campaigns" className="side-brand" onClick={onCloseMobile}>
        <VoiceWave />
        AgentFlow
      </NavLink>
      {links(MAIN)}
      <div className="mt-auto pt-3 border-top">
        {!isTestUser() && links(SETUP)}
        <button className="side-link" onClick={logOut}>
          <LogOut size={18} />
          Log out ({getUser()?.username})
        </button>
      </div>
    </nav>
  );
};
