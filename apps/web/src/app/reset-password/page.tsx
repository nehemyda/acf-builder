import { ResetForm } from "./reset-form";

export const metadata = { title: "Set your password" };

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const sp = await searchParams;
  const token = typeof sp.token === "string" ? sp.token : null;
  const invalid = sp.error === "INVALID_TOKEN" || !token;
  const welcome = sp.welcome === "1";
  return (
    <div className="grid flex-1 place-items-center px-4 py-16">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-xl bg-primary text-lg font-bold text-white">AB</div>
          <h1 className="text-2xl font-semibold tracking-tight">{welcome ? "Welcome — set your password" : "Set a new password"}</h1>
          <p className="mt-1 text-sm text-muted">{invalid ? "This link has expired or was already used." : "At least 10 characters."}</p>
        </div>
        {!invalid && <ResetForm token={token!} />}
      </div>
    </div>
  );
}
