<script>
  import { untrack } from 'svelte';

  let { app } = $props();

  let apiKeyInput = $state(untrack(() => app.apiKey));

  function handleSave() {
    app.setApiKey(apiKeyInput.trim());
    app.loadUsage();
  }
</script>

<section class="setup">
  <h2>WalletWallet APIキー</h2>
  <p class="hint">
    <a href="https://www.walletwallet.dev/" target="_blank" rel="noreferrer">walletwallet.dev</a>
    で取得したAPIキーを入力してください。
  </p>
  <div class="row">
    <input
      type="password"
      bind:value={apiKeyInput}
      placeholder="ww_live_..."
      autocomplete="off"
    />
    <button onclick={handleSave}>保存して確認</button>
  </div>

  {#if app.usageLoading}
    <p>プラン情報を確認中...</p>
  {:else if app.usageError}
    <p class="error">プラン情報の取得に失敗しました: {app.usageError}</p>
  {:else if app.usage}
    <dl class="usage">
      <dt>プラン</dt>
      <dd>{app.usage.plan}{app.usage.isPro ? '(Pro相当)' : '(Free相当)'}</dd>
      <dt>残り発行可能数</dt>
      <dd>{app.usage.remaining} / {app.usage.limit}</dd>
      <dt>リセット日</dt>
      <dd>{app.usage.resetDate}</dd>
    </dl>
  {/if}
</section>

<style>
  .setup {
    max-width: 32rem;
  }
  .row {
    display: flex;
    gap: 0.5rem;
    margin: 0.5rem 0 1rem;
  }
  input {
    flex: 1;
    padding: 0.5rem;
  }
  button {
    padding: 0.5rem 1rem;
  }
  .hint {
    font-size: 0.9rem;
    color: #555;
  }
  .error {
    color: #b00020;
  }
  .usage {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.25rem 1rem;
  }
  dt {
    font-weight: bold;
  }
</style>
