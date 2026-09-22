<script>
  // CI-18: 通常のUI操作より1段階重い確認を経ないとrevokeを実行できない。
  let { app, guest, onClose } = $props();

  const REQUIRED_TEXT = '無効化';
  let confirmText = $state('');
  let revoking = $state(false);
  let errorMessage = $state('');

  const canRevoke = $derived(confirmText === REQUIRED_TEXT);

  async function handleRevoke() {
    if (!canRevoke) return;
    revoking = true;
    errorMessage = '';
    try {
      await app.revokeTicket(guest.id, true);
      onClose();
    } catch (err) {
      errorMessage = err.message ?? String(err);
    } finally {
      revoking = false;
    }
  }
</script>

<div class="backdrop">
  <div class="dialog">
    <h3>チケットを無効化しますか?</h3>
    <p>
      「{guest?.name || guest?.id}」のチケットを無効化します。この操作は元に戻せません。
      無効化後にこの招待客のチケットを再発行したい場合は、一覧から行を複製して新規に発行し直してください。
    </p>
    <p>確認のため、下の欄に「{REQUIRED_TEXT}」と入力してください。</p>
    <input bind:value={confirmText} />
    {#if errorMessage}
      <p class="error">{errorMessage}</p>
    {/if}
    <div class="actions">
      <button onclick={onClose} disabled={revoking}>キャンセル</button>
      <button onclick={handleRevoke} disabled={!canRevoke || revoking} class="danger">
        {revoking ? '処理中...' : '無効化する'}
      </button>
    </div>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.5);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 10;
  }
  .dialog {
    background: white;
    color: #111;
    padding: 1.5rem;
    max-width: 28rem;
    border-radius: 0.5rem;
  }
  input {
    width: 100%;
    padding: 0.4rem;
    margin-top: 0.5rem;
  }
  .actions {
    display: flex;
    gap: 0.5rem;
    justify-content: flex-end;
    margin-top: 1rem;
  }
  .danger {
    background: #b00020;
    color: white;
    border: none;
    padding: 0.5rem 1rem;
  }
  .error {
    color: #b00020;
  }
</style>
