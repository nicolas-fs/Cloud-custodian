"use client";

/**
 * CloudCustodian - Componentes de métricas del dashboard
 * Tarjetas de resumen, tablas de recursos y botón de acción.
 */

import { useState } from "react";
import {
  DollarSign, Server, HardDrive, Globe,
  TrendingDown, CheckCircle, XCircle, Loader2,
  RefreshCw, Cpu, Info
} from "lucide-react";
import { toast } from "sonner";
import {
  DashboardData, IdleInstance, OrphanSnapshot, UnassignedEIP,
  applySavings
} from "@/lib/api";
import { clsx } from "clsx";
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer
} from "recharts";

// ============================================================
// Tarjeta de métrica principal
// ============================================================
interface MetricCardProps {
  title:       string;
  value:       string;
  subtitle?:   string;
  icon:        React.ElementType;
  accentColor: "green" | "blue" | "yellow" | "red";
}

const accentStyles = {
  green:  { card: "border-accent-green/20 bg-accent-green/5",  icon: "text-accent-green bg-accent-green/10", value: "text-accent-green" },
  blue:   { card: "border-accent-blue/20 bg-accent-blue/5",   icon: "text-accent-blue bg-accent-blue/10",   value: "text-accent-blue"  },
  yellow: { card: "border-yellow-900/50 bg-yellow-950/20",     icon: "text-yellow-400 bg-yellow-950/50",     value: "text-yellow-400"   },
  red:    { card: "border-red-900/50 bg-red-950/20",           icon: "text-red-400 bg-red-950/50",           value: "text-red-400"      },
};

export function MetricCard({ title, value, subtitle, icon: Icon, accentColor }: MetricCardProps) {
  const s = accentStyles[accentColor];
  return (
    <div className={clsx("rounded-xl border p-5 flex items-start gap-4 transition-all hover:scale-[1.01]", s.card)}>
      <div className={clsx("w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0", s.icon)}>
        <Icon className="w-5 h-5" />
      </div>
      <div>
        <p className="text-xs text-slate-500 font-medium uppercase tracking-wider mb-1">{title}</p>
        <p className={clsx("text-2xl font-bold font-mono", s.value)}>{value}</p>
        {subtitle && <p className="text-xs text-slate-500 mt-1">{subtitle}</p>}
      </div>
    </div>
  );
}

// ============================================================
// Tabla de instancias EC2 idle
// ============================================================
interface EC2TableProps {
  instances:   IdleInstance[];
  selected:    Set<string>;
  onToggle:    (id: string) => void;
  onSelectAll: () => void;
}

export function EC2IdleTable({ instances, selected, onToggle, onSelectAll }: EC2TableProps) {
  if (instances.length === 0) {
    return (
      <EmptyState
        icon={Server}
        title="Sin instancias idle"
        desc="Todas tus instancias EC2 tienen uso de CPU > 5%. ¡Bien optimizado!"
        color="green"
      />
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-white flex items-center gap-2">
          <Server className="w-4 h-4 text-yellow-400" />
          Instancias EC2 ociosas
          <span className="badge-yellow">{instances.length}</span>
        </h3>
        <button
          onClick={onSelectAll}
          className="text-xs text-accent-green hover:underline"
        >
          {selected.size === instances.length ? "Deseleccionar todo" : "Seleccionar todo"}
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-surface-border">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-surface-muted text-slate-400 font-medium">
              <th className="px-4 py-3 text-left">
                <input
                  type="checkbox"
                  checked={selected.size === instances.length && instances.length > 0}
                  onChange={onSelectAll}
                  className="accent-accent-green"
                />
              </th>
              <th className="px-4 py-3 text-left">Instance ID</th>
              <th className="px-4 py-3 text-left">Tipo</th>
              <th className="px-4 py-3 text-right">CPU Prom. (7d)</th>
              <th className="px-4 py-3 text-right">Ahorro/mes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-border">
            {instances.map((inst) => (
              <tr
                key={inst.instance_id}
                onClick={() => onToggle(inst.instance_id)}
                className={clsx(
                  "cursor-pointer transition-colors",
                  selected.has(inst.instance_id)
                    ? "bg-yellow-950/20"
                    : "hover:bg-surface-muted/50"
                )}
              >
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={selected.has(inst.instance_id)}
                    onChange={() => onToggle(inst.instance_id)}
                    onClick={(e) => e.stopPropagation()}
                    className="accent-accent-green"
                  />
                </td>
                <td className="px-4 py-3 font-mono text-slate-300">{inst.instance_id}</td>
                <td className="px-4 py-3">
                  <span className="badge-blue">{inst.instance_type}</span>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex items-center justify-end gap-2">
                    <div className="w-16 h-1.5 rounded-full bg-surface-border overflow-hidden">
                      <div
                        className="h-full bg-yellow-400 rounded-full"
                        style={{ width: `${Math.min(inst.avg_cpu_percent * 20, 100)}%` }}
                      />
                    </div>
                    <span className="text-yellow-400 font-mono">
                      {inst.avg_cpu_percent.toFixed(1)}%
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3 text-right font-mono font-semibold text-accent-green">
                  ${Number(inst.estimated_monthly_saving).toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================
// Tabla de snapshots huérfanos
// ============================================================
interface SnapshotTableProps {
  snapshots:   OrphanSnapshot[];
  selected:    Set<string>;
  onToggle:    (id: string) => void;
  onSelectAll: () => void;
}

export function OrphanSnapshotTable({ snapshots, selected, onToggle, onSelectAll }: SnapshotTableProps) {
  if (snapshots.length === 0) {
    return (
      <EmptyState
        icon={HardDrive}
        title="Sin snapshots huérfanos"
        desc="Todos tus snapshots tienen un volumen de origen activo."
        color="green"
      />
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-white flex items-center gap-2">
          <HardDrive className="w-4 h-4 text-red-400" />
          Snapshots huérfanos
          <span className="badge-red">{snapshots.length}</span>
        </h3>
        <button onClick={onSelectAll} className="text-xs text-accent-green hover:underline">
          {selected.size === snapshots.length ? "Deseleccionar todo" : "Seleccionar todo"}
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-surface-border">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-surface-muted text-slate-400 font-medium">
              <th className="px-4 py-3 text-left">
                <input type="checkbox"
                  checked={selected.size === snapshots.length && snapshots.length > 0}
                  onChange={onSelectAll} className="accent-accent-green" />
              </th>
              <th className="px-4 py-3 text-left">Snapshot ID</th>
              <th className="px-4 py-3 text-left">Volume ID (eliminado)</th>
              <th className="px-4 py-3 text-right">Tamaño</th>
              <th className="px-4 py-3 text-right">Ahorro/mes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-border">
            {snapshots.map((snap) => (
              <tr
                key={snap.snapshot_id}
                onClick={() => onToggle(snap.snapshot_id)}
                className={clsx(
                  "cursor-pointer transition-colors",
                  selected.has(snap.snapshot_id) ? "bg-red-950/20" : "hover:bg-surface-muted/50"
                )}
              >
                <td className="px-4 py-3">
                  <input type="checkbox" checked={selected.has(snap.snapshot_id)}
                    onChange={() => onToggle(snap.snapshot_id)}
                    onClick={(e) => e.stopPropagation()} className="accent-accent-green" />
                </td>
                <td className="px-4 py-3 font-mono text-slate-300">{snap.snapshot_id}</td>
                <td className="px-4 py-3 font-mono text-red-400/70">
                  {snap.volume_id || "—"}
                </td>
                <td className="px-4 py-3 text-right text-slate-300">{snap.size_gb} GB</td>
                <td className="px-4 py-3 text-right font-mono font-semibold text-accent-green">
                  ${Number(snap.estimated_monthly_saving).toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================
// Tabla de IPs elásticas no asignadas
// ============================================================
interface EIPTableProps {
  eips:        UnassignedEIP[];
  selected:    Set<string>;
  onToggle:    (id: string) => void;
  onSelectAll: () => void;
}

export function UnassignedEIPTable({ eips, selected, onToggle, onSelectAll }: EIPTableProps) {
  if (eips.length === 0) {
    return (
      <EmptyState
        icon={Globe}
        title="Sin IPs elásticas libres"
        desc="Todas tus IPs elásticas están asignadas a instancias o NAT Gateways."
        color="green"
      />
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-white flex items-center gap-2">
          <Globe className="w-4 h-4 text-accent-blue" />
          IPs elásticas sin asignar
          <span className="badge-blue">{eips.length}</span>
        </h3>
        <button onClick={onSelectAll} className="text-xs text-accent-green hover:underline">
          {selected.size === eips.length ? "Deseleccionar todo" : "Seleccionar todo"}
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-surface-border">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-surface-muted text-slate-400 font-medium">
              <th className="px-4 py-3 text-left">
                <input type="checkbox"
                  checked={selected.size === eips.length && eips.length > 0}
                  onChange={onSelectAll} className="accent-accent-green" />
              </th>
              <th className="px-4 py-3 text-left">IP Pública</th>
              <th className="px-4 py-3 text-left">Allocation ID</th>
              <th className="px-4 py-3 text-left">Región</th>
              <th className="px-4 py-3 text-right">Ahorro/mes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-border">
            {eips.map((eip) => (
              <tr
                key={eip.allocation_id}
                onClick={() => onToggle(eip.allocation_id)}
                className={clsx(
                  "cursor-pointer transition-colors",
                  selected.has(eip.allocation_id) ? "bg-sky-950/20" : "hover:bg-surface-muted/50"
                )}
              >
                <td className="px-4 py-3">
                  <input type="checkbox" checked={selected.has(eip.allocation_id)}
                    onChange={() => onToggle(eip.allocation_id)}
                    onClick={(e) => e.stopPropagation()} className="accent-accent-green" />
                </td>
                <td className="px-4 py-3 font-mono text-accent-blue">{eip.public_ip}</td>
                <td className="px-4 py-3 font-mono text-slate-400">{eip.allocation_id}</td>
                <td className="px-4 py-3 text-slate-400">{eip.region}</td>
                <td className="px-4 py-3 text-right font-mono font-semibold text-accent-green">
                  ${Number(eip.estimated_monthly_saving).toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================
// Estado vacío reutilizable
// ============================================================
function EmptyState({ icon: Icon, title, desc, color }: {
  icon: React.ElementType; title: string; desc: string; color: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-8 text-center">
      <div className="w-12 h-12 rounded-xl bg-accent-green/10 border border-accent-green/20 flex items-center justify-center mb-3">
        <Icon className="w-6 h-6 text-accent-green" />
      </div>
      <p className="text-sm font-semibold text-white mb-1">{title}</p>
      <p className="text-xs text-slate-500 max-w-xs">{desc}</p>
    </div>
  );
}

// ============================================================
// Panel principal del dashboard con toda la lógica
// ============================================================
interface DashboardPanelProps {
  data:       DashboardData;
  sessionKey: string;
  onRefresh:  () => void;
  isRefreshing: boolean;
}

export function DashboardPanel({ data, sessionKey, onRefresh, isRefreshing }: DashboardPanelProps) {
  const [selectedInstances, setSelectedInstances] = useState<Set<string>>(new Set());
  const [selectedSnapshots, setSelectedSnapshots] = useState<Set<string>>(new Set());
  const [selectedEIPs,      setSelectedEIPs]      = useState<Set<string>>(new Set());
  const [isApplying,        setIsApplying]         = useState(false);

  const totalSelected =
    selectedInstances.size + selectedSnapshots.size + selectedEIPs.size;

  function toggle(set: Set<string>, setFn: (s: Set<string>) => void, id: string) {
    const next = new Set(set);
    next.has(id) ? next.delete(id) : next.add(id);
    setFn(next);
  }

  function selectAll(
    items: { instance_id?: string; snapshot_id?: string; allocation_id?: string }[],
    set: Set<string>,
    setFn: (s: Set<string>) => void,
    key: "instance_id" | "snapshot_id" | "allocation_id"
  ) {
    const allIds = items.map((i) => i[key] as string);
    if (set.size === allIds.length) {
      setFn(new Set());
    } else {
      setFn(new Set(allIds));
    }
  }

  async function handleApply() {
    if (totalSelected === 0) return;

    const confirmed = window.confirm(
      `¿Confirmas aplicar ${totalSelected} acciones de optimización?\n\n` +
      `• Detener ${selectedInstances.size} instancia(s) EC2\n` +
      `• Eliminar ${selectedSnapshots.size} snapshot(s)\n` +
      `• Liberar ${selectedEIPs.size} IP(s) elástica(s)\n\n` +
      `Esta acción es IRREVERSIBLE para snapshots e IPs.`
    );
    if (!confirmed) return;

    setIsApplying(true);
    try {
      const result = await applySavings({
        session_key:       sessionKey,
        stop_instances:    Array.from(selectedInstances),
        delete_snapshots:  Array.from(selectedSnapshots),
        release_eips:      Array.from(selectedEIPs),
      });

      const savings = Number(result.total_applied_monthly_savings).toFixed(2);
      toast.success(
        `✅ ${result.successful_actions}/${result.total_actions} acciones exitosas`,
        { description: `Ahorro mensual aplicado: $${savings}` }
      );

      if (result.failed_actions > 0) {
        toast.warning(
          `${result.failed_actions} acción(es) fallaron`,
          { description: "Revisa los permisos IAM de tu cuenta AWS." }
        );
      }

      // Limpiar selecciones y refrescar
      setSelectedInstances(new Set());
      setSelectedSnapshots(new Set());
      setSelectedEIPs(new Set());
      onRefresh();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Error al aplicar optimizaciones");
    } finally {
      setIsApplying(false);
    }
  }

  // Datos para el gráfico de desglose
  const breakdownData = [
    { name: "EC2", value: data.savings_breakdown.ec2_instances },
    { name: "Snapshots", value: data.savings_breakdown.ebs_snapshots },
    { name: "EIPs", value: data.savings_breakdown.elastic_ips },
  ];

  return (
    <div className="space-y-6">
      {/* Header del dashboard */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold">Dashboard de optimización</h1>
          <p className="text-xs text-slate-500 mt-1 font-mono">
            Cuenta: <span className="text-accent-blue">{data.aws_account_id}</span>
            {" · "}
            Región: <span className="text-accent-blue">{data.region}</span>
            {" · "}
            Escaneado: {new Date(data.scanned_at).toLocaleTimeString("es")}
          </p>
        </div>
        <button
          onClick={onRefresh}
          disabled={isRefreshing}
          className="btn-secondary text-xs"
        >
          <RefreshCw className={clsx("w-3 h-3", isRefreshing && "animate-spin")} />
          {isRefreshing ? "Escaneando..." : "Re-escanear"}
        </button>
      </div>

      {/* Tarjetas de métricas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          title="Ahorro mensual estimado"
          value={`$${Number(data.total_estimated_monthly_savings).toFixed(0)}`}
          subtitle="USD/mes si se aplican todas las acciones"
          icon={DollarSign}
          accentColor="green"
        />
        <MetricCard
          title="Instancias EC2 idle"
          value={String(data.idle_instances.length)}
          subtitle="CPU < 5% en últimos 7 días"
          icon={Server}
          accentColor="yellow"
        />
        <MetricCard
          title="Snapshots huérfanos"
          value={String(data.orphan_snapshots.length)}
          subtitle="Sin volumen de origen"
          icon={HardDrive}
          accentColor="red"
        />
        <MetricCard
          title="IPs elásticas libres"
          value={String(data.unassigned_eips.length)}
          subtitle="$3.60/mes cada una"
          icon={Globe}
          accentColor="blue"
        />
      </div>

      {/* Tablas de recursos */}
      <div className="grid gap-6">
        <div className="card">
          <EC2IdleTable
            instances={data.idle_instances}
            selected={selectedInstances}
            onToggle={(id) => toggle(selectedInstances, setSelectedInstances, id)}
            onSelectAll={() => selectAll(data.idle_instances, selectedInstances, setSelectedInstances, "instance_id")}
          />
        </div>
        <div className="card">
          <OrphanSnapshotTable
            snapshots={data.orphan_snapshots}
            selected={selectedSnapshots}
            onToggle={(id) => toggle(selectedSnapshots, setSelectedSnapshots, id)}
            onSelectAll={() => selectAll(data.orphan_snapshots, selectedSnapshots, setSelectedSnapshots, "snapshot_id")}
          />
        </div>
        <div className="card">
          <UnassignedEIPTable
            eips={data.unassigned_eips}
            selected={selectedEIPs}
            onToggle={(id) => toggle(selectedEIPs, setSelectedEIPs, id)}
            onSelectAll={() => selectAll(data.unassigned_eips, selectedEIPs, setSelectedEIPs, "allocation_id")}
          />
        </div>
      </div>

      {/* Botón "Aplicar ahorro" flotante */}
      {totalSelected > 0 && (
        <div className="sticky bottom-6 flex justify-center">
          <div className="card border-glow shadow-glow-green flex items-center gap-4 px-6 py-4">
            <div>
              <p className="text-sm font-semibold text-white">
                {totalSelected} recurso{totalSelected !== 1 ? "s" : ""} seleccionado{totalSelected !== 1 ? "s" : ""}
              </p>
              <p className="text-xs text-slate-400">Confirma para aplicar las acciones</p>
            </div>
            <button
              onClick={handleApply}
              disabled={isApplying}
              className="btn-primary"
            >
              {isApplying ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Aplicando...
                </>
              ) : (
                <>
                  <TrendingDown className="w-4 h-4" />
                  Aplicar ahorro
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
