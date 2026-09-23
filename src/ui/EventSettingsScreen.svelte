<script>
  import CropDialog from './CropDialog.svelte';
  import { LOGO_PROFILE, ICON_PROFILE } from '../media/imageProcessor.js';
  import { COLOR_PRESETS, COLOR_PRESET_HEX, toJstIsoString } from '../domain/eventSettings.js';

  let { app } = $props();

  // Q1-B: 「Proプランを利用する予定」チェックボックス(デフォルトON)。実プラン・APIキーの
  // 状態に関係なく、Pro相当の入力欄を編集可能にする。実際の送信可否は発行/更新時に
  // 本物のプランで判定される(GuestStoreのcheckFreePlanCompatibility)。
  const canEditProFields = $derived(app.eventSettings.expectsProPlan);

  // EventSettingsの更新はWalletWallet APIを呼ばない純粋にローカルな操作なので、
  // GuestFormのDraft編集と同じく毎回即座に保存する(下書き→明示保存のステップは持たない)。
  // これは以前、保存前にタブを切り替えると未保存の編集(画像等)が消える事故を招いたための修正。
  function updateField(field, value) {
    app.updateEventSettings({ [field]: value });
  }

  // <input type="datetime-local">は"YYYY-MM-DDTHH:mm"形式("2026-12-20T10:00")を扱う。
  // 保存形式(ISO8601 + "+09:00")の先頭16文字がちょうどこの形式と一致する。
  const expirationAtLocalValue = $derived((app.eventSettings.expirationAt || '').slice(0, 16));

  // CI-54/55: ブラウザのタイムゾーンに依存せず、常にJST(+09:00)として解釈して保存する。
  function handleExpirationAtChange(value) {
    updateField('expirationAt', toJstIsoString(value));
  }

  let cropTarget = $state(null); // 'logo' | 'icon' | null
  let pendingFile = $state(null);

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
  <p class="hint">結婚式の日付・挙式/披露宴の開始時刻など、全員に共通する情報です。入力すると自動的に保存されます。</p>

  <label>
    結婚式の日付
    <input
      value={app.eventSettings.weddingDate}
      oninput={(e) => updateField('weddingDate', e.currentTarget.value)}
      placeholder="例: 1/1"
    />
  </label>
  <label>
    挙式開始
    <input
      value={app.eventSettings.ceremonyStart}
      oninput={(e) => updateField('ceremonyStart', e.currentTarget.value)}
      placeholder="例: 12:00"
    />
  </label>
  <label>
    披露宴開始
    <input
      value={app.eventSettings.receptionStart}
      oninput={(e) => updateField('receptionStart', e.currentTarget.value)}
      placeholder="例: 13:00"
    />
  </label>

  <label class="checkbox">
    <input
      type="checkbox"
      checked={app.eventSettings.expectsProPlan}
      onchange={(e) => updateField('expectsProPlan', e.currentTarget.checked)}
    />
    Proプランを利用する予定(OFFにするまでは、APIキーが未入力・Freeプランでも写真・ロゴ・アイコン・自由な色を編集できます)
  </label>

  <label>
    有効期限(任意、JST。この日時を過ぎた最初の24時間区切りで失効します)
    <input
      type="datetime-local"
      value={expirationAtLocalValue}
      oninput={(e) => handleExpirationAtChange(e.currentTarget.value)}
    />
  </label>

  {#if canEditProFields}
    <label>
      色(16進カラーコード、Pro相当)
      <input
        value={app.eventSettings.color}
        oninput={(e) => updateField('color', e.currentTarget.value)}
        placeholder="例: #b91c1c"
      />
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
      <select
        value={app.eventSettings.colorPreset}
        onchange={(e) => updateField('colorPreset', e.currentTarget.value)}
      >
        {#each COLOR_PRESETS as preset (preset)}
          <option value={preset}>{preset}</option>
        {/each}
      </select>
    </label>
  {/if}

  {#if canEditProFields}
    <label>
      ロゴ画像({LOGO_PROFILE.aspectRatio}:1、Pro相当)
      <input type="file" accept="image/*" onchange={(e) => handleFileSelected('logo', e)} />
    </label>
    {#if app.eventSettings.logoImageDataUri}
      <div class="image-preview-row">
        <img class="preview-image" src={app.eventSettings.logoImageDataUri} alt="logo preview" />
        <button type="button" onclick={() => updateField('logoImageDataUri', null)}>画像を削除</button>
      </div>
    {/if}

    <label>
      アイコン画像({ICON_PROFILE.aspectRatio}:1、Pro相当)
      <input type="file" accept="image/*" onchange={(e) => handleFileSelected('icon', e)} />
    </label>
    {#if app.eventSettings.iconImageDataUri}
      <div class="image-preview-row">
        <img class="preview-image" src={app.eventSettings.iconImageDataUri} alt="icon preview" />
        <button type="button" onclick={() => updateField('iconImageDataUri', null)}>画像を削除</button>
      </div>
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
  label.checkbox {
    flex-direction: row;
    align-items: center;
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
  .image-preview-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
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
</style>
