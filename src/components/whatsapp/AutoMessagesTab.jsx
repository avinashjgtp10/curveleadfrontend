import { useEffect, useMemo, useRef, useState } from 'react';
import { Hand, Moon, AlertTriangle } from 'lucide-react';
import { whatsappAPI } from '../../services/api';
import { useToast } from '../ui/Toast';
import { LoadError, Loading, Toggle, useLoad } from './hubUi';
import TemplatePicker from './TemplatePicker';
import WelcomeStatusCard from './WelcomeStatusCard';
import VariableHelp, { UnknownVariables } from './VariableHelp';
import { unknownVariables, fillExamples } from '../../utils/leadVariables';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MAX_LEN = 1000;
// Pre-filled when a message is switched on while empty, so there is always something sensible to edit.
const DEFAULT_AWAY = "Hi {{name}}, thanks for your message! We're closed right now and will reply as soon as we open.";
const DEFAULT_WELCOME = "Hi {{name}}, thanks for your interest! We'll be in touch shortly.";

// One card per automation: icon, title, and the on/off switch in the header so the state is obvious.
const Section = ({ icon: Icon, tint, title, subtitle, checked, onToggle, children }) => (
  <section className="bg-white rounded-2xl border border-gray-100 shadow-sm">
    <header className="flex items-center gap-3 px-5 py-4">
      <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tint}`}><Icon size={19} /></span>
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold text-gray-900 text-sm">{title}</h3>
        <p className="text-xs text-gray-500">{subtitle}</p>
      </div>
      <button type="button" role="switch" aria-checked={checked} aria-label={`${title} on or off`} onClick={() => onToggle(!checked)}
        className={`relative shrink-0 w-11 h-6 rounded-full transition-colors ${checked ? 'bg-green-500' : 'bg-gray-300'}`}>
        <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${checked ? 'translate-x-5' : ''}`} />
      </button>
    </header>
    {checked && <div className="px-5 pb-5 pt-1 space-y-4 border-t border-gray-100">{children}</div>}
  </section>
);

const Note = ({ tone = 'amber', children }) => (
  <p role={tone === 'red' ? 'alert' : undefined}
    className={`flex gap-2 text-xs rounded-xl px-3 py-2 border ${tone === 'red' ? 'text-red-700 bg-red-50 border-red-200' : 'text-amber-800 bg-amber-50 border-amber-200'}`}>
    <AlertTriangle size={14} className="shrink-0 mt-0.5" />{children}
  </p>
);

const MessageBox = ({ id, label, value, onChange, placeholder, error }) => (
  <div>
    <div className="flex items-center justify-between mb-1">
      <label htmlFor={id} className="text-xs font-medium text-gray-600">{label}</label>
      <span className="text-[11px] text-gray-400">{value.length}/{MAX_LEN}</span>
    </div>
    <textarea id={id} value={value} onChange={e => onChange(e.target.value)} rows={3} maxLength={MAX_LEN} placeholder={placeholder}
      className={`w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 ${error ? 'border-red-300' : ''}`} />
    {error && <p role="alert" className="text-xs text-red-600 mt-1">{error}</p>}
    <UnknownVariables items={unknownVariables(value)} />
    {value.trim() && (
      <div className="mt-2 rounded-xl bg-[#e7efe3] p-3">
        <div className="max-w-[85%] bg-white rounded-lg rounded-tl-none px-3 py-2 text-sm text-gray-800 shadow-sm whitespace-pre-wrap break-words">{fillExamples(value)}</div>
      </div>
    )}
  </div>
);

const Help = ({ summary, children }) => (
  <details className="text-xs text-gray-500">
    <summary className="cursor-pointer font-medium text-gray-600 hover:text-gray-800">{summary}</summary>
    <div className="mt-2 leading-relaxed">{children}</div>
  </details>
);

const AutoMessagesTab = () => {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => whatsappAPI.hubGetAutoMessages());
  const [f, setF] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(0);
  const [templates, setTemplates] = useState(null);
  const optins = useLoad(() => whatsappAPI.hubOptIns());
  const baseline = useRef('');

  // Older saves can miss fields (e.g. business-hours days); fill the gaps so the form never crashes on them.
  useEffect(() => {
    if (!data) return;
    const hours = data.business_hours || {};
    const normalised = {
      ...data,
      welcome_message: data.welcome_message || '', welcome_template_name: data.welcome_template_name || '', away_message: data.away_message || '',
      business_hours: { start: '10:00', end: '19:00', days: [1, 2, 3, 4, 5, 6], ...hours, days: Array.isArray(hours.days) ? hours.days : [1, 2, 3, 4, 5, 6] },
    };
    setF(normalised); baseline.current = JSON.stringify(normalised);
  }, [data]);
  useEffect(() => {
    whatsappAPI.getSendableTemplates().then(({ data: t }) => setTemplates(t.templates || [])).catch(() => setTemplates([]));
  }, []);

  const dirty = !!f && JSON.stringify(f) !== baseline.current;

  // Errors block Save; warnings are only shown.
  const { errors, welcomeWarning } = useMemo(() => {
    const errors = {}; let welcomeWarning = '';
    if (!f) return { errors, welcomeWarning };
    const h = f.business_hours;
    if (f.away_enabled) {
      if (!f.away_message.trim()) errors.message = 'Write the away message, or turn the away reply off.';
      if (h.start === h.end) errors.hours = 'Opening and closing time are the same. Pick different times.';
      if (!h.days.length) errors.days = 'Pick at least one business day.';
    }
    if (f.welcome_enabled && !f.welcome_template_name) {
      welcomeWarning = f.welcome_message.trim()
        ? 'Without a template, only leads who already messaged you get this text. New leads get nothing.'
        : 'Pick a template (or write a text) or nothing will be sent.';
    }
    return { errors, welcomeWarning };
  }, [f]);

  if (error) return <LoadError error={error} onRetry={reload} />;
  if (loading || !f) return <Loading />;

  const setHours = (patch) => setF(prev => ({ ...prev, business_hours: { ...prev.business_hours, ...patch } }));
  const toggleDay = (d) => setHours({
    days: f.business_hours.days.includes(d) ? f.business_hours.days.filter(x => x !== d) : [...f.business_hours.days, d].sort(),
  });

  const save = async () => {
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
  const errorCount = Object.keys(errors).length;

  return (
    <div className="space-y-4 pb-28">
      <WelcomeStatusCard where="auto" refreshKey={savedAt} compact />

      <Section icon={Hand} tint="bg-green-50 text-green-600" title="Welcome message"
        subtitle="Greets every new lead right after they’re created." checked={f.welcome_enabled} onToggle={v => setF(prev => ({ ...prev, welcome_enabled: v, welcome_message: v && !prev.welcome_message.trim() && !prev.welcome_template_name ? DEFAULT_WELCOME : prev.welcome_message }))}>
        <div className="pt-3">
          <TemplatePicker id="welcome-template" label="Approved template" templates={templates || []} loading={templates === null}
            value={f.welcome_template_name || ''} onChange={v => setF({ ...f, welcome_template_name: v })} purpose="welcome"
            filter={t => t.variableCount <= 1} samples={['Priya']} optIn={optins.data?.summary}
            emptyLabel="No template (the welcome won't reach new leads)" />
        </div>
        {welcomeWarning && <Note>{welcomeWarning}</Note>}
        <Help summary="Which template can I use?">
          WhatsApp only allows an approved template to someone who hasn’t messaged you yet. A <b>Utility</b> template (e.g. “Thanks for your enquiry, we’ll contact you shortly”)
          goes to leads from your ads and forms. A <b>Marketing</b> template only goes to leads with a recorded opt-in. Use {'{{1}}'} for the lead’s first name.
          If a welcome can’t be sent, the lead’s timeline says why.
        </Help>
        <MessageBox id="welcome-text" label="Text for leads who already messaged you (optional)" value={f.welcome_message}
          onChange={v => setF({ ...f, welcome_message: v })} placeholder="Hi {{name}}, thanks for your interest! We'll be in touch shortly." />
        <Help summary="Details you can use in the text"><VariableHelp /></Help>
      </Section>

      <Section icon={Moon} tint="bg-indigo-50 text-indigo-600" title="Away message"
        subtitle="Replies for you when a lead writes while you’re closed." checked={f.away_enabled} onToggle={v => setF(prev => ({ ...prev, away_enabled: v, away_message: v && !prev.away_message.trim() ? DEFAULT_AWAY : prev.away_message }))}>
        <div className="pt-3">
          <MessageBox id="away-text" label="Message" value={f.away_message} onChange={v => setF({ ...f, away_message: v })} error={errors.message}
            placeholder="Hi {{name}}, we're closed right now. We'll reply first thing when we open at 10am." />
        </div>

        <div>
          <p className="text-xs font-medium text-gray-600 mb-2">Open hours <span className="text-gray-400 font-normal">· {h.timezone}</span></p>
          <div className="flex items-center gap-2 flex-wrap">
            <input type="time" aria-label="Opens at" value={h.start} onChange={e => setHours({ start: e.target.value })} className="px-2 py-1.5 border rounded-lg text-sm" />
            <span className="text-xs text-gray-400">to</span>
            <input type="time" aria-label="Closes at" value={h.end} onChange={e => setHours({ end: e.target.value })} className="px-2 py-1.5 border rounded-lg text-sm" />
          </div>
          {errors.hours && <p role="alert" className="text-xs text-red-600 mt-1.5">{errors.hours}</p>}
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
          {errors.days && <p role="alert" className="text-xs text-red-600 mt-1.5">{errors.days}</p>}
          <p className="text-[11px] text-gray-400 mt-2">Sent at most once every 12 hours per lead. If AI auto-reply is on, this goes out instead of the AI reply.</p>
        </div>
      </Section>

      {dirty && (
        <div className="sticky bottom-3 z-10 flex items-center justify-between gap-3 bg-white/95 backdrop-blur border border-gray-200 rounded-2xl shadow-lg px-4 py-3">
          <span className="text-xs text-amber-700">{errorCount ? 'Fix the highlighted issue to save' : 'Unsaved changes'}</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setF(JSON.parse(baseline.current))} disabled={saving}
              className="px-3.5 py-2 rounded-lg text-sm font-medium text-gray-600 border hover:bg-gray-50 disabled:opacity-50">Discard</button>
            <button type="button" onClick={save} disabled={saving || errorCount > 0}
              className="px-5 py-2 bg-brand-600 text-white rounded-lg text-sm font-semibold hover:bg-brand-700 disabled:opacity-50">
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default AutoMessagesTab;
