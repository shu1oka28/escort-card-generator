<script>
  import GuestForm from './GuestForm.svelte';
  import RevokeConfirmScreen from './RevokeConfirmScreen.svelte';
  import {
    FreePlanImageDataLossError,
    IncompatibleColorForFreePlanError,
  } from '../domain/guestStore.js';

  let { app } = $props();

  let expandedId = $state(null);
  let revokeTargetId = $state(null);
  let issuing = $state(false);
  let issueResult = $state(null);

  const revokeTarget = $derived(app.guests.find((g) => g.id === revokeTargetId) ?? null);

  function tableNameFor(tableId) {
    return app.tables.find((t) => t.id === tableId)?.name ?? '';
  }

  function toggleExpand(id) {
    expandedId = expandedId === id ? null : id;
  }

  // Revoked済みのみ削除可能。WalletWallet側は既に無効化済みなので、ローカル記録の削除のみ。
  function handleDelete(guest) {
    const label = guest.name || guest.id;
    if (confirm(`「${label}」の記録をローカルから完全に削除します。よろしいですか?`)) {
      app.deleteGuest(guest.id);
    }
  }

  // CI-2/CI-3: チェック済み・Draftのみが対象。事前残高チェックはGuestStore側で行う。
  async function handleIssueChecked() {
    const ids = app.guests.filter((g) => g.checked && g.state === 'draft').map((g) => g.id);
    if (ids.length === 0) return;
    issuing = true;
    issueResult = null;
    try {
      issueResult = await app.issueBatch(ids);
    } catch (err) {
      if (err instanceof FreePlanImageDataLossError) {
        if (confirm(`${err.message} このまま続行しますか?`)) {
          try {
            issueResult = await app.issueBatch(ids, { acknowledged: true });
          } catch (err2) {
            issueResult = { succeeded: [], failed: null, quotaError: err2.message };
          }
        }
      } else if (err instanceof IncompatibleColorForFreePlanError) {
        issueResult = { succeeded: [], failed: null, quotaError: err.message };
      } else {
        throw err;
      }
    } finally {
      issuing = false;
    }
  }
</script>

<section class="guest-list">
  <div class="toolbar">
    <button onclick={() => app.addGuest()}>招待客を追加</button>
    <button onclick={handleIssueChecked} disabled={issuing}>
      {issuing ? '発行中...' : 'チェック済みを発行する'}
    </button>
  </div>

  {#if issueResult}
    <p class="result">
      成功: {issueResult.succeeded.length}件
      {#if issueResult.quotaError}
        <span class="error">{issueResult.quotaError}</span>
      {:else if issueResult.failed}
        <span class="error">
          {issueResult.failed.id} で失敗しました({issueResult.failed.error?.message}) — 成功済みはそのまま残っています。もう一度「発行する」を押すと続きから再開します。
        </span>
      {/if}
    </p>
  {/if}

  <table>
    <thead>
      <tr>
        <th></th>
        <th>氏名</th>
        <th>テーブル</th>
        <th>状態</th>
        <th>配布用リンク</th>
        <th>操作</th>
      </tr>
    </thead>
    <tbody>
      {#each app.guests as guest (guest.id)}
        <tr>
          <td>
            <input
              type="checkbox"
              checked={guest.checked}
              disabled={guest.state !== 'draft'}
              onchange={(e) => app.setChecked(guest.id, e.currentTarget.checked)}
            />
          </td>
          <td>{guest.name || '(未入力)'}</td>
          <td>{tableNameFor(guest.tableId)}</td>
          <td>{guest.state}</td>
          <td class="link-cell">
            {#if guest.state === 'issued' && guest.ticketUrl}
              <a href={guest.ticketUrl} target="_blank" rel="noreferrer">リンクを開く</a>
            {/if}
          </td>
          <td class="actions">
            <button onclick={() => toggleExpand(guest.id)}>
              {expandedId === guest.id ? '閉じる' : '編集'}
            </button>
            <button onclick={() => app.duplicateGuest(guest.id)}>複製</button>
            {#if guest.state === 'issued'}
              <button onclick={() => (revokeTargetId = guest.id)}>無効化...</button>
            {/if}
            {#if guest.state === 'draft' || guest.state === 'revoked'}
              <button onclick={() => handleDelete(guest)}>削除</button>
            {/if}
          </td>
        </tr>
        {#if expandedId === guest.id}
          <tr>
            <td colspan="6">
              <GuestForm {app} {guest} />
            </td>
          </tr>
        {/if}
      {/each}
    </tbody>
  </table>
</section>

{#if revokeTarget}
  <RevokeConfirmScreen {app} guest={revokeTarget} onClose={() => (revokeTargetId = null)} />
{/if}

<style>
  .toolbar {
    display: flex;
    gap: 0.5rem;
    margin-bottom: 1rem;
  }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  th,
  td {
    border-bottom: 1px solid #ddd;
    padding: 0.4rem;
    text-align: left;
  }
  .actions button {
    margin-right: 0.3rem;
  }
  .result {
    margin-bottom: 0.5rem;
  }
  .error {
    color: #b00020;
  }
</style>
