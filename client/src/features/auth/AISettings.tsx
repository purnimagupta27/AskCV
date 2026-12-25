import { useEffect, useState } from "react";
import { API_URL } from "../../lib/auth-client";
import { ErrorDialog } from "../../components/ErrorDialog";
import styles from "./AISettings.module.css";
import { ConfirmDialog } from "../../components/ConfirmDialog";

type Provider = "groq";
type Settings = {
  providers: Record<Provider, boolean>;
  providerInfo: Record<Provider, { name: string; keyPage: string; setupGuide: string; pricingPage: string }>;
};

const ALL_PROVIDERS: Provider[] = ["groq"];

export function AISettings() {
  const [pendingDelete, setPendingDelete] = useState<Provider | null>(null);
  const [settings, setSettings] = useState<Settings>();
  const [keys, setKeys] = useState<Record<Provider, string>>({ groq: "" });
  const [pickerOpen, setPickerOpen] = useState(false);
  const [activeProvider, setActiveProvider] = useState<Provider | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<Provider | null>(null);
  const [error, setError] = useState("");
  const [errorTitle, setErrorTitle] = useState("Something went wrong");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    fetch(`${API_URL}/api/me/ai-settings`, { credentials: "include", cache: "no-store" })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.message || "Couldn't load AI settings.");
        return body as Settings;
      })
      .then((data) => {
        if (!active) return;
        setSettings(data);
        setError("");
      })
      .catch((cause) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "Couldn't load AI settings.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  function retryLoad() {
    setLoading(true);
    setError("");
    setAttempt((value) => value + 1);
  }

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
      const next = body as Settings;
      setSettings(next);
      setKeys((current) => ({ ...current, [provider]: "" }));
      setPickerOpen(false);
      setActiveProvider(null);
      setNotice(`${next.providerInfo[provider].name} key checked and saved.`);
    } catch (cause) {
      const label = settings?.providerInfo[provider].name ?? provider;
      setErrorTitle(`Couldn’t verify ${label} key`);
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
        method: "DELETE",
        credentials: "include",
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message || "Couldn't delete that key.");
      const next = body as Settings;
      setSettings(next);
      setActiveProvider((current) => (current === provider ? null : current));
      setNotice(`${label} key deleted.`);
    } catch (cause) {
      setErrorTitle(`Couldn’t delete ${label} key`);
      setError(cause instanceof Error ? cause.message : "Couldn't delete that key.");
    } finally {
      setBusy(null);
    }
  }

  function openEditor(provider: Provider) {
    setError("");
    setNotice("");
    setPickerOpen(false);
    setActiveProvider((current) => (current === provider ? null : provider));
  }

  function togglePicker() {
    setError("");
    setNotice("");
    setActiveProvider(null);
    setPickerOpen((open) => !open);
  }

  const configuredProviders = settings ? ALL_PROVIDERS.filter((provider) => settings.providers[provider]) : [];

  function renderProviderEditor(provider: Provider) {
    if (!settings || settings.providers[provider]) return null;
    const info = settings.providerInfo[provider];
    const isConfigured = settings.providers[provider];

    return (
      <div className={styles.editorPanel}>
        <div className={styles.editorHeader}>
          <div>
            <h4>{isConfigured ? `Manage ${info.name}` : `Add ${info.name}`}</h4>
            <p>{isConfigured ? "Delete your saved key before adding a different one." : `Connect your ${info.name} API key to start generating reports.`}</p>
          </div>
          <button
            type="button"
            className={styles.cancelButton}
            disabled={busy !== null}
            onClick={() => setActiveProvider(null)}
          >
            Close
          </button>
        </div>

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
            onChange={(event) => setKeys((current) => ({ ...current, [provider]: event.target.value }))}
            placeholder="Paste your API key here"
            disabled={busy !== null}
          />
          <button
            type="button"
            className={styles.saveButton}
            disabled={busy !== null || keys[provider].trim().length < 8}
            onClick={() => void saveKey(provider)}
          >
            {busy === provider ? "Checking…" : "Check and save"}
          </button>
        </div>

        {isConfigured && (
          <button
            type="button"
            className={styles.deleteButton}
            disabled={busy !== null}
            onClick={() => setPendingDelete(provider)}
          >
            Delete saved key
          </button>
        )}

      </div>
    );
  }

  return (
    <section className={styles.section} aria-labelledby="ai-settings-title">
      <div className={styles.heading}>
        <p className={styles.eyebrow}>AI Settings</p>
        <h2 id="ai-settings-title">Choose how your reports are made.</h2>
        <p>{settings?.providers.groq ? "Your Groq key is saved and ready to generate reports." : "Add your Groq API key to generate reports."}</p>
      </div>

      <div className={styles.privacy}>
        <strong>Your key stays private.</strong> AskCV checks it, saves an encrypted copy, and never shows it again. Groq receives your resume and job description. Usage limits and charges depend on your Groq plan.
      </div>

      {loading ? (
        <p className={styles.status} role="status">Loading AI settings…</p>
      ) : error && !settings ? (
        <div className={styles.errorBox} role="alert">
          <span>{error}</span>
          <button type="button" onClick={retryLoad}>Try again</button>
        </div>
      ) : settings ? (
        <>
          <div className={styles.group}>
            <p className={styles.groupLabel}>Model API Keys</p>

            <div className={styles.providerList}>
              {configuredProviders.map((provider) => {
                const info = settings.providerInfo[provider];
                return (
                  <div className={styles.providerItem} key={provider}>
                    <div className={styles.providerRow}>
                      <div className={styles.providerMeta}>
                        <h3>{info.name}</h3>
                        <span className={styles.connected}>Ready</span>
                      </div>
                      <div className={styles.rowActions}>
                        <span className={styles.keyStatus}>Key saved</span>
                        <button
                          type="button"
                          className={styles.deleteButton}
                          disabled={busy !== null}
                          onClick={() => setPendingDelete(provider)}
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M10 11v6M14 11v6" />
                          </svg>
                          <span>{busy === provider ? "Deleting…" : "Delete key"}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              {configuredProviders.length < ALL_PROVIDERS.length && (
                <button
                  type="button"
                  className={styles.addRow}
                  aria-expanded={pickerOpen}
                  disabled={busy !== null}
                  onClick={togglePicker}
                >
                  <span className={styles.addLabel}>+ Add a provider</span>
                  <span className={styles.addHint}>Groq</span>
                </button>
              )}

              {pickerOpen && (
                <div className={styles.pickerPanel} role="group" aria-label="Choose a provider">
                  <p className={styles.pickerPrompt}>Select a provider to configure</p>
                  <div className={styles.pickerOptions}>
                    {ALL_PROVIDERS.filter(provider => !settings.providers[provider]).map((provider) => {
                      const info = settings.providerInfo[provider];
                      const isConfigured = settings.providers[provider];
                      return (
                        <button
                          key={provider}
                          type="button"
                          className={styles.pickerOption}
                          onClick={() => openEditor(provider)}
                        >
                          <div className={styles.pickerOptionCopy}>
                            <strong>{info.name}</strong>
                            <span>{isConfigured ? "Key saved · Replace or manage" : "No key added yet"}</span>
                          </div>
                          <span className={isConfigured ? styles.connected : styles.pickerAction}>
                            {isConfigured ? "Manage" : "Add key"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeProvider && !settings.providers[activeProvider] && renderProviderEditor(activeProvider)}
            </div>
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

      {error && settings && (
        <ErrorDialog
          title={errorTitle}
          messages={[error]}
          dismissLabel="OK"
          onDismiss={() => setError("")}
        />
      )}
      {notice && <p className={styles.notice} role="status">{notice}</p>}
    </section>
  );
}
