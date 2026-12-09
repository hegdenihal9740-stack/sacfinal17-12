import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, LifeBuoy, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSacAuth } from "@/lib/auth";
import { loadPublicAccountUsername, useAccountProfile } from "@/lib/account-profile";
import {
  createSupportRequest,
  isSupportIssueType,
  normalizeSupportPhone,
  supportIssueTypes,
  type SupportRequestInput,
} from "@/lib/support";

const emptyRequest: SupportRequestInput = {
  name: "",
  phone: "",
  email: "",
  place: "",
  issueType: "other",
  description: "",
};

const inputClassName =
  "h-10 rounded-xl border-border/70 bg-background shadow-none transition-[border-color,box-shadow] focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20";

export function SupportRequestDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [request, setRequest] = useState<SupportRequestInput>(emptyRequest);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [publicUsername, setPublicUsername] = useState<string | null>(null);
  const { account } = useSacAuth();
  const profile = useAccountProfile();
  const accountId = account?.id;
  const userId = publicUsername || account?.username || profile?.username || "";

  useEffect(() => {
    if (!open || !accountId) {
      setPublicUsername(null);
      return;
    }

    let active = true;
    setPublicUsername(null);
    void loadPublicAccountUsername(accountId)
      .then((username) => {
        if (active) setPublicUsername(username);
      })
      .catch((cause: unknown) => {
        console.error("Could not load your public username.", cause);
      });

    return () => {
      active = false;
    };
  }, [accountId, open]);

  useEffect(() => {
    if (!open || !account) return;
    setRequest((current) => ({
      ...current,
      name: current.name || profile?.fullName || account.name,
      email: current.email || account.email,
      place: current.place || profile?.location || "",
    }));
  }, [account, open, profile]);

  function close(nextOpen: boolean) {
    onOpenChange(nextOpen);
    if (!nextOpen) {
      setRequest(emptyRequest);
      setError("");
      setSubmitted(false);
    }
  }

  function update<K extends keyof SupportRequestInput>(field: K, value: SupportRequestInput[K]) {
    setRequest((current) => ({ ...current, [field]: value }));
  }

  function useAccountDetails() {
    if (!account) return;
    setRequest((current) => ({
      ...current,
      name: profile?.fullName || account.name,
      email: account.email,
      place: profile?.location || current.place,
    }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await createSupportRequest(request);
      setSubmitted(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send your request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[92dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-3xl border-border/70 bg-background p-5 shadow-[0_24px_80px_-28px_rgba(0,0,0,0.35)] sm:p-7">
        {submitted ? (
          <div className="py-6 text-center">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary ring-1 ring-primary/15">
              <CheckCircle2 aria-hidden="true" className="h-7 w-7" />
            </div>
            <DialogTitle className="mt-4 font-sans text-3xl font-bold tracking-tight">
              Request received
            </DialogTitle>
            <DialogDescription className="mx-auto mt-2 max-w-sm">
              Thanks for contacting SAC Community. Our support team will follow up using the details
              you provided.
            </DialogDescription>
            <Button className="mt-6" onClick={() => close(false)}>
              Done
            </Button>
          </div>
        ) : (
          <>
            <div className="flex items-start gap-3">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary ring-1 ring-primary/15">
                <LifeBuoy aria-hidden="true" className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.2em] text-primary">
                  SAC Community · Support desk
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <DialogTitle className="min-w-0 font-sans text-2xl font-extrabold tracking-tight sm:text-3xl">
                    We're here to help
                  </DialogTitle>
                  {account && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={useAccountDetails}
                      className="shrink-0 rounded-lg border-border/70"
                    >
                      <UserRound aria-hidden="true" className="h-4 w-4" />
                      Use my details
                    </Button>
                  )}
                </div>
              </div>
            </div>
            <div aria-hidden="true" className="h-px bg-gradient-to-r from-primary/30 via-border to-transparent" />
            <form
              onSubmit={(event) => void submit(event)}
              className="grid min-w-0 grid-cols-1 gap-x-4 gap-y-3 min-[480px]:grid-cols-2"
            >
              <label className="grid min-w-0 gap-1.5 text-xs font-semibold tracking-wide text-foreground/80">
                Full name
                <Input
                  className={inputClassName}
                  autoComplete="name"
                  maxLength={120}
                  required
                  value={request.name}
                  onChange={(event) => update("name", event.target.value)}
                />
              </label>
              <label className="grid min-w-0 gap-1.5 text-xs font-semibold tracking-wide text-foreground/80">
                Phone
                <Input
                  className={inputClassName}
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  maxLength={10}
                  pattern="[0-9]{10}"
                  placeholder="10-digit mobile number"
                  required
                  value={request.phone}
                  onChange={(event) => update("phone", normalizeSupportPhone(event.target.value))}
                />
              </label>
              <label className="grid min-w-0 gap-1.5 text-xs font-semibold tracking-wide text-foreground/80">
                Email
                <Input
                  className={inputClassName}
                  type="email"
                  autoComplete="email"
                  maxLength={255}
                  required
                  value={request.email}
                  onChange={(event) => update("email", event.target.value)}
                />
              </label>
              <label className="grid min-w-0 gap-1.5 text-xs font-semibold tracking-wide text-foreground/80">
                User ID
                <Input
                  className={inputClassName}
                  autoComplete="username"
                  readOnly
                  value={userId}
                  placeholder={account ? "Username unavailable" : "Sign in to show your user ID"}
                />
              </label>
              <label className="col-span-full grid min-w-0 gap-1.5 text-xs font-semibold tracking-wide text-foreground/80">
                City / place
                <Input
                  className={inputClassName}
                  autoComplete="address-level2"
                  maxLength={160}
                  required
                  value={request.place}
                  onChange={(event) => update("place", event.target.value)}
                />
              </label>
              <label className="col-span-full grid min-w-0 gap-1.5 text-xs font-semibold tracking-wide text-foreground/80">
                What do you need help with?
                <select
                  aria-label="Issue type"
                  className={`${inputClassName} w-full px-3 text-sm font-normal`}
                  required
                  value={request.issueType}
                  onChange={(event) => {
                    if (isSupportIssueType(event.target.value))
                      update("issueType", event.target.value);
                  }}
                >
                  {supportIssueTypes.map((issue) => (
                    <option key={issue.value} value={issue.value}>
                      {issue.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="col-span-full grid min-w-0 gap-1.5 text-xs font-semibold tracking-wide text-foreground/80">
                Description
                <Textarea
                  className="min-h-24 rounded-xl border-border/70 bg-background shadow-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
                  maxLength={4000}
                  minLength={10}
                  required
                  value={request.description}
                  onChange={(event) => update("description", event.target.value)}
                  placeholder="Describe the issue and any steps you have already tried."
                />
              </label>
              {error && (
                <p role="alert" className="col-span-full min-w-0 text-sm text-destructive">
                  {error}
                </p>
              )}
              <div className="sticky bottom-[-1.25rem] z-10 col-span-full -mx-5 flex justify-end border-t border-border/70 bg-background/95 px-5 py-3 backdrop-blur-sm sm:-mx-7 sm:px-7">
                <Button type="submit" disabled={busy} className="min-w-44 rounded-xl shadow-sm">
                  {busy ? "Sending…" : "Send support request"}
                </Button>
              </div>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
