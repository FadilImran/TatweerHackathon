import { useState } from 'react';
import { api } from '../../lib/api';
export function Admin() {
  const [message, set] = useState('');
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const { provider, key, model } = Object.fromEntries(new FormData(form));
        try {
          const result = await api<{ lastFour: string }>('/admin/ai/' + provider, 'PUT', { key, model });
          set('Verified · …' + result.lastFour);
          form.reset();
        } catch {
          set('Key or encryption unavailable.');
        }
      }}
    >
      <h3>AI providers</h3>
      <select name="provider" aria-label="Provider">
        {['anthropic', 'openai', 'google'].map((p) => (
          <option key={p}>{p}</option>
        ))}
      </select>
      <input name="model" required placeholder="Model" />
      <input name="key" required type="password" autoComplete="off" placeholder="API key" />
      <button className="btn">Verify and save</button>
      <button
        className="btn"
        type="button"
        onClick={async (e) => {
          const p = new FormData(e.currentTarget.form!).get('provider');
          if (confirm('Remove stored key?'))
            await api('/admin/ai/' + p, 'DELETE').then(
              () => set('Removed'),
              () => set('Unable to remove key'),
            );
        }}
      >
        Remove stored key
      </button>
      {message}
    </form>
  );
}
