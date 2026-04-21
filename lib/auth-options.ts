import type { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";

import { isAdminEmail } from "@/lib/env";

type GoogleProfile = {
  email?: string;
  email_verified?: boolean;
};

export const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET,
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60,
  },
  pages: {
    signIn: "/",
    error: "/",
  },
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      authorization: {
        params: {
          scope:
            "openid email profile https://www.googleapis.com/auth/drive",
          access_type: "offline",
          prompt: "consent",
        },
      },
    }),
  ],
  callbacks: {
    async signIn({ profile, user }) {
      const googleProfile = profile as GoogleProfile | undefined;
      const email = googleProfile?.email ?? user.email;
      const emailVerified =
        typeof googleProfile?.email_verified === "boolean"
          ? googleProfile.email_verified
          : true;

      return Boolean(emailVerified && isAdminEmail(email));
    },
    async jwt({ token, account, profile }) {
      const googleProfile = profile as GoogleProfile | undefined;

      if (account) {
        token.email = googleProfile?.email ?? token.email;
        token.accessToken = account.access_token;
        token.accessTokenExpires = account.expires_at
          ? account.expires_at * 1000
          : undefined;
        token.refreshToken = account.refresh_token ?? token.refreshToken;
      }

      return token;
    },
    async session({ session, token }) {
      if (session.user && token.email) {
        session.user.email = token.email;
      }

      return session;
    },
  },
};
