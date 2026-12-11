import { useEffect, useMemo, useRef, useState } from 'react';
import { Hand, Moon, Clock, AlertTriangle, Check } from 'lucide-react';
import { whatsappAPI } from '../../services/api';
import { useToast } from '../ui/Toast';
import { LoadError, Loading, Toggle, useLoad } from './hubUi';
import TemplatePicker from './TemplatePicker';
import WelcomeStatusCard from './WelcomeStatusCard';
import VariableHelp, { UnknownVariables } from './VariableHelp';
import { unknownVariables, fillExamples } from '../../utils/leadVariables';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MAX_LEN = 1000;

// A section card with an icon badge and an On/Off pill, so each automation reads at a glance.
const Section = ({ icon: Icon, tint, title, subtitle, on, children }) => (
  <section className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
    <header className="flex items-center gap-3 px-5 py-4 border-b border-gray-100">
      <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tint}`}><Icon size={19} /></span>
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold text-gray-900 text-sm">{title}</h3>
        <p className="text-xs text-gray-500">{subtitle}</p>
      </div>
      <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-full ${on ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>{on ? 'On' : 'Off'}</span>
    </header>
    <div className="p-5">{children}</div>
  </section>
);

// How the message will look on the lead's phone, with example details filled in.
const Bubble = ({ text }) => (
  <div className="rounded-xl bg-[#e7efe3] p-3">
    <p className="text-[10px] uppercase tracking-wide text-gray-500 mb-1.5">Preview</p>
    <div className="max-w-[85%] bg-white rounded-lg rounded-tl-none px-3 py-2 text-sm text-gray-800 shadow-sm whitespace-pre-wrap break-words">
      {text ? fillExamples(text) : <span className="text-gray-400">Your message will appear here.</span>}
    </div>
  </div>
);

const Counter = ({ value }) => (
  <span className={`text-[11px] ${value.length > MAX_LEN * 0.9 ? 'text-amber-600' : 'text-gray-400'}`}>{value.length}/{MAX_LEN}</span>
);

const dayRange = (days) => {
  if (!days.length) return 'no days';
  if (days.length === 7) return 'every day';
  return days.map(d => DAYS[d]).join(', ');
};

const AutoMessagesTab = () => {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => whatsappAPI.hubGetAutoMessages());
  const [f, setF] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(0);
  const [templates, setTemplates] = useState(null);
  const optins = useLoad(() => whatsappAPI.hubOptIns());
  const baseline = useRef('');

  useEffect(() => { if (data) { setF(data); baseline.current = JSON.stringify(data); } }, [data]);
  useEffect(() => {
    whatsappAPI.getSendableTemplates().then(({ data: t }) => setTemplates(t.templates || [])).catch(() => setTemplates([]));
  }, []);

  const dirty = !!f && JSON.stringify(f) !== baseline.current;

  // Blocking problems stop Save; warnings are shown but allow it.
  const { errors, warnings } = useMemo(() => {
    const errors = []; const warnings = [];
    if (!f) return { errors, warnings };
    const h = f.business_hours;
    if (f.away_enabled) {
      if (!f.away_message.trim()) errors.push('Write the away message before turning it on.');
      if (h.start === h.end) errors.push('Business hours start and end at the same time, so you would always be "closed". Pick different times.');
      if (!h.days.length) errors.push('Pick at least one business day, otherwise the away message goes out on every message.');
    }
    if (f.welcome_enabled && !f.welcome_template_name && !f.welcome_message.trim()) {
      warnings.push('The welcome message is on, but no template or text is set, so nothing will be sent.');
    } else if (f.welcome_enabled && !f.welcome_template_name) {
      warnings.push('No template chosen: new leads who haven’t messaged you yet won’t get a welcome (WhatsApp only allows an approved template to them).');
    }
    return { errors, warnings };
  }, [f]);

  if (error) return <LoadError error={error} onRetry={reload} />;
  if (loading || !f) return <Loading />;

  const setHours = (patch) => setF(prev => ({ ...prev, business_hours: { ...prev.business_hours, ...patch } }));
  const toggleDay = (d) => setHours({
    days: f.business_hours.days.includes(d) ? f.business_hours.days.filter(x => x !== d) : [...f.business_hours.days, d].sort(),
  });

  const save = async () => {
    if (errors.length) { toast.error(errors[0]); return; }
    setSaving(true);
    try {
      await whatsappAPI.hubSaveAutoMessages(f);
      baseline.current = JSON.stringify(f);
      toast.success('Auto messages saved.');
      setSavedAt(n => n + 1);
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to save'); }
    finally { setSaving(false); }
  };

  const h = f.business_hours;
  const overnight = h.start > h.end;

  return (
    <div className="space-y-4 pb-20">
      <WelcomeStatusCard where="auto" refreshKey={savedAt} />

      <Section icon={Hand} tint="bg-green-50 text-green-600" title="Welcome message"
        subtitle="Greets every new lead right after they’re created." on={f.welcome_enabled}>
        <Toggle checked={f.welcome_enabled} onChange={v => setF({ ...f, welcome_enabled: v })}
          label="Send a welcome message to every new lead" hint="Sent from your shared WhatsApp number." />
        <div className="mt-4">
          <TemplatePicker id="welcome-template" label="Approved template for new leads" templates={templates || []} loading={templates === null}
            value={f.welcome_template_name || ''} onChange={v => setF({ ...f, welcome_template_name: v })} purpose="welcome"
            filter={t => t.variableCount <= 1} samples={['Priya']} optIn={optins.data?.summary}
            emptyLabel="No template (the welcome won't reach new leads)" />
        </div>
        <p className="text-[11px] text-gray-500 mt-2 leading-relaxed">
          A new lead hasn't messaged you yet, and WhatsApp only allows an approved template in that case. Use a <b>Utility</b> template
          (e.g. "Thanks for your enquiry, we'll contact you shortly"): it goes to leads from your ads and forms and to leads you add after
          ticking "customer agreed". A <b>Marketing</b> template only goes to leads with a recorded opt-in. Templates may use {'{{1}}'} for the lead's first name.
          If a welcome can't be sent, the lead's timeline says why.
        </p>
        <div className="flex items-center justify-between mt-4 mb-1">
          <label className="text-xs font-medium text-gray-600" htmlFor="welcome-text">Plain-text welcome (only if the lead has already messaged you)</label>
          <Counter value={f.welcome_message} />
        </div>
        <textarea id="welcome-text" value={f.welcome_message} onChange={e => setF({ ...f, welcome_message: e.target.value })} rows={3} maxLength={MAX_LEN}
          placeholder="Hi {{name}}, thanks for your interest! We'll be in touch shortly."
          className="w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
        <UnknownVariables items={unknownVariables(f.welcome_message)} />
        {f.welcome_message.trim() && <div className="mt-3"><Bubble text={f.welcome_message} /></div>}
        <VariableHelp className="mt-3" />
      </Section>

      <Section icon={Moon} tint="bg-indigo-50 text-indigo-600" title="Away message"
        subtitle="Replies for you when a lead writes while you’re closed." on={f.away_enabled}>
        <Toggle checked={f.away_enabled} onChange={v => setF({ ...f, away_enabled: v })}
          label="Reply automatically outside business hours" hint="Sent at most once every 12 hours per lead." />
        <div className="flex items-center justify-between mt-4 mb-1">
          <label className="text-xs font-medium text-gray-600" htmlFor="away-text">Away message</label>
          <Counter value={f.away_message} />
        </div>
        <textarea id="away-text" value={f.away_message} onChange={e => setF({ ...f, away_message: e.target.value })} rows={3} maxLength={MAX_LEN}
          placeholder="Hi {{name}}, we're closed right now. We'll reply first thing when we open at 10am."
          className="w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
        <UnknownVariables items={unknownVariables(f.away_message)} />
        {f.away_message.trim() && <div className="mt-3"><Bubble text={f.away_message} /></div>}

        <div className="mt-5 pt-4 border-t border-gray-100">
          <p className="text-xs font-semibold text-gray-700 flex items-center gap-1.5 mb-2"><Clock size={14} /> Business hours</p>
          <div className="flex items-center gap-2 flex-wrap">
            <input type="time" aria-label="Opens at" value={h.start} onChange={e => setHours({ start: e.target.value })} className="px-2 py-1.5 border rounded-lg text-sm" />
            <span className="text-xs text-gray-400">to</span>
            <input type="time" aria-label="Closes at" value={h.end} onChange={e => setHours({ end: e.target.value })} className="px-2 py-1.5 border rounded-lg text-sm" />
            <span className="text-xs text-gray-400 ml-2">{h.timezone}</span>
          </div>
          <div className="flex flex-wrap gap-1.5 mt-3" role="group" aria-label="Business days">
            {DAYS.map((d, i) => {
              const on = h.days.includes(i);
              return (
                <button key={d} type="button" onClick={() => toggleDay(i)} aria-pressed={on}
                  className={`w-11 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${on ? 'bg-brand-600 text-white border-brand-600' : 'text-gray-500 hover:bg-gray-50'}`}>
                  {d}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-gray-500 mt-2">
            Open {dayRange(h.days)}, {h.start}–{h.end}{overnight ? ' (runs past midnight)' : ''}. Messages outside this get the away reply.
          </p>
        </div>
        <p className="text-[11px] text-gray-400 mt-3">If AI auto-reply is on, the away message goes out instead of the AI reply for that message.</p>
      </Section>

      {(errors.length > 0 || warnings.length > 0) && (
        <div className="space-y-2">
          {errors.map(m => <p key={m} role="alert" className="flex gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5"><AlertTriangle size={14} className="shrink-0 mt-0.5" />{m}</p>)}
          {warnings.map(m => <p key={m} className="flex gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5"><AlertTriangle size={14} className="shrink-0 mt-0.5" />{m}</p>)}
        </div>
      )}

      <div className="sticky bottom-3 z-10 flex items-center justify-between gap-3 bg-white/95 backdrop-blur border border-gray-200 rounded-2xl shadow-lg px-4 py-3">
        <span className={`text-xs flex items-center gap-1.5 ${dirty ? 'text-amber-700' : 'text-gray-400'}`}>
          {dirty ? 'You have unsaved changes' : <><Check size={14} /> All changes saved</>}
        </span>
        <div className="flex items-center gap-2">
          {dirty && <button type="button" onClick={() => setF(JSON.parse(baseline.current))} disabled={saving}
            className="px-3.5 py-2 rounded-lg text-sm font-medium text-gray-600 border hover:bg-gray-50 disabled:opacity-50">Discard</button>}
          <button type="button" onClick={save} disabled={saving || !dirty || errors.length > 0}
            className="px-5 py-2 bg-brand-600 text-white rounded-lg text-sm font-semibold hover:bg-brand-700 disabled:opacity-50">
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AutoMessagesTab;
