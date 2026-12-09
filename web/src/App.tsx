import { useId, useRef, useState, type FormEvent } from 'react';
import { ApiError, registerAsset } from './api';

export function App() {
  const id = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [nameError, setNameError] = useState<string>();
  const [status, setStatus] = useState('');
  const [apiError, setApiError] = useState('');

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus('');
    setApiError('');

    if (name.trim() === '') {
      setNameError('Enter a name');
      nameRef.current?.focus();
      return;
    }

    setNameError(undefined);

    try {
      await registerAsset({ name, tag });
      setStatus('Asset registered.');
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setApiError('An asset with this tag already exists.');
        return;
      }

      throw error;
    }
  }

  return (
    <main>
      <h1>Register an asset</h1>
      {status && <p role="status">{status}</p>}
      {apiError && <p role="alert">{apiError}</p>}
      <form onSubmit={onSubmit} noValidate>
        <div>
          <label htmlFor={`${id}-name`}>Name</label>
          <input
            id={`${id}-name`}
            ref={nameRef}
            name="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            style={{ minHeight: 24 }}
            required
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? `${id}-name-error` : undefined}
          />
          {nameError && <p id={`${id}-name-error`}>{nameError}</p>}
        </div>
        <div>
          <label htmlFor={`${id}-tag`}>Asset tag</label>
          <p id={`${id}-tag-hint`}>For example A-123455</p>
          <input
            id={`${id}-tag`}
            name="tag"
            value={tag}
            onChange={(event) => setTag(event.target.value)}
            style={{ minHeight: 24 }}
            required
            aria-describedby={`${id}-tag-hint`}
          />
        </div>
        <button type="submit" style={{ minHeight: 24 }}>
          Register asset
        </button>
      </form>
    </main>
  );
}
