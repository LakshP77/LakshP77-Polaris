import { DashboardClient } from "@/components/dashboard/DashboardClient";
import { getProfile } from "@/services/profile/profileService";

export default function Dashboard() {
  return <DashboardClient profile={getProfile()} />;
}
