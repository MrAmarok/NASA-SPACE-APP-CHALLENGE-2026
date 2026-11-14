import { PageContainer } from "@/components/layout/page-header";
import { SettingsScreen } from "@/components/settings/settings-screen";
import { getDashboard, getDevices, getReminderRules, getUserSettings } from "@/lib/api";

export default async function SettingsPage() {
  const [dashboard, rules, settings, devices] = await Promise.all([
    getDashboard(),
    getReminderRules(),
    getUserSettings(),
    getDevices(),
  ]);

  return (
    <PageContainer>
      <SettingsScreen
        catalog={dashboard.catalog}
        layout={dashboard.layout}
        rules={rules}
        settings={settings}
        devices={devices}
      />
    </PageContainer>
  );
}
