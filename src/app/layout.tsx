import type { Metadata } from "next";
import "./globals.css";
import { AppShell } from "@/components/ui";

export const metadata: Metadata = {
  title: "Job Fetch & Filter",
  description: "Medical billing job fetching and filtering — Phase 1",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
