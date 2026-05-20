/**
 * CloudCustodian - Cliente API
 * Configuración centralizada de axios para comunicación con el backend FastAPI.
 * Interceptores para adjuntar JWT automáticamente y manejar errores 401.
 */

import axios from "axios";
import { getSession, signOut } from "next-auth/react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export const apiClient = axios.create({
  baseURL: `${API_URL}/api/v1`,
  headers: { "Content-Type": "application/json" },
  timeout: 30000, // 30s timeout (los scans pueden tardar)
});

// Interceptor de solicitud: adjunta el token JWT de NextAuth
apiClient.interceptors.request.use(async (config) => {
  const session = await getSession();
  if (session?.accessToken) {
    config.headers.Authorization = `Bearer ${session.accessToken}`;
  }
  return config;
});

// Interceptor de respuesta: maneja errores 401 globalmente
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error.response?.status === 401) {
      // Token expirado: cerrar sesión y redirigir a login
      await signOut({ callbackUrl: "/login" });
    }
    return Promise.reject(error);
  }
);

// ============================================================
// Tipos TypeScript
// ============================================================

export interface AWSConnectionResponse {
  aws_account_id: string;
  alias: string | null;
  region: string;
  session_key: string;
  expires_in_seconds: number;
  connected_at: string;
}

export interface IdleInstance {
  instance_id: string;
  instance_type: string;
  state: string;
  region: string;
  avg_cpu_percent: number;
  estimated_monthly_saving: number;
  tags: Record<string, string>;
  launch_time: string | null;
}

export interface OrphanSnapshot {
  snapshot_id: string;
  volume_id: string | null;
  size_gb: number;
  region: string;
  estimated_monthly_saving: number;
  created_at: string | null;
  description: string | null;
  tags: Record<string, string>;
}

export interface UnassignedEIP {
  allocation_id: string;
  public_ip: string;
  region: string;
  estimated_monthly_saving: number;
}

export interface DashboardData {
  aws_account_id: string;
  region: string;
  scanned_at: string;
  idle_instances: IdleInstance[];
  orphan_snapshots: OrphanSnapshot[];
  unassigned_eips: UnassignedEIP[];
  total_estimated_monthly_savings: number;
  savings_breakdown: {
    ec2_instances: number;
    ebs_snapshots: number;
    elastic_ips: number;
  };
}

export interface ApplySavingsRequest {
  session_key: string;
  stop_instances: string[];
  delete_snapshots: string[];
  release_eips: string[];
}

export interface ActionResult {
  resource_id: string;
  action_type: "STOP_INSTANCE" | "DELETE_SNAPSHOT" | "RELEASE_EIP";
  status: "SUCCESS" | "FAILED";
  error_message: string | null;
  estimated_saving: number;
}

export interface ApplySavingsResponse {
  total_actions: number;
  successful_actions: number;
  failed_actions: number;
  results: ActionResult[];
  total_applied_monthly_savings: number;
}

// ============================================================
// Funciones API
// ============================================================

/** Conectar cuenta AWS con credenciales */
export async function connectAWSAccount(
  accessKeyId: string,
  secretAccessKey: string,
  region: string
): Promise<AWSConnectionResponse> {
  const { data } = await apiClient.post<AWSConnectionResponse>("/aws/connect", {
    access_key_id: accessKeyId,
    secret_access_key: secretAccessKey,
    region,
  });
  return data;
}

/** Escanear recursos AWS y obtener datos del dashboard */
export async function scanAWSResources(sessionKey: string): Promise<DashboardData> {
  const { data } = await apiClient.get<DashboardData>("/aws/scan", {
    params: { session_key: sessionKey },
  });
  return data;
}

/** Aplicar acciones de ahorro seleccionadas */
export async function applySavings(
  request: ApplySavingsRequest
): Promise<ApplySavingsResponse> {
  const { data } = await apiClient.post<ApplySavingsResponse>("/aws/apply", request);
  return data;
}

/** Desconectar cuenta AWS (eliminar credenciales de Redis) */
export async function disconnectAWS(sessionKey: string): Promise<void> {
  await apiClient.delete("/aws/disconnect", { params: { session_key: sessionKey } });
}
