import { type FormEvent, type ReactNode, useState } from 'react';
import { useLocation } from 'wouter';
import { ROLE_LABEL } from '../../shared/domain.ts';
import { api, useAction, useLoad } from '../api.ts';
import { Wordmark, useMe } from '../app.tsx';
import { Dialog, Err, Field, Loading } from '../ui.tsx';

const Gate = ({ title, children }: { title: string; children: ReactNode }) => <main className="gate"><section className="gateart" aria-hidden="true"><Wordmark light /><svg viewBox="0 0 400 220"><path d="M10 196 200 40l190 156" /></svg><p>Walk in ready.</p></section><section className="gateform"><div className="gm"><Wordmark /></div><h1>{title}</h1>{children}</section></main>;
const val = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };
const Pw = ({ label = 'Password', name = 'password', fresh }: { label?: string; name?: string; fresh?: boolean }) => <Field label={label} hint={fresh ? 'At least 12 characters. A short sentence works well.' : undefined}>{(id) => <input id={id} name={name} type="password" required minLength={fresh ? 12 : 1} autoComplete={fresh ? 'new-password' : 'current-password'} />}</Field>;

export function SignIn({ done }: { done: () => Promise<void> }) {
  const a = useAction(async (v: Record<string, string>) => { await api('/auth/login', { json: v }); await done(); });
  return <Gate title="Sign in"><form onSubmit={(e) => a.run(val(e))}><Field label="Email">{(id) => <input id={id} name="email" type="email" required autoComplete="username" autoFocus />}</Field><Pw /><Err>{a.error}</Err><button className="btn primary" disabled={a.busy}>{a.busy ? 'Signing in…' : 'Sign in'}</button><p className="muted">No account, or forgot your password? Ask your administrator for a new link.</p></form></Gate>;
}
export function Setup({ done }: { done: () => Promise<void> }) {
  const a = useAction(async (v: Record<string, string>) => { await api('/auth/setup', { json: v }); await done(); });
  return <Gate title="Create the first administrator"><form onSubmit={(e) => a.run(val(e))}><Field label="Setup code" hint="The SETUP_TOKEN value set on the server when it was deployed.">{(id) => <input id={id} name="code" type="password" required autoComplete="off" />}</Field><Field label="Your name">{(id) => <input id={id} name="name" required maxLength={80} autoComplete="name" />}</Field><Field label="Email">{(id) => <input id={id} name="email" type="email" required autoComplete="username" />}</Field><Pw fresh /><Err>{a.error}</Err><button className="btn primary" disabled={a.busy}>{a.busy ? 'Setting up…' : 'Create administrator'}</button></form></Gate>;
}
export function Invite({ token, done }: { token: string; done: () => Promise<void> }) {
  const who = useLoad<{ name: string; email: string }>(`/auth/invite/${encodeURIComponent(token)}`); const [, go] = useLocation();
  const a = useAction(async (v: Record<string, string>) => { await api(`/auth/invite/${encodeURIComponent(token)}`, { json: v }); await done(); go('/', { replace: true }); });
  return <Gate title={who.data ? `Welcome, ${who.data.name.split(' ')[0]}` : 'Set your password'}>{who.error ? <><Err>{who.error}</Err><a className="btn" href="/">Go to sign in</a></> : !who.data ? <Loading /> : <form onSubmit={(e) => a.run(val(e))}><p>Choose a password for <b>{who.data.email}</b>.</p><input type="hidden" name="u" autoComplete="username" defaultValue={who.data.email} /><Pw fresh /><Err>{a.error}</Err><button className="btn primary" disabled={a.busy}>Save password and sign in</button></form>}</Gate>;
}
export function TestLink({ code, done }: { code: string; done: () => Promise<void> }) {
  const ok = useLoad<{ ok: boolean }>(`/auth/test/${encodeURIComponent(code)}`); const [, go] = useLocation();
  const a = useAction(async (v: Record<string, string>) => { await api(`/auth/test/${encodeURIComponent(code)}`, { json: v }); await done(); go('/', { replace: true }); });
  return <Gate title="Try the sales practice">{ok.error ? <Err>{ok.error}</Err> : !ok.data ? <Loading /> : <form onSubmit={(e) => a.run(val(e))}><p>You’ll talk with an AI homeowner about a new roof, then get a scored report. No password needed.</p><Field label="Your name" hint="Your conversations and scores are saved under this name, and the person running the test can read them.">{(id) => <input id={id} name="name" required maxLength={80} autoComplete="name" autoFocus />}</Field><Err>{a.error}</Err><button className="btn primary" disabled={a.busy}>{a.busy ? 'Starting…' : 'Start testing'}</button><p className="muted">Come back on this same phone or computer to pick up where you left off.</p></form>}</Gate>;
}
export function AccountDialog({ onClose }: { onClose: () => void }) {
  const me = useMe(); const [ok, setOk] = useState(false); const a = useAction(async (v: Record<string, string>) => { await api('/auth/password', { json: v }); setOk(true); });
  return <Dialog title="Your account" onClose={onClose}><p><b>{me.name}</b>{!me.tester && <><br />{me.email}</>}<br />{ROLE_LABEL[me.role]}{me.team ? `, ${me.team}` : ''}</p>{me.tester ? <p>You’re in through a test link, so there is no password. If you sign out, you’ll start over as a new tester.</p> : ok ? <div className="note good">Password changed. Other devices were signed out.</div> : <form onSubmit={(e) => a.run(val(e))}><Pw label="Current password" name="current" /><Pw label="New password" name="next" fresh /><Err>{a.error}</Err><button className="btn" disabled={a.busy}>Change password</button></form>}<hr /><button className="btn" onClick={async () => { await api('/auth/logout', { json: {} }).catch(() => {}); location.href = '/'; }}>Sign out</button></Dialog>;
}
