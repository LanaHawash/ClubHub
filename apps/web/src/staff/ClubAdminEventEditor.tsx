import { useEffect, useRef, useState } from "react";
import { Award, Check, Globe2, ImagePlus, Lock, Minus, Plus, Trash2, Users } from "lucide-react";
import { createEvent, saveEvent, submitEvent, uploadEventImage, EventApiError, getManagedEvent } from "../api/events";
import type { ManagementEvent } from "../api/events.types";
import { getEventAcademicOptions, type EventFacultyGroup } from "../api/eventAcademics";
import { createEditorForm, toEventContent, EVENT_CATEGORIES, type EventEditorForm } from "../utils/eventEditorForm";
import { validateEventEditor } from "../utils/eventEditorValidation";
import { Btn, Empty, Field, PageHead, Panel } from './EventAdminUI'
import { cx, inputCls } from '../utils/uiStyles'
import {
  CERTIFICATE_FIELD_LIMITS as certificateLimits,
  createDefaultCertificateConfiguration,
  normalizeCertificateConfigurationInput,
  validateCertificateConfigurationInput,
} from '../utils/eventCertificateConfiguration'
import { useConfirmation } from '../components/ConfirmationProvider'
import EventCertificatePreview from './EventCertificatePreview'
import CertificateAppearanceFields from './CertificateAppearanceFields'
import CertificatePersonFields from './CertificatePersonFields'


const CERTIFICATE_CONTENT_FIELDS = [
  ['title', 'Certificate title'],
  ['presentedToLabel', 'Presented-to label'],
  ['description', 'Recognition message (optional)'],
  ['hostingInstitution', 'Hosting institution (optional)'],
  ['preparedBy', 'Prepared by (optional)'],
] as const

const FAC_TINT = [
  { body: "bg-lilac/25", head: "bg-lilac/50" },
  { body: "bg-mint/30", head: "bg-mint/60" },
  { body: "bg-butter/30", head: "bg-butter/60" },
  { body: "bg-rose-soft/40", head: "bg-rose-soft/80" },
  { body: "bg-paper-2", head: "bg-ink/10" },
];
const img = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&q=80&w=1200`;
const IMAGES = {
  campus: img("photo-1613687969216-40c7b718c025"),
  social: img("photo-1781583716707-26ec9170ca0d"),
  fair: img("photo-1781039229695-2f29da1efd6c"),
  hack: img("photo-1631350397792-8e0c2de5b637"),
  lab: img("photo-1719159381981-1327b22aff9b"),
  stage: img("photo-1503095396549-807759245b35"),
  curtain: img("photo-1514306191717-452ec28c7814"),
  robot: img("photo-1532186773960-85649e5cb70b"),
  robot2: img("photo-1784821856280-401b76b03266"),
};

type Props = { accessToken: string; clubId: string; clubName: string; existing?: ManagementEvent; onBack: () => void; onSaved: (event: ManagementEvent) => void };
const isUnlimited = (f: EventEditorForm) => f.capacity === 0;
export default function ClubAdminEventEditor({ accessToken, clubId, clubName, existing, onBack, onSaved }: Props) {
  const confirmAction = useConfirmation()
  const [f, setF] = useState(() => createEditorForm(existing));
  const [certificateConfiguration, setCertificateConfiguration] =
  useState(createDefaultCertificateConfiguration);
  const certificateErrors =
  validateCertificateConfigurationInput(
    certificateConfiguration,
  );
  const [saved, setSaved] = useState(existing);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState<ManagementEvent | null>(null);
  const [academics, setAcademics] = useState<EventFacultyGroup[]>([]);
  const [academicError, setAcademicError] = useState("");
  const [restricted, setRestricted] = useState(() => !!(f.eligibility.faculties.length || f.eligibility.majors.length));
  const [errs, setErrs] = useState<Record<string,string>>({});
  const [imgErr, setImgErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  useEffect(() => {
    const c = new AbortController();
    getEventAcademicOptions(c.signal).then(data => { if (!c.signal.aborted) setAcademics(data); }).catch(e => { if (!c.signal.aborted) setAcademicError(e instanceof Error ? e.message : "Unable to load academic options."); });
    return () => c.abort();
  }, []);
  const el = f.eligibility;
  const paid = f.paid;
  const set = <K extends keyof EventEditorForm>(k: K, v: EventEditorForm[K]) => setF(x => ({...x, [k]: v}));
  const setEl = (p: Partial<typeof el>) => setF(x => ({...x, eligibility: {...x.eligibility, ...p}}));
  const toggle = (list: string[], v: string) => list.includes(v) ? list.filter(x => x !== v) : [...list, v];
  const st = saved?.status ?? "DRAFT";
  const published = st === "PUBLISHED";
  const primary = st === "PENDING_APPROVAL" || st === "AWAITING_COLLABORATORS" ? "Save changes" : "Submit for approval";
  const rules = [...academics.filter(a => el.faculties.includes(a.id)).map(a => a.name), ...academics.flatMap(a => a.majors).filter(m => el.majors.includes(m.id)).map(m => m.name), ...(el.membersOnly ? ["Participating club members only"] : [])];
  const save = async (submit: boolean) => {
    if (lock.current || conflict || (saved && !saved.permissions.canEdit)) return;
    const errors = validateEventEditor(f, submit);
    if (submit && f.registrationRequired && restricted && !el.faculties.length && !el.majors.length) errors.academics = "Select at least one faculty or major, or choose Any major.";
    setErrs(errors);
   if (Object.keys(errors).length) return;

if (!saved && f.registrationRequired && f.certificate) {
  const certificateErrors =
    validateCertificateConfigurationInput(
      certificateConfiguration,
    );

  if (Object.keys(certificateErrors).length > 0) {
    setError(Object.values(certificateErrors).join(" · "));
    return;
  }
}

lock.current = true; setBusy(true); setError("");
    let current = saved;
    try {
    const content = toEventContent(f);

current = current
  ? await saveEvent(
      accessToken,
      current.id,
      {
        ...content,
        expectedRevision: current.revision,
      },
    )
  : await createEvent(
      accessToken,
      {
        ...content,
        organizerClubId: clubId,

        ...(content.issuesCertificate
          ? {
              certificateConfiguration:
                normalizeCertificateConfigurationInput(
                  certificateConfiguration,
                ),
            }
          : {}),
      },
    );
      setSaved(current);
      if (submit && current.status !== "PENDING_APPROVAL" && current.status !== "AWAITING_COLLABORATORS") {
        if (!current.permissions.canSubmit) { setError([...current.submissionErrors, ...current.blockers].join(" · ") || "Draft saved. Resolve submission requirements before submitting."); return; }
        current = await submitEvent(accessToken, current.id, current.revision);
        setSaved(current);
      }
      onSaved(current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save event.");
      if (cause instanceof EventApiError && cause.status === 409 && current) {
        try { setConflict(await getManagedEvent(accessToken, current.id)); } catch { setError("The event changed. Return to events and reopen it before saving again."); }
      }
    } finally { lock.current = false; setBusy(false); }
  };
  const isUpload = !!f.image && !Object.values(IMAGES).includes(f.image);
  const onFile = async (file?: File) => {
    if (!file || lock.current) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { setImgErr("Use a JPG, PNG or WebP image."); return; }
    if (file.size > 5 * 1024 * 1024) { setImgErr("That file is over 5 MB. Pick a smaller image."); return; }
    lock.current = true; setUploading(true); setImgErr(null);
    try { const result = await uploadEventImage(accessToken, clubId, file); set("image", result.url); }
    catch (cause) { setImgErr(cause instanceof Error ? cause.message : "Unable to upload image."); }
    finally { lock.current = false; setUploading(false); }
  };
  const fmtDate = (value: string) => value ? new Date(value.slice(0,10)+"T00:00:00Z").toLocaleDateString("en-GB", {timeZone:"UTC", day:"numeric", month:"short",year:"numeric"}) : "Date TBA";
  if (saved && !saved.permissions.canEdit) return <Empty title="This event can no longer be edited" body="Event content is read-only." action={<Btn onClick={onBack}>Back</Btn>} />;
  return (
    <>
      <button onClick={onBack} disabled={busy || uploading} className="mb-5 text-sm font-semibold text-ink-2 hover:text-ink">← Back</button>
      <PageHead eyebrow={existing ? "Edit event" : "New event"} title={existing ? existing.title : <>Post an <em className="text-rose">event</em></>} sub="Fill in the details and constraints. New events need approval from all required supervisors and the Deanship before students can see them." />

      <fieldset disabled={busy || uploading || !!conflict} className="min-w-0 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <Panel title="Basics">
            <div className="space-y-4">
              <Field label="Title" err={errs.title}><input className={inputCls} value={f.title} onChange={(e) => set("title", e.target.value)} maxLength={70} /></Field>
              <Field label="Description" err={errs.blurb} hint="Shown to students on the event card.">
                <textarea className={inputCls + " min-h-28"} value={f.blurb} onChange={(e) => set("blurb", e.target.value)} />
              </Field>
              <div>
                <span className="mb-1.5 block text-sm font-semibold">Type</span>
                <div className="flex flex-wrap gap-2">
                  {EVENT_CATEGORIES.map(([t, label]) => <button key={t} type="button" aria-pressed={f.type === t} onClick={() => set("type", t)} className={cx("rounded-full px-4 py-2 text-sm font-semibold transition", f.type === t ? "bg-ink text-paper" : "border border-ink/20 hover:bg-ink/10")}>{label}</button>)}
                </div>
              </div>
              <div>
                <span className="mb-1.5 block text-sm font-semibold">Cover image</span>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
                  {isUpload ? (
                    <div className="relative aspect-[4/3] overflow-hidden rounded-xl ring-2 ring-ink ring-offset-2">
                      <img src={f.image} alt="Your uploaded cover" className="size-full object-cover" />
                      <span className="absolute left-1 top-1 rounded-full bg-ink px-2 py-0.5 text-[10px] font-semibold text-paper">Yours</span>
                      <button type="button" aria-label="Remove uploaded photo" onClick={() => set("image", "")} className="absolute bottom-1 right-1 grid size-7 place-items-center rounded-full bg-card/95 hover:bg-ink hover:text-paper"><Trash2 size={13} /></button>
                    </div>
                  ) : null}
                  <button type="button" onClick={() => fileRef.current?.click()} className="grid aspect-[4/3] place-items-center rounded-xl border-2 border-dashed border-ink/30 p-2 text-center text-xs font-semibold text-ink-2 transition hover:border-ink hover:text-ink">
                    <span><ImagePlus size={20} className="mx-auto mb-1" />{uploading ? "Uploading…" : isUpload ? "Replace photo" : "Upload from your computer"}</span>
                  </button>
                  {Object.entries(IMAGES).map(([k, url]) => (
                    <button key={k} type="button" aria-pressed={f.image === url} aria-label={k} onClick={() => set("image", url)} className={cx("relative aspect-[4/3] overflow-hidden rounded-xl ring-offset-2 transition", f.image === url ? "ring-2 ring-ink" : "opacity-70 hover:opacity-100")}>
                      <img src={url} alt="" className="size-full object-cover" />
                      {f.image === url && <span className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-ink text-paper"><Check size={12} /></span>}
                    </button>
                  ))}
                </div>
                {imgErr ? <p role="alert" className="mt-2 text-sm font-medium text-[#6e1630]">{imgErr}</p> : <p className="mt-2 text-xs text-ink-2">Choose an illustrative cover or upload your own. JPG, PNG or WebP up to 5 MB; wide photos work best.</p>}
              </div>
            </div>
          </Panel>

          <Panel title="When and where">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Starts" err={errs.date}><input type="datetime-local" className={inputCls} value={f.date} onChange={(e) => set("date", e.target.value)} /></Field>
              <Field label="Registration closes" err={errs.deadline}><input type="datetime-local" disabled={!f.registrationRequired} className={inputCls} value={f.deadline} onChange={(e) => set("deadline", e.target.value)} /></Field>
              <Field label="Ends (optional)" err={errs.end}><input type="datetime-local" className={inputCls} value={f.end} onChange={e => setF(x => ({...x, end:e.target.value, endDate: ""}))} /></Field>
              <Field label="End date only (optional)" err={errs.endDate}><input type="date" disabled={!!f.end} className={inputCls} value={f.end ? f.end.slice(0,10) : f.endDate} onChange={e => set("endDate", e.target.value)} /></Field>
              <div className="sm:col-span-2">
                <span className="mb-1.5 block text-sm font-semibold">Format</span>
                <div className="grid grid-cols-2 gap-2">
                  {([[false, "In person"], [true, "Online"]] as const).map(([v, l]) => (
                    <button key={l} type="button" aria-pressed={!!f.online === v} onClick={() => setF(x => ({...x, online:v, registrationRequired:v || x.registrationRequired, meetingLink:v ? x.meetingLink : ""}))} className={cx("rounded-2xl border-2 p-3 text-sm font-semibold transition", !!f.online === v ? "border-ink bg-paper" : "border-ink/15 hover:border-ink/40")}>{l}</button>
                  ))}
                </div>
              </div>
              <Field label={f.online ? "Platform" : "Location"} err={errs.location}><input className={inputCls} placeholder={f.online ? "Zoom" : "Lab 3.12, Engineering Block"} value={f.location} onChange={(e) => set("location", e.target.value)} /></Field>
              {f.online && <Field label="Meeting link (optional now)" err={errs.meetingLink} hint="Registered students will receive it when registration and notifications are connected."><input className={inputCls} placeholder="https://zoom.us/j/…" value={f.meetingLink ?? ""} onChange={(e) => set("meetingLink", e.target.value)} /></Field>}
            </div>
          </Panel>

<Panel title="Seats and fee">
  <label className="mb-4 flex items-center gap-3 rounded-2xl bg-paper p-4">
    <input
      type="checkbox"
      className="size-5 accent-[var(--color-plum)]"
      checked={f.registrationRequired}
      disabled={f.online}
      onChange={e => {
        const checked = e.target.checked;

        setF(x => ({
          ...x,
          registrationRequired: checked,
          ...(checked ? {} : {
            paid: false,
            memberFee: "0",
            nonMemberFee: "0",
            certificate: false,
            eligibility: {
              faculties: [],
              majors: [],
              membersOnly: false
            }
          })
        }));

        if (!checked) setRestricted(false);
      }}
    />

    <span className="font-semibold">
      Registration required
    </span>
  </label>

  {errs.registrationRequired && (
    <p role="alert" className="text-sm text-rose">
      {errs.registrationRequired}
    </p>
  )}

  <fieldset
    disabled={!f.registrationRequired}
    className="min-w-0 disabled:opacity-50"
  >
    <div className="grid gap-4 sm:grid-cols-2">

      <Field
        label="Seats available"
        err={errs.capacity}
      >
        <div className="mb-2 inline-flex rounded-full border border-ink/15 p-0.5 text-sm font-semibold">
          {([
            ["Limited", false],
            ["Unlimited", true]
          ] as const).map(([t, u]) => (
            <button
              key={t}
              type="button"
              aria-pressed={isUnlimited(f) === u}
              onClick={() => set("capacity", u ? 0 : 50)}
              className={
                "rounded-full px-4 py-1.5 transition " +
                (isUnlimited(f) === u
                  ? "bg-ink text-paper"
                  : "text-ink-2")
              }
            >
              {t}
            </button>
          ))}
        </div>

        {isUnlimited(f) ? (
          <p className="rounded-xl bg-paper-2/60 px-4 py-3 text-sm text-ink-2">
            Anyone eligible can register. No seat limit.
          </p>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Fewer seats"
              onClick={() =>
                set("capacity", Math.max(1, f.capacity - 5))
              }
              className="grid size-11 shrink-0 place-items-center rounded-full border border-ink/20 hover:bg-ink hover:text-paper"
            >
              <Minus size={16} />
            </button>

            <input
              type="number"
              min={1}
              className={inputCls + " !w-20 min-w-0 text-center font-mono"}
              value={f.capacity}
              onChange={e =>
                set("capacity", Math.max(1, Math.round(Number(e.target.value))))
              }
            />

            <button
              type="button"
              aria-label="More seats"
              onClick={() => set("capacity", f.capacity + 5)}
              className="grid size-11 shrink-0 place-items-center rounded-full border border-ink/20 hover:bg-ink hover:text-paper"
            >
              <Plus size={16} />
            </button>
          </div>
        )}
      </Field>

      <div className="min-w-0">
        <span className="mb-1.5 block text-sm font-semibold">
          Fee
        </span>

        <div className="grid grid-cols-2 gap-2">
          {([
            [false, "Free"],
            [true, "Paid"]
          ] as const).map(([v, l]) => (
            <button
              key={l}
              type="button"
              aria-pressed={paid === v}
              onClick={() =>
                setF(x => ({
                  ...x,
                  paid: v,
                  memberFee: v
                    ? Number(x.memberFee) > 0
                      ? x.memberFee
                      : "5"
                    : "0",
                  nonMemberFee: v
                    ? Number(x.nonMemberFee) > 0
                      ? x.nonMemberFee
                      : "5"
                    : "0"
                }))
              }
              className={cx(
                "rounded-2xl border-2 p-3 text-sm font-semibold transition",
                paid === v
                  ? "border-ink bg-paper"
                  : "border-ink/15 hover:border-ink/40"
              )}
            >
              {l}
            </button>
          ))}
        </div>

        {paid && (
          <div
            className={cx(
              "mt-3 grid gap-3",
              el.membersOnly ? "grid-cols-1" : "grid-cols-2"
            )}
          >
            {([
              "memberFee",
              ...(!el.membersOnly ? ["nonMemberFee"] : [])
            ] as ("memberFee" | "nonMemberFee")[]).map(key => (
              <div key={key} className="anim-rise min-w-0">
                <Field
                  label={
                    key === "memberFee"
                      ? "Member fee"
                      : "Non-member fee"
                  }
                  err={errs[key]}
                >
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Decrease fee by 5"
                      onClick={() =>
                        set(key, String(Math.max(0, Number(f[key] || 0) - 5)))
                      }
                      className="grid size-7 shrink-0 place-items-center rounded-full border border-ink/20 hover:bg-ink hover:text-paper"
                    >
                      <Minus size={13} />
                    </button>

                    <div className="relative min-w-0 flex-1">
                    <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-2"
                    >
                        ₪
                    </span>

                    <input
                        type="number"
                        min={0}
                        step="1.00"
                        className={
                        inputCls +
                        " !pl-5 !pr-1 !py-2 min-w-0 text-center font-mono"
                        }
                        value={f[key]}
                        onChange={e => set(key, e.target.value)}
                    />
                    </div>

                    <button
                      type="button"
                      aria-label="Increase fee by 5"
                      onClick={() =>
                        set(key, String(Number(f[key] || 0) + 5))
                      }
                      className="grid size-7 shrink-0 place-items-center rounded-full border border-ink/20 hover:bg-ink hover:text-paper"
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                </Field>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  </fieldset>
</Panel>

          <Panel title="Certificate">
            <fieldset disabled={!f.registrationRequired} className="disabled:opacity-50">
            <div className="grid grid-cols-2 gap-2">
              {([[false, "No certificate", "Meetings, exhibitions, socials"], [true, "Issues a certificate", "Workshops, courses, sessions"]] as const).map(([v, t, sub]) => (
                <button key={t} type="button" aria-pressed={!!f.certificate === v} onClick={() => set("certificate", v)} className={cx("rounded-2xl border-2 p-4 text-left transition", !!f.certificate === v ? "border-ink bg-paper" : "border-ink/15 hover:border-ink/40")}>
                  <Award size={20} className="mb-2 text-rose" /><p className="font-semibold">{t}</p><p className="text-xs text-ink-2">{sub}</p>
                </button>
              ))}
            </div>
            <p className="mt-3 text-sm text-ink-2">
             {!f.certificate
  ? "Certificates and certificate-related attendance recording are not enabled."
  : f.online
    ? "Authorized event administrators record attendance manually. The primary administrator finalizes attendance before issuing certificates."
    : "Confirmed participants receive an invitation with a QR code and short code. Attendance must be recorded using a valid invitation credential before finalization."}
            </p>
            </fieldset>
            {!saved && f.registrationRequired && f.certificate && (
              <div className="mt-6 min-w-0 space-y-5 border-t border-ink/10 pt-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-3xl leading-none">Design the certificate</h3>
                    <p className="mt-1 text-sm text-ink-2">Save the event to keep this design for attendees and organizers.</p>
                  </div>
                  <Btn
                    type="button"
                    v="ghost"
                    className="min-h-11"
                    disabled={busy}
                   onClick={async () => {
  if (
    await confirmAction('Your words, colours and style for this certificate are removed.', {
    kind: 'care',
    character: 'writer',
    title: 'Back to the standard design?',
    cancelLabel: 'Keep my design',
    confirmLabel: 'Start again',
  })
  ) {
    setCertificateConfiguration(
      createDefaultCertificateConfiguration(),
    )
  }
}}
                  >
                    Reset to standard design
                  </Btn>
                </div>

                <CertificateAppearanceFields
                  configuration={certificateConfiguration}
                  onChange={setCertificateConfiguration}
                  disabled={busy}
                  errors={certificateErrors}
                />

                <fieldset
                  disabled={busy}
                  className="min-w-0 space-y-4"
                >
                  <legend className="mb-2 text-sm font-semibold">
                    Certificate content
                  </legend>

                  {CERTIFICATE_CONTENT_FIELDS.map(([key, label]) => {
                    const props = {
                      className: inputCls,
                      maxLength: certificateLimits[key],
                      value: certificateConfiguration[key] ?? '',
                      required:
                        key === 'title' ||
                        key === 'presentedToLabel',
                    }

                    return (
                      <Field
                        key={key}
                        label={label}
                        err={certificateErrors[key]}
                      >
                        {key === 'description' ? (
                          <textarea
                            {...props}
                            dir="auto"
                            rows={4}
                          className={cx(inputCls, "min-h-20 resize-y")}
                            onChange={event =>
                              setCertificateConfiguration(previous => ({
                                ...previous,
                                description: event.target.value,
                              }))
                            }
                          />
                        ) : (
                          <input
                            {...props}
                            dir="auto"
                            onChange={event =>
                              setCertificateConfiguration(previous => ({
                                ...previous,
                                [key]: event.target.value,
                              }))
                            }
                          />
                        )}
                      </Field>
                    )
                  })}

                  <label className="flex items-center gap-2 text-sm font-semibold">
                    <input
                      type="checkbox"
                      className="size-5 accent-[var(--color-plum)]"
                      checked={certificateConfiguration.showEventDate}
                      onChange={event =>
                        setCertificateConfiguration(previous => ({
                          ...previous,
                          showEventDate: event.target.checked,
                        }))
                      }
                    />
                    Show event date
                  </label>
                </fieldset>

                <CertificatePersonFields
                  fieldPrefix="presenter"
                  label="Presenter"
                  value={certificateConfiguration.presenter}
                  onChange={presenter =>
                    setCertificateConfiguration(previous => ({
                      ...previous,
                      presenter,
                    }))
                  }
                  disabled={busy}
                  errors={certificateErrors}
                />

                <CertificatePersonFields
                  fieldPrefix="signOff"
                  label="Authorized sign-off"
                  value={certificateConfiguration.signOff}
                  onChange={signOff =>
                    setCertificateConfiguration(previous => ({
                      ...previous,
                      signOff,
                    }))
                  }
                  disabled={busy}
                  errors={certificateErrors}
                />

                <EventCertificatePreview
                  configuration={certificateConfiguration}
                  event={{ title: f.title, club: { name: clubName }, startDate: f.date.slice(0, 10) || null, startsAt: null }}
                />
                <p className="text-sm text-ink-2">
                  The official PDF preview will be available in event details after saving.
                </p>
              </div>
            )}
          </Panel>
          <Panel title="Who can register">
            <fieldset disabled={!f.registrationRequired} className="disabled:opacity-50">
            <div className="grid grid-cols-2 gap-2">
              <button type="button" aria-pressed={!restricted} onClick={() => { setRestricted(false); setEl({ faculties: [], majors: [] }); }} className={cx("rounded-2xl border-2 p-4 text-left transition", !restricted ? "border-ink bg-paper" : "border-ink/15 hover:border-ink/40")}>
                <Globe2 size={20} className="mb-2 text-rose" /><p className="font-semibold">Any major</p><p className="text-xs text-ink-2">Open to every student</p>
              </button>
              <button type="button" aria-pressed={restricted} onClick={() => setRestricted(true)} className={cx("rounded-2xl border-2 p-4 text-left transition", restricted ? "border-ink bg-paper" : "border-ink/15 hover:border-ink/40")}>
                <Lock size={20} className="mb-2 text-rose" /><p className="font-semibold">Specific majors</p><p className="text-xs text-ink-2">Choose who is eligible</p>
              </button>
            </div>
            {restricted && (
              <div className="anim-rise mt-5 space-y-4">
                {academicError && <p role="alert" className="text-rose">{academicError}</p>}
                {!academics.length && !academicError && <p role="status">Loading faculties…</p>}
                {errs.academics && <p role="alert" className="text-rose">{errs.academics}</p>}
                {academics.map(({id: fac, name, majors}, fi) => {
                  const whole = el.faculties.includes(fac);
                  const count = whole ? majors.length : majors.filter((m) => el.majors.includes(m.id)).length;
                  const tint = FAC_TINT[fi % FAC_TINT.length];
                  return (
                    <section key={fac} className={cx("overflow-hidden rounded-3xl border-2 transition", whole ? "border-ink" : "border-transparent", tint.body)}>
                      <header className={cx("flex flex-wrap items-center justify-between gap-3 px-4 py-3", tint.head)}>
                        <div className="min-w-0">
                          <p className="font-display text-2xl leading-none">{name}</p>
                          <p className="mt-1 text-xs font-semibold text-ink-2">{whole ? `All ${majors.length} majors` : count ? `${count} of ${majors.length} majors` : `${majors.length} majors`}</p>
                        </div>
                        <button type="button" aria-pressed={whole} onClick={() => setEl({ faculties: toggle(el.faculties, fac), majors: el.majors.filter((m) => !majors.some(major => major.id === m)) })} className={cx("inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold transition", whole ? "bg-ink text-paper" : "bg-card hover:bg-ink hover:text-paper")}>
                          {whole && <Check size={14} />} {whole ? "Whole faculty" : "Select all"}
                        </button>
                      </header>
                      <div className="flex flex-wrap gap-2 p-4">
                        {majors.map((m) => {
                          const on = whole || el.majors.includes(m.id);
                          return (
                            <button key={m.id} type="button" disabled={whole} aria-pressed={on} onClick={() => setEl({ majors: toggle(el.majors, m.id) })} className={cx("inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold transition", on ? "bg-ink text-paper" : "bg-card hover:ring-2 hover:ring-ink/40", whole && "cursor-default")}>
                              {on && <Check size={13} />} {m.name}
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
            <label className="mt-5 flex cursor-pointer items-center gap-3 rounded-2xl bg-paper p-4">
              <input type="checkbox" className="size-5 accent-[var(--color-plum)]" checked={el.membersOnly} onChange={(e) => setEl({ membersOnly: e.target.checked })} />
              <span><span className="block font-semibold">Members of {clubName} or accepted collaborating clubs only</span><span className="text-xs text-ink-2">Non-members see the event but cannot register.</span></span>
            </label>
            </fieldset>
          </Panel>
        </div>

        <aside className="lg:sticky lg:top-8 lg:self-start">
          <Panel title="Summary">
            {f.image ? <img src={f.image} alt="" className="mb-4 h-32 w-full rounded-2xl object-cover" /> : <div className="mb-4 grid h-32 place-items-center rounded-2xl bg-paper-2 text-ink-2"><ImagePlus size={24} /></div>}
            <p className="font-display text-3xl leading-tight">{f.title || "Untitled event"}</p>
            <p className="mt-1 text-sm text-ink-2">{fmtDate(f.date)}{f.online ? " · Online" : f.location ? " · " + f.location : ""}</p>
            <ul className="mt-4 space-y-2 border-t border-ink/10 pt-4 text-sm">
              <li className="flex items-center gap-2"><Users size={15} className="text-rose" /> {!f.registrationRequired ? "No registration required" : isUnlimited(f) ? "Unlimited seats" : f.capacity + " seats"}, {paid ? `Members: ${f.memberFee} ILS${el.membersOnly ? "" : ` · Nonmembers: ${f.nonMemberFee} ILS`}` : "free"}</li>
              <li className="flex items-center gap-2"><Award size={15} className="text-rose" /> {f.certificate ? (f.online ? "Certificate, manual attendance" : "Certificate, QR check-in") : "No certificate"}</li>
              <li className="flex items-center gap-2"><Lock size={15} className="text-rose" /> {rules.length ? rules.join(" · ") : "Any student can register"}</li>
              {paid && f.registrationRequired && !isUnlimited(f) && <li className="text-ink-2">Full house: {f.capacity * Number(f.memberFee || 0)}{!el.membersOnly ? `–${f.capacity * Number(f.nonMemberFee || 0)}` : ""} ILS (depending on membership).</li>}
            </ul>
            <div className="mt-5 space-y-2">
              <Btn className="w-full" size="lg" onClick={() => void save(st !== "PENDING_APPROVAL" && st !== "AWAITING_COLLABORATORS")}>{busy ? "Saving…" : primary}</Btn>
              {!published && st !== "PENDING_APPROVAL" && st !== "AWAITING_COLLABORATORS" && <Btn className="w-full" v="ghost" onClick={() => void save(false)}>Save as draft</Btn>}
            </div>
            {error && <p role="alert" className="mt-3 text-sm text-rose">{error}</p>}
            {(st === "PENDING_APPROVAL" || st === "AWAITING_COLLABORATORS") && <p className="mt-3 text-sm text-ink-2">Changing the proposal resets current approvals and collaboration consent.</p>}
            {Object.keys(errs).length > 0 && <p role="alert" className="mt-3 text-sm font-medium text-[#6e1630]">Fix the highlighted fields to continue.</p>}
          </Panel>
        </aside>
      </fieldset>
      {conflict && <Panel title="Event changed" className="mt-6"><p role="alert">Your unsaved edits are preserved above. The server is now at revision {conflict.revision}. Reload the server version before continuing.</p><Btn className="mt-3" onClick={() => { setSaved(conflict); const next = createEditorForm(conflict); setF(next); setRestricted(!!(next.eligibility.faculties.length || next.eligibility.majors.length)); setConflict(null); setError(""); setErrs({}); }}>Discard local edits and reload</Btn></Panel>}
    </>
  );
}
