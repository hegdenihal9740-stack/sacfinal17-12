import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { z } from "zod";
import { CalendarDays, CheckCircle2, Eye, LogIn, Save, X } from "lucide-react";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AUTH_RETURN_KEY, isBusinessAccount, useSacAuth } from "@/lib/auth";
import {
  appendEventListingImages,
  clearEventListingAutosave,
  eventListingValuesFromForm,
  type EventListingDraft,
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
  "h-11 w-full rounded-md border border-input bg-background px-3 text-sm shadow-sm outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground hover:border-muted-foreground/50 focus:border-foreground/60 focus:ring-2 focus:ring-foreground/10 read-only:cursor-not-allowed read-only:bg-muted/40";
const label = "block text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground";
const listingSteps = ["01", "02", "03", "04"] as const;
type ListingStep = (typeof listingSteps)[number];

function F({
  l,
  children,
  wide,
  required = false,
}: {
  l: string;
  children: ReactNode;
  wide?: boolean;
  required?: boolean;
}) {
  return (
    <label className={cn("block min-w-0", wide && "md:col-span-2")}>
      <span className={label}>
        {l}
        {required && <span aria-hidden="true" className="ml-1 text-primary">*</span>}
      </span>
      {children}
    </label>
  );
}

function Section({
  n,
  title,
  children,
  open,
}: {
  n: string;
  title: string;
  children: ReactNode;
  open: boolean;
}) {
  const contentId = `event-listing-section-${n}`;

  return (
    <section hidden={!open} className="border-t border-border pt-3">
      <h2>
        <span className="flex items-baseline gap-3 py-1 font-display text-xl sm:text-2xl">
          <span className="text-primary">{n}</span>
          {title}
        </span>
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

function updateInvalidFieldStyles(section: HTMLElement) {
  const controls = section.querySelectorAll<
    HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
  >("input, select, textarea");
  for (const control of controls) {
    const invalid = !control.validity.valid;
    control.classList.toggle("border-b-2", invalid);
    control.classList.toggle("border-b-destructive", invalid);
  }

  for (const timeField of section.querySelectorAll<HTMLElement>("[data-time-field]")) {
    const invalid = timeField.querySelector(":invalid") !== null;
    for (const trigger of timeField.querySelectorAll<HTMLButtonElement>('[role="combobox"]')) {
      trigger.classList.toggle("border-destructive", invalid);
      if (invalid) trigger.setAttribute("aria-invalid", "true");
      else trigger.removeAttribute("aria-invalid");
    }
  }
}

function getVisibleInvalidControl(
  control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
): HTMLElement {
  const timeField = control.closest<HTMLElement>("[data-time-field]");
  return timeField?.querySelector<HTMLButtonElement>('[role="combobox"]') ?? control;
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
}: {
  label: string;
  name: string;
  required?: boolean;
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
        {required && <span aria-hidden="true" className="ml-1 text-primary">*</span>}
      </label>
      <div className="flex min-w-0 items-center gap-1">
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
          className={cn(field, "h-9 w-32 max-w-32 min-w-0 flex-1 px-1 text-xs")}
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
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-input bg-background text-muted-foreground shadow-sm transition-colors hover:border-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/10"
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
    </div>
  );
}

function TimeField({
  label: fieldLabel,
  name,
  value = "",
  required = false,
}: {
  label: string;
  name: string;
  value?: string;
  required?: boolean;
}) {
  const [parts, setParts] = useState(() => timeFrom24Hour(value) ?? {
    hour: "",
    minute: "",
    period: "",
  });
  const selectionRequired = required || !!parts.hour || !!parts.minute || !!parts.period;
  const storedValue =
    parts.hour && parts.minute && parts.period
      ? timeTo24Hour(parts.hour, parts.minute.padStart(2, "0"), parts.period) ?? ""
      : "";

  useEffect(() => {
    setParts(timeFrom24Hour(value) ?? { hour: "", minute: "", period: "" });
  }, [value]);

  return (
    <F l={fieldLabel} required={required}>
      <div data-time-field={fieldLabel} className="flex w-fit max-w-full items-center gap-1">
        <input
          type="text"
          inputMode="numeric"
          aria-label={`${fieldLabel} hour`}
          value={parts.hour}
          onChange={(event) => setParts((current) => ({
            ...current,
            hour: event.target.value.replace(/\D/g, "").slice(0, 2),
          }))}
          placeholder="HH"
          maxLength={2}
          pattern="(?:[1-9]|1[0-2])"
          required={selectionRequired}
          className={cn(field, "w-14 px-1 text-center")}
        />
        <span aria-hidden="true" className="text-muted-foreground">:</span>
        <input
          type="text"
          inputMode="numeric"
          aria-label={`${fieldLabel} minute`}
          value={parts.minute}
          onChange={(event) => setParts((current) => ({
            ...current,
            minute: event.target.value.replace(/\D/g, "").slice(0, 2),
          }))}
          placeholder="MM"
          maxLength={2}
          pattern="[0-5]?[0-9]"
          required={selectionRequired}
          className={cn(field, "w-14 px-1 text-center")}
        />
        <Select
          value={parts.period}
          onValueChange={(period) => setParts((current) => ({ ...current, period }))}
          required={selectionRequired}
        >
          <SelectTrigger
            aria-label={`${fieldLabel} AM or PM`}
            aria-required={selectionRequired}
            className="h-11 w-[5.25rem] px-2 text-sm"
          >
            <SelectValue placeholder="AM/PM" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="AM">AM</SelectItem>
            <SelectItem value="PM">PM</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <input type="hidden" name={name} value={storedValue} readOnly />
    </F>
  );
}

function ListEventPage() {
  const { draft: editingDraftId } = Route.useSearch();
  const { account, ready: authReady } = useSacAuth();
  const accountId = account?.id;
  const canListEvents = isBusinessAccount(account);
  const [doneStatus, setDoneStatus] = useState<"draft" | "pending_review" | "published" | null>(null);
  const [paid, setPaid] = useState<"free" | "paid">("free");
  const [selectedDomain, setSelectedDomain] = useState<Category | "">("");
  const [activeStep, setActiveStep] = useState<ListingStep>("01");
  const [savingListing, setSavingListing] = useState(false);
  const signedIn = !!account;
  const [restored, setRestored] = useState(false);
  const [draftError, setDraftError] = useState("");
  const [stepError, setStepError] = useState("");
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
  const pendingInvalidControl = useRef<HTMLElement | null>(null);
  const saveTimer = useRef<number | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [editingDraftId]);

  useEffect(() => {
    if (!validationAttempt) return;
    const invalidControl = pendingInvalidControl.current;
    if (!invalidControl) return;

    const frame = window.requestAnimationFrame(() => {
      invalidControl.focus({ preventScroll: true });
      invalidControl.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [validationAttempt]);

  useEffect(() => {
    if (!authReady || !accountId || !canListEvents) return;
    let active = true;
    const restoreDraft = (
      draft:
        | EventListingDraft
        | NonNullable<ReturnType<typeof readEventListingAutosave>>,
    ) => {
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
      setPreviewImageNames(
        images.map((_, index) => `Saved event image ${index + 1}`),
      );
      if ("id" in draft) {
        setCurrentDraftId(draft.id);
        setEditingPublished(draft.status === "published" || draft.hasPublishedVersion === true);
        setEditingUnderReview(
          draft.status === "pending_review" || draft.status === "needs_changes",
        );
      }
    };

    let localDraftFound = false;
    try {
      const localDraft = editingDraftId
        ? readEventListingDraft(editingDraftId)
        : readEventListingAutosave();
      if (localDraft) {
        restoreDraft(localDraft);
        localDraftFound = true;
      }
      if (!editingDraftId || localDraftFound) setRestored(true);
    } catch (error) {
      setDraftError(
        error instanceof Error ? error.message : "The saved event draft could not be restored.",
      );
      setRestored(true);
    }

    void loadMyEventListings(accountId)
      .then(() => {
        if (!active || !editingDraftId || localDraftFound) return;
        try {
          const savedDraft = readEventListingDraft(editingDraftId);
          if (!savedDraft) throw new Error("The event draft could not be found.");
          restoreDraft(savedDraft);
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
        if (!active) return;
        setDraftError(
          error instanceof Error ? error.message : "Your event listings could not be loaded.",
        );
        setRestored(true);
      });

    return () => {
      active = false;
    };
  }, [accountId, authReady, canListEvents, editingDraftId]);

  useEffect(() => {
    const form = formRef.current;
    if (!form || !valuesToRestore) return;

    Object.entries(valuesToRestore).forEach(([name, value]) => {
      if (name === "startTime" || name === "endTime") return;
      const field = form.elements.namedItem(name);
      if (field instanceof RadioNodeList) {
        const selectedValues = Array.isArray(value)
          ? value
          : typeof value === "string"
            ? [value]
            : [];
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
    syncEventDateRangeValidity(form);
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

  const goToNextStep = () => {
    const form = formRef.current;
    if (!form) return;

    syncEventDateRangeValidity(form);
    const section = form.querySelector<HTMLElement>(
      `[data-listing-section="${activeStep}"]`,
    );
    if (!section) throw new Error(`Event listing step ${activeStep} could not be found.`);

    const invalidControls = Array.from(
      section.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
        ":invalid",
      ),
    );
    if (invalidControls.length > 0) {
      const invalidFields = Array.from(
        new Set(
          invalidControls.map((control) => {
            const timeLabel = control.closest<HTMLElement>("[data-time-field]")?.dataset["timeField"];
            if (timeLabel) return timeLabel;
            const accessibleLabel = control.getAttribute("aria-label");
            if (accessibleLabel) {
              return accessibleLabel.replace(/\s+(?:hour|minute|AM or PM)$/i, "");
            }
            return control.labels?.[0]?.textContent?.replace(/\*/g, "").trim() ?? control.name;
          }),
        ),
      );
      const invalidControl = invalidControls[0];
      if (!invalidControl) return;
      section.dataset["validationAttempted"] = "true";
      updateInvalidFieldStyles(section);
      pendingInvalidControl.current = getVisibleInvalidControl(invalidControl);
      setStepError(`Please complete or correct: ${invalidFields.join(", ")}.`);
      setValidationAttempt((attempt) => attempt + 1);
      return;
    }

    const nextStep = listingSteps[listingSteps.indexOf(activeStep) + 1];
    if (!nextStep) return;
    delete section.dataset["validationAttempted"];
    updateInvalidFieldStyles(section);
    setStepError("");
    setActiveStep(nextStep);
    window.requestAnimationFrame(() => {
      formRef.current
        ?.querySelector(`[data-listing-section="${nextStep}"]`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const goToPreviousStep = () => {
    const previousStep = listingSteps[listingSteps.indexOf(activeStep) - 1];
    if (!previousStep) return;
    setStepError("");
    setActiveStep(previousStep);
    window.requestAnimationFrame(() => {
      formRef.current
        ?.querySelector(`[data-listing-section="${previousStep}"]`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const openPreview = () => {
    const form = formRef.current;
    if (!form) return;
    syncEventDateRangeValidity(form);
    const invalidControl = form.querySelector<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >(":invalid");
    if (invalidControl) {
      const sectionId = invalidControl.closest("[data-listing-section]")?.getAttribute(
        "data-listing-section",
      );
      pendingInvalidControl.current = getVisibleInvalidControl(invalidControl);
      const invalidStep = listingSteps.find((step) => step === sectionId);
      if (invalidStep) {
        setActiveStep(invalidStep);
        setStepError("Complete the required fields before previewing your event.");
      }
      setValidationAttempt((attempt) => attempt + 1);
      return;
    }
    setStepError("");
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

  if (!canListEvents) {
    return (
      <div className="flex min-h-[100svh] items-center justify-center bg-ink px-4 pb-16 pt-24 text-ink-foreground sm:px-6 md:pt-28">
        <div className="w-full max-w-md bg-background p-8 text-center text-foreground sm:p-10">
          <h1 className="font-display text-4xl leading-none">Business account required</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Event listing is available to Business accounts. You can continue browsing published events with your Personal account.
          </p>
          <Link
            to="/events"
            className="mt-8 block w-full border border-border py-4 text-[12px] font-bold uppercase tracking-[0.16em] hover:border-primary"
          >
            Browse events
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
                  <p className="mt-1 text-xs text-muted-foreground">
                    Verified organizer status is granted by a SAC administrator after review.
                  </p>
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
                setStepError("");
                syncEventDateRangeValidity(form);
                const section =
                  target instanceof HTMLElement
                    ? target.closest<HTMLElement>("[data-listing-section]")
                    : null;
                if (section?.dataset["validationAttempted"] === "true") {
                  updateInvalidFieldStyles(section);
                }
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
              noValidate
              className="space-y-4"
            >
              <Section
                n="01"
                title="Event details"
                open={activeStep === "01"}
              >
                <div className="grid grid-cols-2 gap-3 md:col-span-3">
                  <F l="Event name" required>
                    <input
                      name="eventName"
                      required
                      maxLength={120}
                      className={cn(field, "h-9")}
                      placeholder="e.g. City Marathon"
                    />
                  </F>
                  <F l="Domain" required>
                    <select
                      name="domain"
                      required
                      value={selectedDomain}
                      onChange={(event) =>
                        setSelectedDomain(
                          isCategory(event.currentTarget.value) ? event.currentTarget.value : "",
                        )
                      }
                      className={cn(field, "h-9")}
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
                </div>
                <F l="Event category" required>
                  <input
                    name="eventCategory"
                    required
                    maxLength={60}
                    className={field}
                    placeholder="e.g. Football"
                  />
                </F>
                <F l="Description" wide required>
                  <textarea
                    name="description"
                    required
                    maxLength={2000}
                    rows={3}
                    className={cn(field, "resize-y")}
                    placeholder="What should attendees know?"
                  />
                </F>
                <F l="Event images (up to 6)" wide required>
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="relative inline-flex h-10 items-center overflow-hidden rounded-md border border-input bg-background px-3 text-xs font-bold uppercase tracking-[0.12em] shadow-sm transition-colors hover:border-muted-foreground/50 focus-within:ring-2 focus-within:ring-foreground/10">
                      <span>{imageProcessing ? "Processing…" : "Choose images"}</span>
                      <input
                        name="eventImage"
                        type="file"
                        accept="image/*"
                        multiple
                        required={imageDataUrls.length === 0}
                        disabled={imageProcessing}
                        aria-label="Choose event images"
                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                      />
                    </div>
                    <span aria-live="polite" className="text-sm text-muted-foreground">
                      {imageDataUrls.length
                        ? `${imageDataUrls.length} image${imageDataUrls.length === 1 ? "" : "s"} selected`
                        : "No images selected"}
                    </span>
                  </div>
                  <span className="mt-2 block text-xs text-muted-foreground">
                    {imageDataUrls.length
                      ? "Add images to the current gallery. Remove images individually below."
                      : "Required. Select at least 1 image, up to 6 images total, 5 MB each."}{" "}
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
                              if (updatedImages.length === 0) imageInput.value = "";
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
                title="Date & location"
                open={activeStep === "02"}
              >
                <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 md:col-span-3">
                  <DateField label="Start date" name="eventDate" required />
                  <DateField label="Last day" name="eventEndDate" />
                </div>
                <div className="grid grid-cols-2 gap-3 md:col-span-3">
                  <TimeField
                    label="Start time"
                    name="startTime"
                    value={valuesToRestore?.startTime ?? ""}
                    required
                  />
                  <TimeField
                    label="End time"
                    name="endTime"
                    value={valuesToRestore?.endTime ?? ""}
                  />
                </div>
                <F l="Venue" wide required>
                  <input
                    name="venue"
                    required
                    maxLength={120}
                    className={field}
                    placeholder="Venue name and address"
                  />
                </F>
                <F l="Live location link" wide>
                  <input
                    name="locationLink"
                    type="url"
                    maxLength={500}
                    className={field}
                    placeholder="Google Maps or live location URL"
                  />
                </F>
                <div className="grid grid-cols-2 gap-3 md:col-span-3">
                  <F l="City" required>
                    <input
                      name="city"
                      required
                      maxLength={60}
                      className={cn(field, "max-w-xs")}
                    />
                  </F>
                  <F l="State" required>
                    <input
                      name="state"
                      required
                      maxLength={60}
                      className={cn(field, "max-w-xs")}
                    />
                  </F>
                </div>
              </Section>

              <Section
                n="03"
                title="Organizer details"
                open={activeStep === "03"}
              >
                <F l="Organizer / organization name">
                  <input name="organizerName" maxLength={120} className={field} />
                </F>
                <F l="Contact email" required>
                  <input
                    name="contactEmail"
                    required
                    type="email"
                    maxLength={255}
                    className={field}
                  />
                </F>
                <F l="Contact phone" required>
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
                n="04"
                title="Ticketing / registration"
                open={activeStep === "04"}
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
                <div
                  className={cn(
                    "grid grid-cols-2 gap-3 md:col-span-3",
                    paid !== "paid" && "hidden",
                  )}
                >
                  <F l="General ticket price — INR" required={paid === "paid"}>
                    <input
                      name="generalTicketPrice"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={99999999}
                      step={1}
                      required={paid === "paid"}
                      readOnly={paid !== "paid"}
                      className={cn(field, "h-9 px-2")}
                      placeholder="499"
                    />
                  </F>
                  <F l="VIP ticket price — INR">
                    <input
                      name="vipTicketPrice"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={99999999}
                      step={1}
                      readOnly={paid !== "paid"}
                      className={cn(field, "h-9 px-2")}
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
                <F l="Registration link">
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
              {stepError && (
                <p role="alert" className="text-sm text-destructive">
                  {stepError}
                </p>
              )}
              <div className="flex flex-col gap-3 sm:flex-row">
                {activeStep !== "01" && (
                  <button
                    type="button"
                    onClick={goToPreviousStep}
                    className="inline-flex min-h-11 w-full items-center justify-center border border-foreground py-3 text-[12px] font-bold uppercase tracking-[0.16em] transition-transform hover:-translate-y-0.5 sm:w-auto sm:px-8"
                  >
                    Back
                  </button>
                )}
                <button
                  type="button"
                  disabled={imageProcessing || savingListing}
                  onClick={() => saveListing("draft")}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 border border-foreground py-3 text-[12px] font-bold uppercase tracking-[0.16em] transition-transform hover:-translate-y-0.5 disabled:opacity-50 sm:w-auto sm:px-8"
                >
                  <Save className="h-4 w-4" /> Save draft
                </button>
                {activeStep === "04" ? (
                  <button
                    type="button"
                    onClick={openPreview}
                    disabled={imageProcessing || savingListing}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 bg-primary py-3 text-[12px] font-bold uppercase tracking-[0.16em] text-primary-foreground transition-transform hover:-translate-y-0.5 disabled:opacity-50 sm:w-auto sm:px-8"
                  >
                    <Eye className="h-4 w-4" /> Preview event
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={imageProcessing || savingListing}
                    onClick={goToNextStep}
                    className="inline-flex min-h-11 w-full items-center justify-center bg-primary py-3 text-[12px] font-bold uppercase tracking-[0.16em] text-primary-foreground transition-transform hover:-translate-y-0.5 disabled:opacity-50 sm:w-auto sm:px-8"
                  >
                    Next
                  </button>
                )}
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
