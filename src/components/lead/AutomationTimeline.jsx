import { formatLeadTime } from '../../utils/leadTime.js';
import { useState } from 'react';
import { Check, History, Sparkles } from 'lucide-react';
import { automationAPI } from '../../services/api';
import { timelineLine, currentLine } from '../../utils/automationInsights';

const DOT = { ok: 'bg-green-500', warn: 'bg-amber-500', bad: 'bg-red-500', muted: 'bg-gray-300' };
const when = (iso, lead) => formatLeadTime(iso, lead, { dateStyle: 'medium', timeStyle: 'short' });

// Everything automation did for this lead, oldest first. Loads when opened.
export default function AutomationTimeline({ leadId, lead }) {
  const [state, setState] = useState({ open: false, loading: false, error: '', data: null });
  const [suggestion, setSuggestion] = useState('');
  const [suggestState, setSuggestState] = useState({ loading: false, error: '', approved: false });
  const toggle = async () => {
    if (state.open) return setState((s) => ({ ...s, open: false }));
    setState((s) => ({ ...s, open: true, loading: true, error: '' }));
    try { const { data } = await automationAPI.leadTimeline(leadId); setState({ open: true, loading: false, error: '', data }); }
    catch (e) { setState({ open: true, loading: false, error: e?.response?.data?.error || 'Could not load the history.', data: null }); }
  };
  const { open, loading, error, data } = state;
  const requestSuggestion = async () => {
    setSuggestState({ loading: true, error: '', approved: false });
    try { const { data } = await automationAPI.suggestLeadMessage(leadId); setSuggestion(data.suggestion); setSuggestState({ loading: false, error: '', approved: false }); }
    catch (e) { setSuggestState({ loading: false, error: e?.response?.data?.error || 'Could not create a suggestion.', approved: false }); }
  };
  const approveSuggestion = async () => {
    try { await navigator.clipboard.writeText(suggestion); setSuggestState(s => ({ ...s, approved: true, error: '' })); }
    catch { setSuggestState(s => ({ ...s, error: 'Clipboard access is unavailable. Select and copy the approved text manually.' })); }
  };
  return (
    <div className="px-5 pb-5">
      <button type="button" onClick={toggle} aria-label={open ? 'Hide automation history' : 'Show automation history'} aria-expanded={open} className="text-xs font-semibold text-brand-700 flex items-center gap-1.5"><History size={13} /> {open ? 'Hide history' : 'Show history'}</button>
      {open && (
        <div className="mt-3">
          <div className="mb-3 rounded-lg border border-violet-100 bg-violet-50/50 p-3">
            <button type="button" onClick={requestSuggestion} disabled={suggestState.loading} className="text-xs font-semibold text-violet-700 flex items-center gap-1.5 disabled:opacity-50"><Sparkles size={13} /> {suggestState.loading ? 'Writing suggestion…' : 'Suggest a personalized follow-up'}</button>
            {suggestion && <><textarea aria-label="AI follow-up suggestion for review" value={suggestion} onChange={e => { setSuggestion(e.target.value); setSuggestState(s => ({ ...s, approved: false })); }} rows={3} className="mt-2 w-full rounded border bg-white p-2 text-xs" /><button type="button" onClick={approveSuggestion} className="mt-1 inline-flex items-center gap-1 rounded bg-violet-700 px-2.5 py-1.5 text-xs font-semibold text-white"><Check size={12} /> {suggestState.approved ? 'Approved and copied' : 'Approve & copy'}</button></>}
            {suggestState.error && <p role="alert" className="mt-1 text-[11px] text-red-600">{suggestState.error}</p>}
            <p className="mt-1 text-[10px] text-gray-500">The suggestion uses this lead’s recent WhatsApp conversation. Review and approve it before using; it is never sent automatically.</p>
          </div>
          {loading && <p className="text-xs text-gray-500">Loading…</p>}
          {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
          {data && !data.events.length && <p className="text-xs text-gray-500">Automation has not done anything for this lead yet.</p>}
          {data && (data.current || []).map((c) => { const l = currentLine(c); return <div key={c.enrollment_id} className="text-xs bg-gray-50 border rounded-lg px-2.5 py-2 mb-2"><p><span className="font-semibold">{c.sequence_name}: </span>{l.text}</p>{c.schedule?.length > 0 && <div className="mt-2 border-t pt-2"><p className="text-[10px] uppercase font-semibold tracking-wide text-gray-400 mb-1">Upcoming schedule (later dates are estimates)</p><ol className="space-y-1">{c.schedule.map((s) => <li key={s.step_number} className="text-[11px] text-gray-600">Step {s.step_number} · {s.channel === 'email' ? 'Email' : 'WhatsApp'} · {when(s.at, lead)}</li>)}</ol></div>}</div>; })}
          {data && data.events.length > 0 && (
            <ol className="border-l-2 border-gray-100 ml-1.5 pl-4 space-y-3">
              {data.events.map((e, i) => { const l = timelineLine(e); return (
                <li key={i} className="relative" data-tone={l.tone}>
                  <span className={`absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full ${DOT[l.tone]}`} />
                  <p className="text-xs font-medium text-gray-800">{l.title}</p>
                  {l.detail && <p className="text-[11px] text-gray-500">{l.detail}</p>}
                  <p className="text-[10px] text-gray-400">{when(e.at, lead)}</p>
                </li>); })}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
