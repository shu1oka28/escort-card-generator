<script>
  import { untrack } from 'svelte';
  import CropDialog from './CropDialog.svelte';
  import { STRIP_PROFILE } from '../media/imageProcessor.js';
  import { FreePlanImageDataLossError } from '../domain/guestStore.js';
  import { toJstIsoString } from '../domain/eventSettings.js';

  let { app, guest } = $props();

  const isIssued = $derived(guest.state === 'issued');
  const isRevoked = $derived(guest.state === 'revoked');
  // Q1-B: 「Proプランを利用する予定」がONの間は、実プラン・APIキーの状態に関係なく
  // Pro相当の入力欄を編集可能にする。実際に送信されるかどうかは発行/更新時に
  // 本物のプランで判定される(GuestStoreのcheckFreePlanCompatibility)。
  const canEditProFields = $derived(app.eventSettings.expectsProPlan);

  // Draft: appへ即時保存。Issued: ローカルの下書きのみ保持し、
  // 「変更を送信」を押してPUTが成功するまでは確定しない(CI-16)。
  let draft = $state(untrack(() => ({ ...guest })));
  $effect(() => {
    draft = { ...guest };
  });

  // <input type="datetime-local">表示用。保存形式(ISO8601 + "+09:00")の先頭16文字と一致する。
  const lockScreenStartLocalValue = $derived((draft.lockScreenStart || '').slice(0, 16));
  const lockScreenEndLocalValue = $derived((draft.lockScreenEnd || '').slice(0, 16));

  // CI-54/55と同じ: ブラウザのタイムゾーンに依存せず、常にJST(+09:00)として解釈して保存する。
  function handleLockScreenChange(field, value) {
    commitField(field, toJstIsoString(value));
  }

  let showCropDialog = $state(false);
  let pendingFile = $state(null);
  let updateError = $state('');
  let updating = $state(false);
  let linkCopied = $state(false);

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(guest.ticketUrl);
      linkCopied = true;
    } catch {
      linkCopied = false;
    }
  }

  function commitField(field, value) {
    if (isRevoked) return;
    if (isIssued) {
      draft = { ...draft, [field]: value };
    } else {
      app.updateGuestFields(guest.id, { [field]: value });
    }
  }

  // Q2-C/Q4-A: backFieldEntriesはラベル+自由記述の自由入力リスト
  function addBackFieldEntry() {
    commitField('backFieldEntries', [...draft.backFieldEntries, { label: '', value: '' }]);
  }

  function updateBackFieldEntry(index, field, value) {
    const updated = draft.backFieldEntries.map((entry, i) =>
      i === index ? { ...entry, [field]: value } : entry
    );
    commitField('backFieldEntries', updated);
  }

  function removeBackFieldEntry(index) {
    commitField(
      'backFieldEntries',
      draft.backFieldEntries.filter((_, i) => i !== index)
    );
  }

  function handleFileSelected(event) {
    const file = event.currentTarget.files?.[0];
    if (file) {
      pendingFile = file;
      showCropDialog = true;
    }
  }

  function handleCropConfirm(dataUri) {
    showCropDialog = false;
    pendingFile = null;
    commitField('stripImageDataUri', dataUri);
  }

  function handleCropCancel() {
    showCropDialog = false;
    pendingFile = null;
  }

  async function handleSendUpdate() {
    updating = true;
    updateError = '';
    const fields = {
      name: draft.name,
      seat: draft.seat,
      meetingTime: draft.meetingTime,
      backFieldEntries: draft.backFieldEntries,
      stripImageDataUri: draft.stripImageDataUri,
      colorOverride: draft.colorOverride,
      lockScreenStart: draft.lockScreenStart,
      lockScreenEnd: draft.lockScreenEnd,
    };
    try {
      await app.updateTicket(guest.id, fields);
    } catch (err) {
      if (err instanceof FreePlanImageDataLossError && confirm(`${err.message} このまま続行しますか?`)) {
        try {
          await app.updateTicket(guest.id, fields, { acknowledged: true });
        } catch (err2) {
          updateError = err2.message ?? String(err2);
        }
      } else {
        updateError = err.message ?? String(err);
      }
    } finally {
      updating = false;
    }
  }
</script>

<div class="guest-form">
  {#if isIssued && guest.ticketUrl}
    <div class="ticket-link">
      <span>配布用リンク:</span>
      <a href={guest.ticketUrl} target="_blank" rel="noreferrer">{guest.ticketUrl}</a>
      <button type="button" onclick={handleCopyLink}>コピー</button>
      {#if linkCopied}<span class="copied">コピーしました</span>{/if}
    </div>
  {/if}

  <label>
    氏名
    <input
      value={draft.name}
      oninput={(e) => commitField('name', e.currentTarget.value)}
      disabled={isRevoked}
    />
  </label>
  <label>
    テーブル
    <input
      value={draft.seat}
      oninput={(e) => commitField('seat', e.currentTarget.value)}
      disabled={isRevoked}
    />
  </label>
  <label>
    集合時刻(ホテル到着時刻)
    <input
      value={draft.meetingTime}
      oninput={(e) => commitField('meetingTime', e.currentTarget.value)}
      disabled={isRevoked}
      placeholder="例: 11:00"
    />
  </label>

  <fieldset class="back-field-entries">
    <legend>裏面に表示する項目(自由入力)</legend>
    {#each draft.backFieldEntries as entry, index (index)}
      <div class="entry-row">
        <input
          value={entry.label}
          oninput={(e) => updateBackFieldEntry(index, 'label', e.currentTarget.value)}
          disabled={isRevoked}
          placeholder="ラベル(例: 着付け)"
        />
        <input
          value={entry.value}
          oninput={(e) => updateBackFieldEntry(index, 'value', e.currentTarget.value)}
          disabled={isRevoked}
          placeholder="内容(例: 1/1 10:00 @ サロン)"
        />
        <button type="button" onclick={() => removeBackFieldEntry(index)} disabled={isRevoked}>削除</button>
      </div>
    {/each}
    <button type="button" onclick={addBackFieldEntry} disabled={isRevoked}>+ 項目を追加</button>
  </fieldset>

  {#if canEditProFields}
    <label>
      このguestの色(テーブルごとに色分けする場合に入力、例: #b91c1c。空欄ならイベント全体の色を使用)
      <div class="color-override-row">
        <input
          type="color"
          value={draft.colorOverride || '#000000'}
          oninput={(e) => commitField('colorOverride', e.currentTarget.value)}
          disabled={isRevoked}
        />
        <input
          value={draft.colorOverride}
          oninput={(e) => commitField('colorOverride', e.currentTarget.value)}
          disabled={isRevoked}
          placeholder="例: #b91c1c"
        />
        {#if draft.colorOverride}
          <button type="button" onclick={() => commitField('colorOverride', '')} disabled={isRevoked}>
            クリア
          </button>
        {/if}
      </div>
    </label>
    <fieldset class="lock-screen-dates">
      <legend>
        Lock-Screen Dates(ロック画面に表示する期間、任意。両方空欄なら設定しない。片方のみ入力なら単一の日時として、両方入力なら期間として設定されます)
      </legend>
      <label>
        Starts
        <input
          type="datetime-local"
          value={lockScreenStartLocalValue}
          oninput={(e) => handleLockScreenChange('lockScreenStart', e.currentTarget.value)}
          disabled={isRevoked}
        />
      </label>
      <label>
        Ends
        <input
          type="datetime-local"
          value={lockScreenEndLocalValue}
          oninput={(e) => handleLockScreenChange('lockScreenEnd', e.currentTarget.value)}
          disabled={isRevoked}
        />
      </label>
    </fieldset>
    <label>
      写真(strip image、{STRIP_PROFILE.aspectRatio}:1にトリミングされます)
      <input type="file" accept="image/*" onchange={handleFileSelected} disabled={isRevoked} />
    </label>
    {#if draft.stripImageDataUri}
      <div class="image-preview-row">
        <img class="strip-preview" src={draft.stripImageDataUri} alt="strip preview" />
        <button type="button" onclick={() => commitField('stripImageDataUri', null)} disabled={isRevoked}>
          画像を削除
        </button>
      </div>
    {/if}
  {/if}

  {#if showCropDialog && pendingFile}
    <CropDialog
      file={pendingFile}
      profile={STRIP_PROFILE}
      onConfirm={handleCropConfirm}
      onCancel={handleCropCancel}
    />
  {/if}

  {#if isIssued}
    <div class="update-action">
      <button onclick={handleSendUpdate} disabled={updating}>
        {updating ? '送信中...' : '変更をWalletWalletに反映する'}
      </button>
      {#if updateError}
        <p class="error">{updateError}</p>
      {/if}
    </div>
  {/if}

  {#if isRevoked}
    <p class="hint">この招待客は無効化済みです。編集するには一覧から「複製」してください。</p>
  {/if}
</div>

<style>
  .guest-form {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.5rem 0;
  }
  label {
    display: flex;
    flex-direction: column;
    font-size: 0.9rem;
    gap: 0.2rem;
  }
  input {
    padding: 0.4rem;
  }
  .back-field-entries,
  .lock-screen-dates {
    border: 1px solid #ddd;
    border-radius: 0.25rem;
    padding: 0.5rem;
  }
  .lock-screen-dates {
    display: flex;
    gap: 0.8rem;
  }
  .lock-screen-dates legend {
    font-size: 0.85rem;
    color: #666;
  }
  .entry-row {
    display: flex;
    gap: 0.4rem;
    margin-bottom: 0.4rem;
  }
  .entry-row input {
    flex: 1;
  }
  .color-override-row {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }
  .color-override-row input:not([type='color']) {
    flex: 1;
  }
  .image-preview-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .strip-preview {
    max-width: 20rem;
    aspect-ratio: 3 / 1;
    object-fit: cover;
  }
  .error {
    color: #b00020;
  }
  .hint {
    color: #666;
    font-size: 0.85rem;
  }
  .ticket-link {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    background: #f0f7f0;
    padding: 0.5rem;
    border-radius: 0.25rem;
  }
  .ticket-link a {
    overflow-wrap: anywhere;
  }
  .copied {
    color: #2e7d32;
  }
</style>
