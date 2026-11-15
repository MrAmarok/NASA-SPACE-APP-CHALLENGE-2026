import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { OutboxRunner } from "@/components/sync/outbox-runner";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "OrVitals — Crew Health Monitor",
  description: "Suivi de santé de l'équipage — Mission ARTEMIS-5",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="fr"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full bg-canvas text-fg">
        {children}
        <OutboxRunner />
      </body>
    </html>
  );
}
