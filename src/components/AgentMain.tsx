"use client";

import { useTheme } from "@/components/uiPrefs";

// Client wrapper for the agent shell's <main>. The agent layout is a Server
// Component and can't call useTheme(), so the themed base background lives
// here. tokens.bg flips dark (#0d0d1a) ↔ light (#F2F3F9) so every /agent page
// that doesn't paint its own root inherits the correct theme background.
export default function AgentMain({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const { tokens } = useTheme();
  return (
    <main
      style={{ marginLeft: 85, minHeight: "100dvh", background: tokens.bg }}
      className="agent-main"
    >
      {children}
    </main>
  );
}
