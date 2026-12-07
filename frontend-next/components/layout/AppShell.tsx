import type { Usuario } from "@/lib/auth";
import Sidebar from "./Sidebar";
import { WorkspaceHeading, WorkspaceMain } from "./WorkspaceRoute";

export default function AppShell({ children, usuario }: {
  children: React.ReactNode;
  usuario: Pick<Usuario, "nombre" | "rol">;
}) {
  return (
    <div className="workspace">
      <Sidebar usuario={usuario} />
      <div className="workspace-topbar"><WorkspaceHeading /></div>
      <WorkspaceMain>{children}</WorkspaceMain>
    </div>
  );
}
