'use client';

import { useMemo, useRef, useState } from 'react';
import { useDialogs } from '@/components/dialogs';
import { Avatar, EmptyState, Icon, NotFound, ScreenState } from '@/components/ui';
import { useActions } from '@/lib/actions';
import { useAccess, useSnapshot } from '@/lib/hooks';
import { firstName } from '@/lib/members';
import { useDocumentTitle } from '@/lib/title';
import type { Member } from '@/lib/types';
import { adminRows, adminSummary, loginState } from './admin';
import s from './admin.module.css';

/**
 * /admin: getting people in. Everyone with a way to give them a password (leaders and the site admin
 * only; a member who opens the address finds nothing). A password can't be looked up from a hash, so
 * it's kept encrypted when it's set: “Show password” reads it back, and “New password” makes one up
 * (easy to say aloud, like maple-river-42) for anyone whose old one can't be shown.
 */
export function AdminScreen() {
  const { isLeader } = useAccess();
  return isLeader ? <Admin /> : <NotFound />;
}

function Admin() {
  useDocumentTitle('Admin');
  const { data, error, mutate } = useSnapshot();
  const { addPerson } = useDialogs();
  const [search, setSearch] = useState('');
  const rows = useMemo(() => (data ? adminRows(data.members, search) : []), [data, search]);

  let body;
  if (!data) body = <ScreenState error={error} what="The group" onRetry={() => void mutate()} loading={<Skeleton />} level={2} />;
  else if (!data.members.length) {
    body = <EmptyState level={2} icon="users" title="No one here yet" body="Add the first person, then give them a password." />;
  } else if (!rows.length) {
    body = <EmptyState level={2} icon="search" title="No one by that name" body="Check the spelling, or clear the search to see everyone." />;
  } else {
    body = (
      <ul className={s.list} aria-label="People">
        {rows.map(m => <Row key={m.id} member={m} />)}
      </ul>
    );
  }

  return (
    <div className={s.page}>
      <div className={s.header}>
        <div className={s.heading}>
          <h1 className={s.title}>Admin</h1>
          <p className={s.subtitle}>{data ? adminSummary(data.members) : ' '}</p>
        </div>
        <button type="button" className={`btn btn-secondary ${s.add}`} onClick={() => void addPerson()}>
          <Icon name="plusSm" /> Add person
        </button>
      </div>
      <input type="search" className={`input ${s.search}`} placeholder="Find someone" aria-label="Find someone" value={search}
        onChange={e => setSearch(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} />
      {body}
    </div>
  );
}

function Row({ member: m }: { member: Member }) {
  const actions = useActions();
  const dialogs = useDialogs();
  const access = useAccess();
  const { mutate } = useSnapshot();
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const first = firstName(m);
  const state = loginState(m);

  /** One at a time per person: a second tap on “New password” mustn't make another one while the first is on its way. */
  const once = async (task: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      await task();
    } catch {
      // The failure was toasted (or the device was locked). The list may be out of date: look again.
      void mutate();
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  const show = () => void once(async () => {
    const { password } = await actions.revealPassword(m);
    void dialogs.showPassword({ member: m, password, kind: 'shown' });
  });

  const renew = () => void once(async () => {
    if (state !== 'none') {
      const yes = await dialogs.confirm({
        title: `Give ${first} a new password?`,
        body: 'Their current password stops working, and they’re signed out wherever they were signed in.',
        confirmLabel: 'Give a new one',
      });
      if (!yes) return;
    }
    const { password } = await actions.resetPassword(m);
    void dialogs.showPassword({ member: m, password, kind: state === 'none' ? 'given' : 'replaced' });
  });

  return (
    <li className={s.row}>
      <Avatar member={m} size={42} />
      <div className={s.who}>
        <div className={s.name}>{m.name}</div>
        <div className={s.tags}>
          {m.role === 'leader' && <span className="tag tag-accent-2">Leader</span>}
          {access.isMe(m.id) && <span className="tag tag-outline">You</span>}
          {state === 'none' && <span className="tag tag-neutral">No password yet</span>}
        </div>
        {state === 'hashed' && (
          <p className={s.note}>Their password was set before it could be shown. Give them a new one and it will show here.</p>
        )}
      </div>
      <div className={s.actions}>
        {state === 'readable' && (
          <button type="button" className={`btn btn-primary ${s.action}`} aria-disabled={busy || undefined}
            aria-label={`Show password for ${first}`} onClick={show}>
            <Icon name="key" /> Show password
          </button>
        )}
        <button type="button" className={`btn ${state === 'readable' ? 'btn-secondary' : 'btn-primary'} ${s.action}`}
          aria-disabled={busy || undefined} aria-label={`${state === 'none' ? 'Give a password to' : 'Give a new password to'} ${first}`} onClick={renew}>
          {state === 'none' ? 'Give a password' : 'New password'}
        </button>
        <button type="button" className={`btn btn-ghost ${s.action}`} aria-label={`Edit ${first}`} onClick={() => void dialogs.editPerson(m)}>
          <Icon name="editSm" /> Edit
        </button>
      </div>
    </li>
  );
}

function Skeleton() {
  return (
    <div className={s.list} aria-hidden>
      {[0, 1, 2, 3, 4].map(i => <div key={i} className={s.skeleton} />)}
    </div>
  );
}
