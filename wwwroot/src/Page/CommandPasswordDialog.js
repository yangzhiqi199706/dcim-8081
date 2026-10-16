import React, { useEffect, useRef, useState } from 'react';
import { Modal } from 'antd';
import { t } from '../i18n';
import { verifyCommandPassword } from './commandPassword';
import './CommandPassword.css';

export default function CommandPasswordDialog({ credential, onVerified, onCancel }) {
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const inputRef = useRef(null);
    const attemptRef = useRef(0);
    const busyRef = useRef(false);
    useEffect(() => {
        if (inputRef.current) inputRef.current.focus();
        return () => { attemptRef.current += 1; };
    }, []);
    const cancel = () => {
        attemptRef.current += 1;
        setPassword('');
        onCancel();
    };
    const submit = async () => {
        if (busyRef.current) return;
        if (!password) { setError(t('commandPassword.required')); return; }
        busyRef.current = true; setBusy(true); setError('');
        const attempt = ++attemptRef.current;
        const valid = await verifyCommandPassword(password, credential);
        if (attempt !== attemptRef.current) return;
        busyRef.current = false; setBusy(false); setPassword('');
        if (valid) onVerified();
        else { setError(t('commandPassword.incorrect')); if (inputRef.current) inputRef.current.focus(); }
    };
    return <Modal open title={t('commandPassword.title')} onCancel={cancel} onOk={submit}
        okText={t('common.confirm')} cancelText={t('commandPassword.cancel')} confirmLoading={busy}
        maskClosable={false} width={420} className="command-password-dialog">
        <form onSubmit={event => { event.preventDefault(); submit(); }}>
            <label htmlFor="command-password-entry">{t('commandPassword.enter')}</label>
            <input ref={inputRef} id="command-password-entry" type="password" value={password} maxLength={72}
                autoComplete="off" aria-invalid={Boolean(error)} aria-describedby={error ? 'command-password-error' : undefined}
                onKeyDown={event => { event.stopPropagation(); if (event.key === 'Escape') cancel(); }}
                onChange={event => { setPassword(event.target.value); setError(''); }} disabled={busy} />
            {error && <p id="command-password-error" role="alert">{error}</p>}
        </form>
    </Modal>;
}
