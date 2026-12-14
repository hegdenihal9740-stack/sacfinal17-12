import { useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { PasswordInput } from "@/components/site/PasswordInput";
import { ResponsiveOverlay } from "@/components/explore/shared";
import { Input } from "@/components/ui/input";
import { toast } from "@/lib/explore-service";
import { changeAccountPassword, isBusinessAccount, logoutAccount, useSacAccount } from "@/lib/auth";

/**
 * Global account settings panel, separate from profile editing.
 */
let open = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export function openAccountInformation() {
  open = true;
  emit();
}
function setOpen(o: boolean) {
  open = o;
  emit();
}
function useOpen() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => open,
    () => false,
  );
}

const soon = () => toast("This account setting isn't available yet.");

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-ink-border py-3 last:border-b-0">
      <h3 className="pb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-primary">{title}</h3>
      <div className="flex flex-col">{children}</div>
    </section>
  );
}

function Row({ label, value, danger, onClick }: { label: string; value?: string; danger?: boolean; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick ?? soon} className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-[13px] transition-colors hover:text-primary">
      <span className={danger ? "font-semibold text-primary" : "font-medium"}>{label}</span>
      {value && <span className="min-w-0 truncate text-[12px] text-ink-muted">{value}</span>}
    </button>
  );
}

export function AccountInformation() {
  const isOpen = useOpen();
  const account = useSacAccount();
  const [passwordFormOpen, setPasswordFormOpen] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState("");

  const handlePasswordChange = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (passwordBusy) return;

    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPassword = String(data.get("currentPassword") ?? "");
    const newPassword = String(data.get("newPassword") ?? "");
    const confirmPassword = String(data.get("confirmPassword") ?? "");
    if (newPassword !== confirmPassword) {
      setPasswordError("The new passwords do not match.");
      setPasswordSuccess("");
      return;
    }

    setPasswordBusy(true);
    setPasswordError("");
    setPasswordSuccess("");
    try {
      await changeAccountPassword(currentPassword, newPassword);
      form.reset();
      setPasswordSuccess("Your password has been changed.");
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : "Could not change your password.");
    } finally {
      setPasswordBusy(false);
    }
  };

  const closeOverlay = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      setPasswordFormOpen(false);
      setPasswordError("");
      setPasswordSuccess("");
    }
  };

  return (
    <ResponsiveOverlay open={isOpen} onOpenChange={closeOverlay} title="Account information">
      <div className="max-h-[85dvh] overflow-y-auto overflow-x-hidden p-4">
        <h2 className="pb-1 text-center text-[15px] font-semibold">Account information</h2>
        <p className="pb-2 text-center text-[12px] text-ink-muted">Manage your account and security settings.</p>
        <Section title="Account details">
          <Row label="Email address" value={account?.email ?? "Not signed in"} />
          <Row label="Phone number" value="Not added" />
          <Row label="Member since" value="—" />
        </Section>
        <Section title="Login & security">
          <Row
            label="Change password"
            {...(passwordFormOpen ? { value: "Close" } : {})}
            onClick={() => {
              setPasswordFormOpen((open) => !open);
              setPasswordError("");
              setPasswordSuccess("");
            }}
          />
          {passwordFormOpen && (
            <form onSubmit={(event) => void handlePasswordChange(event)} className="mt-2 border-t border-ink-border pt-3">
              <label className="mb-3 block text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                Current password
                <PasswordInput name="currentPassword" wrapperClassName="mt-1.5" autoComplete="current-password" required maxLength={200} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-[14px] font-normal normal-case tracking-normal" />
              </label>
              <label className="mb-3 block text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                New password
                <PasswordInput name="newPassword" wrapperClassName="mt-1.5" autoComplete="new-password" required minLength={10} maxLength={200} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-[14px] font-normal normal-case tracking-normal" />
              </label>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                Confirm new password
                <PasswordInput name="confirmPassword" wrapperClassName="mt-1.5" autoComplete="new-password" required minLength={10} maxLength={200} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-[14px] font-normal normal-case tracking-normal" />
              </label>
              {passwordError && <p role="alert" className="mt-2 text-[12px] text-destructive">{passwordError}</p>}
              {passwordSuccess && <p role="status" className="mt-2 text-[12px] text-emerald-700">{passwordSuccess}</p>}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => { setPasswordFormOpen(false); setPasswordError(""); setPasswordSuccess(""); }} className="h-9 rounded-lg border border-ink-border text-[12px] font-bold uppercase tracking-[0.12em] hover:opacity-80">Cancel</button>
                <button type="submit" disabled={passwordBusy} className="h-9 rounded-lg bg-primary text-[12px] font-bold uppercase tracking-[0.12em] text-primary-foreground disabled:opacity-60">{passwordBusy ? "Saving…" : "Save password"}</button>
              </div>
            </form>
          )}
          <Row label="Login activity" />
          <Row label="Two-factor authentication" value="Not available" />
        </Section>
        <Section title="Account status">
          <Row label="Account type" value={isBusinessAccount(account) ? "Business" : "Personal"} />
          <Row label="Verification" value="Not verified" />
        </Section>
        <Section title="Privacy & visibility">
          <Row label="Who can see your profile" value="Everyone" />
          <Row label="Who can follow you" value="Everyone" />
          <Row label="Who can message you" value="Everyone" />
        </Section>
        <Section title="Connected accounts">
          <Row label="Google" value="Not connected" />
        </Section>
        <Section title="Account management">
          <Row
            label="Log out"
            onClick={() => {
              setOpen(false);
              void logoutAccount().finally(() => {
                window.location.assign("/login");
              });
            }}
          />
          <Row label="Deactivate account" danger />
          <Row label="Delete account" danger />
        </Section>
        <button type="button" onClick={() => setOpen(false)} className="mt-3 h-9 w-full rounded-lg border border-ink-border text-[13px] font-bold uppercase tracking-[0.14em] hover:opacity-80">Close</button>
      </div>
    </ResponsiveOverlay>
  );
}
