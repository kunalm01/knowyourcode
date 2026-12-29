import { useEffect, useRef, useState } from "react";
import { PROVIDERS, saveKey, useKey, type Provider } from "../ai/key";

export function Settings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const current = useKey();
  const ref = useRef<HTMLDialogElement>(null);
  const [provider, setProvider] = useState<Provider>("gemini");
  const [model, setModel] = useState<string>(PROVIDERS.gemini.models[0]);
  const [key, setKey] = useState("");
  const [remember, setRemember] = useState(false);

  useEffect(() => {
    const dialog = ref.current!;
    if (open && !dialog.open) {
      const p = current?.provider ?? "gemini";
      setProvider(p);
      setModel(current?.model ?? PROVIDERS[p].models[0]);
      setRemember(current?.remember ?? false);
      setKey("");
      dialog.showModal();
    } else if (!open && dialog.open) dialog.close();
  }, [open]);

  const kept = current?.provider === provider ? current.key : "";
  const models = PROVIDERS[provider].models as readonly string[];
  const chosen = models.includes(model) ? model : models[0];

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="ai-title">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const value = key.trim() || kept;
          if (!value) return;
          saveKey({ provider, model: chosen, key: value, remember });
          setKey("");
          onClose();
        }}
      >
        <h2 id="ai-title">Use your own AI key</h2>
        <p>Optional. Explanations, questions and fix prompts written by the model you pick. Your provider may charge you.</p>
        <label>
          Provider
          <select
            value={provider}
            onChange={(e) => {
              const p = e.target.value as Provider;
              setProvider(p);
              setModel(PROVIDERS[p].models[0]);
              setKey("");
            }}
          >
            {Object.entries(PROVIDERS).map(([id, p]) => (
              <option key={id} value={id}>{p.label}</option>
            ))}
          </select>
        </label>
        <label>
          Model
          <select value={chosen} onChange={(e) => setModel(e.target.value)}>
            {models.map((m) => <option key={m}>{m}</option>)}
          </select>
        </label>
        <label>
          API key
          <input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder={kept ? "A key is set. Leave blank to keep it." : ""}
            autoComplete="off"
            spellCheck={false}
            required={!kept}
          />
        </label>
        <label className="check">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          Remember on this device
        </label>
        <p className="note">
          Your key is sent only from your browser to the provider and never to our server. It is stored on this device only if
          you choose. The source code is open, so you can check.
        </p>
        <div className="row">
          <button className="primary" type="submit">Save</button>
          <button type="button" onClick={onClose}>Cancel</button>
          {current && (
            <button type="button" className="danger" onClick={() => { saveKey(null); setKey(""); onClose(); }}>
              Remove key
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
