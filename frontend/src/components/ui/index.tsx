/**
 * CloudCustodian - Componentes UI reutilizables
 * Spinner, Badge de estado, Tooltip informativo.
 */

import { clsx } from "clsx";

// ---- Spinner ----
export function Spinner({ size = "md", className = "" }: {
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const sizes = { sm: "w-4 h-4", md: "w-6 h-6", lg: "w-10 h-10" };
  return (
    <div
      className={clsx(
        "border-2 border-surface-border border-t-accent-green rounded-full animate-spin",
        sizes[size],
        className
      )}
    />
  );
}

// ---- Badge de estado ----
type BadgeVariant = "green" | "yellow" | "red" | "blue" | "gray";

const badgeStyles: Record<BadgeVariant, string> = {
  green:  "badge-green",
  yellow: "badge-yellow",
  red:    "badge-red",
  blue:   "badge-blue",
  gray:   "inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-slate-900 text-slate-400 border border-slate-800",
};

export function Badge({
  children,
  variant = "gray",
}: {
  children: React.ReactNode;
  variant?: BadgeVariant;
}) {
  return <span className={badgeStyles[variant]}>{children}</span>;
}

// ---- Separador ----
export function Divider({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 my-2">
      <div className="flex-1 h-px bg-surface-border" />
      {label && (
        <span className="text-xs text-slate-600 font-medium uppercase tracking-wider">
          {label}
        </span>
      )}
      <div className="flex-1 h-px bg-surface-border" />
    </div>
  );
}

// ---- Stat pequeño inline ----
export function InlineStat({ label, value, accent = false }: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="flex flex-col">
      <span className="text-[10px] text-slate-500 uppercase tracking-wider">{label}</span>
      <span className={clsx("text-sm font-semibold font-mono", accent ? "text-accent-green" : "text-white")}>
        {value}
      </span>
    </div>
  );
}
