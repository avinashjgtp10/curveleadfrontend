import { useEffect, useRef, useState } from 'react';
import { whatsappAPI } from '../../services/api';
import { useToast } from '../ui/Toast';
import { Upload, FileText, Trash2, Sparkles, Paperclip, GraduationCap, MessageSquareText, ChevronDown } from 'lucide-react';
import { Empty, LoadError, Loading, fmtDateTime, useLoad } from './hubUi';

const SHARE_FILE_ACTIONS = [
  { key: 'send_demo', label: 'Demo video / images', hint: 'Sent when a lead is interested and would benefit from seeing it.' },
  { key: 'send_pricing', label: 'Pricing brochure', hint: 'Sent when a lead is ready for pricing details.' },
];

// The three that matter most are always open; the rest sit under "More options" so the page isn't a wall of boxes.
const MAIN_FIELDS = [
  { key: 'about', label: 'About the business', rows: 3, placeholder: 'What you do, where you are, who your customers are.' },
  { key: 'services_prices', label: 'Services and prices', rows: 4, placeholder: 'Hair spa — ₹1,500\nBridal makeup — from ₹15,000\nOffers this month: …' },
  { key: 'faqs', label: 'FAQs', rows: 4, placeholder: 'Q: Do you take walk-ins?\nA: Yes, but appointments get priority.\nQ: Timings?\nA: 10am–8pm, Mon–Sat.' },
];
const MORE_FIELDS = [
  { key: 'tone', label: 'Tone and style', rows: 2, placeholder: 'Short, warm, Hinglish-friendly. Use the customer\'s name. One question at a time.' },
  { key: 'goal', label: 'Main goal', rows: 2, placeholder: 'Get the customer to book a visit this week. Offer two time slots.' },
  { key: 'never_say', label: 'Never say or promise', rows: 2, placeholder: 'Never quote a price not listed above. Never promise results or discounts.' },
  { key: 'handoff_rules', label: 'Hand off to a human when', rows: 2, placeholder: 'They ask for a discount, complain, want to reschedule, or are ready to pay.' },
  { key: 'example_chats', label: 'Example conversations', rows: 5, placeholder: 'Customer: Hi, price for bridal makeup?\nYou: Hi Priya! Bridal starts at ₹15,000 and includes … Which date is the wedding?' },
];
const FIELDS = [...MAIN_FIELDS, ...MORE_FIELDS];

const Card = ({ icon: Icon, tint, title, subtitle, right, children }) => (
  <section className="bg-white rounded-2xl border border-gray-100 shadow-sm">
    <header className="flex items-center gap-3 px-5 py-4">
      <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tint}`}><Icon size={19} /></span>
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold text-gray-900 text-sm">{title}</h3>
        {subtitle && <p className="text-xs text-gray-500">{subtitle}</p>}
      </div>
      {right}
    </header>
    {children && <div className="px-5 pb-5 pt-1 border-t border-gray-100">{children}</div>}
  </section>
);

const Field = ({ f, value, onChange }) => (
  <div>
    <label htmlFor={`ai-${f.key}`} className="block text-xs font-medium text-gray-600 mb-1">{f.label}</label>
    <textarea id={`ai-${f.key}`} value={value} rows={f.rows} maxLength={4000} onChange={e => onChange(e.target.value)} placeholder={f.placeholder}
      className="w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
  </div>
);

const AiAutoReplyTab = () => {
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(() => whatsappAPI.hubGetAiKnowledge());
  const replies = useLoad(() => whatsappAPI.hubAiReplies());
  const [enabled, setEnabled] = useState(false);
  const [k, setK] = useState({});
  const [saving, setSaving] = useState(false);
  const [shareFiles, setShareFiles] = useState({});
  const [uploadingAction, setUploadingAction] = useState(null);
  const [showMore, setShowMore] = useState(false);
  const baseline = useRef('{}');

  useEffect(() => {
    if (!data) return;
    setEnabled(!!data.enabled); setK(data.knowledge || {}); setShareFiles(data.share_files || {});
    baseline.current = JSON.stringify(data.knowledge || {});
  }, [data]);

  // The on/off switch saves itself (and flips back if that fails); the training text uses the Save bar.
  const toggleEnabled = async (next) => {
    const previous = enabled;
    setEnabled(next);
    try { await whatsappAPI.hubSaveAiKnowledge({ enabled: next }); toast.success(next ? 'AI auto-reply is on.' : 'AI auto-reply is off.'); }
    catch (e) { setEnabled(previous); toast.error(e.response?.data?.error || 'Failed to update AI auto-reply'); }
  };

  const uploadShareFile = async (action, file) => {
    setUploadingAction(action);
    try {
      const { data: res } = await whatsappAPI.hubUploadAiShareFile(action, file);
      setShareFiles(res.share_files);
      toast.success('File saved.');
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to upload file'); }
    finally { setUploadingAction(null); }
  };

  const removeShareFile = async (action) => {
    try {
      const { data: res } = await whatsappAPI.hubRemoveAiShareFile(action);
      setShareFiles(res.share_files);
    } catch (e) { toast.error(e.response?.data?.error || 'Failed to remove file'); }
  };

  if (loading && !data) return <Loading />;
  if (error) return <LoadError error={error} onRetry={reload} />;

  const dirty = JSON.stringify(k) !== baseline.current;
  const filled = FIELDS.filter(f => (k[f.key] || '').trim()).length;
  const percent = Math.round((filled / FIELDS.length) * 100);
  const setField = (key) => (v) => setK(prev => ({ ...prev, [key]: v }));

  const save = async () => {
    setSaving(true);
    try { await whatsappAPI.hubSaveAiKnowledge({ enabled, knowledge: k }); baseline.current = JSON.stringify(k); toast.success('AI training saved.'); }
    catch (e) { toast.error(e.response?.data?.error || 'Failed to save'); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-4 pb-24">
      <Card icon={Sparkles} tint="bg-violet-50 text-violet-600" title="AI auto-reply"
        subtitle={enabled ? 'On — the AI answers new messages from leads and hands off to your team when unsure.' : 'Off — turn on to let the AI answer incoming messages.'}
        right={
          <button type="button" role="switch" aria-checked={enabled} aria-label="AI auto-reply on or off" onClick={() => toggleEnabled(!enabled)}
            className={`relative shrink-0 w-11 h-6 rounded-full transition-colors ${enabled ? 'bg-green-500' : 'bg-gray-300'}`}>
            <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${enabled ? 'translate-x-5' : ''}`} />
          </button>
        } />
      <p className="text-[11px] text-gray-400 -mt-2 px-1">A reply from your team in the inbox pauses the AI for that lead. This is the same switch and knowledge as the AI Agent page.</p>

      <Card icon={GraduationCap} tint="bg-indigo-50 text-indigo-600" title="Train your AI"
        subtitle="It only knows what you write here, and is told never to invent prices."
        right={<span className="text-xs font-semibold text-gray-600">{filled}/{FIELDS.length}</span>}>
        <div className="h-1.5 rounded-full bg-gray-100 mt-4 overflow-hidden" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Training completeness">
          <div className="h-full bg-indigo-500 transition-all" style={{ width: `${percent}%` }} />
        </div>
        <div className="space-y-4 mt-4">
          {MAIN_FIELDS.map(f => <Field key={f.key} f={f} value={k[f.key] || ''} onChange={setField(f.key)} />)}
        </div>
        <button type="button" onClick={() => setShowMore(o => !o)} aria-expanded={showMore}
          className="mt-4 flex items-center gap-1.5 text-xs font-semibold text-brand-600 hover:underline">
          <ChevronDown size={14} className={`transition-transform ${showMore ? 'rotate-180' : ''}`} />
          {showMore ? 'Hide more options' : `More options (${MORE_FIELDS.filter(f => (k[f.key] || '').trim()).length}/${MORE_FIELDS.length} filled)`}
        </button>
        {showMore && <div className="space-y-4 mt-4">{MORE_FIELDS.map(f => <Field key={f.key} f={f} value={k[f.key] || ''} onChange={setField(f.key)} />)}</div>}
      </Card>

      <Card icon={Paperclip} tint="bg-amber-50 text-amber-600" title="Files the AI can share"
        subtitle="Sent right after its reply when a lead is ready. An empty slot means nothing is attached.">
        <div className="divide-y divide-gray-100 mt-1">
          {SHARE_FILE_ACTIONS.map(a => {
            const file = shareFiles[a.key];
            const uploading = uploadingAction === a.key;
            return (
              <div key={a.key} className="flex items-center gap-3 py-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-800">{a.label}</p>
                  <p className="text-[11px] text-gray-400">{a.hint}</p>
                </div>
                {file ? (
                  <div className="flex items-center gap-2 bg-gray-50 border rounded-lg px-2.5 py-1.5 shrink-0">
                    <FileText size={13} className="text-gray-400" />
                    <span className="text-xs font-medium max-w-[140px] truncate">{file.name}</span>
                    <button type="button" aria-label={`Remove ${file.name}`} onClick={() => removeShareFile(a.key)} className="text-gray-400 hover:text-red-500"><Trash2 size={13} /></button>
                  </div>
                ) : (
                  <label className={`shrink-0 px-3 py-1.5 border border-dashed rounded-lg text-xs font-medium cursor-pointer hover:bg-gray-50 flex items-center gap-1.5 ${uploading ? 'opacity-50 pointer-events-none' : 'text-gray-600'}`}>
                    <input type="file" className="hidden" accept=".jpg,.jpeg,.png,.mp4,.3gp,.pdf"
                      onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) uploadShareFile(a.key, f); }} />
                    <Upload size={12} /> {uploading ? 'Uploading…' : 'Upload'}
                  </label>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <Card icon={MessageSquareText} tint="bg-green-50 text-green-600" title="Recent AI replies" subtitle="Review them, then improve the training above.">
        <div className="mt-3">
          {replies.loading ? <Loading /> : !replies.data?.replies?.length ? <Empty>No AI replies yet.</Empty> : (
            <div className="space-y-3">
              {replies.data.replies.map(r => (
                <div key={r.id} className="text-sm border-b last:border-0 pb-3 last:pb-0">
                  <p className="text-xs text-gray-400 mb-1">{r.lead_name} · {fmtDateTime(r.sent_at)}</p>
                  {r.lead_message && <p className="text-gray-600"><span className="font-medium">Lead:</span> {r.lead_message}</p>}
                  <p className="text-gray-900"><span className="font-medium text-violet-600">AI:</span> {r.reply}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>

      {dirty && (
        <div className="sticky bottom-3 z-10 flex items-center justify-between gap-3 bg-white/95 backdrop-blur border border-gray-200 rounded-2xl shadow-lg px-4 py-3">
          <span className="text-xs text-amber-700">Unsaved training changes</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setK(JSON.parse(baseline.current))} disabled={saving}
              className="px-3.5 py-2 rounded-lg text-sm font-medium text-gray-600 border hover:bg-gray-50 disabled:opacity-50">Discard</button>
            <button type="button" onClick={save} disabled={saving}
              className="px-5 py-2 bg-brand-600 text-white rounded-lg text-sm font-semibold hover:bg-brand-700 disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </div>
      )}
    </div>
  );
};

export default AiAutoReplyTab;
