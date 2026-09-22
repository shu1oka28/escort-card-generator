<script>
  let { app } = $props();
  let text = $state('');
  let copied = $state(false);

  function handleGenerate() {
    text = app.exportState();
    copied = false;
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      copied = false;
    }
  }
</script>

<section class="share-export">
  <h2>設定を相手に共有する</h2>
  <p class="warning">
    この出力にはWalletWalletのAPIキーが含まれます。新郎新婦本人以外には共有しないでください。
    チャット等で送る場合も、送信先を今一度ご確認ください。
  </p>
  <button onclick={handleGenerate}>共有用テキストを生成</button>
  {#if text}
    <textarea readonly rows="8">{text}</textarea>
    <div class="row">
      <button onclick={handleCopy}>クリップボードにコピー</button>
      {#if copied}<span class="copied">コピーしました</span>{/if}
    </div>
  {/if}
</section>

<style>
  .share-export {
    margin-bottom: 2rem;
  }
  textarea {
    width: 100%;
    font-family: monospace;
    font-size: 0.75rem;
    margin-top: 0.5rem;
  }
  .warning {
    color: #b00020;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }
  .copied {
    color: #2e7d32;
  }
</style>
