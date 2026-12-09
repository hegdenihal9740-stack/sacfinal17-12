import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { z } from "zod";
import { CalendarDays, CheckCircle2, ChevronDown, Eye, LogIn, Save, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { categories, type Category } from "@/lib/data";
import {
  dateInputToISO,
  dateISOToInput,
  formatDateInput,
  formatTimeForDisplay,
  timeFrom24Hour,
  timeTo24Hour,
} from "@/lib/event-inputs";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  eventMetadataOptions,
  getDomainMetadataFields,
  normalizeAudienceSelection,
} from "@/lib/event-filters";
import { AUTH_RETURN_KEY, useSacAuth } from "@/lib/auth";
import {
  appendEventListingImages,
  clearEventListingAutosave,
  eventListingValuesFromForm,
  formatEventDateRange,
  imageFileToDataUrl,
  loadMyEventListings,
  readEventListingAutosave,
  readEventListingDraft,
  saveEventListingAutosave,
  saveEventListingDraft,
  sanitizeContactPhone,
  syncEventListingDraft,
  type EventListingValues,
} from "@/lib/event-listings";

export const Route = createFileRoute("/list-event")({
  validateSearch: z.object({ draft: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "List your event — SAC COMMUNITY" },
      { name: "description", content: "Publish your event on SAC COMMUNITY and reach audiences across India." },
      { property: "og:title", content: "List your event — SAC COMMUNITY" },
      { property: "og:description", content: "Submit your event to reach audiences across India." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ListEventPage,
});

const field =
  "w-full border-b-2 border-foreground/80 bg-transparent py-2 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-primary";
const label = "block text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground";

function F({
  l,
  children,
  wide,
}: {
  l: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <label className={cn("block min-w-0", wide && "md:col-span-2")}>
      <span className={label}>{l}</span>
      {children}
    </label>
  );
}

function Section({
  n,
  title,
  children,
  open,
  onToggle,
}: {
  n: string;
  title: string;
  children: ReactNode;
  open: boolean;
  onToggle: () => void;
}) {
  const contentId = `event-listing-section-${n}`;

  return (
    <section className="border-t border-border pt-3">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={contentId}
          onClick={onToggle}
          className="flex w-full items-center justify-between gap-3 py-1 text-left"
        >
          <span className="flex items-baseline gap-3 font-display text-xl sm:text-2xl">
            <span className="text-primary">{n}</span>
            {title}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn("h-4 w-4 shrink-0 transition-transform", open && "rotate-180")}
          />
        </button>
      </h2>
      <fieldset
        id={contentId}
        data-listing-section={n}
        hidden={!open}
        className="w-full min-w-0 border-0 p-0"
      >
        <legend className="sr-only">{title}</legend>
        <div className="mt-4 grid gap-x-5 gap-y-3 md:grid-cols-3 md:[&_label]:min-h-10">{children}</div>
      </fieldset>
    </section>
  );
}

function isCategory(value: unknown): value is Category {
  return categories.some(({ name }) => name === value);
}

function syncEventDateRangeValidity(form: HTMLFormElement) {
  const startInput = form.querySelector<HTMLInputElement>('[data-date-field="eventDate"]');
  const endInput = form.querySelector<HTMLInputElement>('[data-date-field="eventEndDate"]');
  if (!startInput || !endInput) return;

  const startDate = syncDateFieldValue(form, "eventDate");
  const endDate = syncDateFieldValue(form, "eventEndDate");
  const today = localDateISO();
  const endDateLowerBound = startDate && startDate > today ? startDate : today;
  const invalidDate = !!endInput.value && !endDate;
  const invalidRange = !!startDate && !!endDate && endDate < startDate;
  const invalidPastEndDate = !!endDate && endDate < endDateLowerBound;

  if (startDate) {
    startInput.setCustomValidity(
      startDate < today ? "Choose today or a future event date." : "",
    );
  }
  endInput.setCustomValidity(
    invalidDate
      ? "Enter a real date as DD/MM/YYYY."
      : invalidRange
        ? "The last day must be on or after the start date."
        : invalidPastEndDate
          ? "Choose today or a future last day."
        : "",
  );
}

function syncDateFieldValue(form: HTMLFormElement, name: string): string {
  const input = form.querySelector<HTMLInputElement>(`[data-date-field="${name}"]`);
  const value = form.elements.namedItem(name);
  if (!input || !(value instanceof HTMLInputElement)) return "";

  const isoDate = dateInputToISO(input.value);
  value.value = isoDate ?? "";
  input.setCustomValidity(input.value && !isoDate ? "Enter a real date as DD/MM/YYYY." : "");
  return isoDate ?? "";
}

function restoreDateFieldControls(form: HTMLFormElement, name: string) {
  const input = form.querySelector<HTMLInputElement>(`[data-date-field="${name}"]`);
  const value = form.elements.namedItem(name);
  if (input && value instanceof HTMLInputElement) input.value = dateISOToInput(value.value);
}

function syncTimeFieldValue(form: HTMLFormElement, name: string) {
  const hour = form.querySelector<HTMLSelectElement>(`[data-time-name="${name}"][data-time-part="hour"]`);
  const minute = form.querySelector<HTMLSelectElement>(`[data-time-name="${name}"][data-time-part="minute"]`);
  const period = form.querySelector<HTMLSelectElement>(`[data-time-name="${name}"][data-time-part="period"]`);
  const value = form.elements.namedItem(name);
  if (!hour || !minute || !period || !(value instanceof HTMLInputElement)) return;

  const hasSelection = !!hour.value || !!minute.value || !!period.value;
  const isComplete = !!hour.value && !!minute.value && !!period.value;
  hour.setCustomValidity(hasSelection && !isComplete ? "Choose an hour, minute and AM/PM." : "");
  if (!isComplete) {
    value.value = "";
    return;
  }

  value.value = timeTo24Hour(hour.value, minute.value, period.value) ?? "";
}

function syncTimeFieldValues(form: HTMLFormElement) {
  syncTimeFieldValue(form, "startTime");
  syncTimeFieldValue(form, "endTime");
}

function restoreTimeFieldControls(form: HTMLFormElement, name: string) {
  const hour = form.querySelector<HTMLSelectElement>(`[data-time-name="${name}"][data-time-part="hour"]`);
  const minute = form.querySelector<HTMLSelectElement>(`[data-time-name="${name}"][data-time-part="minute"]`);
  const period = form.querySelector<HTMLSelectElement>(`[data-time-name="${name}"][data-time-part="period"]`);
  const value = form.elements.namedItem(name);
  if (!hour || !minute || !period || !(value instanceof HTMLInputElement)) return;

  const time = timeFrom24Hour(value.value);
  if (!time) {
    hour.value = "";
    minute.value = "";
    period.value = "";
    return;
  }

  hour.value = time.hour;
  minute.value = time.minute;
  period.value = time.period;
}

function dateFromISO(value: string | null): Date | undefined {
  if (!value) return undefined;
  const [year, month, day] = value.split("-").map(Number) as [number, number, number];
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  date.setHours(12, 0, 0, 0);
  return date;
}

function localDateISO(date = new Date()): string {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dateToInput(value: Date): string {
  const day = String(value.getDate()).padStart(2, "0");
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const year = String(value.getFullYear()).padStart(4, "0");
  return `${day}/${month}/${year}`;
}

function DateField({
  label: fieldLabel,
  name,
  required = false,
  hint,
}: {
  label: string;
  name: string;
  required?: boolean;
  hint?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<Date>(new Date());
  const [selectedDate, setSelectedDate] = useState<Date>();
  const [minimumDate, setMinimumDate] = useState(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
  });

  return (
    <div className="block min-w-0">
      <label htmlFor={`event-date-${name}`} className={label}>
        {fieldLabel}
      </label>
      <div className="flex min-w-0 items-center gap-2">
        <input
          ref={inputRef}
          id={`event-date-${name}`}
          type="text"
          data-date-field={name}
          inputMode="numeric"
          autoComplete="off"
          maxLength={10}
          required={required}
          placeholder="DD/MM/YYYY"
          className={cn(field, "w-auto min-w-0 flex-1")}
          onInput={(event) => {
            const input = event.currentTarget;
            input.value = formatDateInput(input.value);
            setSelectedDate(dateFromISO(dateInputToISO(input.value)));
          }}
        />
        <Popover
          open={calendarOpen}
          onOpenChange={(open) => {
            if (open) {
              const today = new Date();
              today.setHours(0, 0, 0, 0);
              const form = inputRef.current?.form;
              const startInput = form?.querySelector<HTMLInputElement>(
                '[data-date-field="eventDate"]',
              );
              const startDate = name === "eventEndDate"
                ? dateFromISO(dateInputToISO(startInput?.value ?? ""))
                : undefined;
              const minDate = startDate && startDate > today ? startDate : today;
              minDate.setHours(0, 0, 0, 0);
              const enteredDate = dateFromISO(dateInputToISO(inputRef.current?.value ?? ""));
              const date = enteredDate && enteredDate >= minDate ? enteredDate : undefined;
              const month = date ?? minDate;
              setMinimumDate(minDate);
              setSelectedDate(date);
              setCalendarMonth(month);
            }
            setCalendarOpen(open);
          }}
        >
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={`Choose ${fieldLabel.toLowerCase()}`}
              className="flex h-10 w-10 shrink-0 items-center justify-center border-b-2 border-foreground/80 text-muted-foreground transition-colors hover:border-primary hover:text-primary"
            >
              <CalendarDays aria-hidden="true" className="h-4 w-4" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-auto p-0">
            <Calendar
              mode="single"
              showOutsideDays={false}
              disabled={{ before: minimumDate }}
              startMonth={new Date(
                minimumDate.getFullYear(),
                minimumDate.getMonth(),
                1,
              )}
              selected={selectedDate}
              month={calendarMonth}
              onMonthChange={setCalendarMonth}
              onSelect={(date) => {
                if (!date || !inputRef.current) return;
                const input = inputRef.current;
                input.value = dateToInput(date);
                setSelectedDate(date);
                input.dispatchEvent(new Event("input", { bubbles: true }));
                if (input.form) syncEventDateRangeValidity(input.form);
                setCalendarOpen(false);
                input.focus();
              }}
            />
          </PopoverContent>
        </Popover>
      </div>
      <input type="hidden" name={name} />
      <span className="mt-1 block text-xs text-muted-foreground">
        Day / month / 4-digit year{hint ? ` · ${hint}` : ""}
      </span>
    </div>
  );
}

function TimeField({ label: fieldLabel, name, required = false }: { label: string; name: string; required?: boolean }) {
  return (
    <F l={`${fieldLabel} (AM/PM)`}>
      <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
        <select
          data-time-name={name}
          data-time-part="hour"
          aria-label={`${fieldLabel} hour`}
          required={required}
          defaultValue=""
          className={field}
        >
          <option value="">Hour</option>
          {Array.from({ length: 12 }, (_, index) => String(index + 1)).map((hour) => (
            <option key={hour} value={hour}>{hour}</option>
          ))}
        </select>
        <select
          data-time-name={name}
          data-time-part="minute"
          aria-label={`${fieldLabel} minute`}
          required={required}
          defaultValue=""
          className={field}
        >
          <option value="">Minute</option>
          {Array.from({ length: 60 }, (_, minute) => String(minute).padStart(2, "0")).map((minute) => (
            <option key={minute} value={minute}>{minute}</option>
          ))}
        </select>
        <select
          data-time-name={name}
          data-time-part="period"
          aria-label={`${fieldLabel} AM or PM`}
          required={required}
          defaultValue=""
          className={field}
        >
          <option value="">AM/PM</option>
          <option value="AM">AM</option>
          <option value="PM">PM</option>
        </select>
      </div>
      <input type="hidden" name={name} />
    </F>
  );
}

function MultiSelectField({
  legend,
  name,
  options,
  hidden = false,
  selectAll = false,
}: {
  legend: string;
  name: string;
  options: readonly string[];
  hidden?: boolean;
  selectAll?: boolean;
}) {
  return (
    <fieldset hidden={hidden} disabled={hidden} className="col-span-full">
      <legend className={label}>{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
        {options.map((option) => (
          <label key={option} className="flex items-center gap-2 text-sm">
            <input
              name={name}
              type="checkbox"
              value={option}
              className="accent-[var(--color-primary)]"
              onChange={selectAll ? (event) => {
                const inputs = Array.from(
                  event.currentTarget.closest("fieldset")?.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`) ?? [],
                );
                const selected = normalizeAudienceSelection(
                  inputs.filter((input) => input.checked).map((input) => input.value),
                  event.currentTarget.value,
                  event.currentTarget.checked,
                );
                inputs.forEach((input) => {
                  input.checked = selected.includes(input.value);
                });
              } : undefined}
            />
            {option}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ListEventPage() {
  const { draft: editingDraftId } = Route.useSearch();
  const { account, ready: authReady } = useSacAuth();
  const accountId = account?.id;
  const [doneStatus, setDoneStatus] = useState<"draft" | "pending_review" | "published" | null>(null);
  const [paid, setPaid] = useState<"free" | "paid">("free");
  const [selectedDomain, setSelectedDomain] = useState<Category | "">("");
  const [openSection, setOpenSection] = useState("01");
  const [savingListing, setSavingListing] = useState(false);
  const signedIn = !!account;
  const [restored, setRestored] = useState(false);
  const [draftError, setDraftError] = useState("");
  const [previewValues, setPreviewValues] = useState<EventListingValues | null>(null);
  const [validationAttempt, setValidationAttempt] = useState(0);
  const [previewImageNames, setPreviewImageNames] = useState<string[]>([]);
  const [imageDataUrls, setImageDataUrls] = useState<string[]>([]);
  const [imageProcessing, setImageProcessing] = useState(false);
  const [valuesToRestore, setValuesToRestore] = useState<EventListingValues | null>(null);
  const [currentDraftId, setCurrentDraftId] = useState(editingDraftId);
  const [editingPublished, setEditingPublished] = useState(false);
  const [editingUnderReview, setEditingUnderReview] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const pendingInvalidControl = useRef<
    HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null
  >(null);
  const saveTimer = useRef<number | null>(null);
  const domainMetadataFields = getDomainMetadataFields(selectedDomain);

  useEffect(() => {
    if (!validationAttempt) return;
    const invalidControl = pendingInvalidControl.current;
    if (!invalidControl) return;

    const frame = window.requestAnimationFrame(() => {
      invalidControl.focus({ preventScroll: true });
      invalidControl.scrollIntoView({ behavior: "smooth", block: "center" });
      invalidControl.reportValidity();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [validationAttempt]);

  useEffect(() => {
    if (!authReady || !accountId) return;
    let active = true;
    try {
      void loadMyEventListings(accountId)
        .then(() => {
          if (!active) return;
          try {
            const savedDraft = editingDraftId ? readEventListingDraft(editingDraftId) : null;
            if (editingDraftId && !savedDraft)
              throw new Error("The event draft could not be found.");
            const draft = savedDraft ?? readEventListingAutosave();
            if (draft && formRef.current) {
              setSelectedDomain(isCategory(draft.values.domain) ? draft.values.domain : "");
              setValuesToRestore({
                ...draft.values,
                ...(draft.values.generalTicketPrice || !draft.values.ticketPrice
                  ? {}
                  : { generalTicketPrice: draft.values.ticketPrice.replace(/[^\d.]/g, "") }),
              });
              setPaid(draft.paid);
              const images =
                draft.imageDataUrls ??
                (draft.imageDataUrl ? [draft.imageDataUrl] : (draft.imageUrls ?? []));
              setImageDataUrls(images);
              if (images.length)
                setPreviewImageNames(images.map((_, index) => `Saved event image ${index + 1}`));
              if (savedDraft) setCurrentDraftId(savedDraft.id);
              if (savedDraft) {
                setEditingPublished(savedDraft.status === "published" || savedDraft.hasPublishedVersion === true);
                setEditingUnderReview(savedDraft.status === "pending_review" || savedDraft.status === "needs_changes");
              }
            }
          } catch (error) {
            setDraftError(
              error instanceof Error
                ? error.message
                : "The saved event draft could not be restored.",
            );
          } finally {
            setRestored(true);
          }
        })
        .catch((error) => {
          if (active) {
            setDraftError(
              error instanceof Error ? error.message : "Your event listings could not be loaded.",
            );
            setRestored(true);
          }
        });
    } catch (error) {
      setDraftError(
        error instanceof Error ? error.message : "The saved event draft could not be restored.",
      );
    }
    return () => {
      active = false;
    };
  }, [accountId, authReady, editingDraftId]);

  useEffect(() => {
    const form = formRef.current;
    if (!form || !valuesToRestore) return;

    Object.entries(valuesToRestore).forEach(([name, value]) => {
      const field = form.elements.namedItem(name);
      if (field instanceof RadioNodeList) {
        const selectedValues = name === "audiences"
          ? normalizeAudienceSelection(Array.isArray(value) ? value : typeof value === "string" ? [value] : [])
          : Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
        for (const element of Array.from(field)) {
          if (element instanceof HTMLInputElement && element.type === "checkbox") {
            element.checked = selectedValues.includes(element.value);
          }
        }
        return;
      }
      if (
        field instanceof HTMLInputElement ||
        field instanceof HTMLTextAreaElement ||
        field instanceof HTMLSelectElement
      ) {
        if (field.type !== "file" && typeof value === "string") field.value = value;
      }
    });
    restoreDateFieldControls(form, "eventDate");
    restoreDateFieldControls(form, "eventEndDate");
    restoreTimeFieldControls(form, "startTime");
    restoreTimeFieldControls(form, "endTime");
    syncEventDateRangeValidity(form);
    syncTimeFieldValues(form);
  }, [valuesToRestore]);

  useEffect(
    () => () => {
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    },
    [],
  );

  const autosaveForm = (form: HTMLFormElement, entryType = paid, images = imageDataUrls) => {
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      try {
        saveEventListingAutosave(eventListingValuesFromForm(form), entryType, images);
        setDraftError("");
      } catch (error) {
        setDraftError(
          error instanceof Error ? error.message : "Your event draft could not be saved.",
        );
      }
    }, 400);
  };

  const saveListing = async (status: "draft" | "published") => {
    if (savingListing) return;
    setSavingListing(true);
    setDraftError("");
    try {
      const form = formRef.current;
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
      const values = previewValues ?? (form ? eventListingValuesFromForm(form) : null);
      if (!values) throw new Error("The event details are unavailable. Go back and try again.");
      const savedStatus = status;
      const savedId = saveEventListingDraft(values, paid, savedStatus, currentDraftId, imageDataUrls);
      setCurrentDraftId(savedId);
      const synced = await syncEventListingDraft(savedId, savedStatus);
      clearEventListingAutosave();
      setDraftError("");
      setDoneStatus(
        synced.status === "pending_review"
          ? "pending_review"
          : synced.status === "published"
            ? "published"
            : "draft",
      );
      setPreviewValues(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      setDraftError(error instanceof Error ? error.message : "Your event could not be saved.");
    } finally {
      setSavingListing(false);
    }
  };

  const openPreview = () => {
    const form = formRef.current;
    if (!form) return;
    syncEventDateRangeValidity(form);
    syncTimeFieldValues(form);
    const invalidControl = form.querySelector<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >(":invalid");
    if (invalidControl) {
      const sectionId = invalidControl.closest("[data-listing-section]")?.getAttribute(
        "data-listing-section",
      );
      pendingInvalidControl.current = invalidControl;
      if (sectionId) setOpenSection(sectionId);
      setValidationAttempt((attempt) => attempt + 1);
      return;
    }
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    try {
      saveEventListingAutosave(eventListingValuesFromForm(form), paid, imageDataUrls);
      setDraftError("");
    } catch (error) {
      setDraftError(
        error instanceof Error ? error.message : "Your event form could not be autosaved.",
      );
    }
    setPreviewValues(eventListingValuesFromForm(form));
  };

  if (!authReady) {
    return (
      <div className="grid min-h-[100svh] place-items-center bg-ink px-5 text-ink-foreground">
        Checking your sign-in…
      </div>
    );
  }

  if (!signedIn) {
    if (typeof window !== "undefined") localStorage.setItem(AUTH_RETURN_KEY, "/list-event");
    return (
      <div className="flex min-h-[100svh] items-center justify-center bg-ink px-4 pb-16 pt-24 text-ink-foreground sm:px-6 md:pt-28">
        <div className="w-full max-w-md bg-background p-8 text-center text-foreground sm:p-10">
          <LogIn className="mx-auto h-10 w-10 text-primary" />
          <h1 className="mt-5 font-display text-4xl leading-none">Register or log in</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Create an account or log in before listing an event.
          </p>
          <Link
            to="/login"
            className="mt-8 block w-full bg-primary py-4 text-[12px] font-bold uppercase tracking-[0.16em] text-primary-foreground"
          >
            Continue
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100svh] bg-ink px-4 pb-16 pt-24 text-ink-foreground sm:px-6 md:pt-28">
      <div className="mx-auto w-full max-w-2xl">
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">For organizers</p>
        <h1 className="mt-2 font-display text-4xl leading-none sm:text-6xl">{editingDraftId ? "Edit your event" : "List your event"}</h1>
        <p className="mt-3 max-w-xl text-sm text-ink-muted sm:text-base">
          Save a draft or publish your event to SAC COMMUNITY.
        </p>

        <div className="mt-6 bg-background p-4 text-foreground sm:p-6 md:p-8">
          {doneStatus ? (
            <div className="py-12 text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-primary" />
              <h2 className="mt-4 font-display text-3xl sm:text-4xl">
                {doneStatus === "draft"
                  ? "Event draft saved."
                  : doneStatus === "pending_review"
                    ? "Event sent for review."
                    : editingPublished || editingUnderReview
                      ? "Event updates published."
                      : "Your event is live."}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {doneStatus === "draft"
                  ? "Saved to your account under My Profile."
                  : doneStatus === "pending_review"
                    ? "A SAC administrator must approve this event before it becomes visible."
                    : editingPublished || editingUnderReview
                      ? "Your event updates are live now."
                      : "Your event is now visible in Upcoming Events and the events directory."}
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <button
                  onClick={() => {
                    setDoneStatus(null);
                    setCurrentDraftId(undefined);
                    setPaid("free");
                    setSelectedDomain("");
                    setImageDataUrls([]);
                    setPreviewImageNames([]);
                    setEditingPublished(false);
                    setEditingUnderReview(false);
                  }}
                  className="bg-primary px-6 py-3.5 text-[12px] font-bold uppercase tracking-[0.16em] text-primary-foreground"
                >
                  Create another event
                </button>
                <Link
                  to="/my-sac"
                  className="border border-foreground px-6 py-3.5 text-[12px] font-bold uppercase tracking-[0.16em]"
                >
                  View My Profile
                </Link>
                <Link
                  to="/organizers"
                  className="border border-foreground px-6 py-3.5 text-[12px] font-bold uppercase tracking-[0.16em]"
                >
                  Back to organizers
                </Link>
              </div>
            </div>
          ) : previewValues ? (
            <div className="space-y-8">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
                  Preview
                </p>
                <h2 className="mt-2 font-display text-4xl">{previewValues.eventName}</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  {[
                    previewValues.domain,
                    previewValues.eventCategory,
                    formatEventDateRange(
                      previewValues.eventDate,
                      previewValues.eventEndDate,
                    ),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div className="grid gap-6 border-y border-border py-6 sm:grid-cols-2">
                <div>
                  <h3 className="font-semibold">Description</h3>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
                    {previewValues.description}
                  </p>
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold">Venue</h3>
                  <p className="mt-2 break-words text-sm text-muted-foreground [overflow-wrap:anywhere]">
                    {[previewValues.venue, previewValues.city, previewValues.state]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {formatTimeForDisplay(previewValues.startTime ?? "")}
                    {previewValues.endTime ? ` – ${formatTimeForDisplay(previewValues.endTime)}` : ""}
                  </p>
                  {previewValues.locationLink && (
                    <a
                      href={previewValues.locationLink}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-block text-sm text-primary underline underline-offset-4"
                    >
                      Open live location
                    </a>
                  )}
                </div>
                <div>
                  <h3 className="font-semibold">Organizer</h3>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {previewValues.organizerName}
                  </p>
                  <p className="text-sm text-muted-foreground">{previewValues.contactEmail}</p>
                  {previewValues.contactPhone && (
                    <p className="text-sm text-muted-foreground">{previewValues.contactPhone}</p>
                  )}
                </div>
                <div>
                  <h3 className="font-semibold">Entry</h3>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {paid === "paid"
                      ? `Paid · General ₹${previewValues.generalTicketPrice || previewValues.ticketPrice || "—"}${previewValues.vipTicketPrice ? ` · VIP ₹${previewValues.vipTicketPrice}` : ""}`
                      : "Free"}
                  </p>
                  <p className="text-sm text-muted-foreground">{previewValues.registrationInfo}</p>
                </div>
                <div className="md:col-span-2">
                  <h3 className="font-semibold">Discovery details</h3>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {[
                      previewValues.mode,
                      previewValues.audiences?.join(", "),
                      previewValues.sports?.join(", "),
                      previewValues.artsMedia?.join(", "),
                      previewValues.gamingPlatforms?.join(", "),
                      previewValues.accessibility?.join(", "),
                      previewValues.availability?.join(", "),
                    ]
                      .filter(Boolean)
                      .join(" · ") || "No optional filters selected"}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Verified organizer status is granted by a SAC administrator after review.
                  </p>
                </div>
                {previewImageNames.length > 0 && (
                  <p className="text-sm text-muted-foreground sm:col-span-2">
                    {previewImageNames.length} event image
                    {previewImageNames.length === 1 ? "" : "s"} selected
                  </p>
                )}
                {imageDataUrls.map((image, index) => (
                  <img
                    key={`${index}-${image.slice(-24)}`}
                    src={image}
                    alt={`Preview ${index + 1} of ${previewValues.eventName || "event"}`}
                    className="aspect-[3/4] max-h-96 w-full max-w-72 object-cover"
                  />
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {editingPublished || editingUnderReview
                  ? "Publishing makes these event changes live immediately."
                  : "Publishing makes this event visible immediately in Upcoming Events and the events directory."}
              </p>
              {draftError && (
                <p role="alert" className="text-sm text-destructive">
                  {draftError}
                </p>
              )}
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={savingListing}
                  onClick={() => {
                    if (!previewValues) return;
                    setValuesToRestore(previewValues);
                    setPreviewValues(null);
                  }}
                  className="border border-foreground px-5 py-3 text-[11px] font-bold uppercase tracking-[0.14em] disabled:opacity-50"
                >
                  Edit details
                </button>
                <button
                  type="button"
                  disabled={imageProcessing || savingListing}
                  onClick={() => saveListing("draft")}
                  className="inline-flex items-center gap-2 border border-foreground px-5 py-3 text-[11px] font-bold uppercase tracking-[0.14em] disabled:opacity-50"
                >
                  <Save className="h-4 w-4" /> {savingListing ? "Saving…" : "Save draft"}
                </button>
                <button
                  type="button"
                  disabled={imageProcessing || savingListing}
                  onClick={() => saveListing("published")}
                  className="bg-primary px-5 py-3 text-[11px] font-bold uppercase tracking-[0.14em] text-primary-foreground disabled:opacity-50"
                >
                  {savingListing ? (editingPublished || editingUnderReview ? "Publishing updates…" : "Publishing…") : editingPublished || editingUnderReview ? "Publish updates" : "Publish event"}
                </button>
              </div>
            </div>
          ) : (
            <form
              ref={formRef}
              onChange={async (e) => {
                const form = e.currentTarget;
                const target = e.target;
                syncEventDateRangeValidity(form);
                syncTimeFieldValues(form);
                if (target instanceof HTMLInputElement && target.type === "file") {
                  target.setCustomValidity("");
                  const files = Array.from(target.files ?? []);
                  if (imageDataUrls.length + files.length > 6) {
                    const remaining = 6 - imageDataUrls.length;
                    const message = remaining > 0
                      ? `Select no more than ${remaining} additional event image${remaining === 1 ? "" : "s"}.`
                      : "Remove an event image before adding another.";
                    target.setCustomValidity(message);
                    setDraftError(message);
                    return;
                  }
                  if (files.length) {
                    setImageProcessing(true);
                    setDraftError("");
                    try {
                      const dataUrls = await Promise.all(files.map(imageFileToDataUrl));
                      const updatedImages = appendEventListingImages(imageDataUrls, dataUrls);
                      setImageDataUrls(updatedImages);
                      setPreviewImageNames((names) => [...names, ...files.map((file) => file.name)]);
                      if (restored) autosaveForm(form, paid, updatedImages);
                    } catch (error) {
                      const message =
                        error instanceof Error
                          ? error.message
                          : "The selected images could not be saved.";
                      target.setCustomValidity(message);
                      setDraftError(message);
                    } finally {
                      setImageProcessing(false);
                    }
                    return;
                  }
                }
                if (restored) autosaveForm(form);
              }}
              onSubmit={(e) => {
                e.preventDefault();
                openPreview();
              }}
              noValidate
              className={cn(
                "space-y-4",
                validationAttempt > 0 &&
                  "[&_input:invalid]:border-destructive [&_input:invalid]:ring-2 [&_input:invalid]:ring-destructive/30 [&_select:invalid]:border-destructive [&_select:invalid]:ring-2 [&_select:invalid]:ring-destructive/30 [&_textarea:invalid]:border-destructive [&_textarea:invalid]:ring-2 [&_textarea:invalid]:ring-destructive/30",
              )}
            >
              <Section
                n="01"
                title="Event details"
                open={openSection === "01"}
                onToggle={() => setOpenSection(openSection === "01" ? "" : "01")}
              >
                <F l="Event name">
                  <input
                    name="eventName"
                    required
                    maxLength={120}
                    className={field}
                    placeholder="e.g. City Marathon"
                  />
                </F>
                <F l="Domain">
                  <select
                    name="domain"
                    required
                    value={selectedDomain}
                    onChange={(event) =>
                      setSelectedDomain(
                        isCategory(event.currentTarget.value) ? event.currentTarget.value : "",
                      )
                    }
                    className={field}
                  >
                    <option value="" disabled>
                      Select domain
                    </option>
                    {categories.map(({ name }) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </F>
                <F l="Event category">
                  <input
                    name="eventCategory"
                    required
                    maxLength={60}
                    className={field}
                    placeholder="e.g. Football"
                  />
                </F>
                <F l="Description" wide>
                  <textarea
                    name="description"
                    required
                    maxLength={2000}
                    rows={3}
                    className={cn(field, "resize-y")}
                    placeholder="What should attendees know?"
                  />
                </F>
                <F l="Event images (up to 6)" wide>
                  <input
                    name="eventImage"
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={imageProcessing}
                    className={cn(
                      field,
                      "file:mr-3 file:border-0 file:bg-foreground file:px-3 file:py-1.5 file:text-[11px] file:font-bold file:uppercase file:tracking-[0.12em] file:text-background",
                    )}
                  />
                  <span className="mt-2 block text-xs text-muted-foreground">
                    {imageDataUrls.length
                      ? "New images are added to the current gallery. Remove images individually below."
                      : "Optional. Select up to 6 images, up to 5 MB each."}{" "}
                    Images are center-cropped to 3:4 and resized before saving.
                  </span>
                </F>
                {imageDataUrls.length > 0 && (
                  <div className="md:col-span-3 grid grid-cols-3 gap-3">
                    {imageDataUrls.map((image, index) => (
                      <div key={`${index}-${image.slice(-24)}`} className="relative min-w-0">
                        <img
                          src={image}
                          alt={`Current event image ${index + 1}`}
                          className="aspect-[3/4] w-full object-cover"
                        />
                        <button
                          type="button"
                          aria-label={`Remove event image ${index + 1}`}
                          disabled={imageProcessing}
                          onClick={() => {
                            const updatedImages = imageDataUrls.filter(
                              (_, imageIndex) => imageIndex !== index,
                            );
                            setImageDataUrls(updatedImages);
                            setPreviewImageNames((names) =>
                              names.filter((_, imageIndex) => imageIndex !== index),
                            );
                            const form = formRef.current;
                            const imageInput = form?.elements.namedItem("eventImage");
                            if (imageInput instanceof HTMLInputElement) {
                              imageInput.setCustomValidity("");
                            }
                            if (restored && form) autosaveForm(form, paid, updatedImages);
                          }}
                          className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-background/90 text-foreground shadow-sm transition-colors hover:bg-destructive hover:text-destructive-foreground disabled:opacity-50"
                        >
                          <X aria-hidden="true" className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </Section>

              <Section
                n="02"
                title="Discovery filters"
                open={openSection === "02"}
                onToggle={() => setOpenSection(openSection === "02" ? "" : "02")}
              >
                <F l="Event format">
                  <select name="mode" defaultValue="Offline" className={field}>
                    {eventMetadataOptions.modes.map((mode) => (
                      <option key={mode} value={mode}>
                        {mode}
                      </option>
                    ))}
                  </select>
                </F>
                <MultiSelectField
                  legend="Audience"
                  name="audiences"
                  options={eventMetadataOptions.audiences}
                  selectAll
                />
                <MultiSelectField
                  legend="Sports"
                  name="sports"
                  options={eventMetadataOptions.sports}
                  hidden={!domainMetadataFields.includes("sports")}
                />
                <MultiSelectField
                  legend="Arts medium"
                  name="artsMedia"
                  options={eventMetadataOptions.artsMedia}
                  hidden={!domainMetadataFields.includes("artsMedia")}
                />
                <MultiSelectField
                  legend="Gaming platform"
                  name="gamingPlatforms"
                  options={eventMetadataOptions.gamingPlatforms}
                  hidden={!domainMetadataFields.includes("gamingPlatforms")}
                />
                <MultiSelectField
                  legend="Availability"
                  name="availability"
                  options={eventMetadataOptions.availability}
                />
              </Section>

              <Section
                n="03"
                title="Date & location"
                open={openSection === "03"}
                onToggle={() => setOpenSection(openSection === "03" ? "" : "03")}
              >
                <DateField label="Start date" name="eventDate" required />
                <DateField
                  label="Last day (optional)"
                  name="eventEndDate"
                  hint="Leave blank for a one-day event"
                />
                <TimeField label="Start time" name="startTime" required />
                <TimeField label="End time (last day)" name="endTime" />
                <F l="Venue" wide>
                  <input
                    name="venue"
                    required
                    maxLength={120}
                    className={field}
                    placeholder="Venue name and address"
                  />
                </F>
                <F l="Live location link (optional)" wide>
                  <input
                    name="locationLink"
                    type="url"
                    maxLength={500}
                    className={field}
                    placeholder="Google Maps or live location URL"
                  />
                </F>
                <F l="City">
                  <input name="city" required maxLength={60} className={field} />
                </F>
                <F l="State">
                  <input name="state" required maxLength={60} className={field} />
                </F>
              </Section>

              <Section
                n="04"
                title="Organizer details"
                open={openSection === "04"}
                onToggle={() => setOpenSection(openSection === "04" ? "" : "04")}
              >
                <F l="Organizer / organization name">
                  <input name="organizerName" required maxLength={120} className={field} />
                </F>
                <F l="Contact email">
                  <input
                    name="contactEmail"
                    required
                    type="email"
                    maxLength={255}
                    className={field}
                  />
                </F>
                <F l="Contact phone">
                  <input
                    name="contactPhone"
                    required
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    pattern="[0-9]{10}"
                    title="Enter exactly 10 digits."
                    className={field}
                    onChange={(event) => {
                      event.currentTarget.value = sanitizeContactPhone(event.currentTarget.value);
                    }}
                  />
                </F>
              </Section>

              <Section
                n="05"
                title="Ticketing / registration"
                open={openSection === "05"}
                onToggle={() => setOpenSection(openSection === "05" ? "" : "05")}
              >
                <div className="sm:col-span-2">
                  <span className={label}>Entry</span>
                  <div className="mt-3 flex gap-2">
                    {(["free", "paid"] as const).map((v) => (
                      <button
                        type="button"
                        key={v}
                        aria-pressed={paid === v}
                        onClick={() => {
                          setPaid(v);
                          if (restored && formRef.current) autosaveForm(formRef.current, v);
                        }}
                        className={cn(
                          "h-11 flex-1 border text-[12px] font-bold uppercase tracking-[0.16em] sm:flex-none sm:px-8",
                          paid === v
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-foreground/30",
                        )}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
                <div className={paid === "paid" ? "contents" : "hidden"}>
                  <F l="General ticket price — INR">
                    <input
                      name="generalTicketPrice"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={99999999}
                      step={1}
                      required={paid === "paid"}
                      readOnly={paid !== "paid"}
                      className={field}
                      placeholder="499"
                    />
                  </F>
                  <F l="VIP ticket price — INR (optional)">
                    <input
                      name="vipTicketPrice"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={99999999}
                      step={1}
                      readOnly={paid !== "paid"}
                      className={field}
                      placeholder="999"
                    />
                  </F>
                </div>
                <F l={paid === "paid" ? "Ticket / entry info" : "Registration info"} wide>
                  <textarea
                    name="registrationInfo"
                    maxLength={1000}
                    rows={3}
                    className={cn(field, "resize-y")}
                    placeholder={
                      paid === "paid"
                        ? "Ticket details, inclusions, and entry conditions"
                        : "e.g. Open to all, limited spots"
                    }
                  />
                </F>
                <F l="Registration link (optional)">
                  <input
                    name="registrationLink"
                    type="url"
                    maxLength={500}
                    className={field}
                    placeholder="https://"
                  />
                </F>
              </Section>

              {draftError && (
                <p role="alert" className="text-sm text-destructive">
                  {draftError}
                </p>
              )}
              <div className="flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  disabled={imageProcessing}
                  onClick={() => saveListing("draft")}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 border border-foreground py-3 text-[12px] font-bold uppercase tracking-[0.16em] transition-transform hover:-translate-y-0.5 disabled:opacity-50 sm:w-auto sm:px-8"
                >
                  <Save className="h-4 w-4" /> Save draft
                </button>
                <button
                  type="submit"
                  disabled={imageProcessing}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 bg-primary py-3 text-[12px] font-bold uppercase tracking-[0.16em] text-primary-foreground transition-transform hover:-translate-y-0.5 disabled:opacity-50 sm:w-auto sm:px-8"
                >
                  <Eye className="h-4 w-4" /> Preview event
                </button>
              </div>
              <p className="text-xs text-muted-foreground">
                Your unfinished form autosaves in this browser. Saved drafts and submissions are
                stored in your account.
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
