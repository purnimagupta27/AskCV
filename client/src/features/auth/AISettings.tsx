import { useEffect, useState } from "react";
import { API_URL } from "../../lib/auth-client";
import styles from "./AISettings.module.css";
import { ConfirmDialog } from "../../components/ConfirmDialog";

type Provider = "groq";
type Model = { id: string; name: string; billing: "free-tier" | "paid-only"; billingNote: string };
type Settings = {
  providers: Record<Provider, boolean>;
  models: Record<Provider, Model[]>;
  defaultSelection: { provider: Provider; model: string } | null;
  providerInfo: Record<Provider, { name: string; keyPage: string; setupGuide: string; pricingPage: string }>;
};

const names: Provider[] = ["groq"];

export function AISettings() {
  const [pendingDelete, setPendingDelete] = useState<Provider | null>(null);
  const [settings, setSettings] = useState<Settings>();
  const [keys, setKeys] = useState<Record<Provider, string>>({ groq: "" });
  const [choice, setChoice] = useState<{ provider: Provider; model: string }>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<Provider | "default" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${API_URL}/api/me/ai-settings`, { credentials: "include", cache: "no-store" });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message || "Couldn't load AI settings.");
      const data = body as Settings;
      setSettings(data);
      setChoice(data.defaultSelection ?? (data.providers.groq ? { provider: "groq", model: data.models.groq[0].id } : undefined));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't load AI settings.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  async function saveKey(provider: Provider) {
    setBusy(provider);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${API_URL}/api/me/ai-settings/keys`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, apiKey: keys[provider] }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message || "Couldn't save that key.");
      setSettings(body as Settings);
      setChoice((body as Settings).defaultSelection ?? undefined);
      setKeys(current => ({ ...current, [provider]: "" }));
      setNotice(`${settings?.providerInfo[provider].name ?? provider} key checked and saved.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't save that key.");
    } finally {
      setBusy(null);
    }
  }

  async function deleteKey(provider: Provider) {
    const label = settings?.providerInfo[provider].name ?? provider;
    if (busy !== null) return;
    setPendingDelete(null);
    setBusy(provider);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${API_URL}/api/me/ai-settings/keys/${provider}`, {
        method: "DELETE", credentials: "include",
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message || "Couldn't delete that key.");
      setSettings(body as Settings);
      setChoice((body as Settings).defaultSelection ?? undefined);
      setNotice(`${label} key deleted.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't delete that key.");
    } finally {
      setBusy(null);
    }
  }

  async function saveDefault() {
    if (!choice) return;
    setBusy("default");
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${API_URL}/api/me/ai-settings/default`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(choice),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message || "Couldn't save your default model.");
      setSettings(body as Settings);
      setNotice("Your default provider and model are saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't save your default model.");
    } finally {
      setBusy(null);
    }
  }

  const models = choice && settings ? settings.models[choice.provider] : [];
  const selectedModel = models.find(model => model.id === choice?.model);

  return (
    <section className={styles.section} aria-labelledby="ai-settings-title">
      <div className={styles.heading}>
        <p className={styles.eyebrow}>AI setup</p>
        <h2 id="ai-settings-title">Choose how your reports are made.</h2>
        <p>{settings?.providers.groq ? "Your Groq key is saved and ready to generate reports." : "Add your Groq API key to generate reports."}</p>
      </div>

      <div className={styles.privacy}>
        <strong>Your key stays private.</strong> AskCV checks it, saves an encrypted copy, and never shows it again. Groq receives your resume and job description. Usage limits and charges depend on your Groq plan.
      </div>

      {loading ? <p className={styles.status} role="status">Loading AI settings…</p> : error && !settings ? (
        <div className={styles.message} role="alert"><span>{error}</span><button type="button" onClick={() => void load()}>Try again</button></div>
      ) : settings ? (
        <>
          <div className={styles.providers}>
            {names.map(provider => {
              const info = settings.providerInfo[provider];
              const isConfigured = settings.providers[provider];
              return (
                <article className={styles.provider} key={provider}>
                  <div className={styles.providerHeader}>
                    <div><h3>{info.name}</h3><p>{isConfigured ? "Key saved" : "No key added yet"}</p></div>
                    {isConfigured && <span className={styles.connected}>Ready</span>}
                  </div>

                  {!isConfigured && <>
                  <label className={styles.keyLabel} htmlFor={`${provider}-api-key`}>
                    {isConfigured ? `Replace your ${info.name} key` : `Paste your ${info.name} key`}
                  </label>
                  <div className={styles.keyRow}>
                    <input
                      id={`${provider}-api-key`}
                      type="password"
                      autoComplete="new-password"
                      spellCheck={false}
                      value={keys[provider]}
                      onChange={event => setKeys(current => ({ ...current, [provider]: event.target.value }))}
                      placeholder="Paste your API key here"
                      disabled={busy !== null}
                    />
                    <button type="button" className={styles.saveButton} disabled={busy !== null || keys[provider].trim().length < 8}
                      onClick={() => void saveKey(provider)}>
                      {busy === provider ? "Checking…" : "Check and save"}
                    </button>
                  </div>
                  </>}
                  {isConfigured && <button type="button" className={styles.deleteButton} disabled={busy !== null}
                    onClick={() => setPendingDelete(provider)}>Delete saved key</button>}

                </article>
              );
            })}
          </div>

          <div className={styles.defaultSettings}>
            <h3>Your default model</h3>
            <p>You can choose a different Groq model when you make a report.</p>
            <div className={styles.selectionRow}>
              <label>
                <span>Provider</span>
                <select
                  value={choice?.provider ?? ""}
                  onChange={event => {
                    const provider = event.target.value as Provider;
                    setChoice({ provider, model: settings.models[provider][0].id });
                  }}
                  disabled={busy !== null || !names.some(provider => settings.providers[provider])}
                >
                  <option value="" disabled>Add a key first</option>
                  {names.filter(provider => settings.providers[provider]).map(provider =>
                    <option key={provider} value={provider}>{settings.providerInfo[provider].name}</option>)}
                </select>
              </label>
              <label>
                <span>Model</span>
                <select value={choice?.model ?? ""} disabled={!choice || busy !== null}
                  onChange={event => choice && setChoice({ ...choice, model: event.target.value })}>
                  {models.map(model => <option key={model.id} value={model.id}>
                    {model.name} · {model.billing === "paid-only" ? "paid" : "free tier available"}
                  </option>)}
                </select>
              </label>
              <button type="button" className={styles.saveButton} disabled={!choice || busy !== null}
                onClick={() => void saveDefault()}>{busy === "default" ? "Saving…" : "Save default"}</button>
            </div>
            {selectedModel && <div className={selectedModel.billing === "paid-only" ? styles.paidNotice : styles.freeNotice}>
              <strong>{selectedModel.billing === "paid-only" ? "Paid model" : "Free tier available"}.</strong> {selectedModel.billingNote}{" "}
              <a href={settings.providerInfo[choice!.provider].pricingPage} target="_blank" rel="noreferrer">Check provider pricing ↗</a>
              {selectedModel.billing === "paid-only" && <button type="button" onClick={() => {
                const free = settings.models[choice!.provider].find(model => model.billing === "free-tier");
                if (free) setChoice({ ...choice!, model: free.id });
              }}>Choose a free-tier model</button>}
            </div>}
          </div>
        </>
      ) : null}


      <aside className={styles.setupGuide} aria-labelledby="groq-guide-title">
        <div>
          <h3 id="groq-guide-title">How to get a Groq API key</h3>
          <ol>
            <li>Open the Groq API keys page and sign in or create an account.</li>
            <li>Choose <strong>Create API Key</strong>, give it a name, and copy the key.</li>
            <li>Return here, choose <strong>Add key</strong> if shown, paste the key, and select <strong>Check and save</strong>.</li>
          </ol>
          <p>
            <a href="https://console.groq.com/keys" target="_blank" rel="noreferrer">Open Groq API keys</a>
            {" · "}
            <a href="https://console.groq.com/docs/quickstart" target="_blank" rel="noreferrer">Read the official Groq guide</a>
          </p>
          <p>Keep your key private. If a key is already saved, delete it before adding a different one.</p>
        </div>
      </aside>

      {pendingDelete && <ConfirmDialog
        title="Delete API key?"
        message="Are you sure you want to delete your saved Groq API key? You will need to add a key again to generate new reports. Your existing reports will stay saved."
        confirmLabel="Delete key"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void deleteKey(pendingDelete)} />}

      {error && settings && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}
    </section>
  );
}
