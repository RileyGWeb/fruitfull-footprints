'use client';

import { useEffect, useRef, useState } from 'react';
import { Dialog } from '@/components/ui/Dialog';
import ui from '@/components/ui/Dialog.module.css';
import { Icon } from '@/components/ui/Icon';
import { firstName } from '@/lib/members';
import type { Member } from '@/lib/types';
import d from './dialogs.module.css';

/** `shown`: read back as it was. `given`: made for someone who had none. `replaced`: made for someone who had one, which no longer works. */
export type PasswordKind = 'shown' | 'given' | 'replaced';

type Props = {
  member: Pick<Member, 'id' | 'name'>;
  password: string;
  kind: PasswordKind;
  layer?: number;
  onDone: () => void;
};

const COPY: Record<PasswordKind, (first: string) => string> = {
  shown: first => `This is what ${first} types to open the app.`,
  given: first => `Tell ${first} this one. It’s what they type to open the app.`,
  replaced: first => `Tell ${first} this one. Their old password no longer works, and anywhere they were signed in is signed out.`,
};

/**
 * A person's password, large enough to read out across a room, with Copy. It lives only in this
 * dialog: nothing stores it, and it's gone when the dialog closes.
 */
export function PasswordDialog({ member, password, kind, layer, onDone }: Props) {
  const first = firstName(member);
  const [copied, setCopied] = useState(false);
  const reset = useRef<ReturnType<typeof setTimeout>>(undefined);
  const secret = useRef<HTMLElement>(null);

  useEffect(() => () => clearTimeout(reset.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      clearTimeout(reset.current);
      reset.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard (an older browser, or no permission): select it, so a long press can copy it.
      const node = secret.current;
      if (node) window.getSelection()?.selectAllChildren(node);
    }
  };

  return (
    <Dialog open layer={layer} onClose={onDone} title={kind === 'shown' ? `${first}’s password` : `${first}’s new password`}>
      <p className={ui.body}>{COPY[kind](first)}</p>
      <code ref={secret} className={d.secret} data-testid="password">{password}</code>
      <div className="dialog-actions">
        <button type="button" className={`btn btn-secondary ${ui.cancel} ${d.copy}`} onClick={() => void copy()}>
          <Icon name={copied ? 'check' : 'copy'} /> {copied ? 'Copied' : 'Copy'}
        </button>
        <button type="button" data-autofocus className={`btn btn-primary ${ui.submit}`} onClick={onDone}>Done</button>
      </div>
    </Dialog>
  );
}
