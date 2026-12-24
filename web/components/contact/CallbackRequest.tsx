"use client";

import { useEffect, useState } from "react";
import { useCustomerAuth } from "@/context/CustomerAuthContext";
import { trackGa4GenerateLead } from "@/lib/analytics/ga4";

import {
  callbackDateValidationMessage,
  callbackTimeWindows,
  currentLocalDate,
} from "@/lib/callback-preferences";

export default function CallbackRequest() {
  const { customer } = useCustomerAuth();
  const [form, setForm] = useState({
    name: "",
    phone: "",
    date: "",
    time: callbackTimeWindows[0],
    message: "",
    consent: false,
  });

  useEffect(() => {
    if (!customer) return;
    setForm((current) => ({
      ...current,
      name: current.name || customer.fullName || "",
      phone: current.phone || customer.mobileE164 || "",
    }));
  }, [customer]);
  const [submitting, setSubmitting] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const today = currentLocalDate();
  const dateError = form.date ? callbackDateValidationMessage(form.date, today) : "";
  const nameTrimmed = form.name.trim();
  const nameError =
    nameTrimmed && !/^[A-Za-z][A-Za-z\s.'-]{1,79}$/.test(nameTrimmed)
      ? "Please enter a valid full name using letters and spaces."
      : "";
  const phoneDigits = form.phone.replace(/\D/g, "");
  const phoneError =
    form.phone && (phoneDigits.length < 7 || phoneDigits.length > 15 || /^0+$/.test(phoneDigits))
      ? "Please enter a valid mobile or landline number (7–15 digits)."
      : "";

  const update = (key: keyof typeof form, value: string | boolean) =>
    setForm((current) => ({ ...current, [key]: value }));

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!form.consent || Boolean(dateError) || Boolean(phoneError) || Boolean(nameError)) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/public/callback-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          phone: form.phone,
          date: form.date,
          time: form.time,
          message: form.message,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      if (!res.ok || !data.ok) {
        setSubmitError(data.message || "Unable to submit callback request. Please try again.");
        return;
      }
      trackGa4GenerateLead({ source: "callback_request" });
      setSubmittedMessage(
        data.message || "Callback request received! Our travel concierge will reach out shortly."
      );
    } catch {
      setSubmitError("Network error submitting your request. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (submittedMessage) {
    return (
      <div
        role="status"
        className="rounded-[2rem] border border-emerald-300 bg-[#FAF7F1] p-[clamp(2rem,5vw,3rem)] shadow-[0_14px_36px_rgba(91,55,18,.07)] dark:border-emerald-700/50 dark:bg-[#161412] dark:text-[#F5EFEA]"
      >
        <span className="inline-block rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-emerald-800">
          Callback Scheduled
        </span>
        <h2 className="mt-4 font-serif text-3xl tracking-[-.035em] text-[#2A211C] dark:text-white">
          Thank you, {form.name.trim()}.
        </h2>
        <p className="mt-3 text-sm leading-7 text-[#4A413B] dark:text-white/80">
          {submittedMessage}
        </p>
        <p className="mt-2 text-xs text-[#6B5F57] dark:text-white/60">
          Phone: {form.phone}
          {form.date ? ` • Preferred: ${form.date} (${form.time})` : ""}
        </p>
        <button
          type="button"
          onClick={() => {
            setSubmittedMessage(null);
            setForm({
              name: "",
              phone: "",
              date: "",
              time: callbackTimeWindows[0],
              message: "",
              consent: false,
            });
          }}
          className="mt-6 rounded-full border border-[#F36523] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#F36523] transition hover:bg-[#F36523] hover:text-white"
        >
          Submit Another Request
        </button>
      </div>
    );
  }

  return (
    <form
      className="rounded-[2rem] border border-[#e1ceb0] bg-white p-[clamp(2rem,5vw,3rem)] shadow-[0_14px_36px_rgba(91,55,18,.07)] dark:border-white/10 dark:bg-[#161412] dark:text-[#F5EFEA]"
      onSubmit={handleSubmit}
    >
      <h2 className="font-serif text-3xl tracking-[-.035em]">Request a Callback</h2>
      <p className="mt-4 text-sm leading-7 text-[#2A211C] dark:text-white/75">
        Share your number (mobile or landline) and our concierge team will call you back. We are available Monday–Saturday, 10:00 AM–7:00 PM IST.
      </p>
      {submitError && (
        <div role="alert" className="mt-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800">
          {submitError}
        </div>
      )}
      <div className="mt-7 grid gap-5 sm:grid-cols-2">
        <label className="text-sm font-semibold">
          Full Name
          <input
            required
            maxLength={80}
            value={form.name}
            aria-invalid={Boolean(nameError)}
            onChange={(event) => update("name", event.target.value)}
            className="mt-2 min-w-0 w-full rounded-xl border border-[#d8c4a7] px-3 py-3 font-normal dark:border-white/15 dark:bg-white/5"
          />
          {nameError ? <span role="alert" className="mt-2 block text-xs font-normal text-[#a1463c]">{nameError}</span> : null}
        </label>
        <label className="text-sm font-semibold">
          Phone / Mobile Number
          <input
            required
            type="tel"
            maxLength={20}
            placeholder="+91 98765 43210 or landline"
            value={form.phone}
            aria-invalid={Boolean(phoneError)}
            aria-describedby={phoneError ? "contact-callback-phone-error" : undefined}
            onChange={(event) => update("phone", event.target.value)}
            className="mt-2 min-w-0 w-full rounded-xl border border-[#d8c4a7] px-3 py-3 font-normal dark:border-white/15 dark:bg-white/5"
          />
          {phoneError ? (
            <span id="contact-callback-phone-error" role="alert" className="mt-2 block text-xs font-normal text-[#a1463c]">
              {phoneError}
            </span>
          ) : null}
        </label>
        <label className="text-sm font-semibold">
          Preferred date <span className="font-normal text-[#6B5F57] dark:text-white/60">(optional)</span>
          <input
            type="date"
            min={today}
            value={form.date}
            aria-invalid={Boolean(dateError)}
            aria-describedby={dateError ? "contact-callback-date-error" : undefined}
            onChange={(event) => update("date", event.target.value)}
            className="mt-2 min-w-0 w-full rounded-xl border border-[#d8c4a7] px-3 py-3 font-normal dark:border-white/15 dark:bg-white/5"
          />
          {dateError ? (
            <span id="contact-callback-date-error" className="mt-2 block text-xs font-normal text-[#a1463c]">
              {dateError}
            </span>
          ) : null}
        </label>
        <label className="text-sm font-semibold">
          Preferred time <span className="font-normal text-[#6B5F57] dark:text-white/60">(optional)</span>
          <select
            value={form.time}
            onChange={(event) => update("time", event.target.value)}
            className="mt-2 min-w-0 w-full rounded-xl border border-[#d8c4a7] px-3 py-3 font-normal dark:border-white/15 dark:bg-[#161412]"
          >
            {callbackTimeWindows.map((time) => (
              <option key={time}>{time}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="mt-5 block text-sm font-semibold">
        Preferred callback note <span className="font-normal text-[#2A211C] dark:text-white/60">(optional, max 300 chars)</span>
        <textarea
          maxLength={300}
          value={form.message}
          onChange={(event) => update("message", event.target.value)}
          className="mt-2 min-h-24 min-w-0 w-full rounded-xl border border-[#d8c4a7] px-3 py-3 font-normal dark:border-white/15 dark:bg-white/5"
        />
      </label>
      <label className="mt-6 flex gap-3 text-sm leading-6 text-[#2A211C] dark:text-white/80">
        <input
          required
          type="checkbox"
          checked={form.consent}
          onChange={(event) => update("consent", event.target.checked)}
          className="mt-1 size-4"
        />
        I agree that Search My Vacation may use these details to respond to my request, as explained in the{" "}
        <a className="underline" href="/privacy-policy">Privacy Policy</a>.
      </label>
      <button
        type="submit"
        disabled={submitting || !form.consent || Boolean(dateError) || Boolean(phoneError) || Boolean(nameError)}
        className="mt-7 rounded-full bg-[#F36523] px-6 py-3 text-sm font-bold text-white shadow transition hover:bg-[#d95317] disabled:bg-[#cdbca6] disabled:text-[#2A211C]"
      >
        {submitting ? "Submitting Request..." : "Request a Callback →"}
      </button>
    </form>
  );
}
