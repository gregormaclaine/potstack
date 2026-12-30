import NextAuth from "next-auth";
import { authConfig } from "./auth.config";

export default NextAuth(authConfig).auth;

// The manifest, icons and service worker (/sw.js) must load without a session,
// or the browser gets the login page when installing the app. The matcher has to
// be a literal: Next analyses it statically at build time.
//
// /api/push-devices checks the session itself, so that a signed-out request gets
// a 401 rather than a redirect to the login page.
export const config = {
  matcher: [
    "/((?!api/auth|_next/static|_next/image|favicon.ico|(?:manifest\\.webmanifest|sw\\.js|apple-touch-icon\\.png|icon-192\\.png|icon-512\\.png|icon-maskable-512\\.png|icon\\.svg|api/push-devices)$).*)",
  ],
};
