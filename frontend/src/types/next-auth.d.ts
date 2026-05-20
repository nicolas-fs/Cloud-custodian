/**
 * CloudCustodian - Extensión de tipos NextAuth
 * Agrega el campo accessToken a la sesión y el JWT.
 */

import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface Session {
    accessToken: string;
    user: {
      id:    string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    accessToken: string;
    userId:      string;
  }
}
