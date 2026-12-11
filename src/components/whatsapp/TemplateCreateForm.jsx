import { useEffect, useRef, useState } from 'react';
import { whatsappAPI, settingsAPI } from '../../services/api';
import { CheckCircle, Upload, Sparkles, Trash2, ArrowLeft, Copy, ExternalLink, ChevronDown, Image as ImageIcon, Video, FileText as FileIcon, Reply } from 'lucide-react';
import { useToast } from '../ui/Toast';

const CATEGORIES = ['MARKETING', 'UTILITY', 'AUTHENTICATION'];
// Language codes are the ones Meta accepts for templates. English and Indian languages first, then the rest A–Z.
const LANGUAGES = [
  { value: 'en_US', label: 'English (US)' },
  { value: 'en', label: 'English' },
  { value: 'en_GB', label: 'English (UK)' },
  { value: 'hi', label: 'Hindi' },
  { value: 'mr', label: 'Marathi' },
  { value: 'gu', label: 'Gujarati' },
  { value: 'ta', label: 'Tamil' },
  { value: 'te', label: 'Telugu' },
  { value: 'kn', label: 'Kannada' },
  { value: 'ml', label: 'Malayalam' },
  { value: 'bn', label: 'Bengali' },
  { value: 'pa', label: 'Punjabi' },
  { value: 'ur', label: 'Urdu' },
  { value: 'ar', label: 'Arabic' },
  { value: 'zh_CN', label: 'Chinese (Simplified)' },
  { value: 'nl', label: 'Dutch' },
  { value: 'fr', label: 'French' },
  { value: 'de', label: 'German' },
  { value: 'id', label: 'Indonesian' },
  { value: 'it', label: 'Italian' },
  { value: 'ja', label: 'Japanese' },
  { value: 'ko', label: 'Korean' },
  { value: 'ms', label: 'Malay' },
  { value: 'pt_BR', label: 'Portuguese (Brazil)' },
  { value: 'pt_PT', label: 'Portuguese (Portugal)' },
  { value: 'ru', label: 'Russian' },
  { value: 'es', label: 'Spanish' },
  { value: 'sw', label: 'Swahili' },
  { value: 'th', label: 'Thai' },
  { value: 'tr', label: 'Turkish' },
  { value: 'vi', label: 'Vietnamese' },
];
const CATEGORY_HINT = {
  MARKETING: 'Promotions, offers and announcements.',
  UTILITY: 'Updates about something the customer already did (orders, bookings).',
  AUTHENTICATION: 'One-time passcodes only.',
};
const BODY_MAX = 1024;
const inputCls = 'w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-400';

// Language picker that always opens downward and scrolls inside itself. A native <select> opens upward (over the form)
// when there is little room below it, which hid the fields above.
const LanguageSelect = ({ id, value, onChange }) => {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const listRef = useRef(null);
  const index = Math.max(0, LANGUAGES.findIndex(l => l.value === value));
  const current = LANGUAGES[index];

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const pick = (v) => { onChange(v); setOpen(false); };
  const onKeyDown = (e) => {
    if (e.key === 'Escape') setOpen(false);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = LANGUAGES[Math.min(LANGUAGES.length - 1, Math.max(0, index + (e.key === 'ArrowDown' ? 1 : -1)))];
      if (!open) setOpen(true); else onChange(next.value);
    }
  };

  return (
    <div ref={box} className="relative" onKeyDown={onKeyDown}>
      <button id={id} type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(o => !o)}
        className={`${inputCls} bg-white flex items-center justify-between text-left`}>
        <span className="truncate">{current.label}</span>
        <ChevronDown size={16} className={`shrink-0 text-gray-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul ref={listRef} role="listbox" aria-labelledby={id} className="absolute left-0 right-0 top-full mt-1 z-30 max-h-56 overflow-y-auto bg-white border rounded-xl shadow-lg py-1">
          {LANGUAGES.map(l => (
            <li key={l.value} role="option" aria-selected={l.value === value} onClick={() => pick(l.value)}
              className={`px-3 py-2 text-sm cursor-pointer hover:bg-gray-50 ${l.value === value ? 'bg-brand-50 text-brand-700 font-semibold' : 'text-gray-700'}`}>
              {l.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

// A titled step so the long form reads as three short parts instead of one wall of fields.
const Step = ({ n, title, children }) => (
  <section className="rounded-2xl border border-gray-100 bg-white p-4 space-y-3">
    <h4 className="flex items-center gap-2 text-sm font-semibold text-gray-900">
      <span className="w-5 h-5 rounded-full bg-brand-600 text-white text-[11px] flex items-center justify-center">{n}</span>{title}
    </h4>
    {children}
  </section>
);

// The {{n}} numbers used, sorted and de-duplicated. Meta needs them to run 1, 2, 3… with no gaps.
const varNumbers = (text) => [...new Set([...String(text || '').matchAll(/\{\{(\d+)\}\}/g)].map(m => parseInt(m[1], 10)))].sort((a, b) => a - b);

const countVars = (text) => {
  if (!text) return 0;
  const nums = [...text.matchAll(/\{\{(\d+)\}\}/g)].map(m => parseInt(m[1], 10));
  return nums.length ? Math.max(...nums) : 0;
};

// Renders {{n}} with its example value where one's been filled in, so the preview
// reads like the real message instead of raw placeholders.
const withExamples = (text, examples) => {
  if (!text) return '';
  return text.replace(/\{\{(\d+)\}\}/g, (match, n) => {
    const val = examples[parseInt(n, 10) - 1];
    return val?.trim() ? val : match;
  });
};

const emptyCreateForm = () => ({ name: '', category: 'MARKETING', language: 'en_US', body_text: '', footer_text: '' });

// Create a WhatsApp message template (manually or drafted by AI) and submit it
// to Meta for approval. Shared by the Templates page and the broadcast modal.
// initial: optional suggested draft { name, category, language, body_text, examples } to start from (the user still reviews and submits).
const TemplateCreateForm = ({ onCreated, onCancel, initial }) => {
  const toast = useToast();
  const [createForm, setCreateForm] = useState(() => (initial ? { ...emptyCreateForm(), name: initial.name, category: initial.category, language: initial.language || 'en_US', body_text: initial.body_text } : emptyCreateForm()));
  const [createExamples, setCreateExamples] = useState(() => initial?.examples || []);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [buttons, setButtons] = useState([]); // { type: 'QUICK_REPLY' | 'URL', text, url? }
  const [aiBrief, setAiBrief] = useState('');
  const [drafting, setDrafting] = useState(false);
  const [imageIdea, setImageIdea] = useState('');
  const [imageText, setImageText] = useState({ headline: '', subline: '', cta: '' });
  const [imagePrompt, setImagePrompt] = useState('');
  const [genEnabled, setGenEnabled] = useState(false); // server has an image API key
  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated] = useState([]); // [{ mime, base64 }]
  const [headerType, setHeaderType] = useState('NONE'); // NONE | IMAGE | VIDEO | DOCUMENT
  const [headerUploading, setHeaderUploading] = useState(false);
  const [headerMedia, setHeaderMedia] = useState(null); // { url, handle, media_type, fileName }
  const [businessLogoUrl, setBusinessLogoUrl] = useState(null);
  const [addLogo, setAddLogo] = useState(false);

  const createVarCount = countVars(createForm.body_text);
  useEffect(() => {
    setCreateExamples(prev => Array.from({ length: createVarCount }, (_, i) => prev[i] || ''));
  }, [createVarCount]);

  useEffect(() => {
    settingsAPI.get().then(({ data }) => setBusinessLogoUrl(data.settings?.logo_url || null)).catch(() => {});
  }, []);

  const handleAiDraft = async () => {
    setCreateError('');
    if (aiBrief.trim().length < 10) return setCreateError('Describe what the template is for (at least a sentence).');
    setDrafting(true);
    try {
      const { data } = await whatsappAPI.aiDraftTemplate({ brief: aiBrief, category: createForm.category, language: createForm.language });
      const d = data.draft;
      setCreateForm(f => ({ ...f, name: d.name || f.name, body_text: d.body_text, footer_text: d.footer_text || '' }));
      setCreateExamples(d.examples || []);
      setButtons(d.buttons || []);
      setImageIdea(d.image_idea || '');
      setImageText({ headline: d.image_headline || '', subline: d.image_subline || '', cta: d.image_cta || '' });
      toast.success('Draft ready — review and edit it before submitting.');
    } catch (e) { setCreateError(e.response?.data?.error || 'Failed to draft template'); }
    finally { setDrafting(false); }
  };

  const uploadHeaderFile = async (file) => {
    setHeaderMedia(null);
    setCreateError('');
    setHeaderUploading(true);
    try {
      const { data } = await whatsappAPI.uploadBroadcastMedia(file, headerType, headerType === 'IMAGE' && addLogo);
      setHeaderMedia({ ...data, fileName: file.name });
    } catch (e2) { setCreateError(e2.response?.data?.error || 'Failed to upload file'); }
    finally { setHeaderUploading(false); }
  };

  const handleHeaderFileSelect = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) uploadHeaderFile(file);
  };

  // Header image prompt: rebuilt when the image header is chosen or the AI draft suggests a new scene.
  const loadImagePrompt = async () => {
    try {
      const { data } = await whatsappAPI.imagePrompt({ idea: imageIdea, ...imageText });
      setImagePrompt(data.prompt);
      setGenEnabled(!!data.generation_enabled);
    } catch { /* the panel still works with a hand-written prompt */ }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (headerType === 'IMAGE') loadImagePrompt(); }, [headerType, imageIdea]);

  const copyPrompt = async () => {
    try { await navigator.clipboard.writeText(imagePrompt); toast.success('Prompt copied. Paste it into Ideogram.'); }
    catch { toast.error('Could not copy — select the text and copy it manually.'); }
  };

  const handleGenerateImages = async () => {
    setCreateError('');
    setGenerating(true);
    setGenerated([]);
    try {
      const { data } = await whatsappAPI.aiImage({ prompt: imagePrompt, count: 2 });
      setGenerated(data.images || []);
    } catch (e) {
      const serverError = e.response?.data?.error;
      setCreateError(serverError || 'Generation timed out or the connection dropped. Try again, or copy the prompt above and use it directly on ideogram.ai.');
    }
    finally { setGenerating(false); }
  };

  const useGeneratedImage = (img) => {
    if (!/image\/(png|jpe?g)/.test(img.mime)) return setCreateError('Meta only accepts PNG or JPG headers. Download it from Ideogram as PNG/JPG and upload it instead.');
    const bytes = Uint8Array.from(atob(img.base64), c => c.charCodeAt(0));
    const ext = img.mime.includes('png') ? 'png' : 'jpg';
    uploadHeaderFile(new File([bytes], `ai-header.${ext}`, { type: img.mime }));
  };

  const handleCreateTemplate = async () => {
    setCreateError('');
    if (!/^[a-z0-9_]+$/.test(createForm.name)) {
      return setCreateError('Name must be lowercase letters, numbers, and underscores only (e.g. order_update).');
    }
    if (!createForm.body_text.trim()) return setCreateError('Body text is required.');
    if (createForm.body_text.length > BODY_MAX) return setCreateError(`Body text is too long (max ${BODY_MAX} characters).`);
    const nums = varNumbers(createForm.body_text);
    if (nums.some((n, i) => n !== i + 1)) return setCreateError('Variables must be numbered in order with no gaps: {{1}}, {{2}}, {{3}}…');
    if (/^\s*\{\{\d+\}\}|\{\{\d+\}\}\s*$/.test(createForm.body_text)) return setCreateError('Meta rejects a body that starts or ends with a variable. Add some text before the first and after the last {{n}}.');
    const filledButtons = buttons.filter(b => b.text.trim());
    if (filledButtons.some(b => b.type === 'URL' && !/^https:\/\/\S+\.\S+/.test((b.url || '').trim()))) return setCreateError('Link buttons need a full https:// address.');
    if (createVarCount > 0 && createExamples.some(e => !e.trim())) {
      return setCreateError('Provide an example value for every {{n}} variable — Meta requires this for review.');
    }
    if (headerType !== 'NONE' && !headerMedia) {
      return setCreateError('Upload a file for the header, or set Header back to None.');
    }
    setCreating(true);
    try {
      const { data } = await whatsappAPI.createBroadcastTemplate({
        name: createForm.name,
        category: createForm.category,
        language: createForm.language,
        body_text: createForm.body_text,
        examples: createExamples,
        footer_text: createForm.footer_text,
        buttons: filledButtons,
        ...(headerMedia ? { header_type: headerType, header_handle: headerMedia.handle, header_media_url: headerMedia.url } : {}),
      });
      toast.success(`Template submitted — status: ${data.status}. Meta usually reviews within a few hours.`);
      onCreated?.(data);
    } catch (e) { setCreateError(e.response?.data?.error || 'Failed to submit template'); }
    finally { setCreating(false); }
  };

  const bodyLen = createForm.body_text.length;
  const shownButtons = buttons.filter(b => b.text.trim());

  const form = (
    <div className="space-y-4">
      <div className="rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 to-white p-4 space-y-2">
        <label htmlFor="ai-brief" className="flex items-center gap-1.5 text-sm font-semibold text-violet-700">
          <Sparkles size={15} /> Draft with AI
        </label>
        <textarea id="ai-brief" value={aiBrief} onChange={e => setAiBrief(e.target.value)} rows={2}
          placeholder="e.g. Festive discount on hair spa for existing customers, ask them to book this week"
          className="w-full px-3 py-2 border border-violet-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-violet-400" />
        <button type="button" onClick={handleAiDraft} disabled={drafting}
          className="w-full py-2 bg-violet-600 text-white rounded-xl text-sm font-semibold hover:bg-violet-700 disabled:opacity-50">
          {drafting ? 'Drafting…' : 'Generate template'}
        </button>
        <p className="text-[11px] text-gray-500">Uses the category and language chosen below. You can edit everything before it goes to Meta.</p>
      </div>

      <Step n={1} title="Basics">
        <div>
          <label htmlFor="tpl-name" className="block text-xs font-medium text-gray-600 mb-1">Template name</label>
          <input id="tpl-name" value={createForm.name} maxLength={512}
            onChange={e => setCreateForm(f => ({ ...f, name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') }))}
            placeholder="e.g. order_update" className={inputCls} />
          <p className="text-[11px] text-gray-400 mt-1">Lowercase letters, numbers and underscores only.</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="tpl-category" className="block text-xs font-medium text-gray-600 mb-1">Category</label>
            <select id="tpl-category" value={createForm.category} onChange={e => setCreateForm(f => ({ ...f, category: e.target.value }))} className={`${inputCls} bg-white`}>
              {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="tpl-language" className="block text-xs font-medium text-gray-600 mb-1">Language</label>
            <LanguageSelect id="tpl-language" value={createForm.language} onChange={v => setCreateForm(f => ({ ...f, language: v }))} />
          </div>
        </div>
        <p className="text-[11px] text-gray-500 -mt-1">{CATEGORY_HINT[createForm.category]}</p>
      </Step>

      <Step n={2} title="Message">
        <div>
          <label htmlFor="tpl-header" className="block text-xs font-medium text-gray-600 mb-1">Header <span className="text-gray-400 font-normal">(optional)</span></label>
          <div className="flex items-center gap-2">
            <select id="tpl-header" value={headerType}
              onChange={e => { setHeaderType(e.target.value); setHeaderMedia(null); setCreateError(''); }}
              className="px-2 py-2 border rounded-xl text-sm bg-white">
              <option value="NONE">None</option>
              <option value="IMAGE">Image</option>
              <option value="VIDEO">Video</option>
              <option value="DOCUMENT">Document</option>
            </select>
            {headerType !== 'NONE' && (
              <label className={`flex-1 flex items-center justify-center gap-1.5 py-2 border border-dashed rounded-xl text-xs font-medium cursor-pointer ${headerMedia ? 'border-green-300 text-green-700 bg-green-50' : 'border-gray-300 text-gray-500 hover:bg-gray-50'}`}>
                <input type="file" className="hidden" onChange={handleHeaderFileSelect}
                  accept={headerType === 'IMAGE' ? '.jpg,.jpeg,.png' : headerType === 'VIDEO' ? '.mp4,.3gp' : '.pdf'} />
                {headerUploading ? 'Uploading…' : headerMedia ? <><CheckCircle size={13} /> {headerMedia.fileName}</> : <><Upload size={13} /> Choose file</>}
              </label>
            )}
          </div>
        </div>
        {headerType === 'IMAGE' && (
          <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-3 space-y-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-violet-700"><Sparkles size={13} /> AI header image</p>
            <textarea value={imagePrompt} onChange={e => setImagePrompt(e.target.value)} rows={4} aria-label="Image prompt"
              className="w-full px-3 py-2 border border-violet-200 rounded-lg text-xs bg-white" />
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={copyPrompt} className="px-3 py-1.5 border border-violet-300 rounded-lg text-xs font-semibold text-violet-700 bg-white hover:bg-violet-50 flex items-center gap-1.5">
                <Copy size={12} /> Copy prompt
              </button>
              <a href="https://ideogram.ai" target="_blank" rel="noreferrer"
                className="px-3 py-1.5 border border-violet-300 rounded-lg text-xs font-semibold text-violet-700 bg-white hover:bg-violet-50 flex items-center gap-1.5">
                <ExternalLink size={12} /> Open Ideogram
              </a>
              {genEnabled && (
                <button type="button" onClick={handleGenerateImages} disabled={generating || imagePrompt.trim().length < 15}
                  className="px-3 py-1.5 bg-violet-600 text-white rounded-lg text-xs font-semibold hover:bg-violet-700 disabled:opacity-50">
                  {generating ? 'Generating… (up to a minute)' : 'Generate images'}
                </button>
              )}
            </div>
            {businessLogoUrl ? (
              <label className="flex items-center gap-2 text-xs font-medium text-violet-700 cursor-pointer">
                <input type="checkbox" checked={addLogo} onChange={e => { setAddLogo(e.target.checked); setHeaderMedia(null); }} />
                <img src={businessLogoUrl} alt="" className="w-4 h-4 rounded object-contain border" />
                Add my logo to this image <span className="text-gray-400 font-normal">(upload the image again after changing this)</span>
              </label>
            ) : (
              <p className="text-[11px] text-gray-400">Upload a business logo in Settings → Business to stamp it on this image automatically.</p>
            )}
            {generated.length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                {generated.map((img, i) => (
                  <button type="button" key={i} onClick={() => useGeneratedImage(img)} disabled={headerUploading}
                    className="rounded-lg overflow-hidden border-2 border-transparent hover:border-violet-500 disabled:opacity-50">
                    <img src={`data:${img.mime};base64,${img.base64}`} alt={`Option ${i + 1}`} className="w-full" />
                  </button>
                ))}
              </div>
            )}
            <p className="text-[11px] text-gray-500">
              {genEnabled
                ? 'Pick an option to use it as the header, or generate on ideogram.ai yourself and upload the file with "Choose file".'
                : 'Paste this prompt into Ideogram, download the image as PNG or JPG, then upload it with "Choose file". One-click generation appears here once an Ideogram API key is added on the server.'}
            </p>
          </div>
        )}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="tpl-body" className="text-xs font-medium text-gray-600">Body text</label>
            <span className={`text-[11px] ${bodyLen > BODY_MAX ? 'text-red-600 font-semibold' : 'text-gray-400'}`}>{bodyLen}/{BODY_MAX}</span>
          </div>
          <textarea id="tpl-body" value={createForm.body_text} onChange={e => setCreateForm(f => ({ ...f, body_text: e.target.value }))}
            rows={4} placeholder={'Hi {{1}}, your order is on its way. Track it here: {{2}}'}
            className={`${inputCls} font-mono`} />
          <p className="text-[11px] text-gray-400 mt-1">Use <code className="bg-gray-100 px-1 rounded">{'{{1}}'}</code>, <code className="bg-gray-100 px-1 rounded">{'{{2}}'}</code>… for details that change per person.</p>
        </div>
        {createVarCount > 0 && (
          <div className="space-y-2 rounded-xl bg-gray-50 p-3">
            <p className="text-xs font-medium text-gray-600">Example values <span className="font-normal text-gray-400">(Meta needs these to review it)</span></p>
            {createExamples.map((ex, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="text-xs font-mono bg-white border px-1.5 py-1 rounded shrink-0">{`{{${i + 1}}}`}</span>
                <input value={ex} onChange={e => setCreateExamples(prev => prev.map((v, idx) => idx === i ? e.target.value : v))}
                  aria-label={`Example for variable ${i + 1}`} placeholder="e.g. Priya" className="flex-1 px-2 py-1.5 border rounded-lg text-sm bg-white" />
              </div>
            ))}
          </div>
        )}
        <div>
          <label htmlFor="tpl-footer" className="block text-xs font-medium text-gray-600 mb-1">Footer <span className="text-gray-400 font-normal">(optional, max 60)</span></label>
          <input id="tpl-footer" value={createForm.footer_text} maxLength={60}
            onChange={e => setCreateForm(f => ({ ...f, footer_text: e.target.value }))}
            placeholder="e.g. Reply STOP to opt out" className={inputCls} />
        </div>
        {imageIdea && (
          <p className="text-[11px] text-violet-700 bg-violet-50 rounded-lg px-3 py-2">
            <span className="font-semibold">Header image idea:</span> {imageIdea}
            {headerType !== 'IMAGE' && (
              <button type="button" onClick={() => setHeaderType('IMAGE')} className="ml-2 font-semibold underline">Make an image header</button>
            )}
          </p>
        )}
      </Step>

      <Step n={3} title="Buttons (optional)">
        {buttons.map((b, i) => (
          <div key={i} className="flex items-center gap-2">
            <select value={b.type} aria-label="Button type" onChange={e => setButtons(prev => prev.map((x, idx) => idx === i ? { ...x, type: e.target.value } : x))}
              className="px-2 py-1.5 border rounded-lg text-xs bg-white">
              <option value="QUICK_REPLY">Quick reply</option>
              <option value="URL">Link</option>
            </select>
            <input value={b.text} maxLength={25} placeholder="Button text" aria-label="Button text"
              onChange={e => setButtons(prev => prev.map((x, idx) => idx === i ? { ...x, text: e.target.value } : x))}
              className="flex-1 min-w-0 px-2 py-1.5 border rounded-lg text-sm" />
            {b.type === 'URL' && (
              <input value={b.url || ''} placeholder="https://…" aria-label="Button link"
                onChange={e => setButtons(prev => prev.map((x, idx) => idx === i ? { ...x, url: e.target.value } : x))}
                className="flex-1 min-w-0 px-2 py-1.5 border rounded-lg text-sm" />
            )}
            <button type="button" aria-label="Remove button" onClick={() => setButtons(prev => prev.filter((_, idx) => idx !== i))} className="p-1 text-gray-400 hover:text-red-500"><Trash2 size={14} /></button>
          </div>
        ))}
        {buttons.length < 3 ? (
          <button type="button" onClick={() => setButtons(b => [...b, { type: 'QUICK_REPLY', text: '' }])}
            className="text-xs text-brand-600 font-semibold hover:underline">+ Add a button{buttons.length ? '' : ' (up to 3)'}</button>
        ) : <p className="text-[11px] text-gray-400">That’s the maximum of 3 buttons.</p>}
      </Step>

      {createError && <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 px-3 py-2 rounded-xl">{createError}</p>}
      <div className="flex gap-2 justify-end">
        {onCancel && (
          <button type="button" onClick={onCancel} className="px-4 py-2.5 border rounded-xl text-sm font-medium hover:bg-gray-50 flex items-center gap-1.5">
            <ArrowLeft size={14} /> Back
          </button>
        )}
        <button type="button" onClick={handleCreateTemplate} disabled={creating || headerUploading}
          className="px-5 py-2.5 bg-brand-600 text-white rounded-xl text-sm font-semibold hover:bg-brand-700 disabled:opacity-50">
          {creating ? 'Submitting…' : 'Submit for approval'}
        </button>
      </div>
    </div>
  );

  const preview = (
    <div className="lg:sticky lg:top-4">
      <p className="text-xs font-medium text-gray-600 mb-2 lg:text-center">Live preview</p>
      {/* Full phone: bezel, notch, status bar, chat, input bar and home indicator */}
      <div className="mx-auto w-[290px] h-[560px] rounded-[2.5rem] border-[9px] border-gray-900 bg-gray-900 shadow-2xl overflow-hidden flex flex-col">
        <div className="bg-[#075e54] text-white text-[10px] px-5 pt-1.5 pb-1 flex items-center justify-between">
          <span>12:00</span>
          <span className="w-16 h-4 -mt-1.5 bg-gray-900 rounded-b-2xl" aria-hidden="true" />
          <span>5G ▂▄▆</span>
        </div>
        <div className="bg-[#075e54] px-3 pb-2 flex items-center gap-2">
          <ArrowLeft size={14} className="text-white/80 shrink-0" />
          <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center text-white text-xs font-bold shrink-0">B</div>
          <div className="min-w-0">
            <p className="text-white text-xs font-semibold truncate">Your Business</p>
            <p className="text-white/60 text-[10px]">Business account</p>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-2.5" style={{ background: '#e5ddd5' }}>
          <div className="max-w-[92%] rounded-lg rounded-tl-none bg-white shadow-sm overflow-hidden">
            {headerType === 'IMAGE' && (
              headerMedia ? <img src={headerMedia.url} alt="" className="w-full h-32 object-cover" />
                : <div className="w-full h-24 bg-gray-100 flex items-center justify-center text-gray-400"><ImageIcon size={28} /></div>
            )}
            {headerType === 'VIDEO' && (
              <div className="w-full h-24 bg-gray-800 flex items-center justify-center text-white"><Video size={28} /></div>
            )}
            {headerType === 'DOCUMENT' && (
              <div className="flex items-center gap-2 px-3 py-2.5 bg-gray-50 border-b text-gray-600 text-xs">
                <FileIcon size={16} /> {headerMedia?.fileName || 'Document'}
              </div>
            )}
            <div className="px-3 py-2 space-y-1">
              <p className="text-sm text-gray-800 whitespace-pre-wrap break-words">
                {withExamples(createForm.body_text, createExamples) || <span className="text-gray-300">Body text will appear here…</span>}
              </p>
              {createForm.footer_text && <p className="text-xs text-gray-400">{createForm.footer_text}</p>}
              <p className="text-[10px] text-gray-300 text-right">12:00 PM</p>
            </div>
            {shownButtons.length > 0 && (
              <div className="border-t divide-y">
                {shownButtons.map((b, i) => (
                  <div key={i} className="flex items-center justify-center gap-1.5 py-2 text-sm text-blue-600 font-medium">
                    {b.type === 'URL' ? <ExternalLink size={13} /> : <Reply size={13} />} {b.text}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="bg-[#f0f0f0] px-2.5 py-2 flex items-center gap-2">
          <div className="flex-1 h-7 rounded-full bg-white text-[11px] text-gray-400 flex items-center px-3">Message</div>
          <span className="w-7 h-7 rounded-full bg-[#075e54] shrink-0" aria-hidden="true" />
        </div>
        <div className="bg-[#f0f0f0] pb-1.5 flex justify-center"><span className="w-20 h-1 rounded-full bg-gray-400" aria-hidden="true" /></div>
      </div>
    </div>
  );

  return (
    <div className="lg:flex lg:items-start lg:gap-6">
      <div className="lg:flex-1 lg:min-w-0">{form}</div>
      <div className="mt-4 lg:mt-0 lg:w-[290px] lg:shrink-0">{preview}</div>
    </div>
  );
};

export default TemplateCreateForm;
