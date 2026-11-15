import { Suspense } from "react";
import { SidebarBones } from "@/app/_ui/skeletons";
import { Sidebar } from "@/components/layout/sidebar";
import { getMe, getSyncStatus } from "@/lib/api";

/**
 * Shell for every signed-in screen: shared V2 sidebar + scrollable main area.
 * Nothing is awaited here: the sidebar (session + sync state) streams behind its own
 * boundary and each screen streams behind its loading.tsx.
 */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-screen">
      <Suspense fallback={<SidebarBones />}>
        <AppSidebar />
      </Suspense>
      <main className="relative isolate min-w-0 flex-1">
        <div aria-hidden className="page-backdrop pointer-events-none absolute inset-x-0 top-0 -z-10 h-[480px]" />
        {children}
      </main>
    </div>
  );
}

async function AppSidebar() {
  const [me, sync] = await Promise.all([getMe(), getSyncStatus()]);
  return <Sidebar me={me} sync={sync} />;
}
