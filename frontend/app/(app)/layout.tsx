import { Sidebar } from "@/components/layout/sidebar";
import { getMe, getSyncStatus } from "@/lib/api";

/** Shell for every signed-in screen: shared V2 sidebar + scrollable main area. */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const [me, sync] = await Promise.all([getMe(), getSyncStatus()]);
  return (
    <div className="flex min-h-screen">
      <Sidebar me={me} sync={sync} />
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
