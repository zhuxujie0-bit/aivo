import Sidebar from "@/components/Sidebar";
import LogoutPill from "@/components/LogoutPill";

export default function AgentLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Sidebar />
      <main style={{ marginLeft: 85, minHeight: "100dvh", background: "#0d0d1a" }} className="agent-main">
        {children}
      </main>
      <LogoutPill />
    </>
  );
}
