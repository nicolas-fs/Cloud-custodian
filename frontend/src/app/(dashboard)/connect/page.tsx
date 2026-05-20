"use client";

/**
 * CloudCustodian - Pantalla "Conectar cuenta AWS"
 * El usuario pega sus credenciales, se validan con STS y se cifran en Redis.
 * Las credenciales NUNCA se envían a base de datos.
 */

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Link2, Eye, EyeOff, Shield, AlertTriangle, CheckCircle, Info } from "lucide-react";
import { toast } from "sonner";
import { connectAWSAccount } from "@/lib/api";

const AWS_REGIONS = [
  "us-east-1",      "us-east-2",      "us-west-1",      "us-west-2",
  "eu-west-1",      "eu-west-2",      "eu-west-3",      "eu-central-1",
  "eu-north-1",     "ap-southeast-1", "ap-southeast-2", "ap-northeast-1",
  "ap-northeast-2", "ap-south-1",     "sa-east-1",      "ca-central-1",
];

export default function ConnectPage() {
  const router = useRouter();
  const [accessKey,   setAccessKey]   = useState("");
  const [secretKey,   setSecretKey]   = useState("");
  const [region,      setRegion]      = useState("us-east-1");
  const [showSecret,  setShowSecret]  = useState(false);
  const [isLoading,   setIsLoading]   = useState(false);

  async function handleConnect(e: FormEvent) {
    e.preventDefault();
    setIsLoading(true);

    try {
      const connection = await connectAWSAccount(accessKey, secretKey, region);

      // Guardar el session_key en sessionStorage para el dashboard
      sessionStorage.setItem("aws_session_key",    connection.session_key);
      sessionStorage.setItem("aws_account_id",     connection.aws_account_id);
      sessionStorage.setItem("aws_region",         connection.region);
      sessionStorage.setItem("aws_session_expiry", String(
        Date.now() + connection.expires_in_seconds * 1000
      ));

      toast.success(
        `Cuenta AWS ${connection.aws_account_id} conectada correctamente`,
        { description: `Región: ${connection.region} • Expira en 24h` }
      );

      router.push("/dashboard");
    } catch (err: any) {
      const message =
        err?.response?.data?.detail ||
        "Error al conectar. Verifica tus credenciales.";
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-xl bg-accent-blue/10 border border-accent-blue/30 flex items-center justify-center">
            <Link2 className="w-5 h-5 text-accent-blue" />
          </div>
          <h1 className="text-2xl font-bold">Conectar cuenta AWS</h1>
        </div>
        <p className="text-slate-400 text-sm">
          Conecta tu cuenta de AWS para detectar recursos ociosos y calcular tu ahorro potencial.
        </p>
      </div>

      {/* Aviso de seguridad */}
      <div className="flex gap-3 p-4 mb-6 rounded-xl bg-accent-green/5 border border-accent-green/20">
        <Shield className="w-5 h-5 text-accent-green flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-accent-green mb-1">
            Tus credenciales están protegidas
          </p>
          <ul className="text-xs text-slate-400 space-y-1">
            <li>✓ Cifrado AES-256 (Fernet) antes de almacenar</li>
            <li>✓ Solo existen en Redis por 24 horas, luego se eliminan</li>
            <li>✓ Nunca se guardan en base de datos</li>
            <li>✓ Nunca aparecen en logs del servidor</li>
          </ul>
        </div>
      </div>

      {/* Instrucciones de permisos IAM */}
      <div className="flex gap-3 p-4 mb-6 rounded-xl bg-yellow-950/30 border border-yellow-900/50">
        <Info className="w-5 h-5 text-yellow-400 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-yellow-400 mb-1">
            Permisos IAM requeridos
          </p>
          <p className="text-xs text-slate-400 mb-2">
            Crea un usuario IAM con política de solo lectura + acciones específicas:
          </p>
          <code className="text-[10px] text-yellow-300 font-mono bg-yellow-950/50 px-2 py-1 rounded block leading-relaxed">
            ec2:DescribeInstances, ec2:DescribeSnapshots,<br />
            ec2:DescribeAddresses, ec2:DescribeVolumes,<br />
            cloudwatch:GetMetricStatistics,<br />
            ec2:StopInstances, ec2:DeleteSnapshot,<br />
            ec2:ReleaseAddress, sts:GetCallerIdentity
          </code>
        </div>
      </div>

      {/* Formulario */}
      <div className="card border border-surface-border">
        <form onSubmit={handleConnect} className="space-y-5">
          {/* Access Key ID */}
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">
              AWS Access Key ID
            </label>
            <input
              type="text"
              value={accessKey}
              onChange={(e) => setAccessKey(e.target.value.trim())}
              placeholder="AKIAIOSFODNN7EXAMPLE"
              required
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="none"
              className="input-base font-mono text-xs"
            />
            <p className="text-[10px] text-slate-600 mt-1">
              Comienza con AKIA (long-term) o ASIA (temporary)
            </p>
          </div>

          {/* Secret Access Key */}
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">
              AWS Secret Access Key
            </label>
            <div className="relative">
              <input
                type={showSecret ? "text" : "password"}
                value={secretKey}
                onChange={(e) => setSecretKey(e.target.value.trim())}
                placeholder="wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"
                required
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="none"
                className="input-base font-mono text-xs pr-12"
              />
              <button
                type="button"
                onClick={() => setShowSecret(!showSecret)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors"
              >
                {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Región */}
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">
              Región AWS
            </label>
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="input-base"
            >
              {AWS_REGIONS.map((r) => (
                <option key={r} value={r} className="bg-surface-card">
                  {r}
                </option>
              ))}
            </select>
          </div>

          {/* Aviso de permiso mínimo */}
          <div className="flex gap-2 p-3 rounded-lg bg-surface-muted">
            <AlertTriangle className="w-4 h-4 text-yellow-400 flex-shrink-0 mt-0.5" />
            <p className="text-[11px] text-slate-400">
              Recomendamos usar credenciales de solo lectura más las acciones específicas de
              optimización. Evita usar credenciales de root de AWS.
            </p>
          </div>

          {/* Botón de submit */}
          <button
            type="submit"
            disabled={isLoading || !accessKey || !secretKey}
            className="btn-primary w-full"
          >
            {isLoading ? (
              <>
                <div className="w-4 h-4 border-2 border-surface/40 border-t-surface rounded-full animate-spin" />
                Validando credenciales con AWS STS...
              </>
            ) : (
              <>
                <CheckCircle className="w-4 h-4" />
                Conectar y validar
              </>
            )}
          </button>
        </form>
      </div>

      {/* Nota final */}
      <p className="text-center text-xs text-slate-600 mt-4">
        Las credenciales se validan contra AWS STS y se cifran inmediatamente.
        No se almacenan en ningún servidor permanente.
      </p>
    </div>
  );
}
