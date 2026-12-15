import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import React from 'react';
import { create, act } from 'react-test-renderer';
const require = createRequire(import.meta.url);
// Pure helper modules (no side effects) are loaded for real; everything else the editor imports is stubbed below.
function pureUtil(file) {
 const m = { exports: {} };
 vm.runInNewContext(require('esbuild').transformSync(readFileSync(new URL('../src/' + file, import.meta.url),'utf8'), { loader:'js',format:'cjs' }).code, { module:m, exports:m.exports, require:(name)=>pureUtil('utils/' + name.replace(/^\.\//,'').replace(/(\.js)?$/,'.js')) });
 return m.exports;
}
function component(file, apis) {
 const module = { exports: {} };
 const code = require('esbuild').transformSync(readFileSync(new URL('../src/' + file, import.meta.url),'utf8'), { loader:'jsx',format:'cjs',jsx:'automatic' }).code;
 vm.runInNewContext(code,{module,exports:module.exports,console,require(name){
  if(name==='react')return React;
  if(name==='react/jsx-runtime')return require(name);
  if(name==='lucide-react')return new Proxy({},{get:()=> 'span'});
  if(name.includes('services/api'))return apis;
  if(name.includes('AuthContext'))return{useAuth:()=>({user:{role:'admin'}})};
  if(name.includes('ConfirmDialog'))return{useConfirmDialog:()=>async()=>true};
  if(name.includes('Toast'))return{useToast:()=>({success:()=>{},error:message=>{throw new Error(message);}})};
  if(name.includes('utils/delay'))return pureUtil('utils/delay.js');
  if(name.includes('utils/leadVariables'))return pureUtil('utils/leadVariables.js');
  if(name.includes('utils/sequenceStatus'))return pureUtil('utils/sequenceStatus.js');
  if(name.includes('utils/sequenceSteps'))return pureUtil('utils/sequenceSteps.js');
  if(name.includes('utils/presetLibrary'))return pureUtil('utils/presetLibrary.js');
  if(name.includes('utils/templateCheck'))return pureUtil('utils/templateCheck.js');
  if(name.includes('/PresetSetup'))return{__esModule:true,default:component('pages/LeadAutomation/PresetSetup.jsx',apis)};
  if(name.includes('utils/automationInsights'))return pureUtil('utils/automationInsights.js');
  if(name.includes('utils/failureReason'))return pureUtil('utils/failureReason.js');
  if(name.includes('utils/leadTime'))return pureUtil('utils/leadTime.js');
  if(name==='react-router-dom')return{Link:({to,children})=>React.createElement('a',{href:to},children)};
  if(name.includes('/SequenceResults'))return{__esModule:true,default:component('pages/LeadAutomation/SequenceResults.jsx',apis)};
  if(name.includes('/AutomationTimeline'))return{__esModule:true,default:component('components/lead/AutomationTimeline.jsx',apis)};
  if(name.includes('utils/replyRoutes'))return pureUtil('utils/replyRoutes.js');
  if(name.includes('utils/sequenceReview'))return pureUtil('utils/sequenceReview.js');
  if(name.includes('/ReplyRoutesEditor'))return{__esModule:true,default:component('pages/LeadAutomation/ReplyRoutesEditor.jsx',apis)};
  if(name.includes('/SequenceReview'))return{__esModule:true,default:component('pages/LeadAutomation/SequenceReview.jsx',apis)};
  if(name.includes('/TestSend'))return{__esModule:true,default:component('pages/LeadAutomation/TestSend.jsx',apis)};
  if(name.includes('/CheckRow'))return{__esModule:true,default:component('pages/LeadAutomation/CheckRow.jsx',apis)};
  if(name.includes('/SequenceEditor'))return{__esModule:true,default:component('pages/LeadAutomation/SequenceEditor.jsx',apis)};
  if(name.includes('/SequenceList'))return{__esModule:true,default:component('pages/LeadAutomation/SequenceList.jsx',apis)};
  if(name.includes('VariableHelp'))return{__esModule:true,default:()=>null,UnknownVariables:()=>null};
  return{__esModule:true,default:()=>null};
 }});
 return module.exports.default;
}
test('editing preserves routes, stop conditions, language and parameter mapping in the save payload',async()=>{
 let saved;
 const common={id:'common',name:'Enquiry',description:'',is_active:false,stop_conditions:{on_reply:true,demo_booked:true,customer_converted:true},steps:[{channel:'whatsapp',delay_minutes:0,message:'',always_template:true,approved_template_name:'welcome',template_language:'en_US',template_parameters:[{field:'name'}],reply_routes:[{answer:'1',classification:'New Business',aliases:['starting a business'],sequence_id:'branch'}]}]};
 const empty=async()=>({data:{}});
 const Builder=component('pages/LeadAutomation/AutomationBuilder.jsx',{automationAPI:{getSequences:async()=>({data:{sequences:[common,{id:'branch',name:'Branch',steps:[]}]}}),getRules:async()=>({data:{rules:[]}}),updateSequence:async(id,body)=>{saved=body;}},stageAPI:{getAll:empty},statusAPI:{getAll:empty,byStage:empty},campaignAPI:{getAll:empty},templateAPI:{getAll:empty},whatsappAPI:{getBroadcastTemplates:async()=>({data:{templates:[]}})}});
 let r;await act(async()=>{r=create(React.createElement(Builder));});
 await act(async()=>r.root.findByProps({'aria-label':'Edit sequence Enquiry'}).props.onClick());
 assert.equal(r.root.findByProps({'aria-label':'Step 1 template language'}).props.value,'en_US');
 assert.equal(r.root.findByProps({'aria-label':'Step 1 parameter 1'}).props.value,'name');
 const update=r.root.findAllByType('button').find(b=>b.children.includes('Update'));
 await act(async()=>update.props.onClick());
 assert.equal(saved.is_active,false);assert.equal(saved.stop_conditions.demo_booked,true);assert.equal(saved.steps[0].always_template,true);assert.deepEqual(JSON.parse(JSON.stringify(saved.steps[0].reply_routes)),common.steps[0].reply_routes);
 await act(async()=>r.unmount());
});
test('uncertain-delivery UI requires a note and provider ID before confirming sent',async()=>{
 let saved;let recovered=0;
 const Recovery=component('components/lead/AutomationRecovery.jsx',{automationAPI:{recoverEnrollment:async(id,body)=>{saved={id,...body};}}});
 let r;await act(async()=>{r=create(React.createElement(Recovery,{enrollment:{id:'e',status:'uncertain',last_error:'timeout'},onRecovered:()=>recovered++}));});
 const button=()=>r.root.findAllByType('button').find(b=>b.children.includes('Confirm sent'));
 assert.equal(button().props.disabled,true);
 await act(async()=>r.root.findByType('textarea').props.onChange({target:{value:'Verified with provider'}}));
 assert.equal(button().props.disabled,true);
 await act(async()=>r.root.findByType('input').props.onChange({target:{value:'wamid-confirmed'}}));
 assert.equal(button().props.disabled,false);
 await act(async()=>button().props.onClick());
 assert.equal(saved.action,'confirmed_sent');assert.equal(saved.provider_id,'wamid-confirmed');assert.equal(recovered,1);
 await act(async()=>r.unmount());
});

const textOf = (node) => (node == null ? '' : typeof node === 'string' ? node : Array.isArray(node) ? node.map(textOf).join(' ') : textOf(node.children));
test('the sequence list shows status, lead counts, what starts each sequence, and the right actions',async()=>{
 const List=component('pages/LeadAutomation/SequenceList.jsx',{});
 const seqs=[
  {id:'a',name:'Nurture',is_active:true,steps:[1,2,3],enrolled_total:12,enrolled_active:7,with_errors:0,in_review:1},
  {id:'b',name:'Winback',is_active:false,steps:[1],enrolled_total:4,enrolled_active:0,with_errors:0,in_review:0},
  {id:'c',name:'Fresh',is_active:false,steps:[],enrolled_total:0},
  {id:'d',name:'Broken',is_active:true,steps:[1],enrolled_total:3,enrolled_active:1,with_errors:2},
  {id:'e',name:'Paused failures',is_active:false,steps:[1],enrolled_total:2,enrolled_active:0,with_errors:1,in_review:1},
 ];
 const rules=[{id:'r1',sequence_id:'a',is_active:true,trigger_type:'new_lead'},{id:'r2',sequence_id:'b',is_active:false,trigger_type:'new_lead'}];
 const calls=[];
 const handlers={onEdit:s=>calls.push(['edit',s.id]),onToggle:s=>calls.push(['toggle',s.id]),onDuplicate:s=>calls.push(['dup',s.id]),onDelete:s=>calls.push(['del',s.id]),onCancel:s=>calls.push(['cancel',s.id])};
 let r;await act(async()=>{r=create(React.createElement(List,{sequences:seqs,rules,isAdmin:true,triggerLabel:x=>x.trigger_type==='new_lead'?'New lead received':'?',...handlers}));});
 const all=textOf(r.toJSON()).replace(/\s+/g,' ');
 for(const t of ['Active','Paused','Draft','Has errors','3 steps','12 leads enrolled (7 in progress)','1 needs review','Starts when: New lead received','New lead received (off)','No trigger starts this sequence yet','2 leads blocked or failed'])assert.ok(all.includes(t),t);
 const btn=label=>r.root.findByProps({'aria-label':label});
 assert.ok(btn('Pause sequence Nurture')&&btn('Resume sequence Winback')&&btn('Turn on sequence Fresh'));
 assert.ok(btn('Cancel follow-ups for Nurture'));
 assert.ok(btn('Cancel follow-ups for Paused failures'),'paused sequence with failed/review enrollments can be cancelled');
 for(const [label,expected] of [['Pause sequence Nurture',['toggle','a']],['Resume sequence Winback',['toggle','b']],['Cancel follow-ups for Nurture',['cancel','a']],['Duplicate sequence Fresh',['dup','c']],['Delete sequence Broken',['del','d']],['Edit sequence Nurture',['edit','a']]]){
  calls.length=0;await act(async()=>btn(label).props.onClick());assert.deepEqual(calls[0],expected,label);
 }
 await act(async()=>r.unmount());
 await act(async()=>{r=create(React.createElement(List,{sequences:seqs,rules,isAdmin:false,triggerLabel:()=>'x',...handlers}));});
 assert.equal(r.root.findAllByType('button').length,0,'staff who cannot manage automations see no action buttons');
 assert.ok(textOf(r.toJSON()).includes('Nurture'));
 await act(async()=>r.unmount());
});

test('the timeline editor reads as sentences, shows what starts the sequence and previews each message',async()=>{
 const Editor=component('pages/LeadAutomation/SequenceEditor.jsx',{});
 const calls=[];
 const form={name:'Nurture',description:'',is_active:false,stop_conditions:{on_reply:true,demo_booked:false,customer_converted:false},steps:[
  {channel:'whatsapp',delay_minutes:0,message:'Hi {{name}} from {{city}}!',template_parameters:[],reply_routes:[],media:[]},
  {channel:'whatsapp',delay_minutes:1440,message:'Still interested, {{name}}?',template_parameters:[],reply_routes:[],media:[]},
  {channel:'whatsapp',delay_minutes:60,message:'',always_template:true,approved_template_name:'welcome',template_language:'en_US',template_parameters:[{field:'name'},{field:'location'}],reply_routes:[],media:[]},
 ]};
 const props={editing:false,form,setForm:()=>{},errors:{},setErrors:()=>{},updateStep:(i,p)=>calls.push(['update',i,p]),addStep:()=>calls.push(['add']),removeStep:i=>calls.push(['remove',i]),moveStep:(i,d)=>calls.push(['move',i,d]),
  triggers:[{label:'New lead received',off:false}],triggerHint:'No trigger yet',approvedTemplates:[{name:'welcome',language:'en_US',status:'APPROVED',components:[{type:'BODY',text:'Hi {{1}}, from {{2}}'}]}],messageTemplates:[],otherSequences:[],onSave:()=>calls.push(['save']),onClose:()=>calls.push(['close'])};
 let r;await act(async()=>{r=create(React.createElement(Editor,props));});
 const all=textOf(r.toJSON()).replace(/\s+/g,' ');
 for(const t of ['Starts when','New lead received','Send a WhatsApp message straight away','If no reply after 1 day, send a WhatsApp message','If no reply after 1 hour, send the template “welcome”',
   'Hi Priya from Baramati!','Still interested, Priya?','Hi Priya, from Baramati','Create'])assert.ok(all.includes(t),t);
 const byLabel=l=>r.root.findByProps({'aria-label':l});
 assert.equal(byLabel('Maximum follow-ups').props.value,30);
 assert.equal(byLabel('Maximum follow-ups').props.max,'30');
 // the third step uses a template, so its advanced options are already open and its fields are there
 assert.equal(byLabel('Step 3 template language').props.value,'en_US'); assert.equal(byLabel('Step 3 parameter 2').props.value,'location');
 assert.equal(r.root.findAllByProps({'aria-label':'Step 1 template language'}).length,0,'a plain step keeps advanced options collapsed');
 for(const [label,expected] of [['Move step 2 up',['move',1,-1]],['Move step 2 down',['move',1,1]],['Remove step 3',['remove',2]]]){calls.length=0;await act(async()=>byLabel(label).props.onClick());assert.deepEqual(calls[0],expected,label);}
 assert.equal(byLabel('Move step 1 up').props.disabled,true);assert.equal(byLabel('Move step 3 down').props.disabled,true);
 calls.length=0;await act(async()=>r.root.findAllByType('button').find(b=>b.children.some(c=>typeof c==='string'&&c.includes('Add a step'))).props.onClick());assert.deepEqual(calls[0],['add']);
 calls.length=0;await act(async()=>byLabel('Step 2 wait').props.onChange({target:{value:'3'}}));assert.deepEqual(JSON.parse(JSON.stringify(calls[0])),['update',1,{delay_unit:'days',delay_minutes:4320}]);
 calls.length=0;await act(async()=>byLabel('Step 2 delay unit').props.onChange({target:{value:'weeks'}}));assert.deepEqual(JSON.parse(JSON.stringify(calls[0])),['update',1,{delay_unit:'weeks',delay_minutes:10080}]);
 calls.length=0;await act(async()=>r.root.findAllByType('button').find(b=>b.children.includes('Create')).props.onClick());assert.deepEqual(calls[0],['save']);
 await act(async()=>r.unmount());
 // without "stop when the lead replies" later steps read as a plain wait, and with no trigger the hint is shown
 await act(async()=>{r=create(React.createElement(Editor,{...props,triggers:[],form:{...form,stop_conditions:{on_reply:false}}}));});
 const plain=textOf(r.toJSON()).replace(/\s+/g,' ');
 assert.ok(plain.includes('Wait 1 day, then send a WhatsApp message')&&!plain.includes('If no reply after 1 day')&&plain.includes('No trigger yet'));
 await act(async()=>r.unmount());
});

const str=n=>n.children.filter(c=>typeof c==='string').join('');
test('buttons branch in one click, the default path is stated, business hours can be set and the review explains the rules',async()=>{
 const sent=[];const calls=[];
 const apis={automationAPI:{testSend:async body=>{sent.push(body);return{data:{sent:true,to_last4:'3210',window_note:'Free-text messages reach your phone only within 24 hours.'}};}}};
 const Editor=component('pages/LeadAutomation/SequenceEditor.jsx',apis);
 const template={name:'demo_confirm',language:'en',status:'APPROVED',category:'MARKETING',components:[{type:'BODY',text:'Hi {{1}}'},{type:'BUTTONS',buttons:[{type:'QUICK_REPLY',text:'Yes'},{type:'QUICK_REPLY',text:'Reschedule'}]}]};
 const step={channel:'whatsapp',delay_minutes:0,message:'Hi',approved_template_name:'demo_confirm',template_language:'en',template_parameters:[{field:'name'}],reply_routes:[],media:[]};
 const props={editing:false,form:{name:'Demo',description:'',is_active:false,stop_conditions:{on_reply:false},steps:[step]},setForm:()=>{},errors:{},setErrors:()=>{},updateStep:(i,p)=>calls.push([i,p]),addStep:()=>{},removeStep:()=>{},moveStep:()=>{},
  triggers:[{label:'a demo is booked',off:false}],triggerHint:'',approvedTemplates:[template],messageTemplates:[],otherSequences:[],optIn:{total:10,opted_in:4},onSave:()=>{},onClose:()=>{}};
 let r;await act(async()=>{r=create(React.createElement(Editor,props));});
 const text=()=>textOf(r.toJSON()).replace(/\s+/g,' ');
 const branch=r.root.findAllByType('button').find(b=>str(b).includes('Branch on button reply'));
 assert.ok(branch&&str(branch).includes('“Yes”, “Reschedule”'));
 await act(async()=>branch.props.onClick());
 assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1))),[0,{reply_routes:[{answer:'Yes',classification:'Yes',aliases:[],sequence_id:''},{answer:'Reschedule',classification:'Reschedule',aliases:[],sequence_id:''}]}]);
 calls.length=0;for(const box of r.root.findAllByType('input').filter(i=>i.props.type==='checkbox'))await act(async()=>box.props.onChange({target:{checked:true}}));
 assert.ok(calls.some(([,p])=>p.business_hours_only===true),'the business-hours checkbox updates the step');
 // the business-hours checkbox, the review, and the test-send button are present
 assert.ok(text().includes('Only send during business hours')&&text().includes('lead’s own time zone'));
 for(const t of ['Review before you turn it on','Starts when a demo is booked','Marketing template','4 of 10 leads (40%)','Only an opt-out stops this sequence'])assert.ok(text().includes(t),t);
 // with routes present the default path is stated plainly
 await act(async()=>{r.update(React.createElement(Editor,{...props,form:{...props.form,steps:[{...step,reply_routes:[{answer:'Yes',classification:'Yes',aliases:[],sequence_id:''}]}]}}));});
 assert.ok(text().includes('Otherwise: Any other reply goes to a team member to review.'));
 await act(async()=>r.root.findByProps({'aria-label':'Step 1 send test to my own number'}).props.onClick());
 assert.equal(sent.length,1);assert.equal(sent[0].step.approved_template_name,'demo_confirm');assert.equal(Object.keys(sent[0]).join(),'step','the request names no recipient');
 assert.ok(text().includes('Sent to your number ending 3210.')&&text().includes('within 24 hours'));
 await act(async()=>r.unmount());
});

test('sequence results show the funnel, why leads stopped or failed, opt-in coverage and who needs attention',async()=>{
 const asked=[];
 const data={sequence:{id:'s1'},days:30,enrolled:{total:3,by_status:{failed:1,blocked:1,cancelled:1},completed:0,completion_rate:0},stopped_because:[{reason:'opted_out',count:1}],
  steps:[{step_number:1,channel:'whatsapp',template:'welcome',sent:4,delivered:3,read:2,failed:0,replied:1,reply_rate:25}],failure_reasons:[{code:'131047',detail:'[131047] (#131047) Graph API error',count:2}],
  opt_in:{total:10,opted_in:4,opted_out:1,held_for_opt_in:2,coverage_rate:40},problems:[{enrollment_id:'e1',lead_id:'l1',lead_name:'Asha',status:'blocked',current_step:0,reason:'blocked_no_opt_in'}]};
 const Results=component('pages/LeadAutomation/SequenceResults.jsx',{automationAPI:{sequenceAnalytics:async(id,days)=>{asked.push([id,days]);return{data};}}});
 let r;await act(async()=>{r=create(React.createElement(Results,{sequence:{id:'s1',name:'Welcome',is_active:true,with_errors:2,enrolled_total:3},onClose:()=>{}}));});
 const all=textOf(r.toJSON()).replace(/\s+/g,' ').replace(/ ([.:,%])/g,'$1');
 for(const t of ['Has errors','Leads added in this period: 3','1 failed · 1 held back · 1 stopped','1. WhatsApp · welcome','75%','1 × The lead opted out','2 × More than 24 hours since this person last messaged you','4 of 10 leads (40%) have a WhatsApp opt-in','Asha','No WhatsApp marketing opt-in on record'])assert.ok(all.includes(t),t);
 assert.equal(r.root.findByType('a').props.href,'/leads/l1');
 await act(async()=>r.root.findByProps({'aria-label':'Time period'}).props.onChange({target:{value:'90'}}));
 assert.deepEqual(asked,[['s1',30],['s1',90]]);
 await act(async()=>r.unmount());
});
test('the lead history loads only when opened and tells the story in order, including what is next',async()=>{
 let loads=0;
 const timeline={lead:{id:'l1'},events:[{kind:'enrolled',sequence_name:'Welcome',trigger:'New lead',at:'2026-01-01T10:00:00Z'},{kind:'sent',step_number:1,channel:'whatsapp',delivery:'read',template:'welcome',at:'2026-01-01T10:01:00Z'},{kind:'failed',step_number:2,channel:'whatsapp',error:'Template missing',at:'2026-01-02T10:00:00Z'}],
  current:[{enrollment_id:'e1',sequence_name:'Welcome',status:'failed',reason:'Template missing'},{enrollment_id:'e2',sequence_name:'Long follow-up',status:'active',next_step_number:2,next_send_at:'2026-01-03T10:00:00Z',schedule:[{step_number:2,channel:'whatsapp',at:'2026-01-03T10:00:00Z'},{step_number:3,channel:'email',at:'2026-01-04T10:00:00Z'}]}]};
 const Timeline=component('components/lead/AutomationTimeline.jsx',{automationAPI:{leadTimeline:async()=>{loads++;return{data:timeline};}}});
 let r;await act(async()=>{r=create(React.createElement(Timeline,{leadId:'l1'}));});
 assert.equal(loads,0);
 await act(async()=>r.root.findByProps({'aria-label':'Show automation history'}).props.onClick());
 const all=textOf(r.toJSON()).replace(/\s+/g,' ').replace(/ ([.:,%])/g,'$1');
 assert.equal(loads,1);
 const order=['Added to “Welcome”','Step 1: WhatsApp message read','Step 2: could not be sent'].map(t=>all.indexOf(t));
 assert.ok(order.every(i=>i>=0)&&order[0]<order[1]&&order[1]<order[2],'in order');
 assert.ok(all.includes('Welcome: Failed: Template missing'));
 assert.ok(all.includes('Upcoming schedule (later dates are estimates)'));
 assert.ok(all.includes('Step 3 · Email'));
 await act(async()=>r.root.findByProps({'aria-label':'Hide automation history'}).props.onClick());assert.ok(!textOf(r.toJSON()).includes('Added to'));
 await act(async()=>r.unmount());
});
test('the sequence list offers Results only when a handler is given',async()=>{
 const List=component('pages/LeadAutomation/SequenceList.jsx',{});
 const seqs=[{id:'s1',name:'A',is_active:true,steps:[{}],with_errors:0}];const got=[];
 let r;await act(async()=>{r=create(React.createElement(List,{sequences:seqs,rules:[],isAdmin:true,triggerLabel:()=>'',onEdit(){},onToggle(){},onDuplicate(){},onDelete(){},onResults:s=>got.push(s.id)}));});
 await act(async()=>r.root.findByProps({'aria-label':'See results for sequence A'}).props.onClick());assert.deepEqual(got,['s1']);
 await act(async()=>{r.update(React.createElement(List,{sequences:seqs,rules:[],isAdmin:true,triggerLabel:()=>'',onEdit(){},onToggle(){},onDuplicate(){},onDelete(){}}));});
 assert.equal(r.root.findAllByProps({'aria-label':'See results for sequence A'}).length,0);
 await act(async()=>r.unmount());
});

test('a preset shows its templates and how to get missing ones, needs a stage, and opens the editor with its stop rules',async()=>{
 const approved={name:'demo_confirmation',status:'APPROVED',language:'en_US',category:'UTILITY',components:[{type:'BODY',text:'Hi {{1}}'}]};
 const stages=[{id:'1',name:'New'},{id:'2',name:'Demo Booked'},{id:'3',name:'Lost',is_lost:true}];
 const empty=async()=>({data:{}});
 const Builder=component('pages/LeadAutomation/AutomationBuilder.jsx',{automationAPI:{getSequences:async()=>({data:{sequences:[]}}),getRules:async()=>({data:{rules:[]}})},stageAPI:{getAll:empty},statusAPI:{getAll:empty,byStage:async()=>({data:{stages}})},campaignAPI:{getAll:empty},templateAPI:{getAll:empty},whatsappAPI:{getBroadcastTemplates:async()=>({data:{templates:[approved]}}),hubOptIns:async()=>({data:{}})}});
 let r;await act(async()=>{r=create(React.createElement(Builder));});
 const cards=r.root.findAllByType('button').filter(b=>b.findAllByType('p').some(p=>textOf(p.children).includes('Demo booking and reminders')));
 assert.equal(cards.length,1);
 await act(async()=>cards[0].props.onClick());
 const text=()=>textOf(r.toJSON()).replace(/\s+/g,' ').replace(/ ([.:,%])/g,'$1');
 // the stage was suggested from the workspace's own names, a lost stage is not offered, and templates show their state
 assert.equal(r.root.findByProps({'aria-label':'Trigger stage'}).props.value,'Demo Booked');
 assert.deepEqual(r.root.findByProps({'aria-label':'Trigger stage'}).findAllByType('option').map(o=>o.props.value),['','New','Demo Booked']);
 assert.ok(text().includes('demo_confirmation')&&text().includes('Approved and ready')&&text().includes('You do not have this template yet.'));
 assert.equal(r.root.findAllByType('a').find(a=>a.props.href==='/whatsapp?tab=templates&suggest=demo_reminder')?.props.href,'/whatsapp?tab=templates&suggest=demo_reminder');
 assert.equal(r.root.findAllByType('a').some(a=>a.props.href.includes('suggest=demo_confirmation')),false,'an approved template needs no creation link');
 // no stage, no continue
 await act(async()=>r.root.findByProps({'aria-label':'Trigger stage'}).props.onChange({target:{value:''}}));
 const go=()=>r.root.findAllByType('button').find(b=>str(b)==='Review and edit');
 assert.equal(go().props.disabled,true);
 await act(async()=>r.root.findByProps({'aria-label':'Trigger stage'}).props.onChange({target:{value:'Demo Booked'}}));
 assert.equal(go().props.disabled,false);
 await act(async()=>go().props.onClick());
 // the editor opens: the confirmation uses the approved template, the reminder keeps plain text, and replies do not stop this preset
 const all=text();
 assert.ok(all.includes('New Sequence')&&all.includes('Demo booking and reminders')&&all.includes('Stage → Demo Booked')&&all.includes('Send the template “demo_confirmation” straight away'));
 const boxes=r.root.findAllByType('input').filter(i=>i.props.type==='checkbox');
 const stop=label=>boxes.find(b=>textOf(b.parent.children).includes(label)).props.checked;
 assert.equal(stop('Stop when the lead replies'),false);assert.equal(stop('Stop when the lead becomes a customer'),true);assert.equal(stop('Stop when an appointment is booked'),false);
 await act(async()=>r.unmount());
});
