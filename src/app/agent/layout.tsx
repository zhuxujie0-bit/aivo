import Sidebar from "@/components/Sidebar";
import LogoutPill from "@/components/LogoutPill";
import AgentMain from "@/components/AgentMain";

export default function AgentLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Sidebar />
      <AgentMain>{children}</AgentMain>
      <LogoutPill />
    </>
  );
}
