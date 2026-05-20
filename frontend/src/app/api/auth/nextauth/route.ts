/**
 * CloudCustodian - NextAuth Handler
 * Configura la autenticación con provider de credenciales (email/password).
 * El token JWT de NextAuth incluye el access_token del backend FastAPI.
 */

import NextAuth, { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";

const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:8000";

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "CloudCustodian",
      credentials: {
        email:    { label: "Email",      type: "email"    },
        password: { label: "Contraseña", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        try {
          const response = await fetch(`${BACKEND_URL}/api/v1/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email:    credentials.email,
              password: credentials.password,
            }),
          });

          if (!response.ok) return null;

          const data = await response.json();

          // Retornar objeto de usuario con el access_token del backend
          return {
            id:           data.user.id,
            email:        data.user.email,
            name:         data.user.full_name,
            accessToken:  data.access_token,
            expiresIn:    data.expires_in,
          };
        } catch {
          return null;
        }
      },
    }),
  ],

  callbacks: {
    // Incluir el access_token en el JWT de NextAuth
    async jwt({ token, user }) {
      if (user) {
        token.accessToken = (user as any).accessToken;
        token.userId      = user.id;
      }
      return token;
    },
    // Exponer el access_token en la sesión del cliente
    async session({ session, token }) {
      session.accessToken = token.accessToken as string;
      session.user.id     = token.userId as string;
      return session;
    },
  },

  pages: {
    signIn:  "/login",
    error:   "/login",
  },

  session: {
    strategy: "jwt",
    maxAge:   60 * 60, // 1 hora (sincronizado con el backend)
  },

  secret: process.env.NEXTAUTH_SECRET,
};

const handler = NextAuth(authOptions);
export { handler as GET, handler as POST };
