"use client";

/**
 * CloudCustodian - Página principal del Dashboard
 * Lee el session_key de sessionStorage, dispara el escaneo AWS
 * y renderiza el DashboardPanel con los datos de optimización.
 */

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Link2, Loader2, AlertCircle, Zap } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { DashboardData, scanAWSResources } from "@/lib/api";
import { DashboardPanel } from "@/components/dashboard/DashboardPanel";

type ScanState = "idle" | "loading" | "success" | "error" | "no-connection";

export default function DashboardPage() {
  const router = useRouter();
  const [scanState,   setScanState]   = useState<ScanState>("idle");
  const [data,        setData]        = useState<DashboardData | null>(null);
  const [errorMsg,    setErrorMsg]    = useState("");
  const [sessionKey,  setSessionKey]  = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  /** Verifica si hay una sesión AWS válida en sessionStorage */
  function getValidSession(): string | null {
    const key    = sessionStorage.getItem("aws_session_key");
    const expiry = sessionStorage.getItem("aws_session_expiry");
    if (!key || !expiry) return null;
    // Verificar que no haya expirado
    if (Date.now() > Number(expiry)) {
      sessionStorage.removeItem("aws_session_key");
      sessionStorage.removeItem("aws_session_expiry");
      sessionStorage.removeItem("aws_account_id");
      sessionStorage.removeItem("aws_region");
      return null;
    }
    return key;
  }

  const runScan = useCallback(async (key: string, isRefresh = false) => {
    if (isRefresh) {
      setIsRefreshing(true);
    } else {
      setScanState("loading");
    }
    setErrorMsg("");

    try {
      const result = await scanAWSResources(key);
      setData(result);
      setScanState("success");
      if (isRefresh) {
        toast.success("Dashboard actualizado correctamente");
      }
    } catch (err: any) {
      const detail = err?.response?.data?.detail || "Error al escanear recursos AWS";

      // Sesión expirada en Redis
      if (err?.response?.status === 401) {
        sessionStorage.clear();
        setScanState("no-connection");
        toast.error("Sesión AWS expirada. Vuelve a conectar tu cuenta.");
      } else {
        setScanState("error");
        setErrorMsg(detail);
        toast.error(detail);
      }
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const key = getValidSession();
    if (!key) {
      setScanState("no-connection");
      return;
    }
    setSessionKey(key);
    runScan(key);
  }, [runScan]);

  // ---- Estado: sin conexión AWS ----
  if (scanState === "no-connection") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] text-center">
        <div className="card border-glow max-w-md p-10">
          <div className="w-16 h-16 rounded-2xl bg-accent-green/10 border border-accent-green/30 flex items-center justify-center mx-auto mb-6">
            <Link2 className="w-8 h-8 text-accent-green" />
          </div>
          <h2 className="text-xl font-bold mb-2">Sin cuenta AWS conectada</h2>
          <p className="text-slate-400 text-sm mb-6">
            Conecta tu cuenta de AWS para escanear recursos ociosos y descubrir
            cuánto puedes ahorrar en tu factura mensual.
          </p>
          <Link href="/connect" className="btn-primary">
            <Zap className="w-4 h-4" />
            Conectar cuenta AWS
          </Link>
        </div>
      </div>
    );
  }

  // ---- Estado: cargando / escaneando ----
  if (scanState === "loading") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] text-center">
        <div className="relative mb-8">
          {/* Anillo animado exterior */}
          <div className="w-24 h-24 rounded-full border-2 border-accent-green/20 animate-spin-slow absolute inset-0" />
          <div className="w-24 h-24 rounded-full border-t-2 border-accent-green animate-spin flex items-center justify-center">
            <Zap className="w-8 h-8 text-accent-green animate-pulse" />
          </div>
        </div>
        <h2 className="text-xl font-bold mb-2">Escaneando tu cuenta AWS</h2>
        <div className="space-y-1.5 mt-4">
          {[
            "Consultando instancias EC2 en CloudWatch...",
            "Detectando snapshots sin volumen de origen...",
            "Verificando IPs elásticas no asignadas...",
            "Calculando estimado de ahorro mensual...",
          ].map((step, i) => (
            <div
              key={step}
              className="flex items-center gap-2 text-sm text-slate-400 justify-center"
              style={{ animationDelay: `${i * 0.5}s` }}
            >
              <Loader2 className="w-3 h-3 animate-spin text-accent-green" />
              {step}
            </div>
          ))}
        </div>
        <p className="text-xs text-slate-600 mt-6">
          Este proceso puede tardar entre 15 y 60 segundos dependiendo del tamaño de tu cuenta.
        </p>
      </div>
    );
  }

  // ---- Estado: error ----
  if (scanState === "error") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] text-center">
        <div className="card max-w-md p-10 border border-red-900/50">
          <div className="w-16 h-16 rounded-2xl bg-red-950 border border-red-900 flex items-center justify-center mx-auto mb-6">
            <AlertCircle className="w-8 h-8 text-red-400" />
          </div>
          <h2 className="text-xl font-bold mb-2 text-red-400">Error al escanear</h2>
          <p className="text-slate-400 text-sm mb-6">{errorMsg}</p>
          <div className="flex gap-3 justify-center">
            <button
              onClick={() => sessionKey && runScan(sessionKey)}
              className="btn-primary"
            >
              Reintentar
            </button>
            <Link href="/connect" className="btn-secondary">
              Reconectar cuenta
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ---- Estado: datos cargados ----
  if (scanState === "success" && data && sessionKey) {
    return (
      <DashboardPanel
        data={data}
        sessionKey={sessionKey}
        onRefresh={() => runScan(sessionKey, true)}
        isRefreshing={isRefreshing}
      />
    );
  }

  return null;
}
