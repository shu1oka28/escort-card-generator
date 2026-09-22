<script>
  let { app } = $props();
  let inputText = $state('');
  let preview = $state(null); // {summary, apply}
  let errorMessage = $state('');
  let applied = $state(false);

  // Q12-B: 貼り付け直後には反映しない。差分を見せてから明示的な確認で上書きする。
  function handlePreview() {
    errorMessage = '';
    applied = false;
    try {
      preview = app.previewImport(inputText.trim());
    } catch (err) {
      preview = null;
      errorMessage = err.message ?? String(err);
    }
  }

  function handleApply() {
    if (!preview) return;
    preview.apply();
    applied = true;
    preview = null;
    inputText = '';
  }

  function handleDiscard() {
    preview = null;
  }
</script>

<section class="share-import">
  <h2>相手から受け取った設定を取り込む</h2>
  <textarea bind:value={inputText} rows="8" placeholder="共有されたテキストを貼り付け"></textarea>
  <button onclick={handlePreview} disabled={!inputText.trim()}>差分を確認</button>

  {#if errorMessage}
    <p class="error">{errorMessage}</p>
  {/if}

  {#if preview}
    <div class="summary">
      <p>
        追加: {preview.summary.added}件 / 変更: {preview.summary.changed}件 / 削除: {preview.summary
          .removed}件
      </p>
      {#if preview.summary.apiKeyChanged}
        <p class="warning">APIキーも変更されます。</p>
      {/if}
      <div class="row">
        <button onclick={handleDiscard}>やめる</button>
        <button onclick={handleApply} class="danger">この内容で上書きする</button>
      </div>
    </div>
  {/if}

  {#if applied}
    <p class="applied">取り込みました。</p>
  {/if}
</section>

<style>
  .share-import {
    margin-top: 2rem;
  }
  textarea {
    width: 100%;
    font-family: monospace;
    font-size: 0.75rem;
  }
  .warning,
  .error {
    color: #b00020;
  }
  .row {
    display: flex;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }
  .danger {
    background: #b00020;
    color: white;
    border: none;
    padding: 0.5rem 1rem;
  }
  .applied {
    color: #2e7d32;
  }
</style>
