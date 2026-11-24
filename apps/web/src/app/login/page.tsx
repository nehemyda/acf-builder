import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getCurrentUser()) redirect("/");
  const sp = await searchParams;
  const next = typeof sp.next === "string" && sp.next.startsWith("/") ? sp.next : "/";
  return (
    <div className="grid flex-1 place-items-center px-4 py-16">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-xl bg-primary text-lg font-bold text-white">AB</div>
          <h1 className="text-2xl font-semibold tracking-tight">Sign in to ACF Builder</h1>
          <p className="mt-1 text-sm text-muted">Clients and agency team use the same login.</p>
        </div>
        <LoginForm next={next} />
      </div>
    </div>
  );
}
