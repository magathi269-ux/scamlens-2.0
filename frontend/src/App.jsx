import React, { useEffect, useRef, useState } from 'react';
import { ShieldCheck, MessageSquareWarning, MessagesSquare, SearchCheck, Globe2, FileAudio, FileText, Image, LockKeyhole, ChevronRight, AlertCircle, Wifi, WifiOff, CheckCircle2, ExternalLink, ArrowRight, X, ScanLine, Link2, LoaderCircle, Clock3, Info, UploadCloud, Copy, Check } from 'lucide-react';
import rules from '../../shared/rules.json';
import guide from '../../shared/guide.json';
import { analyzeLocal } from './engine';
import {redactForAnalysis} from './guide.js';
import DecisionGuide from './DecisionGuide.jsx';

const API = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const MODES = [
  {id:'scam', title:'Check a scam', sub:'Suspicious SMS, calls or links', icon:MessageSquareWarning, placeholder:'Paste a suspicious SMS, chat or email here…', example:'Your account will be blocked today. Send your OTP immediately.'},
  {id:'social', title:'Check harmful messages', sub:'Bullying, abuse & threats', icon:MessagesSquare, placeholder:'Paste a message, comment or conversation excerpt…', example:'You are worthless. You better stay silent.'},
  {id:'claim', title:'Check a forward', sub:'Find related published fact checks', icon:SearchCheck, placeholder:'Paste a claim or forwarded news message…', example:'Drinking warm water prevents all viral infections.'},
];
const SOURCES = {'local-rules':'On-device rules','server-rules':'Server rules','rules+ai':'Rules + AI context','factcheck-search':'Published fact-check search'};
const formatTime = sec => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');
function safeLink(value) { try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password ? u.href : null; } catch { return null; } }

async function request(path, options={}, timeout=35000) {
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(), timeout);
  try {
    const res = await fetch(API+path,{...options,signal:controller.signal,cache:'no-store'});
    if (!res.ok) {
      const body = await res.json().catch(()=>({}));
      throw new Error(typeof body.detail === 'string' ? body.detail : 'The service could not complete the request.');
    }
    return await res.json();
  } finally { clearTimeout(timer); }
}

function Result({result, onCopy, stage, setStage}) {
  const [copied,setCopied] = useState(false);
  const tone = result.level.toLowerCase();
  const tr = key=>guide.ui[key][result.language];
  return <div className="result-content">
    <div className={'verdict '+tone}>
      <div className="verdict-summary">
        <div className="verdict-top"><span className="verdict-label">{result.mode==='claim'?'Verification status':'Risk indicators'}</span><span className="source-tag">{SOURCES[result.source] || result.source}</span></div>
        <h2>{result.mode==='claim' ? tr('statusClaim') : tr('status'+result.level)}</h2>
        <p>{result.explanation}</p>
      </div>
      
    </div>
    {result.mode==='scam'&&<DecisionGuide result={result} language={result.language} stage={stage} setStage={setStage}/>}
    {result.notices?.map((notice,i)=><div className="notice" key={i}><Info size={17}/><span>{notice}</span></div>)}
    {result.transcript && <div className="result-section"><h3><FileAudio size={19}/> Transcribed audio</h3><div className="transcript">{result.transcript}</div></div>}
    {result.verification && <div className="result-section"><h3><SearchCheck size={19}/> Related evidence</h3><p className="muted">{result.verification.message}</p>
      {result.verification.reviews.map((review,i)=><article className="review" key={i}><div className="review-meta">{review.publisher}{review.date?' · '+review.date:''}</div><p>{review.claim}</p><div className="review-bottom"><span>{review.rating}</span>{safeLink(review.url)&&<a href={safeLink(review.url)} target="_blank" rel="noopener noreferrer">Read review <ExternalLink size={14}/></a>}</div></article>)}
    </div>}
    {result.mode!=='claim' && <div className="result-section"><h3><ScanLine size={19}/> {tr('evidence')} <span className="count">{result.evidence.length}</span></h3>
      {result.evidence.length===0 ? <p className="muted empty-evidence">No matching indicators. This is not a guarantee of safety.</p> : result.evidence.map((e,i)=><article className="evidence" key={i}><div className="evidence-heading"><span>{e.category}</span><small>{e.source==='ai'?'AI context':'Rule'}</small></div><div className="quote">“{e.text}”</div><p>{e.reason}</p>{typeof e.start_time==='number'&&<span className="timestamp"><Clock3 size={14}/> {formatTime(e.start_time)} – {formatTime(e.end_time)}</span>}</article>)}
    </div>}
    {!!result.links?.length && <div className="result-section"><h3><Link2 size={19}/> Link inspection</h3><p className="muted">Links are inspected by their structure, never opened.</p>{result.links.map((l,i)=><div className="link-result" key={i}><strong>{l.host}</strong><span>{l.status}</span>{l.reasons.length>0&&<p>{l.reasons.join(' · ')}</p>}</div>)}</div>}
    {result.mode!=='scam'&&<div className="result-section next-actions"><h3><ShieldCheck size={19}/> What you can do next</h3>{result.actions.map((action,i)=><div className="action-row" key={i}><CheckCircle2 size={18}/><span>{action}</span></div>)}</div>}
    {result.score!==null&&<details className="technical-details"><summary>Technical details · heuristic warning score</summary><p>{result.score}/100 — indicator total, not probability. A low score does not mean a message is safe.</p></details>}<div className="result-footer"><span>Decision support, not a final verdict.</span><button className="text-button" onClick={async()=>{ try{await onCopy();setCopied(true);setTimeout(()=>setCopied(false),1800)}catch{setCopied(false)}}}>{copied?<Check size={16}/>:<Copy size={16}/>} {copied?'Copied':'Copy summary'}</button></div>
  </div>;
}

export default function App() {
  const [mode,setMode]=useState('scam'), [language,setLanguage]=useState('English'), [inputType,setInputType]=useState('text');
  const [text,setText]=useState(''), [audio,setAudio]=useState(null), [image,setImage]=useState(null), [extractionNotice,setExtractionNotice]=useState(''), [online,setOnline]=useState(false);
  const [network,setNetwork]=useState(navigator.onLine), [health,setHealth]=useState(null), [result,setResult]=useState(null);
  const [busy,setBusy]=useState(false), [error,setError]=useState('');
  const [stage,setStage]=useState('before'), [sampleMenu,setSampleMenu]=useState(false);
  const outputRef=useRef(null);
  const fileRef=useRef(null);
  const current=MODES.find(m=>m.id===mode);
  const tr=key=>guide.ui[key][language];
  const modeTitle=id=>tr({scam:'modeScam',social:'modeSocial',claim:'modeClaim'}[id]);
  const maskedText=mode==='claim'?text:redactForAnalysis(text);
  const samples=mode==='scam'?[['Unexpected bank warning',current.example],['Payment pressure','Please transfer the amount today to keep your booking.'],['Indirect request (AI demo)','Read out the six digits that appeared in your banking app just now.'],['Tamil / Tanglish','otp anuppunga, account block aagidum.'],['Normal message','Your order has arrived. You can collect it at the reception.']]:[[current.title,current.example]];
  useEffect(()=>{
    const connected=()=>setNetwork(navigator.onLine);
    window.addEventListener('online',connected);window.addEventListener('offline',connected);
    return()=>{window.removeEventListener('online',connected);window.removeEventListener('offline',connected);};
  },[]);
  useEffect(()=>{
    let active=true;
    if(network) request('/api/health',{},3500).then(h=>active&&setHealth(h)).catch(()=>active&&setHealth(null));
    else setHealth(null);
    return()=>{active=false;};
  },[network]);
  const clearResult=()=>{setResult(null);setError('');};
  const selectMode=id=>{setMode(id);setText('');setAudio(null);setImage(null);setExtractionNotice('');setOnline(false);setSampleMenu(false);clearResult();};
  const chooseType=type=>{setInputType(type);clearResult();setOnline(false);setExtractionNotice('');};
  const selectFile=file=>{clearResult();if(!file)return;if(file.size>10*1024*1024){setAudio(null);setError('Choose an audio file no larger than 10 MB.');return;}setAudio(file);};
  async function extractImage(){
    if(!image||!online)return;
    setBusy(true);setError('');
    try{
      const data=new FormData();data.append('file',image);data.append('language',language);data.append('consent','true');
      const extracted=await request('/api/screenshot',{method:'POST',body:data},50000);
      setText(extracted.text);setImage(null);setInputType('text');setOnline(false);setExtractionNotice(extracted.notice+' OCR language data: '+extracted.language_data+'.');
    }catch(e){setError(e.message||'Could not read the screenshot.');}finally{setBusy(false);}
  }
  async function inspect(){
    setError('');setResult(null);
    if(inputType==='image'){await extractImage();return;}
    if(inputType==='text'&&!text.trim()){setError('Paste a message or claim to inspect.');return;}
    if(inputType==='audio'&&(!audio||!online)){setError('Select an audio file and give permission for online transcription.');return;}
    setBusy(true);
    try{
      if(inputType==='text'){
        let local=analyzeLocal(text.trim(),mode,language,rules);
        if(online&&network){
          try { local=await request('/api/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:maskedText.trim(),mode,language,allow_online:true})},90000);
            // Keep private on-device indicators if masking removed information.
            const onDevice=analyzeLocal(text.trim(),mode,language,rules);
            local.evidence=[...local.evidence,...onDevice.evidence.filter(e=>!local.evidence.some(a=>a.category===e.category))];
            local.links=onDevice.links;
            if(local.score!==null){local.score=Math.max(local.score,onDevice.score);local.level=local.score>=60?'High':local.score>=30?'Medium':'Low';if(local.evidence.length){local.review_recommended=true;local.explanation=rules.copy[language].found;local.category=local.evidence[0].category;}}
            if(maskedText!==text) local.notices.push('Common private details were masked before sending to the backend. Masking may miss some details.'); }
          catch { local.notices.push('Online service is unavailable. Showing on-device analysis.'); }
        }else if(online&&!network){local.notices.push('Offline: showing on-device analysis.');}
        setResult(local);
      }else{
        if(!network) throw new Error('Audio transcription requires an internet connection.');
        const data=new FormData();data.append('file',audio);data.append('mode',mode);data.append('language',language);data.append('consent','true');
        setResult(await request('/api/audio',{method:'POST',body:data},100000));
      }
    }catch(e){setError(e.message||'Unable to complete analysis.');}
    finally{setBusy(false);}
  }
  useEffect(()=>{if(result&&window.matchMedia('(max-width: 760px)').matches)outputRef.current?.scrollIntoView({behavior:'smooth',block:'start'});},[result]);
  const reset=()=>{setText('');setAudio(null);setImage(null);setExtractionNotice('');setOnline(false);setStage('before');setSampleMenu(false);if(fileRef.current)fileRef.current.value='';clearResult();};
  async function copySummary(){
    const summary=[`ScamLens • ${result.level}`,result.explanation,...result.actions].join('\n');
    await navigator.clipboard.writeText(summary);
  }
  return <div className="app">
    <header className="topbar"><div className="topbar-inner"><a className="brand" href="/" aria-label="ScamLens home"><div className="brand-symbol"><ShieldCheck size={27} strokeWidth={2.25}/></div><div><strong>ScamLens<span> 2.0</span></strong><small>Your everyday digital safety guide</small></div></a><div className="connection"><span className={'status-dot '+(network?'on':'off')}/>{network?(health?'Backend connected':'On-device ready'):'Offline ready'}{network?<Wifi size={17}/>:<WifiOff size={17}/>}</div></div></header>
    <main className="main">
      <section className="intro"><div><h1>{tr('home')}</h1><p>{tr('intro')}</p><button className="emergency-link" disabled={busy} onClick={()=>{if(mode!=='scam')selectMode('scam');setStage('paid');setTimeout(()=>outputRef.current?.scrollIntoView({behavior:'smooth',block:'start'}),80);}}><AlertCircle size={18}/> {tr('help')}</button></div><div className="privacy"><LockKeyhole size={19}/><div><strong>{tr('privacy')}</strong><span>{tr('privacyDesc')}</span></div></div></section>
      <div className="mode-tabs" role="group" aria-label="Choose inspection mode">
        {MODES.map(m=><button type="button" disabled={busy} key={m.id} onClick={()=>selectMode(m.id)} className={'mode-tab '+(mode===m.id?'active':'')} aria-pressed={mode===m.id}><span className="mode-icon"><m.icon size={23}/></span><span><strong>{modeTitle(m.id)}</strong><small>{m.sub}</small></span>{mode===m.id&&<ChevronRight size={18} className="selected-chevron"/>}</button>)}
      </div>
      <div className="workspace">
        <section className="panel input-panel">
          <div className="panel-heading"><div><h2><current.icon size={22}/> {modeTitle(mode)}</h2><p>Paste a message, upload a screenshot or choose a voice message.</p></div><div className="input-toggle" role="group" aria-label="Input type"><button disabled={busy} className={inputType==='text'?'active':''} onClick={()=>chooseType('text')}><FileText size={17}/> {tr('text')}</button><button disabled={busy} className={inputType==='audio'?'active':''} onClick={()=>chooseType('audio')}><FileAudio size={17}/> {tr('audio')}</button><button disabled={busy} className={inputType==='image'?'active':''} onClick={()=>chooseType('image')}><Image size={17}/> {tr('photo')}</button></div></div>
          <div className="input-pad">
            <div className="language-row"><label htmlFor="language"><Globe2 size={17}/> {tr('language')}</label><select id="language" value={language} disabled={busy} onChange={e=>{setLanguage(e.target.value);clearResult();}}>{rules.languages.map(l=><option key={l} value={l}>{{English:'English',Tamil:'தமிழ்',Hindi:'हिन्दी',Tanglish:'Tanglish',Hinglish:'Hinglish'}[l]}</option>)}</select></div>
            {inputType==='text'?<>
              {extractionNotice&&<div className="notice" role="status"><Info size={17}/>{extractionNotice}</div>}
              <label className="field-label" htmlFor="message">{mode==='claim'?'Claim to check':tr('message')}</label>
              <textarea id="message" disabled={busy} value={text} onChange={e=>{setText(e.target.value);clearResult();}} maxLength={5000} placeholder={current.placeholder}/>
              <div className="field-bottom"><button disabled={busy} className="text-button" onClick={()=>setSampleMenu(v=>!v)} aria-expanded={sampleMenu}>{tr('example')} <ChevronRight size={15}/></button><small>{text.length}/5000</small></div>{sampleMenu&&<div className="samples">{samples.map(([label,value])=><button type="button" key={label} onClick={()=>{setText(value);setSampleMenu(false);clearResult();}}>{label}<ChevronRight size={15}/></button>)}</div>}
            </>:inputType==='image'?<>
              <label className="field-label" htmlFor="image-file">Screenshot to read</label>
              <div className="upload-zone"><Image size={30}/><strong>{image?image.name:'Choose a screenshot'}</strong><span>PNG, JPG or WebP · max 8 MB</span><input id="image-file" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>{const file=e.target.files[0];setError('');setImage(null);if(file&&file.size>8*1024*1024)setError('Choose a screenshot under 8 MB.');else setImage(file||null);}}/></div>
              <p className="muted audio-info">OCR runs on the configured server, not through an external AI provider. Crop private information before uploading. You review and edit extracted text before checking it.</p>
            </>:<>
              <label className="field-label" htmlFor="audio-file">Audio to inspect</label>
              <div className="upload-zone"><UploadCloud size={30}/><strong>{audio?audio.name:'Upload a voice message'}</strong><span>MP3, WAV, M4A, OGG, WebM or FLAC · max 10 MB</span><input id="audio-file" ref={fileRef} type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.flac" disabled={busy} onChange={e=>selectFile(e.target.files[0])}/></div>
              <p className="muted audio-info">Speech is converted to text before analysis. Audio cannot be analyzed offline, and timestamps are shown only when available.</p>
            </>}
            <label className="consent"><input type="checkbox" disabled={busy} checked={online} onChange={e=>{setOnline(e.target.checked);clearResult();}}/><div><strong>{inputType==='image'?'Allow screenshot extraction':inputType==='audio'?'Allow online audio transcription':mode==='claim'?'Search online fact-checks':'Use AI to understand the request'}</strong><span>{inputType==='image'?'Sends the selected screenshot to the configured server for text extraction.':inputType==='audio'?'Sends your selected audio to Groq for transcription, then analyzes the transcript using the configured service.':mode==='claim'?'Sends the claim to the configured backend and Google Fact Check service.':'Sends a masked version to the configured backend for AI analysis. The server may run a local model or a hosted provider.'}</span></div></label>
            {online&&inputType==='text'&&mode!=='claim'&&<div className="privacy-preview"><strong><LockKeyhole size={16}/> Review what will be sent</strong><p>Common codes, numbers, emails and link details are masked. Remove any remaining private information before proceeding.</p><pre>{maskedText||'No message yet'}</pre>{health?.context_model&&<small>Configured model: {health.context_model} · {health.context_provider==='local'?'Local server':'Hosted'}</small>}</div>}
            {online&&health&&!(inputType==='image'?health.screenshot:inputType==='audio'?health.audio:mode==='claim'?health.factcheck:health.online_ai)&&<div className="notice"><Info size={16}/><span>Online service is not configured on this backend. Text rules remain available.</span></div>}
            {error&&<div className="error" role="alert"><AlertCircle size={19}/>{error}</div>}
            <div className="button-row"><button type="button" className="primary" disabled={busy||(inputType==='text'?!text.trim():inputType==='image'?!image||!online:!audio||!online)} onClick={inspect}>{busy?<LoaderCircle className="spinning" size={21}/>:<ScanLine size={21}/>} {busy?'Working…':inputType==='image'?'Extract text':inputType==='audio'?'Check audio':mode==='claim'?'Check claim':tr('check')} {!busy&&<ArrowRight size={18}/>}</button><button className="secondary" disabled={busy} onClick={reset}><X size={17}/> {tr('clear')}</button></div>
          </div>
        </section>
        <section className="panel report-panel" aria-live="polite" ref={outputRef}><div className="panel-heading"><div><h2><ShieldCheck size={22}/> {tr('result')}</h2><p>Understand the request, then choose a safe next step.</p></div></div>
          {result?<Result result={result} onCopy={copySummary} stage={stage} setStage={setStage}/>:mode==='scam'&&!busy?<div className="result-content"><DecisionGuide result={null} language={language} stage={stage} setStage={setStage}/></div>:<div className="empty-report"><div className="empty-icon"><ShieldCheck size={48}/></div><h3>{busy?'Inspecting your content…':'Your report will appear here'}</h3><p>{busy?'Please wait while the selected analysis completes.':'You’ll see warning signs, understandable explanations and practical next steps.'}</p><div className="empty-features"><span><CheckCircle2 size={15}/> Explainable results</span><span><CheckCircle2 size={15}/> No automatic reporting</span></div></div>}
        </section>
      </div>
      <footer><span><ShieldCheck size={17}/> ScamLens 2.0 · Team AMNEX</span><span>Always verify independently. Results may miss harm or flag harmless content.</span></footer>
    </main>
  </div>;
}
