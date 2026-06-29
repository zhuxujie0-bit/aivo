import Sidebar from "@/components/Sidebar";
import AgentMain from "@/components/AgentMain";
import GlobalTour from "@/components/GlobalTour";

export default function AgentLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Sidebar />
      <AgentMain>{children}</AgentMain>
      <GlobalTour />
    </>
  );
}
