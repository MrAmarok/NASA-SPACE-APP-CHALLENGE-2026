import { PageContainer } from "@/components/layout/page-header";
import { SettingsScreen } from "@/components/settings/settings-screen";
import { getDashboard, getDevices, getMe, getReminderRules, getUserSettings } from "@/lib/api";

export default async function SettingsPage() {
  const [me, dashboard, rules, settings, devices] = await Promise.all([
    getMe(),
    getDashboard(),
    getReminderRules(),
    getUserSettings(),
    getDevices(),
  ]);

  return (
    <PageContainer>
      <SettingsScreen
        astronautId={me.id}
        dashboardId={dashboard.dashboardId}
        version={dashboard.version}
        catalog={dashboard.catalog}
        layout={dashboard.layout}
        rules={rules}
        settings={settings}
        devices={devices}
      />
    </PageContainer>
  );
}
