<script>
  import { untrack } from 'svelte';
  import CropDialog from './CropDialog.svelte';
  import { LOGO_PROFILE, ICON_PROFILE } from '../media/imageProcessor.js';
  import { COLOR_PRESETS, COLOR_PRESET_HEX } from '../domain/eventSettings.js';

  let { app } = $props();

  const isPro = $derived(app.usage?.isPro ?? false);

  let draft = $state(untrack(() => ({ ...app.eventSettings })));
  $effect(() => {
    draft = { ...app.eventSettings };
  });

  let cropTarget = $state(null); // 'logo' | 'icon' | null
  let pendingFile = $state(null);
  let saved = $state(false);

  function updateField(field, value) {
    draft = { ...draft, [field]: value };
    saved = false;
  }

  function handleSave() {
    app.updateEventSettings(draft);
    saved = true;
  }

  function handleFileSelected(target, event) {
    const file = event.currentTarget.files?.[0];
    if (file) {
      pendingFile = file;
      cropTarget = target;
    }
  }

  function handleCropConfirm(dataUri) {
    const field = cropTarget === 'logo' ? 'logoImageDataUri' : 'iconImageDataUri';
    updateField(field, dataUri);
    cropTarget = null;
    pendingFile = null;
  }

  function handleCropCancel() {
    cropTarget = null;
    pendingFile = null;
  }
</script>

<section class="event-settings">
  <h2>イベント設定(全招待客共通)</h2>
  <p class="hint">結婚式の日付・挙式/披露宴の開始時刻など、全員に共通する情報です。</p>

  <label>
    結婚式の日付
    <input value={draft.weddingDate} oninput={(e) => updateField('weddingDate', e.currentTarget.value)} placeholder="例: 1/1" />
  </label>
  <label>
    挙式開始
    <input value={draft.ceremonyStart} oninput={(e) => updateField('ceremonyStart', e.currentTarget.value)} placeholder="例: 12:00" />
  </label>
  <label>
    披露宴開始
    <input value={draft.receptionStart} oninput={(e) => updateField('receptionStart', e.currentTarget.value)} placeholder="例: 13:00" />
  </label>

  {#if isPro}
    <label>
      色(16進カラーコード、Pro相当)
      <input value={draft.color} oninput={(e) => updateField('color', e.currentTarget.value)} placeholder="例: #b91c1c" />
    </label>
    <div class="swatches">
      {#each COLOR_PRESETS as preset (preset)}
        <button
          type="button"
          class="swatch"
          style={`background-color:${COLOR_PRESET_HEX[preset]}`}
          title={`${preset} (${COLOR_PRESET_HEX[preset]})`}
          aria-label={`${preset}を選択`}
          onclick={() => updateField('color', COLOR_PRESET_HEX[preset])}
        ></button>
      {/each}
    </div>
  {:else}
    <label>
      色(プリセットから選択、Free相当)
      <select value={draft.colorPreset} onchange={(e) => updateField('colorPreset', e.currentTarget.value)}>
        {#each COLOR_PRESETS as preset (preset)}
          <option value={preset}>{preset}</option>
        {/each}
      </select>
    </label>
  {/if}

  {#if isPro}
    <label>
      ロゴ画像({LOGO_PROFILE.aspectRatio}:1、Pro相当)
      <input type="file" accept="image/*" onchange={(e) => handleFileSelected('logo', e)} />
    </label>
    {#if draft.logoImageDataUri}
      <img class="preview-image" src={draft.logoImageDataUri} alt="logo preview" />
    {/if}

    <label>
      アイコン画像({ICON_PROFILE.aspectRatio}:1、Pro相当)
      <input type="file" accept="image/*" onchange={(e) => handleFileSelected('icon', e)} />
    </label>
    {#if draft.iconImageDataUri}
      <img class="preview-image" src={draft.iconImageDataUri} alt="icon preview" />
    {/if}
  {:else}
    <p class="hint">ロゴ・アイコン画像はPro相当のプランで利用できます。</p>
  {/if}

  {#if cropTarget && pendingFile}
    <CropDialog
      file={pendingFile}
      profile={cropTarget === 'logo' ? LOGO_PROFILE : ICON_PROFILE}
      onConfirm={handleCropConfirm}
      onCancel={handleCropCancel}
    />
  {/if}

  <div class="actions">
    <button onclick={handleSave}>保存</button>
    {#if saved}<span class="saved">保存しました</span>{/if}
  </div>
</section>

<style>
  .event-settings {
    max-width: 32rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  label {
    display: flex;
    flex-direction: column;
    font-size: 0.9rem;
    gap: 0.2rem;
  }
  input,
  select {
    padding: 0.4rem;
  }
  .swatches {
    display: flex;
    gap: 0.4rem;
  }
  .swatch {
    width: 2rem;
    height: 2rem;
    border: 1px solid #ccc;
    border-radius: 0.25rem;
    padding: 0;
    cursor: pointer;
  }
  .swatch:hover {
    border-color: #333;
  }
  .preview-image {
    max-width: 8rem;
    aspect-ratio: 1 / 1;
    object-fit: cover;
  }
  .hint {
    color: #666;
    font-size: 0.85rem;
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }
  .saved {
    color: #2e7d32;
  }
</style>
