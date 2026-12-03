'use client';

import { useId, useState, type FormEvent } from 'react';
import { Dialog } from '@/components/ui/Dialog';
import ui from '@/components/ui/Dialog.module.css';
import { useActions } from '@/lib/actions';
import { fieldErrors } from '@/lib/api';
import { firstName } from '@/lib/members';
import type { Member } from '@/lib/types';
import { useDialogs } from './context';
import { FieldError, describedBy, focusFirstError, otherErrors, without, type Errors } from './FieldError';
import d from './dialogs.module.css';

type Props = { member: Member; layer?: number; onDone: () => void };

/**
 * A leader types the password someone will use. It's checked by the server (long enough, not a common
 * one, nobody else's), and “Make one up instead” has the server pick an easy-to-say one and shows it.
 */
export function SetPasswordDialog({ member, layer, onDone }: Props) {
  const actions = useActions();
  const dialogs = useDialogs();
  const id = useId();
  const ids = { password: `${id}-password` };
  const first = firstName(member);
  const hadLogin = !!member.has_login;
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

  const fail = (e: Errors) => {
    setErrors(e);
    focusFirstError(e, ids);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const typed = password.trim();
    if (!typed) return fail({ password: 'Type a password for them, or have one made up.' });
    setBusy(true);
    try {
      await actions.setPassword(member, typed);
      onDone();
    } catch (ex) {
      setBusy(false);
      const fe = fieldErrors(ex);
      if (fe) fail(fe);
    }
  };

  const makeOneUp = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const { password: made } = await actions.resetPassword(member);
      // On top of this dialog, so it's still here to close once they've read it out.
      await dialogs.showPassword({ member, password: made, kind: hadLogin ? 'replaced' : 'given' });
      onDone();
    } catch {
      setBusy(false); // the failure was toasted
    }
  };

  return (
    <Dialog open layer={layer} onClose={onDone} title={`Set ${first}’s password`}>
      <form className={d.form} onSubmit={save} noValidate>
        <p className={ui.body}>
          {hadLogin
            ? `Their current password stops working, and they’re signed out wherever they were signed in.`
            : `${first} can open the app with it right away.`}
        </p>
        <div className="field">
          <label htmlFor={ids.password}>Password</label>
          <input id={ids.password} className={`input ${d.control}`} type="text" value={password} maxLength={64} data-autofocus
            placeholder="At least 8 characters" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            onChange={e => { setPassword(e.target.value); setErrors(x => without(x, 'password')); }}
            {...describedBy(`${ids.password}-err`, errors.password)} />
        </div>
        {errors.password
          ? <FieldError id={`${ids.password}-err`} text={errors.password} />
          : <p className={d.hint}>It’s all they type to open the app, so it has to be one nobody else uses.</p>}
        <FieldError text={otherErrors(errors, ['password'])} />
        <button type="button" className={`btn btn-ghost ${ui.quiet}`} onClick={() => void makeOneUp()} aria-disabled={busy || undefined}>
          Make one up instead
        </button>
        <div className="dialog-actions">
          <button type="button" className={`btn btn-ghost ${ui.cancel}`} onClick={onDone}>Cancel</button>
          <button type="submit" className={`btn btn-primary ${ui.submit}`} aria-disabled={busy || undefined}>Save password</button>
        </div>
      </form>
    </Dialog>
  );
}
