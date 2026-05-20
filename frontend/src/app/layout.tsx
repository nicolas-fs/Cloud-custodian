/**
 * CloudCustodian - Layout raíz
 * Configura fuentes, SessionProvider de NextAuth y Toaster de Sonner.
 */

import type { Metadata } from "next";
import { Space_Grotesk, JetBrains_Mono } from "next/font/google";
import Providers from "@/components/ui/Providers";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  weight: ["300", "400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  weight: ["400", "500", "700"],
});

export const metadata: Metadata = {
  title: "CloudCustodian — Optimización de Costos AWS",
  description:
    "Detecta instancias idle, snapshots huérfanos e IPs no utilizadas. Ahorra en tu factura AWS automáticamente.",
  icons: { icon: "/favicon.ico" },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className="dark">
      <body
        className={`${spaceGrotesk.variable} ${jetbrainsMono.variable} font-sans bg-surface text-white antialiased`}
      >
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
