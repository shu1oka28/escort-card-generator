<script>
  import { computeCenteredCropRect, processImage } from '../media/imageProcessor.js';

  let { file, profile, onConfirm, onCancel } = $props();

  let imageUrl = $state('');
  let naturalWidth = $state(0);
  let naturalHeight = $state(0);
  let baseCrop = $state(null);
  let zoom = $state(1);
  let panX = $state(0.5);
  let panY = $state(0.5);
  let processing = $state(false);
  let errorMessage = $state('');

  $effect(() => {
    const url = URL.createObjectURL(file);
    imageUrl = url;
    return () => URL.revokeObjectURL(url);
  });

  function handleImageLoad(event) {
    naturalWidth = event.currentTarget.naturalWidth;
    naturalHeight = event.currentTarget.naturalHeight;
    baseCrop = computeCenteredCropRect(naturalWidth, naturalHeight, profile.aspectRatio);
  }

  const cropRect = $derived.by(() => {
    if (!baseCrop) return null;
    const width = baseCrop.width / zoom;
    const height = width / profile.aspectRatio;
    const maxX = Math.max(0, naturalWidth - width);
    const maxY = Math.max(0, naturalHeight - height);
    return { x: maxX * panX, y: maxY * panY, width, height };
  });

  const overlayStyle = $derived.by(() => {
    if (!cropRect || !naturalWidth || !naturalHeight) return '';
    const left = (cropRect.x / naturalWidth) * 100;
    const top = (cropRect.y / naturalHeight) * 100;
    const width = (cropRect.width / naturalWidth) * 100;
    const height = (cropRect.height / naturalHeight) * 100;
    return `left:${left}%;top:${top}%;width:${width}%;height:${height}%`;
  });

  const previewStyle = $derived(
    naturalWidth && naturalHeight ? `aspect-ratio:${naturalWidth}/${naturalHeight}` : ''
  );

  async function handleConfirm() {
    if (!cropRect) return;
    processing = true;
    errorMessage = '';
    try {
      const dataUri = await processImage(file, cropRect, profile);
      onConfirm(dataUri);
    } catch (err) {
      errorMessage = err.message ?? String(err);
    } finally {
      processing = false;
    }
  }
</script>

<div class="crop-dialog">
  <h3>写真のトリミング(推奨比率 {profile.aspectRatio}:1)</h3>
  <div class="preview" style={previewStyle}>
    <img src={imageUrl} alt="" onload={handleImageLoad} />
    {#if cropRect}
      <div class="overlay" style={overlayStyle}></div>
    {/if}
  </div>

  <label>
    ズーム
    <input type="range" min="1" max="3" step="0.05" bind:value={zoom} />
  </label>
  <label>
    横位置
    <input type="range" min="0" max="1" step="0.01" bind:value={panX} />
  </label>
  <label>
    縦位置
    <input type="range" min="0" max="1" step="0.01" bind:value={panY} />
  </label>

  {#if errorMessage}
    <p class="error">{errorMessage}</p>
  {/if}

  <div class="actions">
    <button onclick={onCancel} disabled={processing}>キャンセル</button>
    <button onclick={handleConfirm} disabled={processing || !cropRect}>
      {processing ? '処理中...' : 'この範囲で使う'}
    </button>
  </div>
</div>

<style>
  .crop-dialog {
    border: 1px solid #ccc;
    padding: 1rem;
    max-width: 32rem;
    background: white;
    color: #111;
  }
  .preview {
    position: relative;
    width: 100%;
    max-width: 28rem;
    overflow: hidden;
    background: #222;
  }
  .preview img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .overlay {
    position: absolute;
    border: 2px solid #ffce00;
    box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.5);
    pointer-events: none;
  }
  label {
    display: block;
    margin: 0.5rem 0;
    font-size: 0.9rem;
  }
  input[type='range'] {
    width: 100%;
  }
  .actions {
    display: flex;
    gap: 0.5rem;
    justify-content: flex-end;
    margin-top: 1rem;
  }
  .error {
    color: #b00020;
  }
</style>
