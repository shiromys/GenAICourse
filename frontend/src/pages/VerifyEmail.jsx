import React, { useEffect, useState, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../services/api';

const VerifyEmail = () => {
    const [params] = useSearchParams();
    const [state, setState] = useState({ done: false, message: 'Verifying your email…' });
    const sent = useRef(false);

    useEffect(() => {
        if (sent.current) return;
        sent.current = true;
        api.post('/auth/verify-email', { token: params.get('token') })
            .then(() => setState({ done: true, message: 'Your email is verified.' }))
            .catch(() => setState({ done: true, message: 'This verification link is invalid or has already been used.' }));
    }, [params]);

    return (
        <div className="min-h-[50vh] flex flex-col items-center justify-center gap-4 text-center px-4">
            <p className="text-lg font-bold text-slate-800 dark:text-slate-100">{state.message}</p>
            {state.done && <Link to="/" className="text-blue-600 font-bold hover:underline">Go to the home page</Link>}
        </div>
    );
};

export default VerifyEmail;
