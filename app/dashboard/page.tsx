import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { DashboardClient } from "@/components/dashboard-client";
import { authOptions } from "@/lib/auth-options";
import { isAdminEmail } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await getServerSession(authOptions);

  if (!isAdminEmail(session?.user?.email)) {
    redirect("/");
  }

  return (
    <main className="dashboard-shell">
      <DashboardClient
        adminEmail={session?.user?.email ?? ""}
        adminName={session?.user?.name ?? null}
      />
    </main>
  );
}
