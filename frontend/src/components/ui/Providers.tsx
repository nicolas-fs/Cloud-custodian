"use client";

/**
 * CloudCustodian - Providers
 * Wrapper del cliente que agrupa SessionProvider de NextAuth
 * y el Toaster de Sonner para notificaciones.
 */

import { SessionProvider } from "next-auth/react";
import { Toaster } from "sonner";

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      {children}
      <Toaster
        position="bottom-right"
        theme="dark"
        toastOptions={{
          style: {
            background: "#0f1629",
            border:     "1px solid #1a2744",
            color:      "#e2e8f0",
          },
        }}
      />
    </SessionProvider>
  );
}
