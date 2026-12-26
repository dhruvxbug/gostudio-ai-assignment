'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowRight, ArrowUp, Check, ChevronDown, ChevronRight, CircleHelp, Copy, Expand, ExternalLink, ImagePlus, Images, LayoutGrid, Link2, LoaderCircle, Menu, MessageSquare, MoreHorizontal, Plus, Search, Settings2, SlidersHorizontal, Sparkles, Square, Trash2, WandSparkles, X } from 'lucide-react';
import type { Conversation, Media, Message, Pending, Snapshot } from '@/lib/types';
import { samples } from '@/lib/types';
import { loadConversations, saveConversations } from '@/lib/storage';

type Attachment = { url: string; preview: string; name: string };
const terminal = (s: Snapshot) => ['completed', 'failed', 'cancelled', 'incomplete'].includes(s.status) || s.phase === 'finished';
const uid = () => crypto.randomUUID();
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function Mark({ small = false }: { small?: boolean }) {
  return <span className={`brand-mark ${small ? 'small' : ''}`} aria-hidden="true"><span /><span /><span /><span /></span>;
}

async function api(body?: unknown, token?: string): Promise<Snapshot> {
  const response = await fetch('/api/agent', {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'x-studio-access': sessionStorage.getItem('studio-access') || '', ...(token ? { 'x-task-token': token } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'The request could not be completed.');
  return data;
}

function InputRequest({ pending, onAnswer, disabled }: { pending: Pending; onAnswer: (answer: unknown) => void; disabled: boolean }) {
  const [choices, setChoices] = useState<Record<string, string[]>>({});
  const [texts, setTexts] = useState<Record<string, string>>({});
  return <div className="input-request"><div className="request-title"><CircleHelp size={17} />{pending.prompt || 'A little direction before we continue'}</div>
    {pending.kind === 'approval' ? <div className="request-actions">{(pending.accepted_answers ?? ['approve', 'reject']).map(decision => <button key={decision} disabled={disabled} className={decision === 'approve' ? 'primary-button' : 'subtle-button'} onClick={() => onAnswer({ kind: 'approval', decision })}>{decision === 'approve' ? 'Approve & continue' : 'Decline'}</button>)}</div> : <form onSubmit={e => { e.preventDefault(); onAnswer({ kind: 'answers', answers: (pending.questions ?? []).map(q => ({ question_id: q.id, selected_option_ids: choices[q.id] ?? [], ...(texts[q.id]?.trim() ? { text: texts[q.id].trim() } : {}) })) }); }}>
      {(pending.questions ?? []).map(q => <fieldset key={q.id}><legend>{q.text}</legend><div className="question-options">{q.options.map(option => <label key={option.id} className={(choices[q.id] ?? []).includes(option.id) ? 'selected' : ''}><input type={q.multiple ? 'checkbox' : 'radio'} name={q.id} checked={(choices[q.id] ?? []).includes(option.id)} onChange={() => setChoices(c => ({ ...c, [q.id]: q.multiple ? (c[q.id] ?? []).includes(option.id) ? c[q.id].filter(id => id !== option.id) : [...(c[q.id] ?? []), option.id] : [option.id] }))} />{option.label}</label>)}</div>{q.allow_text && <input className="text-input" aria-label={`Answer: ${q.text}`} value={texts[q.id] ?? ''} onChange={e => setTexts(t => ({ ...t, [q.id]: e.target.value }))} placeholder="Add your own direction…" maxLength={2000} />}</fieldset>)}
      <button className="primary-button" disabled={disabled || (pending.questions ?? []).some(q => !(choices[q.id]?.length || texts[q.id]?.trim()))}>Continue <ArrowRight size={14} /></button>
    </form>}
  </div>;
}

export default function Studio() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [view, setView] = useState<'studio' | 'library'>('studio');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [connected, setConnected] = useState(false);
  const [configReady, setConfigReady] = useState(false);
  const [mode, setMode] = useState<'demo' | 'live'>('demo');
  const [ratio, setRatio] = useState('1:1');
  const [modal, setModal] = useState<'settings' | 'help' | 'link' | null>(null);
  const [preview, setPreview] = useState<{ media: Media; prompt: string; conversation: string } | null>(null);
  const [imageUrl, setImageUrl] = useState('');
  const [access, setAccess] = useState('');
  const [toast, setToast] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [acting, setActing] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const stateRef = useRef(conversations);
  const pollBusy = useRef(false);
  const demoCancelled = useRef(new Set<string>());
  stateRef.current = conversations;
  const current = conversations.find(c => c.id === active);
  const currentMode = current?.mode ?? mode;
  const currentBusy = Boolean(current?.messages.some(m => m.loading || (m.snapshot && !terminal(m.snapshot))));
  const hasMessages = Boolean(current?.messages.length);
  const notify = useCallback((text: string) => setToast(text), []);

  useEffect(() => {
    loadConversations().then(data => setConversations(data.map(c => ({ ...c, messages: c.messages.map(m => m.loading && !m.snapshot ? { ...m, loading: false, error: 'This request was interrupted before its task was saved. Use Recover request to safely retry the same submission.' } : c.mode === 'demo' && m.snapshot && !terminal(m.snapshot) ? { ...m, snapshot: { ...m.snapshot, status: 'cancelled', phase: 'finished', text: 'The demo preview was interrupted. Send another message to try again.' } } : m) })))).catch(() => notify('Browser storage is unavailable. This session will not be saved.')).finally(() => setReady(true));
    fetch('/api/config').then(r => r.json()).then(data => { setConnected(data.connected); setMode(data.connected ? 'live' : 'demo'); }).catch(() => notify('Could not check the server connection. Demo mode is available.')).finally(() => setConfigReady(true));
    setAccess(sessionStorage.getItem('studio-access') || '');
  }, [notify]);
  useEffect(() => { if (ready) saveConversations(conversations).catch(() => notify('Could not save this session. Your browser storage may be full.')); }, [conversations, ready, notify]);
  useEffect(() => { if (toast) { const timeout = setTimeout(() => setToast(''), 4500); return () => clearTimeout(timeout); } }, [toast]);
  const dialogOpen = Boolean(modal || preview || deleteId);
  useEffect(() => {
    if (!dialogOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const getFocusable = () => Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]') ?? []);
    getFocusable()[0]?.focus();
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = getFocusable(); const first = items[0]; const last = items.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', trap);
    return () => { document.body.style.overflow = oldOverflow; document.removeEventListener('keydown', trap); previous?.focus(); };
  }, [dialogOpen]);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [active, current?.messages.length, current?.messages.at(-1)?.snapshot?.status]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setModal(null); setPreview(null); setMobileOpen(false); setDeleteId(null); }
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); newChat(); }
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, []);

  const updateMessage = useCallback((cid: string, mid: string, update: Partial<Message>) => {
    setConversations(all => all.map(c => c.id === cid ? { ...c, messages: c.messages.map(m => m.id === mid ? { ...m, ...update } : m) } : c));
  }, []);

  useEffect(() => {
    const poll = async () => {
      if (pollBusy.current) return;
      const pending = stateRef.current.flatMap(c => c.mode === 'live' ? c.messages.filter(m => m.snapshot && !terminal(m.snapshot) && m.snapshot.phase !== 'waiting_for_input' && !m.error).map(m => ({ cid: c.id, message: m })) : []);
      if (!pending.length) return;
      pollBusy.current = true;
      try { await Promise.all(pending.map(async ({ cid, message }) => {
        try { const next = await api(undefined, message.snapshot!.token); updateMessage(cid, message.id, { snapshot: next, error: undefined }); }
        catch (error) { updateMessage(cid, message.id, { error: error instanceof Error ? error.message : 'Connection interrupted. Reconnect to check this task.' }); }
      })); } finally { pollBusy.current = false; }
    };
    const timer = setInterval(poll, 1800); return () => clearInterval(timer);
  }, [updateMessage]);

  function newChat() { setActive(null); setView('studio'); setPrompt(''); setAttachments([]); setMobileOpen(false); setQuery(''); setTimeout(() => { inputRef.current?.focus({ preventScroll: true }); window.scrollTo({ top: 0, behavior: 'instant' }); }, 50); }
  function openConversation(id: string) { setActive(id); setView('studio'); setPrompt(''); setAttachments([]); setMobileOpen(false); }

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    const remaining = 3 - attachments.length;
    if (files.length > remaining) { notify('You can attach up to 3 reference images.'); return; }
    setUploading(true);
    try {
      const added: Attachment[] = [];
      for (const file of Array.from(files)) {
        if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error('Use JPG, PNG, or WebP images up to 5 MB each.');
        const preview = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result as string); reader.onerror = reject; reader.readAsDataURL(file); });
        let url = preview;
        if (currentMode === 'live') {
          const form = new FormData(); form.append('file', file);
          const response = await fetch('/api/upload', { method: 'POST', body: form, headers: { 'x-studio-access': sessionStorage.getItem('studio-access') || '' } });
          const result = await response.json(); if (!response.ok) throw new Error(result.error); url = result.url;
        }
        added.push({ url, preview, name: file.name });
      }
      setAttachments(prev => [...prev, ...added]);
    } catch (error) { notify(error instanceof Error ? error.message : 'The image could not be attached.'); }
    finally { setUploading(false); if (fileRef.current) fileRef.current.value = ''; }
  }

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    const text = prompt.trim();
    if (!text || currentBusy || uploading || !ready || !configReady) return;
    const cid = current?.id ?? uid(); const mid = uid(); const requestId = uid();
    const attached = [...attachments];
    const previousToken = current?.messages.findLast(m => m.snapshot)?.snapshot?.token;
    const user: Message = { id: uid(), role: 'user', text, attachments: attached.map(a => a.preview) };
    const assistant: Message = { id: mid, role: 'assistant', text: currentMode === 'live' ? JSON.stringify({ prompt: text, images: attached.map(a => a.url), ratio, token: previousToken, requestId }) : '', loading: true, requestId };
    setConversations(all => current ? all.map(c => c.id === cid ? { ...c, updated: Date.now(), messages: [...c.messages, user, assistant] } : c) : [{ id: cid, title: text.slice(0, 55), updated: Date.now(), mode: currentMode, messages: [user, assistant] }, ...all]);
    setActive(cid); setPrompt(''); setAttachments([]);
    if (currentMode === 'demo') {
      const chosen = /forest|tree|nature/.test(text.toLowerCase()) ? samples[2] : /mountain|landscape|alpine/.test(text.toLowerCase()) ? samples[1] : /architect|building|room|space/.test(text.toLowerCase()) ? samples[3] : samples[0];
      const base: Snapshot = { id: mid, token: '', conversation: cid, status: 'in_progress', phase: 'running', text: '', media: [], pending: [], activities: [{ label: 'Understanding your creative direction', status: 'running' }] };
      updateMessage(cid, mid, { loading: false, snapshot: base });
      await delay(900); if (demoCancelled.current.has(mid)) return;
      updateMessage(cid, mid, { snapshot: { ...base, activities: [{ label: 'Understanding your creative direction', status: 'completed' }, { label: 'Preparing the sample preview', status: 'running' }] } });
      await delay(1000); if (demoCancelled.current.has(mid)) return;
      updateMessage(cid, mid, { snapshot: { ...base, status: 'completed', phase: 'finished', text: attached.length ? 'Your reference is attached. In live mode, the agent uses it to guide your edit. Here’s a sample to preview how results appear in your workspace.' : 'Here’s a sample to explore the creative workflow. Connect fal in settings to turn your own direction into an original image.', media: [{ id: uid(), url: chosen.image, type: 'image', demo: true }], activities: [{ label: 'Sample preview ready', status: 'completed' }] } });
    } else {
      try {
        const next = await api({ prompt: text, images: attached.map(a => a.url), ratio, token: previousToken, requestId });
        updateMessage(cid, mid, { loading: false, snapshot: next });
      } catch (error) { updateMessage(cid, mid, { loading: false, error: `${error instanceof Error ? error.message : 'Could not start the task.'} If the connection dropped, use “Recover request” to safely retry the same submission.`, attachments: attached.map(a => a.url), text: JSON.stringify({ prompt: text, images: attached.map(a => a.url), ratio, token: previousToken, requestId }) }); }
    }
  }

  async function recover(message: Message) {
    if (!current) return;
    setActing(true);
    try {
      const next = message.snapshot ? await api(undefined, message.snapshot.token) : await api(JSON.parse(message.text));
      updateMessage(current.id, message.id, { snapshot: next, error: undefined, text: '' });
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not reconnect.'); }
    finally { setActing(false); }
  }
  async function answer(message: Message, pending: Pending, value: unknown) {
    if (!current || !message.snapshot) return;
    setActing(true);
    try { const next = await api({ action: 'answer', token: message.snapshot.token, inputId: pending.id, answer: value, requestId: `${message.id}-${pending.id}`.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 100) }); updateMessage(current.id, message.id, { snapshot: next, error: undefined }); }
    catch (error) { notify(error instanceof Error ? error.message : 'Could not send your answer.'); }
    finally { setActing(false); }
  }
  async function cancel() {
    if (!current) return;
    const message = current.messages.findLast(m => m.snapshot && !terminal(m.snapshot));
    if (!message?.snapshot) return;
    setActing(true);
    try {
      if (current.mode === 'demo') { demoCancelled.current.add(message.id); updateMessage(current.id, message.id, { snapshot: { ...message.snapshot, status: 'cancelled', phase: 'finished', text: 'Preview stopped. Your next idea is welcome.' } }); }
      else updateMessage(current.id, message.id, { snapshot: await api({ action: 'cancel', token: message.snapshot.token, requestId: uid() }), error: undefined });
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not cancel.'); }
    finally { setActing(false); }
  }
  async function download(media: Media) {
    try {
      const response = await fetch(media.url); if (!response.ok) throw new Error();
      const blob = await response.blob(); const url = URL.createObjectURL(blob); const a = document.createElement('a');
      a.href = url; a.download = `gostudio-${media.id}.${media.type === 'video' ? 'mp4' : media.mime?.split('/')[1] || 'jpg'}`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch { notify('Download unavailable. Open the image preview and use “Open original” to save it.'); }
  }
  function useSample(sample: typeof samples[number]) { setView('studio'); setPrompt(sample.prompt); inputRef.current?.focus(); }
  const assets = conversations.flatMap(c => c.messages.flatMap((m, i) => (m.snapshot?.media ?? []).map(media => ({ media, conversation: c.id, title: c.title, prompt: c.messages[i - 1]?.text || c.title, updated: c.updated }))));
  const filteredChats = [...conversations].sort((a, b) => b.updated - a.updated).filter(c => c.title.toLowerCase().includes(query.toLowerCase()));
  const filteredAssets = assets.filter(a => a.prompt.toLowerCase().includes(query.toLowerCase()) || a.title.toLowerCase().includes(query.toLowerCase()));

  return <div className="app-shell">
    {mobileOpen && <div className="sidebar-backdrop" onClick={() => setMobileOpen(false)} />}
    <aside className={`sidebar ${mobileOpen ? 'is-open' : ''}`}>
      <button className="brand" onClick={newChat} aria-label="GoStudio home"><Mark /><span>go<span className="brand-light">studio</span><span className="brand-dot">.</span></span></button>
      <button className="new-chat" onClick={newChat}><Plus size={17} /><span>New creation</span><kbd>⌘ K</kbd></button>
      <nav aria-label="Main navigation"><button className={`nav-item ${view === 'studio' ? 'active' : ''}`} onClick={() => { setView('studio'); setQuery(''); setMobileOpen(false); }}><WandSparkles size={18} />Creative studio<span className="nav-dot" /></button><button className={`nav-item ${view === 'library' ? 'active' : ''}`} onClick={() => { setView('library'); setQuery(''); setMobileOpen(false); }}><Images size={18} />My library{assets.length > 0 && <span className="count">{assets.length}</span>}</button></nav>
      <div className="history-header"><span>Recent conversations</span><button className="icon-button" aria-label="Search conversations" onClick={() => setSearching(!searching)}><Search size={15} /></button></div>
      {searching && <div className="history-search"><Search size={14} /><input autoFocus placeholder="Find a conversation…" aria-label="Search conversations" value={query} onChange={e => setQuery(e.target.value)} /></div>}
      <div className="history-list">{filteredChats.length ? filteredChats.map(c => <div className={`history-row ${active === c.id && view === 'studio' ? 'selected' : ''}`} key={c.id}><button onClick={() => openConversation(c.id)}><MessageSquare size={14} /><span>{c.title}</span></button><button className="delete-chat" aria-label={`Delete ${c.title}`} onClick={() => setDeleteId(c.id)}><Trash2 size={13} /></button></div>) : <div className="history-empty">{query ? 'No conversations found.' : <><span>A blank canvas, for now.</span><span>Your ideas will feel at home here.</span></>}</div>}</div>
      <div className="sidebar-bottom"><div className="workspace-note"><div className="note-icon"><Sparkles size={15} /></div><strong>A space for your next big idea.</strong><p>Less between you and<br />what you imagine.</p></div><button className="connection" onClick={() => setModal('settings')}><span className={`status-dot ${connected ? 'green' : ''}`} /><span>{connected ? 'fal connected' : 'Demo workspace'}</span><Settings2 size={15} /></button><div className="profile"><div className="avatar">Y</div><div><strong>Your workspace</strong><span>Personal studio</span></div><button className="icon-button" aria-label="Workspace settings" onClick={() => setModal('settings')}><MoreHorizontal size={18} /></button></div></div>
    </aside>

    <main className="main-shell">
      <header className="topbar"><div className="breadcrumb"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={20} /></button><span>Workspace</span><ChevronRight size={13} /><strong>{view === 'library' ? 'My library' : hasMessages ? current?.title : 'Creative studio'}</strong></div><div className="topbar-actions"><span className="powered">Powered by <strong>fal</strong><span className="fal-glyph">✳</span></span><span className="topbar-divider" /><button className="icon-button" aria-label="Help and shortcuts" onClick={() => setModal('help')}><CircleHelp size={18} /></button></div></header>

      {view === 'library' ? <section className="library-page"><div className="library-heading"><div><div className="eyebrow">YOUR CREATIVE COLLECTION</div><h1>Made of imagination.</h1><p>Every iteration, one place. Pick up where inspiration left off.</p></div><button className="primary-button" onClick={newChat}><Plus size={16} />New creation</button></div><div className="library-toolbar"><span>{assets.length} {assets.length === 1 ? 'creation' : 'creations'}</span><label className="library-search"><Search size={16} /><input placeholder="Search your creations" aria-label="Search your creations" value={query} onChange={e => setQuery(e.target.value)} /></label></div>{filteredAssets.length ? <div className="asset-grid">{filteredAssets.map((asset, i) => <article className="library-card" key={`${asset.conversation}-${asset.media.id}-${i}`}><button className="library-image" onClick={() => setPreview({ media: asset.media, prompt: asset.prompt, conversation: asset.conversation })}>{asset.media.type === 'video' ? <video src={asset.media.url} muted /> : <img src={asset.media.url} alt={asset.prompt} loading="lazy" />}{asset.media.demo && <span className="sample-badge">Sample preview</span>}<span className="expand-icon"><Expand size={16} /></span></button><div className="asset-info"><div><h3>{asset.title}</h3><span>{new Date(asset.updated).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · {asset.media.demo ? 'Demo' : 'Image'}</span></div><button className="icon-button" aria-label="Download creation" onClick={() => download(asset.media)}><ArrowDownToLine size={17} /></button></div></article>)}</div> : <div className="empty-library"><div className="empty-icon"><Images size={30} strokeWidth={1.3} /></div><h2>{query ? 'No creations match your search.' : 'Your imagination has a home.'}</h2><p>{query ? 'Try another word or clear the search.' : 'Images you create in the studio will be collected here.'}</p><button className="primary-button" onClick={query ? () => setQuery('') : newChat}>{query ? 'Clear search' : 'Create your first image'}<ArrowRight size={15} /></button></div>}</section> : <>
        {!hasMessages ? <div className="welcome-page"><section className="welcome-intro"><div className="intro-tag"><span />YOUR IMAGINATION. A LITTLE ASSISTANCE.</div><h1>Big ideas start<br />with <em>a little spark.</em><span className="hand-spark" aria-hidden="true">✳</span></h1><p>Your creative partner for the things you can’t stop imagining.<br className="desktop-break" /> Describe it. Refine it. Make it yours.</p></section>
          <div className="home-composer">{renderComposer()}</div>
          <div className="starter-prompts"><span>A place to start</span>{[{ icon: ImagePlus, label: 'A product photoshoot', prompt: samples[0].prompt }, { icon: Sparkles, label: 'An imagined world', prompt: samples[2].prompt }, { icon: WandSparkles, label: 'Reimagine a photo', prompt: 'Help me reimagine my reference photo with a new setting and cinematic lighting.' }].map(item => <button key={item.label} onClick={() => { setPrompt(item.prompt); if (item.label.includes('photo') && item.label.startsWith('Reimagine')) fileRef.current?.click(); inputRef.current?.focus(); }}><item.icon size={14} />{item.label}<ArrowUp size={12} className="diagonal" /></button>)}</div>
          <section className="inspiration-section"><div className="section-heading"><div><h2>A little inspiration</h2><span>See a possibility. Make it your own.</span></div><span className="curated"><LayoutGrid size={13} />CURATED STARTING POINTS</span></div><div className="inspiration-grid">{samples.map((sample, i) => <button className={`inspiration-card inspiration-${i}`} key={sample.id} onClick={() => useSample(sample)}><img src={sample.image} alt={sample.category} /><span className="card-top"><span>{String(i + 1).padStart(2, '0')}</span><span className="card-arrow"><ArrowUp size={16} /></span></span><span className="card-caption"><span>{sample.category}</span><strong>{sample.title}</strong></span></button>)}</div><p className="sample-note">Reference photography for inspiration. Select a card to start with its prompt.</p></section>
          <footer className="home-footer"><span><span className="tiny-spark">✳</span> A thought. A conversation. Something original.</span><span>GoStudio · Version 01</span></footer>
        </div> : <div className="conversation-page"><div className="conversation-header"><div><span className="conversation-kicker">CREATIVE SESSION</span><h1>{current?.title}</h1></div><span className={`mode-pill ${currentMode}`}><span />{currentMode === 'demo' ? 'Demo session' : 'Live session'}</span></div><div className="message-list">{current?.messages.map((message, index) => message.role === 'user' ? <div className="user-message" key={message.id}>{Boolean(message.attachments?.length) && <div className="user-attachments">{message.attachments?.map((url, i) => <img key={i} src={url} alt={`Reference ${i + 1}`} />)}</div>}<div>{message.text}</div></div> : <div className="assistant-message" key={message.id}><Mark small /><div className="assistant-body"><div className="assistant-name">GoStudio <span>Creative partner</span></div>{message.loading && <div className="working"><LoaderCircle size={14} className="spin" />Starting your creative session…</div>}{message.snapshot && <>
          {message.snapshot.activities.length > 0 && <details className="activity-details" open={!terminal(message.snapshot)}><summary>{terminal(message.snapshot) ? <Check size={13} /> : <LoaderCircle size={13} className="spin" />}{terminal(message.snapshot) ? message.snapshot.status === 'cancelled' ? 'Session stopped' : 'Creative process' : message.snapshot.phase === 'waiting_for_input' ? 'Waiting for your direction' : 'Bringing your idea to life'}<ChevronDown size={13} /></summary><div>{message.snapshot.activities.slice(-5).map((activity, i) => <p key={i}>{activity.status === 'completed' ? <Check size={12} /> : <LoaderCircle size={12} className="spin" />}{activity.label}</p>)}</div></details>}
          {message.snapshot.text && <p className="assistant-text">{message.snapshot.text}</p>}
          {message.snapshot.media.length > 0 && <div className="result-grid">{message.snapshot.media.map(media => <div className="result-card" key={media.id}><button className="result-image" onClick={() => setPreview({ media, prompt: current.messages[index - 1]?.text || current.title, conversation: current.id })}>{media.type === 'video' ? <video src={media.url} controls onClick={e => e.stopPropagation()} /> : <img src={media.url} alt={current.messages[index - 1]?.text || 'Created image'} />}{media.demo && <span className="sample-badge">Sample preview · not generated</span>}<span className="expand-icon"><Expand size={17} /></span></button><div className="result-toolbar"><span><Check size={13} />{media.demo ? 'Demo preview' : 'Ready to make yours'}</span><div><button className="icon-button" aria-label="Refine this image" title="Refine this image" onClick={() => { setAttachments([{ url: media.url, preview: media.url, name: 'Previous creation' }]); setPrompt('Refine this image: '); inputRef.current?.focus(); }}><WandSparkles size={16} /></button><button className="icon-button" aria-label="Download image" onClick={() => download(media)}><ArrowDownToLine size={16} /></button></div></div></div>)}</div>}
          {message.snapshot.pending.map(p => <InputRequest key={p.id} pending={p} disabled={acting} onAnswer={value => answer(message, p, value)} />)}
          {message.snapshot.error && <div className="error-message">{message.snapshot.error}</div>}
          {typeof message.snapshot.cost === 'number' && <span className="generation-cost">Generation cost · ${message.snapshot.cost.toFixed(3)}</span>}
          {!terminal(message.snapshot) && !message.snapshot.activities.length && !message.snapshot.pending.length && <div className="working"><LoaderCircle size={14} className="spin" />{message.snapshot.phase === 'queued' ? 'Your task is in the queue…' : 'Working on your idea…'}</div>}
        </>}{message.error && <div className="error-message"><p>{message.error}</p><button disabled={acting} onClick={() => recover(message)}>{message.snapshot ? 'Reconnect to task' : 'Recover request'}<ArrowRight size={13} /></button></div>}{message.snapshot && terminal(message.snapshot) && <div className="message-actions"><button onClick={() => navigator.clipboard.writeText(message.snapshot?.text || '').then(() => notify('Response copied.')).catch(() => notify('Copy is unavailable in this browser.'))} aria-label="Copy response"><Copy size={13} /></button><span>{message.snapshot.status === 'cancelled' ? 'Cancelled' : message.snapshot.status === 'failed' ? 'Generation failed' : currentMode === 'demo' ? 'Sample workflow' : 'fal Agent'}</span></div>}</div></div>)}<div ref={bottom} /></div><div className="thread-composer">{renderComposer()}</div></div>}
      </>}
    </main>
    {toast && <div role="status" className="toast"><Check size={16} />{toast}<button aria-label="Dismiss notification" onClick={() => setToast('')}><X size={14} /></button></div>}
    {(modal || preview || deleteId) && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) { setModal(null); setPreview(null); setDeleteId(null); } }}>
      <section ref={dialogRef} className={`modal ${preview ? 'preview-modal' : ''}`} role="dialog" aria-modal="true" aria-label={preview ? 'Image preview' : deleteId ? 'Delete conversation' : modal === 'settings' ? 'Connection settings' : modal === 'link' ? 'Add image URL' : 'About GoStudio'}><button className="modal-close icon-button" aria-label="Close dialog" onClick={() => { setModal(null); setPreview(null); setDeleteId(null); }}><X size={20} /></button>
        {preview ? <><div className="preview-image">{preview.media.type === 'video' ? <video src={preview.media.url} controls /> : <img src={preview.media.url} alt={preview.prompt} />}</div><div className="preview-details"><span className="eyebrow">{preview.media.demo ? 'SAMPLE PREVIEW' : 'YOUR CREATION'}</span><p>{preview.prompt}</p><div><button className="primary-button" onClick={() => download(preview.media)}><ArrowDownToLine size={15} />Download</button><button className="subtle-button" onClick={() => { openConversation(preview.conversation); setPreview(null); }}>Open conversation<ArrowRight size={14} /></button><a className="icon-button" aria-label="Open original" href={preview.media.url} target="_blank" rel="noreferrer"><ExternalLink size={16} /></a></div></div></> : deleteId ? <><div className="dialog-symbol"><Trash2 size={23} /></div><h2>Delete this conversation?</h2><p>This removes its messages and creations from this browser. This cannot be undone. {conversations.find(c => c.id === deleteId)?.mode === 'live' && 'The conversation will remain in your fal account.'}</p><div className="dialog-actions"><button className="subtle-button" onClick={() => setDeleteId(null)}>Keep conversation</button><button className="danger-button" onClick={() => { setConversations(all => all.filter(c => c.id !== deleteId)); if (active === deleteId) newChat(); setDeleteId(null); notify('Conversation deleted from this browser.'); }}>Delete conversation</button></div></> : modal === 'settings' ? <><div className="dialog-symbol"><SlidersHorizontal size={24} /></div><h2>Your studio, connected.</h2><p>Choose how you’d like to explore GoStudio.</p><div className="settings-modes"><button className={mode === 'demo' ? 'selected' : ''} onClick={() => { setMode('demo'); if (current && current.mode !== 'demo') newChat(); }}><Images size={20} /><div><strong>Demo workspace</strong><span>Explore with sample photography. No credits used.</span></div>{mode === 'demo' && <Check size={18} />}</button><button className={mode === 'live' ? 'selected' : ''} disabled={!connected} onClick={() => { setMode('live'); if (current && current.mode !== 'live') newChat(); }}><WandSparkles size={20} /><div><strong>Live creative agent</strong><span>{connected ? 'Connected to fal. Generations use your fal credits.' : 'Connect your fal API key to create original images.'}</span></div>{mode === 'live' && <Check size={18} />}</button></div>{!connected && <div className="setup-note"><strong>Connect in two steps</strong><p>1. Add an AGENT-enabled key to <code>FAL_KEY</code> in <code>.env.local</code>.</p><p>2. Restart the server and refresh this page.</p><a href="https://fal.ai/dashboard/keys" target="_blank" rel="noreferrer">Get a fal API key<ExternalLink size={13} /></a></div>}<label className="field-label">Studio access code <span>Optional, for shared deployments</span><input className="text-input" type="password" value={access} onChange={e => setAccess(e.target.value)} placeholder="Enter access code" /></label><button className="primary-button full-width" onClick={() => { sessionStorage.setItem('studio-access', access); setModal(null); notify('Workspace settings saved.'); }}>Save settings<Check size={15} /></button><p className="privacy-note">Conversations are stored in this browser. Your fal API key stays on the server.</p></> : modal === 'link' ? <><div className="dialog-symbol"><Link2 size={24} /></div><h2>Bring a reference.</h2><p>Add a public image URL to give your next creation a starting point.</p><form onSubmit={e => { e.preventDefault(); try { const url = new URL(imageUrl); if (url.protocol !== 'https:') throw new Error(); if (attachments.length >= 3) { notify('You can attach up to 3 images.'); return; } setAttachments(a => [...a, { url: imageUrl, preview: imageUrl, name: 'Image reference' }]); setImageUrl(''); setModal(null); inputRef.current?.focus(); } catch { notify('Enter a valid, public HTTPS image URL.'); } }}><label className="field-label">Image URL<input autoFocus className="text-input" type="url" placeholder="https://example.com/image.jpg" value={imageUrl} onChange={e => setImageUrl(e.target.value)} required /></label><button className="primary-button full-width">Add reference<Plus size={15} /></button></form></> : <><Mark /><h2>From a thought to a thing.</h2><p>GoStudio is your conversational image studio. Describe a scene, attach a reference, and work with the agent to make it yours.</p><div className="help-steps"><p><span>01</span><strong>Give it a direction.</strong> Start with a prompt or inspiration card.</p><p><span>02</span><strong>Make it personal.</strong> Add up to 3 images and refine through chat.</p><p><span>03</span><strong>Keep the good stuff.</strong> Revisit conversations, or download from your library.</p></div><div className="shortcut-row"><span>New creation</span><kbd>⌘ / Ctrl K</kbd></div><p className="privacy-note">Demo mode uses sample photographs, not AI generations. Live mode uses the fal Agent SDK and may incur charges. Version 1 focuses on images.</p></>}
      </section>
    </div>}
  </div>;

  function renderComposer() {
    return <><form className={`composer ${hasMessages ? 'compact' : ''}`} onSubmit={submit} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (!currentBusy) addFiles(e.dataTransfer.files); }}>
      {attachments.length > 0 && <div className="attachment-list">{attachments.map((a, i) => <div className="attachment" key={`${a.name}-${i}`}><img src={a.preview} alt={a.name} /><span>{a.name}</span><button type="button" aria-label={`Remove ${a.name}`} onClick={() => setAttachments(prev => prev.filter((_, j) => i !== j))}><X size={12} /></button></div>)}</div>}
      <textarea ref={inputRef} aria-label="Describe your creation" placeholder={hasMessages ? 'Keep the idea going. What would you change?' : 'A sun-drenched product shot. A world that doesn’t exist. What’s on your mind?'} value={prompt} onChange={e => setPrompt(e.target.value)} maxLength={8000} rows={hasMessages ? 2 : 3} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} />
      <div className="composer-bottom"><div className="composer-tools"><button type="button" className="attach-button" disabled={uploading || currentBusy || attachments.length >= 3} onClick={() => fileRef.current?.click()} aria-label="Attach reference image" title="Attach a JPG, PNG, or WebP"><Plus size={18} /></button><button type="button" className="icon-button link-button" disabled={currentBusy || attachments.length >= 3} aria-label="Attach image URL" title="Attach image URL" onClick={() => setModal('link')}><Link2 size={16} /></button><span className="tool-divider" /><span className="image-mode"><Images size={14} />Image</span><label className="ratio-select" title="Aspect ratio"><Square size={12} /><select aria-label="Aspect ratio" value={ratio} disabled={currentBusy} onChange={e => setRatio(e.target.value)}>{['1:1', '4:3', '3:4', '16:9'].map(r => <option key={r}>{r}</option>)}</select><ChevronDown size={11} /></label></div><div className="composer-send"><span className="agent-label"><span />{currentMode === 'demo' ? 'Demo mode' : 'Agent decides'}</span>{currentBusy ? <button className="send-button stop" type="button" aria-label="Stop generation" disabled={acting} onClick={cancel}><Square size={15} fill="currentColor" /></button> : <button className="send-button" type="submit" aria-label="Send prompt" disabled={!prompt.trim() || uploading || !ready || !configReady}>{uploading ? <LoaderCircle size={18} className="spin" /> : <ArrowUp size={20} />}</button>}</div></div>
    </form><input ref={fileRef} hidden type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={e => addFiles(e.target.files)} /><div className="composer-footnote"><span>{uploading ? 'Attaching your reference…' : currentMode === 'demo' ? 'A playground for your ideas. Demo mode uses sample images.' : 'Your ideas, brought to life with fal. Generations may use credits.'}</span><span>↵ to send</span></div></>;
  }
}
