import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import "./globals.css";
import { AppShell } from "@/components/AppShell";
import { SESSION_COOKIE, sessionTokenValid } from "@/lib/gate";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "MTT Exploit Trainer",
  description: "Exploitative NLH MTT trainer for Live and Online pools, built on the full-year 2026 6,800,807-hand MDA.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#0b0e0d",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const headerStore = await headers();
  const pathname = headerStore.get("x-trainer-pathname") || headerStore.get("next-url") || "";
  const unlocked = await sessionTokenValid((await cookies()).get(SESSION_COOKIE)?.value);
  const onUnlock = pathname === "/unlock" || pathname.endsWith("/unlock");
  if (!unlocked && !onUnlock) redirect("/unlock");
  if (unlocked && onUnlock) redirect("/");

  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        {pathname === "/unlock" ? children : <AppShell>{children}</AppShell>}
      </body>
    </html>
  );
}
