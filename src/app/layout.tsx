import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import "./globals.css";
import { AppShell } from "@/components/AppShell";
import { passwordConfigured, SESSION_COOKIE, sessionTokenValid } from "@/lib/gate";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Poker Sim Trainer",
  description: "Exploitative NLH MTT trainer for Live and Online pools, built on the full-year 2026 10,288,800-hand MDA.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#121315",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const path = (await headers()).get("x-trainer-pathname") || "";
  const login = path === "/login";
  if (!login) {
    const token = (await cookies()).get(SESSION_COOKIE)?.value;
    if (!passwordConfigured() || !sessionTokenValid(token)) redirect("/login");
  }
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        {login ? children : <AppShell>{children}</AppShell>}
      </body>
    </html>
  );
}
