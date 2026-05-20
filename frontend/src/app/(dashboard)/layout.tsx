/**
 * CloudCustodian - Layout del Dashboard
 * Protege las rutas del dashboard con verificación de sesión server-side.
 * Incluye la navbar lateral y el header superior.
 */

import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import DashboardNav from "@/components/dashboard/DashboardNav";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Verificación de sesión server-side
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");

  return (
    <div className="min-h-screen flex bg-surface">
      {/* Sidebar de navegación */}
      <DashboardNav user={session.user} />

      {/* Contenido principal */}
      <main className="flex-1 overflow-auto bg-grid">
        <div className="max-w-7xl mx-auto p-6 lg:p-8">
          {children}
        </div>
      </main>
    </div>
  );
}
