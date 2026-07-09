/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Music, Calendar, NotebookPen, LockKeyhole, LockOpen, User } from "lucide-react";

export type TabId = "home" | "mixtapes" | "book" | "admin" | "profile";

interface NavbarProps {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
  isAdmin: boolean;
  onLogout: () => void;
  currentUser: any;
  onUserLogout: () => void;
}

export function Navbar({ activeTab, onTabChange, isAdmin, onLogout, currentUser, onUserLogout }: NavbarProps) {
  return (
    <nav className="sticky top-0 bg-[#0A0A0A] border-b-2 border-[#F0F0F0] h-20 w-full flex items-center justify-between px-4 md:px-8 z-40 select-none">
      {/* Brand logo */}
      <div 
        onClick={() => onTabChange("home")}
        className="flex flex-col cursor-pointer group"
      >
        <span className="text-[10px] uppercase tracking-[0.34em] font-bold text-[#FF3E00] leading-none mb-1">
          PROJECT: VORTEX_HUB
        </span>
        <span className="font-display font-black tracking-tighter text-2xl uppercase text-white leading-none group-hover:text-[#FF3E00] transition-colors">
          DJ VORTEX
        </span>
      </div>

      {/* Nav Actions */}
      <div className="flex items-center gap-1 sm:gap-3">
        <button
          onClick={() => onTabChange("home")}
          className={`px-2 py-1 text-xs font-mono uppercase cursor-pointer transition-colors ${
            activeTab === "home"
              ? "text-[#FF3E00] font-bold"
              : "text-zinc-400 hover:text-white"
          }`}
        >
          [ Live Sets ]
        </button>

        <button
          onClick={() => onTabChange("mixtapes")}
          className={`px-2 py-1 text-xs font-mono uppercase cursor-pointer transition-colors ${
            activeTab === "mixtapes"
              ? "text-[#FF3E00] font-bold"
              : "text-zinc-400 hover:text-white"
          }`}
        >
          [ Mixtapes ]
        </button>

        <button
          onClick={() => onTabChange("book")}
          className={`px-2 py-1 text-xs font-mono uppercase cursor-pointer transition-colors ${
            activeTab === "book"
              ? "text-[#FF3E00] font-bold"
              : "text-zinc-400 hover:text-white"
          }`}
        >
          [ Bookings ]
        </button>

        {/* User Profile / Portal Nav Link */}
        <button
          onClick={() => onTabChange("profile")}
          className={`px-2 py-1 text-xs font-mono uppercase cursor-pointer transition-colors flex items-center gap-1 ${
            activeTab === "profile"
              ? "text-[#FF3E00] font-bold"
              : currentUser
              ? "text-emerald-450 hover:text-emerald-300"
              : "text-zinc-400 hover:text-white"
          }`}
        >
          <User className="w-3.5 h-3.5" />
          {currentUser ? `[ Profile: ${currentUser.displayName || currentUser.email?.split("@")[0] || "User"} ]` : "[ User Portal ]"}
        </button>

        {currentUser && (
          <button
            onClick={onUserLogout}
            className="text-zinc-650 hover:text-rose-450 text-[10px] font-mono hover:underline px-1 py-1"
            title="Sign out of user profile"
          >
            Logout
          </button>
        )}

        <div className="w-px h-4 bg-white/20 mx-1 hidden sm:block" />

        {isAdmin && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => onTabChange("admin")}
              className={`px-2 py-1 text-xs font-mono font-bold uppercase transition-colors cursor-pointer ${
                activeTab === "admin"
                  ? "text-[#FF3E00]"
                  : "text-zinc-400 hover:text-[#FF3E00]"
              }`}
            >
              [ ADMIN ]
            </button>
            <button
              onClick={onLogout}
              className="text-zinc-650 hover:text-rose-400 text-[10px] font-mono hover:underline px-1 py-1"
              title="Logout Admin Session"
            >
              Logout
            </button>
          </div>
        )}
      </div>
    </nav>
  );
}
