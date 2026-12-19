import { createApiCache, invalidatedPaths } from './queryCache.js';
import { normalizePhone } from '../utils/leadData.js';
import axios from 'axios';
import { retryDelayMs } from '../utils/rateLimitRetry.js';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  headers: { 'Content-Type': 'application/json' },
});

const readCache = createApiCache({
  getSession: () => localStorage.getItem('token'),
  fetcher: async (url, params, signal) => {
    const response = await api.get(url, { params, signal });
    return { data: response.data };
  },
});
export const clearApiCache = () => readCache.clear();
export const invalidateApiCache = paths => readCache.invalidate(paths);
const cachedGet = (url, params, options) => readCache.read(url, params, options);

// Auto-attach JWT
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Handle 401 (auto logout) and 402 (trial expired)
api.interceptors.response.use(
  async (res) => {
    if (res.config?.method && res.config.method !== 'get') await readCache.invalidate(invalidatedPaths(res.config.url));
    return res;
  },
  async (err) => {
    // Short 429 on a read: wait Retry-After and try again (bounded) before the page ever shows an error.
    const retryIn = retryDelayMs(err);
    if (retryIn !== null) {
      err.config.__rateLimitRetries = (err.config.__rateLimitRetries || 0) + 1;
      await new Promise((resolve) => setTimeout(resolve, retryIn));
      if (!err.config.signal?.aborted) return api.request(err.config);
    }
    if (err.response?.status === 401 && !window.location.pathname.includes('/login')) {
      clearApiCache();
      localStorage.removeItem('token');
      window.location.href = '/login';
    }
    // Surface Super Admin API failures (network down, server error, not a super admin) so pages
    // that only log to the console are not left looking empty with no explanation.
    const url = err.config?.url || '';
    const status = err.response?.status;
    if (url.startsWith('/super-admin') && (!err.response || status >= 500 || status === 403)) {
      window.dispatchEvent(new CustomEvent('superadmin-api-error', {
        detail: { message: !err.response ? 'Cannot reach the server. Check your connection and try again.' : (err.response.data?.error || 'The server could not complete that request.') },
      }));
    }
    if (err.response?.status === 402) {
      window.dispatchEvent(new CustomEvent('trial-expired', {
        detail: { message: err.response.data?.error },
      }));
    }
    return Promise.reject(err);
  }
);

// ============================================
// Auth
// ============================================
export const authAPI = {
  signup: (data) => api.post('/auth/signup', data),
  login: (data) => api.post('/auth/login', data),
  requestOtp: (email) => api.post('/auth/request-otp', { email }),
  verifyOtp: (data) => api.post('/auth/verify-otp', data),
  googleLogin: (credential) => api.post('/auth/google', { credential }),
  me: (options) => cachedGet('/auth/me', {}, options),
  forgotPassword: (email) => api.post('/auth/forgot-password', { email }),
  resetPassword: (data) => api.post('/auth/reset-password', data),
  changePassword: (data) => api.post('/auth/change-password', data),
  getInviteInfo: (token) => api.get(`/auth/invite/${token}`),
  acceptInvite: (data) => api.post('/auth/accept-invite', data),
  getPreferences: (options) => cachedGet('/auth/preferences', {}, options),
  updatePreferences: (patch) => api.put('/auth/preferences', patch),
};

// ============================================
// Support — public Contact Us form + signed-in Help & Support tickets
// ============================================
export const supportAPI = {
  submitTicket: (data) => api.post('/support/tickets', data),
  getMyTickets: () => api.get('/support/tickets'),
  createTicket: (data) => api.post('/support/tickets', data),
};

// ============================================
// Leads
// ============================================
export const leadAPI = {
  getAll: (params, options) => cachedGet('/leads', params, options),
  getOne: (id) => api.get(`/leads/${id}`),
  // Does a lead with this (E.164) mobile number already exist in the workspace? Read-only.
  // Which timezone a lead with these details would get (read-only; used live by the lead forms).
  timezonePreview: (params) => api.get('/leads/timezone-preview', { params }),
  checkDuplicate: (phone) => api.get('/leads/check-duplicate', { params: { phone } }),
  create: async (data) => api.post('/leads', { ...data, phone: normalizePhone(data.phone) }),
  update: async (id, data) => api.put(`/leads/${id}`, data.phone === undefined ? data : { ...data, phone: normalizePhone(data.phone) }),
  delete: (id) => api.delete(`/leads/${id}`),
  score: (id) => api.post(`/leads/${id}/score`),
  getStages: (options) => cachedGet('/leads/stages/all', {}, options),
  addFollowup: (id, data) => api.post(`/leads/${id}/followups`, data),
  getFollowupsToday: (params, options) => cachedGet('/leads/followups/today', params, options),
  bulkUpdate: (data) => api.put('/leads/bulk', data),
  bulkDelete: (ids) => api.delete('/leads/bulk', { data: { ids } }),
  findDuplicates: () => api.get('/leads/duplicates'),
  mergeDuplicates: (keep_id, remove_ids) => api.post('/leads/duplicates/merge', { keep_id, remove_ids }),
  export: (params) => api.get('/leads/export', { params, responseType: 'blob' }),
  logCall: (id) => api.post(`/leads/${id}/call-click`),
  markContacted: (id) => api.post(`/leads/${id}/mark-contacted`),
};

// ============================================
// Campaigns
// ============================================
export const campaignAPI = {
  getAll: (params) => api.get('/campaigns', { params }),
  getOne: (id, params) => api.get(`/campaigns/${id}`, { params }),
  create: (data) => api.post('/campaigns', data),
  update: (id, data) => api.put(`/campaigns/${id}`, data),
  delete: (id) => api.delete(`/campaigns/${id}`),
  getAds: (id) => api.get(`/campaigns/${id}/ads`),
};

// ============================================
// Ads (Meta ad accounts, drill-down, CPL dashboard)
// ============================================
export const adsAPI = {
  getAccounts: (params) => api.get('/ads/accounts', { params }),   // params.provider: 'meta' (default) | 'google'
  connect: (user_token) => api.post('/ads/accounts/connect', { user_token }),
  setPrimary: (id) => api.post(`/ads/accounts/${id}/primary`),
  sync: (id) => api.post(`/ads/accounts/${id}/sync`),
  getCampaigns: (params) => api.get('/ads/campaigns', { params }),
  getAdsets: (campaignId, params) => api.get(`/ads/campaigns/${campaignId}/adsets`, { params }),
  getAds: (adsetId, params) => api.get(`/ads/adsets/${adsetId}/ads`, { params }),
  getDaily: (params) => api.get('/ads/insights/daily', { params }),
  getDashboard: (params) => api.get('/ads/dashboard', { params }),
  getLeadForms: () => api.get('/ads/forms'),
  backfillLeadForm: (id, since) => api.post(`/ads/forms/${id}/backfill`, since ? { since } : {}),
  updateLeadSettings: (data) => api.put('/ads/lead-settings', data),
  setStatus: (level, id, action) => api.post(`/ads/${level}/${id}/${action}`),          // level: campaigns | adsets; action: pause | resume
  setBudget: (level, id, dailyBudgetPaise) => api.patch(`/ads/${level}/${id}/budget`, { daily_budget_paise: dailyBudgetPaise }),
  getAudit: (params) => api.get('/ads/audit', { params }),
  getSettings: () => api.get('/ads/settings'),
  updateSettings: (data) => api.put('/ads/settings', data),
  getCapiEvents: () => api.get('/ads/capi/events'),
  aiListDrafts: () => api.get('/ads/ai/drafts'),
  aiCreateDraft: (brief) => api.post('/ads/ai/drafts', { brief }, { timeout: 60000 }),
  aiGetDraft: (id) => api.get(`/ads/ai/drafts/${id}`),
  aiUpdateDraft: (id, draft) => api.put(`/ads/ai/drafts/${id}`, { draft }),
  aiUploadImage: (id, file) => { const fd = new FormData(); fd.append('file', file); return api.post(`/ads/ai/drafts/${id}/image`, fd, { headers: { 'Content-Type': 'multipart/form-data' } }); },
  aiCreateOnMeta: (id) => api.post(`/ads/ai/drafts/${id}/create`, {}, { timeout: 120000 }),
  aiActivate: (id, confirm) => api.post(`/ads/ai/drafts/${id}/activate`, { confirm }),
  googleStatus: () => api.get('/ads/google/status'),
  googleConnectUrl: () => api.get('/ads/google/connect'),
  googleRefresh: () => api.post('/ads/google/refresh', {}, { timeout: 120000 }),
  googleAiListDrafts: () => api.get('/ads/google/ai/drafts'),
  googleAiCreateDraft: (brief) => api.post('/ads/google/ai/drafts', { brief }, { timeout: 60000 }),
  googleAiGetDraft: (id) => api.get(`/ads/google/ai/drafts/${id}`),
  googleAiUpdateDraft: (id, draft) => api.put(`/ads/google/ai/drafts/${id}`, { draft }),
  googleAiCreate: (id) => api.post(`/ads/google/ai/drafts/${id}/create`, {}, { timeout: 120000 }),
  googleAiActivate: (id, confirm) => api.post(`/ads/google/ai/drafts/${id}/activate`, { confirm }),
};

// ============================================
// Social posting (Facebook, Instagram, Google Business Profile)
// ============================================
export const socialAPI = {
  getAccounts: () => api.get('/social/accounts'),
  connectMeta: (user_token) => api.post('/social/accounts/connect', { user_token }),
  refreshMeta: () => api.post('/social/accounts/refresh'),
  loadGoogle: () => api.post('/social/accounts/gbp'),
  setAccountActive: (id, is_active) => api.patch(`/social/accounts/${id}`, { is_active }),
  uploadMedia: (file, onUploadProgress) => { const fd = new FormData(); fd.append('file', file); return api.post('/social/media', fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 300000, onUploadProgress }); },
  captions: (data) => api.post('/social/captions', data, { timeout: 60000 }),
  getPosts: (params) => api.get('/social/posts', { params }),
  getPost: (id) => api.get(`/social/posts/${id}`),
  createPost: (data) => api.post('/social/posts', data),
  updatePost: (id, data) => api.put(`/social/posts/${id}`, data),
  deletePost: (id) => api.delete(`/social/posts/${id}`),
  publishNow: (id) => api.post(`/social/posts/${id}/publish-now`),
  retry: (id) => api.post(`/social/posts/${id}/retry`),
  getCalendar: (from, to) => api.get('/social/calendar', { params: { from, to } }),
};

// ============================================
// WhatsApp
// ============================================
export const whatsappAPI = {
  getInbox: () => api.get('/whatsapp/inbox'),
  getUnreadCount: () => api.get('/whatsapp/unread-count'),
  getConversation: (leadId) => api.get(`/whatsapp/conversation/${leadId}`),
  send: (leadId, message) => api.post('/whatsapp/send', { lead_id: leadId, message }),
  sendTemplate: (leadId, payload) => api.post('/whatsapp/send', { lead_id: leadId, ...payload }),
  getSendableTemplates: () => api.get('/whatsapp/templates/sendable'),
  setConversationAi: (leadId, paused) => api.put(`/whatsapp/conversation/${leadId}/ai`, { paused }),
  startChat: (phone, name) => api.post('/whatsapp/start-chat', { phone, name }),
  sendAttachment: (leadId, attachmentId) => api.post('/whatsapp/send-attachment', { lead_id: leadId, attachment_id: attachmentId }),
  updateLabels: (leadId, add = [], remove = []) => api.post('/whatsapp/labels', { lead_id: leadId, add, remove }),
  deleteConversations: (leadIds) => api.delete('/whatsapp/conversations', { data: { lead_ids: leadIds } }),
  markConversationsRead: (leadIds) => api.put('/whatsapp/conversations/read', { lead_ids: leadIds }),
  getBroadcastTemplates: () => api.get('/whatsapp/broadcast/templates'),
  createBroadcastTemplate: (data) => api.post('/whatsapp/broadcast/templates', data),
  aiDraftTemplate: (data) => api.post('/whatsapp/broadcast/templates/ai-draft', data),
  imagePrompt: (data) => api.post('/whatsapp/broadcast/templates/image-prompt', data),
  aiImage: (data) => api.post('/whatsapp/broadcast/templates/ai-image', data),
  hubAnalytics: (days) => api.get('/whatsapp/hub/analytics', { params: { days } }),
  hubBroadcasts: (days) => api.get('/whatsapp/hub/broadcasts', { params: { days } }),
  hubScheduled: () => api.get('/whatsapp/hub/scheduled'),
  hubCancelScheduled: (id) => api.delete(`/whatsapp/hub/scheduled/${id}`),
  hubOptIns: () => api.get('/whatsapp/hub/optins'),
  hubUpdateOptIns: (data) => api.post('/whatsapp/hub/optins', data),
  hubOptInSettings: (data) => api.put('/whatsapp/hub/optin-settings', data),
  hubNumbers: () => api.get('/whatsapp/hub/numbers'),
  hubCtwa: (days) => api.get('/whatsapp/hub/ctwa', { params: { days } }),
  hubGetAutoMessages: () => api.get('/whatsapp/hub/auto-messages'),
  hubSaveAutoMessages: (data) => api.put('/whatsapp/hub/auto-messages', data),
  hubGetBookingMessages: () => api.get('/whatsapp/hub/booking-messages'),
  hubSaveBookingMessages: (data) => api.put('/whatsapp/hub/booking-messages', data),
  hubGetAiKnowledge: () => api.get('/whatsapp/hub/ai-knowledge'),
  hubSaveAiKnowledge: (data) => api.put('/whatsapp/hub/ai-knowledge', data),
  hubDraftAiAgent: (data) => api.post('/whatsapp/hub/ai-agent/draft', data),
  hubUploadAiShareFile: (action, file) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('action', action);
    return api.post('/whatsapp/hub/ai-agent/share-file', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  hubRemoveAiShareFile: (action) => api.delete(`/whatsapp/hub/ai-agent/share-file/${action}`),
  hubAiReplies: () => api.get('/whatsapp/hub/ai-replies'),
  uploadBroadcastMedia: (file, mediaType, addLogo = false) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('media_type', mediaType);
    if (addLogo) fd.append('add_logo', 'true');
    return api.post('/whatsapp/broadcast/templates/media', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  sendBroadcast: (data) => api.post('/whatsapp/broadcast/send', data),
  getBroadcastProgress: (id) => api.get(`/whatsapp/broadcast/progress/${id}`),
};

// ============================================
// AI
// ============================================
// ============================================
// Lead Import
// ============================================
export const leadImportAPI = {
  import: (file, options = {}) => {
    const fd = new FormData();
    fd.append('file', file);
    if(options.mapping) fd.append('column_mapping',JSON.stringify(options.mapping));
    if(options.dryRun) fd.append('dry_run','true');
    if(options.skipInvalid) fd.append('skip_invalid','true');
    return api.post('/leads/import', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  downloadTemplate: () => api.get('/leads/import/template', { responseType: 'blob' }),
};

export const aiAPI = {
  scoreLead: (leadId) => api.post(`/ai/score-lead/${leadId}`),
  scoreBulk: () => api.post('/ai/score-bulk'),
  qualify: (leadId) => api.post(`/ai/qualify/${leadId}`),
  marketAnalysis: (data) => api.post('/ai/market-analysis', data),
};

// ============================================
// Followups
// ============================================
export const followupAPI = {
  summary:()=>api.get("/followups/summary"), review:(id,data)=>api.put(`/followups/${id}/review`,data),
  getAll: (params) => api.get('/followups', { params }),
  update: (id, data) => api.put(`/followups/${id}`, data),
  complete: (id, data) => api.put(`/followups/${id}/complete`, data),
  delete: (id) => api.delete(`/followups/${id}`),
};

// ============================================
// Staff attendance
// ============================================
export const attendanceAPI = {
  // params: { from, to, staff_id, page, limit } -> { records, total }
  list: (params) => api.get('/attendance', { params }),
  checkIn: () => api.post('/attendance/check-in'),
  checkOut: () => api.post('/attendance/check-out'),
  export: (params) => api.get('/attendance/export', { params, responseType: 'blob' }),
  // -> { settings: [{ staff_id, day }] }  (day: 'Monday'..'Sunday' or null)
  getWeeklyOff: () => api.get('/attendance/weekly-off'),
  // data: { day, staff_id? }  (no staff_id = all staff)
  setWeeklyOff: (data) => api.put('/attendance/weekly-off', data),
};

// ============================================
// Staff
// ============================================
export const staffAPI = {
  getAll: (options) => cachedGet('/staff', {}, options),
  create: (data) => api.post('/staff', data),
  invite: (data) => api.post('/staff/invite', data),
  getInvitations: () => api.get('/staff/invitations'),
  resendInvitation: (id) => api.post(`/staff/invitations/${id}/resend`),
  revokeInvitation: (id) => api.delete(`/staff/invitations/${id}`),
  update: (id, data) => api.put(`/staff/${id}`, data),
  delete: (id) => api.delete(`/staff/${id}`),
  getPermissions: (id) => api.get(`/staff/${id}/permissions`),
  updatePermissions: (id, permissions) => api.put(`/staff/${id}/permissions`, { permissions }),
  setPassword: (id, password) => api.put(`/staff/${id}/password`, { password }),
  getMyWhatsAppNumber: () => api.get('/staff/me/whatsapp-number'),
  updateMyWhatsAppNumber: (data) => api.put('/staff/me/whatsapp-number', data),
  getWhatsAppNumber: (id) => api.get(`/staff/${id}/whatsapp-number`),
  updateWhatsAppNumber: (id, data) => api.put(`/staff/${id}/whatsapp-number`, data),
};

// ============================================
// Teams
// ============================================
// ============================================
// Google Business Profile (GMB)
// ============================================
export const gmbAPI = {
  getSettings: (options) => cachedGet('/gmb/settings', {}, options),
  updateSettings: (data) => api.put('/gmb/settings', data),
  draftMessage: () => api.post('/gmb/draft-message'),
  connect: () => api.get('/gmb/oauth/connect'),
  disconnect: () => api.post('/gmb/oauth/disconnect'),
  // "Check again": re-reads Google accounts/locations for a connection made before access was approved.
  refresh: () => api.post('/gmb/refresh'),
  // Read-only: each location's profile details + completeness checklist, and its search/maps views and customer actions.
  profiles: () => api.get('/gmb/profiles'),
  insights: (params) => api.get('/gmb/insights', { params }),
};

export const teamAPI = {
  getAll: () => api.get('/teams'),
  create: (data) => api.post('/teams', data),
  update: (id, data) => api.put(`/teams/${id}`, data),
  delete: (id) => api.delete(`/teams/${id}`),
};

// ============================================
// Reports
// ============================================
export const reportsAPI = {
  conversion: (params) => api.get('/reports/conversion', { params }),
  bySource: (params) => api.get('/reports/by-source', { params }),
  byStaff: (params) => api.get('/reports/by-staff', { params }),
  byCampaign: (params) => api.get('/reports/by-campaign', { params }),
  dashboard: (params) => api.get('/reports/summary', { params }),
  timeline: (params) => api.get('/reports/timeline', { params }),
  funnel: (params) => api.get('/reports/funnel', { params }),
  timeInStage: (params) => api.get('/reports/time-in-stage', { params }),
  followupTrend: (params) => api.get('/reports/followup-trend', { params }),
  messages: (params) => api.get('/reports/messages', { params }),
};

// ============================================
// Settings
// ============================================
export const settingsAPI = {
  get: () => api.get('/settings'),
  update: (data) => api.put('/settings', data),
  uploadLogo: (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post('/settings/logo', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
};

// ============================================
// Finance (payment ledger). Answers 404 feature_off until the workspace turns it on. Every change carries an
// Idempotency-Key so a double-click or a retry can never record the same money twice.
// ============================================
const withKey = (key) => ({ headers: { 'Idempotency-Key': key } });
// Revenue & ROI reporting (cohort metrics + timeline). 404 feature_off until the workspace turns it on; shadow mode is admin-only.
export const cohortAPI = {
  metrics: (params) => api.get('/cohort/metrics', { params }),
  timeline: (params) => api.get('/cohort/timeline', { params }),
  recommendations: (params) => api.get('/cohort/recommendations', { params }),   // budget suggestions: read-only
  health: () => api.get('/cohort/health'),   // cheap; 404 feature_off when the workspace has it off
};
export const financeAPI = {
  getLead: (leadId, opts = {}) => api.get(`/finance/leads/${leadId}`, opts.includeHidden ? { params: { include_hidden: 1 } } : undefined),
  record: (leadId, data, key) => api.post(`/finance/leads/${leadId}/payments`, data, withKey(key)),
  refund: (id, data, key) => api.post(`/finance/payments/${id}/refund`, data, withKey(key)),
  reverse: (id, data, key) => api.post(`/finance/payments/${id}/reverse`, data, withKey(key)),
  correct: (id, data, key) => api.post(`/finance/payments/${id}/correct`, data, withKey(key)),
  complete: (id, data) => api.post(`/finance/payments/${id}/complete`, data),
  cancel: (id, data) => api.post(`/finance/payments/${id}/cancel`, data),
  amend: (id, data) => api.patch(`/finance/payments/${id}/details`, data),
  void: (id, data, key) => api.post(`/finance/payments/${id}/void`, data, withKey(key)),
  hide: (id, data) => api.post(`/finance/payments/${id}/hide`, data),
  restore: (id, data) => api.post(`/finance/payments/${id}/restore`, data),
  adjustBooked: (leadId, data) => api.post(`/finance/leads/${leadId}/booked-value/adjust`, data),
  audit: (leadId) => api.get('/finance/audit', { params: { lead_id: leadId } }),
};

// ============================================
// Lead Stages
// ============================================
export const stageAPI = {
  getAll: (options) => cachedGet('/lead-stages', {}, options),
  create: (data) => api.post('/lead-stages', data),
  update: (id, data) => api.put(`/lead-stages/${id}`, data),
  delete: (id) => api.delete(`/lead-stages/${id}`),
  reorder: (stages) => api.put('/lead-stages/reorder', { stages }),
};

// ============================================
// Lead Statuses
// ============================================
export const statusAPI = {
  getAll: (params) => api.get('/lead-statuses', { params }),
  byStage: (options) => cachedGet('/lead-statuses/by-stage', {}, options),
  history: (leadId) => api.get(`/lead-statuses/history/${leadId}`),
  create: (data) => api.post('/lead-statuses', data),
  update: (id, data) => api.put(`/lead-statuses/${id}`, data),
  delete: (id) => api.delete(`/lead-statuses/${id}`),
  reorder: (statuses) => api.put('/lead-statuses/reorder', { statuses }),
};

// ============================================
// Templates
// ============================================
export const templateAPI = {
  getAll: (params) => api.get('/templates', { params }),
  create: (data) => api.post('/templates', data),
  update: (id, data) => api.put(`/templates/${id}`, data),
  delete: (id) => api.delete(`/templates/${id}`),
  generate: (id, data) => api.post(`/templates/${id}/send`, data),
};

// ============================================
// Automations (sequences + trigger rules)
// ============================================
export const automationAPI = {
  getSequences: () => api.get('/automations/sequences'),
  createSequence: (data) => api.post('/automations/sequences', data),
  // Photo, document or video for a step to send. Returns { url, name, type, size, mime, preview_url }.
  uploadStepMedia: (file, onUploadProgress) => { const fd = new FormData(); fd.append('file', file); return api.post('/automations/media', fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 300000, onUploadProgress }); },
  updateSequence: (id, data) => api.put(`/automations/sequences/${id}`, data),
  // Sends one step to the signed-in user's own phone only (the server picks the number).
  testSend: (data) => api.post('/automations/test-send', data),
  leadTimeline: (leadId) => api.get(`/automations/leads/${leadId}/timeline`),
  sequenceAnalytics: (id, days = 30) => api.get(`/automations/sequences/${id}/analytics`, { params: { days } }),
  deleteSequence: (id) => api.delete(`/automations/sequences/${id}`),
  getRules: () => api.get('/automations/rules'),
  createRule: (data) => api.post('/automations/rules', data),
  updateRule: (id, data) => api.put(`/automations/rules/${id}`, data),
  deleteRule: (id) => api.delete(`/automations/rules/${id}`),
  enrollBulk: (leadIds, sequenceId) => api.post('/automations/enroll-bulk', { lead_ids: leadIds, sequence_id: sequenceId }),
  getEnrollments: (leadIds) => api.get('/automations/enrollments', { params: { lead_ids: leadIds.join(',') } }),
  recoverEnrollment: (id, data) => api.post(`/automations/enrollments/${id}/recover`, data),
  getLeads: (params, signal) => api.get('/automations/leads', { params, signal }),
};

// ============================================
// Lead Assignment Rules
// ============================================
export const assignmentRuleAPI = {
  getAll: () => api.get('/automations/assignment-rules'),
  create: (data) => api.post('/automations/assignment-rules', data),
  update: (id, data) => api.put(`/automations/assignment-rules/${id}`, data),
  delete: (id) => api.delete(`/automations/assignment-rules/${id}`),
  reorder: (ids) => api.put('/automations/assignment-rules/reorder', { ids }),
};

// ============================================
// Payments
// ============================================
export const paymentAPI = {
  getPlans: () => api.get('/payments/plans'),
  createSubscription: (planName, billingPeriod) => api.post('/payments/create-subscription', { planName, billingPeriod }),
  verifySubscription: (data) => api.post('/payments/verify-subscription', data),
};

// ============================================
// Super Admin (platform-level, cross-tenant)
// ============================================
export const superAdminAPI = {
  getStats: () => api.get('/super-admin/stats'),
  getTenants: () => api.get('/super-admin/tenants'),
  createTenant: (data) => api.post('/super-admin/tenants', data),
  updateTenant: (id, data) => api.put(`/super-admin/tenants/${id}`, data),
  deleteTenant: (id) => api.delete(`/super-admin/tenants/${id}`),
  extendTrial: (id, days) => api.post(`/super-admin/tenants/${id}/extend-trial`, { days }),
  getPlans: () => api.get('/super-admin/plans'),
  createPlan: (data) => api.post('/super-admin/plans', data),
  updatePlan: (id, data) => api.put(`/super-admin/plans/${id}`, data),
  getUsers: () => api.get('/super-admin/users'),
  updateUser: (id, data) => api.put(`/super-admin/users/${id}`, data),
  deleteUser: (id) => api.delete(`/super-admin/users/${id}`),
  getLeads: (params) => api.get('/super-admin/leads', { params }),
  getLeadsSummary: () => api.get('/super-admin/leads/summary'),
  getLeadActivity: (id) => api.get(`/super-admin/leads/${id}/activity`),
  getBillingSummary: () => api.get('/super-admin/billing/summary'),
  getWorkspaceRevenue: () => api.get('/super-admin/billing/workspace-revenue'),
  getPaymentHistory: () => api.get('/super-admin/billing/payments'),
  getActivityLogs: (params) => api.get('/super-admin/activity-logs', { params }),
  getWorkspaceGrowthTrend: () => api.get('/super-admin/trends/workspace-growth'),
  getLeadsTrend: () => api.get('/super-admin/trends/leads'),
  getRevenueTrend: () => api.get('/super-admin/trends/revenue'),
  getAutomations: () => api.get('/super-admin/automations'),
  getCampaigns: (params) => api.get('/super-admin/campaigns', { params }),
  getCampaignSummary: () => api.get('/super-admin/campaigns/summary'),
  createCampaign: (data) => api.post('/super-admin/campaigns', data),
  setCampaignStatus: (id, status) => api.put(`/super-admin/campaigns/${id}/status`, { status }),
  getTemplates: (params) => api.get('/super-admin/templates', { params }),
  updateTemplate: (id, data) => api.put(`/super-admin/templates/${id}`, data),
  deleteTemplate: (id) => api.delete(`/super-admin/templates/${id}`),
  getBookings: (params) => api.get('/super-admin/bookings', { params }),
  getWhatsAppConversations: (params) => api.get('/super-admin/whatsapp/conversations', { params }),
  getWhatsAppMessages: (id) => api.get(`/super-admin/whatsapp/conversations/${id}/messages`),
  sendWhatsAppMessage: (id, text) => api.post(`/super-admin/whatsapp/conversations/${id}/send`, { text }),
  getSettings: () => api.get('/super-admin/settings'),
  updateSettings: (data) => api.put('/super-admin/settings', data),
  getDeletionHistory: (params) => api.get('/super-admin/history/deletions', { params }),
  getCleanupHistory: (params) => api.get('/super-admin/history/cleanups', { params }),
  getAiOverview: () => api.get('/super-admin/ai/overview'),
  getAiIntegrations: () => api.get('/super-admin/ai/integrations'),
  createAiIntegration: (data) => api.post('/super-admin/ai/integrations', data),
  updateAiIntegration: (id, data) => api.put(`/super-admin/ai/integrations/${id}`, data),
  testAiIntegration: (id) => api.post(`/super-admin/ai/integrations/${id}/test`),
  deleteAiIntegration: (id) => api.delete(`/super-admin/ai/integrations/${id}`),
  getIntegrationsOverview: () => api.get('/super-admin/integrations/overview'),
  getSupportTickets: (params) => api.get('/super-admin/support/tickets', { params }),
  updateSupportTicket: (id, data) => api.put(`/super-admin/support/tickets/${id}`, data),
};

// ============================================
// ⭐ NEW: Notes
// ============================================
export const notesAPI = {
  getByLead: (leadId) => api.get(`/notes/lead/${leadId}`),
  create: (leadId, data) => api.post(`/notes/lead/${leadId}`, data),
  update: (leadId, noteId, data) => api.put(`/notes/lead/${leadId}/${noteId}`, data),
  delete: (leadId, noteId) => api.delete(`/notes/lead/${leadId}/${noteId}`),
};

// ============================================
// ⭐ NEW: Attachments
// ============================================
export const attachmentsAPI = {
  getByLead: (leadId) => api.get(`/attachments/lead/${leadId}`),
  upload: (leadId, formData) => api.post(`/attachments/lead/${leadId}`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }),
  delete: (leadId, attachmentId) => api.delete(`/attachments/lead/${leadId}/${attachmentId}`),
  shareWhatsApp: (leadId, attachmentId) => api.post(`/attachments/lead/${leadId}/${attachmentId}/share-whatsapp`),
};

// ============================================
// ⭐ NEW: Brochures
// ============================================
export const brochuresAPI = {
  getAll: (params) => api.get('/brochures', { params }),
  upload: (formData) => api.post('/brochures', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }),
  delete: (id) => api.delete(`/brochures/${id}`),
  shareWithLead: (brochureId, leadId) => api.post(`/brochures/${brochureId}/share/${leadId}`),
};

// ============================================
// ⭐ NEW: Quotations
// ============================================
export const quotationsAPI = {
  getAll: (params) => api.get('/quotations', { params }),
  getOne: (id) => api.get(`/quotations/${id}`),
  create: (data) => api.post('/quotations', data),
  update: (id, data) => api.put(`/quotations/${id}`, data),
  send: (id) => api.post(`/quotations/${id}/send`),
  accept: (id) => api.post(`/quotations/${id}/accept`),
  reject: (id, reason) => api.post(`/quotations/${id}/reject`, { reason }),
  delete: (id) => api.delete(`/quotations/${id}`),
};

// ============================================
// Integrations
// ============================================
export const integrationsAPI = {
  getSettings: () => api.get('/integrations/settings'),
  updateSettings: (data) => api.put('/integrations/settings', data),
  generateApiKey: () => api.post('/integrations/api-key'),
  revokeApiKey: () => api.delete('/integrations/api-key'),
  getEmbedScript: () => api.get('/integrations/embed-script'),
  facebookAuth: (user_token) => api.post('/integrations/facebook/auth', { user_token }),
  whatsappEmbeddedSignup: (data) => api.post('/integrations/whatsapp/embedded-signup', data),
  whatsappReconnect: () => api.post('/integrations/whatsapp/reconnect'),
  facebookConnectPage: (data) => api.post('/integrations/facebook/connect-page', data),
  facebookSyncStatus: (options) => cachedGet('/integrations/facebook/sync-status', {}, options),
  facebookSyncLeads: () => api.post('/integrations/facebook/sync-leads'),
  getCapiStats: () => api.get('/integrations/meta/capi-stats'),
  getAdAccounts: () => api.get('/integrations/facebook/ad-accounts'),
  syncAdInsights: () => api.post('/integrations/facebook/sync-ad-insights'),
};

// ============================================
// Google Ads Lead Form Integrations
// ============================================
export const googleAdsIntegrationsAPI = {
  list: () => api.get('/integrations/google-ads'),
  get: (id) => api.get(`/integrations/google-ads/${id}`),
  create: (data) => api.post('/integrations/google-ads', data),
  update: (id, data) => api.put(`/integrations/google-ads/${id}`, data),
  regenerateKey: (id) => api.post(`/integrations/google-ads/${id}/regenerate-key`),
  revealKey: (id) => api.get(`/integrations/google-ads/${id}/reveal-key`),
  deleteTestLeads: (id) => api.delete(`/integrations/google-ads/${id}/test-leads`),
  delete: (id) => api.delete(`/integrations/google-ads/${id}`),
};

// ============================================
// Recordings
// ============================================
export const recordingAPI = {
  getByLead: (leadId) => api.get(`/recordings/${leadId}`),
  upload: (leadId, file, title) => {
    const fd = new FormData();
    fd.append('file', file);
    if (title) fd.append('title', title);
    return api.post(`/recordings/${leadId}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  getTeam: (params) => api.get('/recordings/team', { params }),
  delete: (id) => api.delete(`/recordings/${id}`),
  retry: (id) => api.post(`/recordings/${id}/retry`),
};

// ============================================
// AI Calling Agent
// ============================================
export const aiCallingAPI = {
  getSettings: () => api.get('/ai-calling/settings'),
  updateSettings: (data) => api.put('/ai-calling/settings', data),
  getVoices: () => api.get('/ai-calling/voices'),
  getAgents: () => api.get('/ai-calling/agents'),
  createAgent: (data) => api.post('/ai-calling/agents', data),
  updateAgent: (id, data) => api.put(`/ai-calling/agents/${id}`, data),
  deleteAgent: (id) => api.delete(`/ai-calling/agents/${id}`),
  getLeadCalls: (leadId) => api.get(`/ai-calling/leads/${leadId}/calls`),
  callLead: (leadId, agentId) => api.post(`/ai-calling/leads/${leadId}/call`, { agentId }),
  getCall: (id) => api.get(`/ai-calling/calls/${id}`),
};

// ============================================
// Sales Playbook & Coaching
// ============================================
export const playbookAPI = {
  get: () => api.get('/playbook'),
  regenerate: () => api.post('/playbook/generate'),
  getCoaching: (params) => api.get('/playbook/coaching', { params }),
};

// ============================================
// Notifications
// ============================================
export const notificationsAPI = {
 markVisible:ids=>api.put("/notifications/read-visible",{ids}),
  getAll: () => api.get('/notifications'),
  getCount: () => api.get('/notifications/count'),
  markRead: (id) => api.put(`/notifications/${id}/read`),
  markAllRead: () => api.put('/notifications/read-all'),
  getGroups: () => api.get('/notifications/groups'),
};

// ============================================
// CurveLead Voice (human-agent calling)
// ============================================
export const voiceAPI = {
  status: () => api.get('/voice/status'),
  token: () => api.post('/voice/token'),
  authorize: (leadId) => api.post('/voice/calls/authorize', { leadId }),
  createCall: (authorizationId) => api.post('/voice/calls', { authorizationId, mode: 'client' }),
  hangup: (id) => api.post(`/voice/calls/${id}/hangup`),
  outcome: (id, data) => api.post(`/voice/calls/${id}/outcome`, data),
  getCall: (id) => api.get(`/voice/calls/${id}`),
  listCalls: (params) => api.get('/voice/calls', { params }),
  agentReport: (params) => api.get('/voice/reports/agents', { params }),
  rates: () => api.get('/voice/rates'),
  numbers: () => api.get('/voice/numbers'),
  wallet: () => api.get('/voice/wallet'),
  walletTransactions: (params) => api.get('/voice/wallet/transactions', { params }),
  registerDevice: (data) => api.post('/voice/devices', data),
  topup: (amountMinor) => api.post('/voice/wallet/topup', { amountMinor }),
  topupVerify: (data) => api.post('/voice/wallet/topup/verify', data),
};

// Platform super-admin setup of calling (per organization), plus global country routes.
export const voiceAdminAPI = {
  routes: () => api.get('/voice/admin/routes'),
  setRoute: (data) => api.put('/voice/admin/routes', data),
  overview: (tenantId) => api.get(`/voice/admin/tenants/${tenantId}`),
  saveAccount: (tenantId, data) => api.put(`/voice/admin/tenants/${tenantId}/account`, data),
  addNumber: (tenantId, data) => api.post(`/voice/admin/tenants/${tenantId}/numbers`, data),
  updateNumber: (id, data) => api.put(`/voice/admin/numbers/${id}`, data),
  addRate: (data) => api.post('/voice/admin/rates', data),
};

export default api;

export const featureAPI = {
 overview:()=>api.get("/features/overview"), onboarding:data=>api.put("/features/onboarding",data),
 config:()=>api.get('/features/config'), saveConfig:data=>api.put('/features/config',data),
 health:()=>api.get('/features/health'), cannedReplies:()=>api.get('/features/canned-replies'),
 capiEvents:()=>api.get('/features/capi-events'), webhooks:()=>api.get('/features/webhooks'),
 createWebhook:data=>api.post('/features/webhooks',data), disableWebhook:id=>api.delete(`/features/webhooks/${id}`),
 deliveries:()=>api.get('/features/deliveries'), broadcasts:()=>api.get('/features/broadcasts'),
 attributes:(id,data)=>api.put(`/whatsapp/conversation/${id}/attributes`,data),
};
