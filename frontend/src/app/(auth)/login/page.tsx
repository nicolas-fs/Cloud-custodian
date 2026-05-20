"use client";

/**
 * CloudCustodian - Pantalla de Login
 * Autenticación con NextAuth Credentials Provider.
 * Diseño: terminal/data-center oscuro con efectos neón.
 */

import { useState, FormEvent } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Zap, Shield, Lock } from "lucide-react";
import { toast } from "sonner";

export default function LoginPage() {
  const router = useRouter();
  const [email,       setEmail]       = useState("");
  const [password,    setPassword]    = useState("");
  const [showPass,    setShowPass]    = useState(false);
  const [isLoading,   setIsLoading]   = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setIsLoading(true);

    try {
      const result = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });

      if (result?.error) {
        toast.error("Credenciales incorrectas. Verifica tu email y contraseña.");
      } else {
        toast.success("¡Bienvenido a CloudCustodian!");
        router.push("/dashboard");
        router.refresh();
      }
    } catch {
      toast.error("Error de conexión. Intenta de nuevo.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-surface bg-grid flex items-center justify-center p-4 relative overflow-hidden">
      {/* Orbes de fondo */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 rounded-full bg-accent-green/5 blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 rounded-full bg-accent-blue/5 blur-3xl pointer-events-none" />

      <div className="w-full max-w-md relative">
        {/* Logo / Header */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-surface-card border border-accent-green/30 shadow-glow-green mb-5">
            <Zap className="w-8 h-8 text-accent-green" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight">
            Cloud<span className="text-gradient">Custodian</span>
          </h1>
          <p className="text-slate-400 text-sm mt-2">
            Optimización inteligente de costos AWS
          </p>
        </div>

        {/* Card de login */}
        <div className="card border-glow relative overflow-hidden">
          {/* Línea de escaneo decorativa */}
          <div className="scan-effect" />

          <div className="flex items-center gap-2 mb-6">
            <Lock className="w-4 h-4 text-accent-green" />
            <span className="text-sm font-medium text-slate-300">Acceso seguro</span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Email */}
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5 uppercase tracking-wider">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@empresa.com"
                required
                autoComplete="email"
                className="input-base"
              />
            </div>

            {/* Contraseña */}
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5 uppercase tracking-wider">
                Contraseña
              </label>
              <div className="relative">
                <input
                  type={showPass ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  autoComplete="current-password"
                  className="input-base pr-12"
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors"
                  aria-label={showPass ? "Ocultar contraseña" : "Mostrar contraseña"}
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Botón de submit */}
            <button
              type="submit"
              disabled={isLoading}
              className="btn-primary w-full mt-2"
            >
              {isLoading ? (
                <>
                  <div className="w-4 h-4 border-2 border-surface/40 border-t-surface rounded-full animate-spin" />
                  Autenticando...
                </>
              ) : (
                <>
                  <Shield className="w-4 h-4" />
                  Iniciar sesión
                </>
              )}
            </button>
          </form>

          {/* Demo credentials */}
          <div className="mt-6 p-3 rounded-lg bg-surface-muted border border-surface-border">
            <p className="text-xs text-slate-500 font-mono">
              Demo: <span className="text-accent-green">admin@cloudcustodian.io</span>
              {" / "}
              <span className="text-accent-green">Admin1234!</span>
            </p>
          </div>
        </div>

        {/* Footer */}
        <p className="text-center text-xs text-slate-600 mt-6">
          Las credenciales AWS se cifran con AES-256 y nunca se almacenan en disco.
        </p>
      </div>
    </main>
  );
}
