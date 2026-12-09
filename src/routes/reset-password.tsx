import { createFileRoute, useRouter } from "@tanstack/react-router";
import { PasswordInput } from "@/components/site/PasswordInput";
import { useState, type FormEvent } from "react";
import { setNewPassword } from "@/lib/auth";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Choose a new password — SAC COMMUNITY" },
      { name: "description", content: "Set a new password for your SAC COMMUNITY account." },
      { property: "og:title", content: "Choose a new password — SAC COMMUNITY" },
      { property: "og:description", content: "Set a new password for your SAC COMMUNITY account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const token = new URLSearchParams(window.location.search).get("token") ?? undefined;
      await setNewPassword(password, token);
      void router.navigate({ to: "/" });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not save your new password. Open the link from your email again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-[100svh] flex-col items-center justify-center bg-ink px-5 pb-10 pt-24 text-ink-foreground">
      <form onSubmit={submit} className="w-full max-w-md bg-background p-8 text-foreground">
        <h1 className="font-display text-5xl">New password</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Choose a new password for your account.
        </p>
        <PasswordInput
          wrapperClassName="mt-8"
          required
          name="password"
          autoComplete="new-password"
          minLength={10}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="New password (at least 10 characters)"
          className="w-full border-b-2 border-foreground bg-transparent py-3 outline-none"
        />
        {error && (
          <p role="alert" className="mt-4 text-sm text-primary">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="mt-8 w-full bg-primary py-4 text-[12px] font-bold uppercase tracking-[0.16em] text-primary-foreground disabled:opacity-60"
        >
          {busy ? "Please wait…" : "Save password"}
        </button>
      </form>
    </div>
  );
}
