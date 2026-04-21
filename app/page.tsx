import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";

import { SignInCard } from "@/components/sign-in-card";
import { authOptions } from "@/lib/auth-options";
import { isAdminEmail } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getServerSession(authOptions);

  if (isAdminEmail(session?.user?.email)) {
    redirect("/dashboard");
  }

  return (
    <main className="landing-shell">
      <SignInCard />
    </main>
  );
}
