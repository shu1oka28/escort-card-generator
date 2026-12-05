<script>
  import CropDialog from './CropDialog.svelte';
  import { STRIP_PROFILE } from '../media/imageProcessor.js';

  let { app } = $props();

  const canEditProFields = $derived(app.eventSettings.expectsProPlan);

  let cropTargetId = $state(null);
  let pendingFile = $state(null);

  function updateField(id, field, value) {
    app.updateTableFields(id, { [field]: value });
  }

  function handleFileSelected(id, event) {
    const file = event.currentTarget.files?.[0];
    if (file) {
      pendingFile = file;
      cropTargetId = id;
    }
  }

  function handleCropConfirm(dataUri) {
    updateField(cropTargetId, 'stripImageDataUri', dataUri);
    cropTargetId = null;
    pendingFile = null;
  }

  function handleCropCancel() {
    cropTargetId = null;
    pendingFile = null;
  }

  function guestCountFor(tableId) {
    return app.guests.filter((g) => g.tableId === tableId).length;
  }

  function handleDelete(table) {
    const count = guestCountFor(table.id);
    const label = table.name || '(未入力)';
    const message =
      count > 0
        ? `「${label}」を削除します。割り当て済みの招待客${count}名は未割当になります。よろしいですか?`
        : `「${label}」を削除します。よろしいですか?`;
    if (confirm(message)) {
      app.deleteTable(table.id);
    }
  }
</script>

<section class="table-list">
  <h2>テーブル</h2>
  <p class="hint">
    テーブルごとに写真・色をまとめて1つだけ設定します。招待客側では、このテーブルから割り当てるだけです。
  </p>

  <button type="button" onclick={() => app.addTable()}>テーブルを追加</button>

  {#each app.tables as table (table.id)}
    <div class="table-card">
      <label>
        テーブル名
        <input
          value={table.name}
          oninput={(e) => updateField(table.id, 'name', e.currentTarget.value)}
          placeholder="例: 新郎友人1"
        />
      </label>

      {#if canEditProFields}
        <label>
          色(16進カラーコード、空欄ならイベント全体の色を使用)
          <div class="color-row">
            <input
              type="color"
              value={table.color || '#000000'}
              oninput={(e) => updateField(table.id, 'color', e.currentTarget.value)}
            />
            <input
              value={table.color}
              oninput={(e) => updateField(table.id, 'color', e.currentTarget.value)}
              placeholder="例: #b91c1c"
            />
            {#if table.color}
              <button type="button" onclick={() => updateField(table.id, 'color', '')}>クリア</button>
            {/if}
          </div>
        </label>

        <label>
          写真(strip image、{STRIP_PROFILE.aspectRatio}:1にトリミングされます)
          <input type="file" accept="image/*" onchange={(e) => handleFileSelected(table.id, e)} />
        </label>
        {#if table.stripImageDataUri}
          <div class="image-preview-row">
            <img class="strip-preview" src={table.stripImageDataUri} alt="strip preview" />
            <button type="button" onclick={() => updateField(table.id, 'stripImageDataUri', null)}>
              画像を削除
            </button>
          </div>
        {/if}
      {:else}
        <p class="hint">色・写真はPro相当のプランで利用できます。</p>
      {/if}

      <div class="table-actions">
        <span class="guest-count">割り当て中: {guestCountFor(table.id)}名</span>
        <button type="button" onclick={() => app.duplicateTable(table.id)}>複製</button>
        <button type="button" onclick={() => handleDelete(table)}>削除</button>
      </div>
    </div>
  {/each}
</section>

{#if cropTargetId && pendingFile}
  <CropDialog
    file={pendingFile}
    profile={STRIP_PROFILE}
    onConfirm={handleCropConfirm}
    onCancel={handleCropCancel}
  />
{/if}

<style>
  .table-list {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    max-width: 32rem;
  }
  .table-card {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    border: 1px solid #ddd;
    border-radius: 0.25rem;
    padding: 0.75rem;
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
  .color-row {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }
  .color-row input:not([type='color']) {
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
  .table-actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .guest-count {
    font-size: 0.85rem;
    color: #666;
    margin-right: auto;
  }
  .hint {
    color: #666;
    font-size: 0.85rem;
  }
</style>
