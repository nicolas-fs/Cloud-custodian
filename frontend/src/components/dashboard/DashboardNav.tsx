"use client";

/**
 * CloudCustodian - Sidebar de navegación
 * Barra lateral con links, info de usuario y botón de logout.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  Zap, LayoutDashboard, Link2, LogOut,
  Shield, ChevronRight, User
} from "lucide-react";
import { clsx } from "clsx";

interface Props {
  user?: {
    name?: string | null;
    email?: string | null;
  };
}

const navItems = [
  { href: "/dashboard", label: "Dashboard",        icon: LayoutDashboard },
  { href: "/connect",   label: "Conectar AWS",     icon: Link2           },
];

export default function DashboardNav({ user }: Props) {
  const pathname = usePathname();

  return (
    <aside className="w-64 flex-shrink-0 flex flex-col bg-surface-card border-r border-surface-border relative">
      {/* Logo */}
      <div className="p-6 border-b border-surface-border">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-accent-green/10 border border-accent-green/30 flex items-center justify-center">
            <Zap className="w-5 h-5 text-accent-green" />
          </div>
          <div>
            <p className="font-bold text-sm leading-tight">CloudCustodian</p>
            <p className="text-[10px] text-slate-500 font-mono">v1.0.0 MVP</p>
          </div>
        </div>
      </div>

      {/* Navegación */}
      <nav className="flex-1 p-4 space-y-1">
        <p className="text-[10px] font-semibold text-slate-600 uppercase tracking-widest px-3 mb-3">
          Menú
        </p>
        {navItems.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              className={clsx(
                "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 group",
                active
                  ? "bg-accent-green/10 text-accent-green border border-accent-green/20"
                  : "text-slate-400 hover:text-white hover:bg-surface-muted"
              )}
            >
              <Icon className="w-4 h-4 flex-shrink-0" />
              <span className="flex-1">{label}</span>
              {active && <ChevronRight className="w-3 h-3 opacity-60" />}
            </Link>
          );
        })}
      </nav>

      {/* Seguridad badge */}
      <div className="mx-4 mb-4 p-3 rounded-lg bg-accent-green/5 border border-accent-green/10">
        <div className="flex items-center gap-2 mb-1">
          <Shield className="w-3 h-3 text-accent-green" />
          <span className="text-[10px] font-semibold text-accent-green uppercase tracking-wider">
            Cifrado AES-256
          </span>
        </div>
        <p className="text-[10px] text-slate-500 leading-relaxed">
          Las credenciales AWS se cifran y expiran en 24h.
        </p>
      </div>

      {/* Usuario y logout */}
      <div className="p-4 border-t border-surface-border">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-8 h-8 rounded-full bg-surface-muted border border-surface-border flex items-center justify-center">
            <User className="w-4 h-4 text-slate-400" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-white truncate">
              {user?.name || user?.email || "Usuario"}
            </p>
            <p className="text-[10px] text-slate-500 truncate">{user?.email}</p>
          </div>
        </div>
        <button
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-red-400 hover:bg-red-950/30 transition-all duration-150"
        >
          <LogOut className="w-3 h-3" />
          Cerrar sesión
        </button>
      </div>
    </aside>
  );
}
