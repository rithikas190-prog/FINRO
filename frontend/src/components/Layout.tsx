import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ArrowLeftRight,
  Cpu,
  FlaskConical,
  GitBranch,
  Scale,
  ShieldAlert,
  Lightbulb,
  MessageSquareText,
  Upload,
  UserCheck,
  Settings,
  LogOut,
  Menu,
  X,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
  { to: '/digital-twin', label: 'Financial Digital Twin', icon: Cpu },
  { to: '/simulation', label: 'Future Simulation Lab', icon: FlaskConical },
  { to: '/stress-chain', label: 'Stress Chain Analysis', icon: GitBranch },
  { to: '/decisions', label: 'Decision Intelligence', icon: Scale },
  { to: '/recovery', label: 'Recovery Intelligence', icon: ShieldAlert },
  { to: '/insights', label: 'Financial Insights', icon: Lightbulb },
  { to: '/assistant', label: 'AI Assistant', icon: MessageSquareText },
  { to: '/import', label: 'Dataset Management', icon: Upload },
  { to: '/profile', label: 'Profile', icon: UserCheck },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export const Layout: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-[#070d0b] border-r border-emerald-500/15">
      <div className="px-5 py-5 border-b border-emerald-500/15 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-gold-500 flex items-center justify-center shadow-lg shadow-emerald-950/60">
            <Sparkles className="w-5 h-5 text-slate-950" />
          </div>
          <div>
            <div className="font-display font-bold text-white tracking-wide text-base">FINORA AI</div>
            <div className="text-[10px] uppercase tracking-widest text-gold-400">Digital Twin</div>
          </div>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden text-slate-400 hover:text-white p-1"
          aria-label="Close menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shadow-sm'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-4 border-t border-emerald-500/15">
        <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3 mb-3">
          <div className="text-xs font-semibold text-white truncate">{user?.full_name}</div>
          <div className="text-[11px] text-slate-400 truncate">@{user?.username}</div>
        </div>
        <button
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 transition"
        >
          <LogOut className="w-4 h-4" />
          Secure Logout
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#060a09] emerald-grid-bg text-slate-100">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        <SidebarContent />
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <div className="relative w-72 max-w-[82vw] h-full z-10">
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-[#060a09]/85 backdrop-blur-md border-b border-emerald-500/15 px-4 sm:px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg bg-white/5 text-slate-300 hover:text-white"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-xs font-medium text-emerald-400/90 uppercase tracking-widest hidden sm:inline">
              Personal Financial Decision Intelligence
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300">
              {user?.profile?.currency || 'INR'} Workspace
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1480px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
