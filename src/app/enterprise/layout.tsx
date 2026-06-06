import type { Metadata } from "next";
import { Inter } from "next/font/google";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  display: "swap",
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "SZYQ AI — Enterprise AI That Works Like Your Best Employee",
  description:
    "Deploy AI agents, automations, and intelligent workflows that operate 24/7 across your business. Enterprise AI strategy and deployment for Fortune 500 teams.",
};

export default function EnterpriseLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div
      className={inter.variable}
      style={{
        background: "#060612",
        color: "#ffffff",
        fontFamily: "var(--font-inter), 'Noto Sans SC', system-ui, sans-serif",
        minHeight: "100vh",
        overflowX: "hidden",
      }}
    >
      {children}
    </div>
  );
}
