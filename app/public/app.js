// Chhoti React app, do pages ke saath:
//   "/"         -> message bhejne ka form
//   "/messages" -> saare messages ki list (MySQL se)
// React aur htm CDN se aate hain, is liye JSX ya build step ki zaroorat nahi.

import React, { useEffect, useState } from 'https://esm.sh/react@18.3.1';
import { createRoot } from 'https://esm.sh/react-dom@18.3.1/client';
import htm from 'https://esm.sh/htm@3.1.1';

const html = htm.bind(React.createElement);

function navigate(path) {
  window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

function Nav({ path }) {
  const link = (to, text) => html`
    <a href=${to} className=${path === to ? 'active' : ''}
       onClick=${(e) => { e.preventDefault(); navigate(to); }}>${text}</a>`;
  return html`<nav><strong>Docker Demo</strong>${link('/', 'Message bhejein')}${link('/messages', 'Saare messages')}</nav>`;
}

function SendPage() {
  const [form, setForm] = useState({ name: '', email: '', message: '' });
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);

  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Kuch ghalat ho gaya');
      setStatus({
        ok: true,
        text: data.emailSent
          ? 'Message MySQL mein save ho gaya aur email Mailpit mein pohanch gayi.'
          : 'Message save ho gaya, lekin email nahi gayi.',
      });
      setForm({ name: '', email: '', message: '' });
    } catch (err) {
      setStatus({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  }

  return html`
    <div className="card">
      <h2>Message bhejein</h2>
      <form onSubmit=${submit}>
        <label>Naam</label>
        <input value=${form.name} onChange=${update('name')} required />
        <label>Email</label>
        <input type="email" value=${form.email} onChange=${update('email')} required />
        <label>Message</label>
        <textarea value=${form.message} onChange=${update('message')} required />
        <button disabled=${busy}>${busy ? 'Bhej rahe hain...' : 'Bhejein'}</button>
      </form>
      ${status && html`<div className=${'note' + (status.ok ? '' : ' error')}>${status.text}</div>`}
    </div>`;
}

function MessagesPage() {
  const [messages, setMessages] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetch('/api/messages')
      .then((r) => r.json().then((d) => (r.ok ? d : Promise.reject(new Error(d.error)))))
      .then(setMessages)
      .catch((e) => setError(e.message));
  }, []);

  return html`
    <div className="card">
      <h2>Saare messages</h2>
      ${error && html`<div className="note error">${error}</div>`}
      ${!messages && !error && html`<p>Load ho raha hai...</p>`}
      ${messages && messages.length === 0 && html`<p>Abhi koi message nahi.</p>`}
      ${messages && messages.map((m) => html`
        <div className="msg" key=${m.id}>
          <strong>${m.name}</strong> <span className="meta">${m.email}</span>
          <div>${m.message}</div>
          <div className="meta">${new Date(m.created_at).toLocaleString()}</div>
        </div>`)}
    </div>`;
}

function App() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  return html`
    <div>
      <${Nav} path=${path} />
      <main>${path === '/messages' ? html`<${MessagesPage} />` : html`<${SendPage} />`}</main>
    </div>`;
}

createRoot(document.getElementById('root')).render(html`<${App} />`);
