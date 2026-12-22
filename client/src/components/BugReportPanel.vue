<template>
  <div class="bug-overlay" @click.self="onClose">
    <div class="bug" role="dialog" aria-modal="true" aria-labelledby="bug-title">

      <header class="bug-head">
        <div>
          <h2 id="bug-title" class="bug-title">Reportar un error</h2>
          <p v-if="!submitted" class="bug-sub">Cuéntanos qué ha fallado. Con una captura lo encontramos antes.</p>
        </div>
        <button type="button" class="bug-close" @click="onClose" aria-label="Cerrar" v-html="iconSvg('close', 18)"></button>
      </header>

      <template v-if="!submitted">
        <div class="bug-body">
          <div class="bug-field">
            <label for="bug-msg" class="bug-label">Qué ha pasado</label>
            <textarea id="bug-msg" ref="textArea" v-model="message" class="bug-textarea" rows="6" maxlength="2000" :disabled="sending"
              placeholder="Qué estabas haciendo, qué esperabas y qué ocurrió en su lugar."></textarea>
            <span class="bug-count">{{ message.length }} de 2000</span>
          </div>

          <div class="bug-field">
            <span class="bug-label" id="bug-img-label">Captura de pantalla</span>
            <div v-if="imageFile" class="bug-preview">
              <img :src="imagePreview" class="bug-preview-img" alt="Captura adjunta" />
              <button type="button" class="bug-btn bug-btn--quiet bug-btn--sm" @click="clearImage">Quitar la captura</button>
            </div>
            <button v-else type="button" class="bug-drop" :class="{ dragging }" aria-labelledby="bug-img-label bug-drop-text"
              @click="fileInput.click()" @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="onDrop">
              <span id="bug-drop-text" class="bug-drop-text">Elige una imagen o arrástrala aquí</span>
              <span class="bug-drop-hint">JPG, PNG o WebP, hasta 5 MB</span>
            </button>
            <input ref="fileInput" type="file" accept="image/*" class="bug-file" tabindex="-1" aria-hidden="true" @change="onFileChange" />
          </div>

          <p v-if="error" class="bug-error" role="alert">{{ error }}</p>
        </div>

        <footer class="bug-foot">
          <button type="button" class="bug-btn bug-btn--quiet" @click="onClose" :disabled="sending">Cancelar</button>
          <button type="button" class="bug-btn bug-btn--primary" @click="submit" :disabled="sending || (!message.trim() && !imageFile)">
            {{ sending ? 'Enviando…' : 'Enviar el reporte' }}
          </button>
        </footer>
      </template>

      <div v-else class="bug-thanks" role="status">
        <h3 class="bug-thanks-title">Reporte enviado</h3>
        <p>Gracias. Lo revisaremos y, si es un error, lo corregiremos en una próxima versión. Verás el arreglo en Novedades.</p>
        <button type="button" class="bug-btn bug-btn--primary" @click="onClose">Volver al juego</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted, nextTick } from 'vue';
import axios from 'axios';
import { iconSvg } from '../utils/icons.js';

const emit = defineEmits(['close']);

const message      = ref('');
const imageFile    = ref(null);
const imagePreview = ref('');
const fileInput    = ref(null);
const dragging     = ref(false);
const sending      = ref(false);
const submitted    = ref(false);
const error        = ref('');
const textArea     = ref(null);

const onKey = (e) => { if (e.key === 'Escape') onClose(); };
onMounted(() => { window.addEventListener('keydown', onKey); nextTick(() => textArea.value?.focus()); });
onUnmounted(() => window.removeEventListener('keydown', onKey));

function onClose() {
  if (!sending.value) emit('close');
}

function onFileChange(e) {
  const file = e.target.files[0];
  if (file) setFile(file);
}

function onDrop(e) {
  dragging.value = false;
  const file = e.dataTransfer.files[0];
  if (file && file.type.startsWith('image/')) setFile(file);
}

function setFile(file) {
  if (file.size > 5 * 1024 * 1024) {
    error.value = 'La imagen supera el límite de 5 MB.';
    return;
  }
  error.value = '';
  imageFile.value = file;
  imagePreview.value = URL.createObjectURL(file);
}

function clearImage() {
  imageFile.value = null;
  imagePreview.value = '';
  if (fileInput.value) fileInput.value.value = '';
}

async function submit() {
  if (!message.value.trim() && !imageFile.value) {
    error.value = 'Añade una descripción o una captura de pantalla.';
    return;
  }
  error.value = '';
  sending.value = true;

  try {
    const form = new FormData();
    if (message.value.trim()) form.append('message', message.value.trim());
    if (imageFile.value) form.append('image', imageFile.value);

    const { data } = await axios.post('/api/bug-report', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      withCredentials: true,
    });

    if (data.success) {
      submitted.value = true;
    } else {
      error.value = data.message || 'No se pudo enviar el reporte.';
    }
  } catch (err) {
    error.value = err.response?.data?.message || 'No hay conexión con el servidor. Inténtalo de nuevo.';
  } finally {
    sending.value = false;
  }
}
</script>

<style scoped>
.bug-overlay {
  position: fixed; inset: 0; z-index: 9600;
  display: flex; align-items: center; justify-content: center;
  padding: 24px; background: rgba(20, 15, 11, 0.72);
}
.bug {
  display: flex; flex-direction: column; width: 100%; max-width: 540px; max-height: min(90vh, 820px);
  background: var(--umbra); border: 1px solid var(--umbra-line); border-top: 3px solid var(--bronze); border-radius: 4px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.6);
  font-family: var(--font-text); color: var(--bone); font-variant-numeric: lining-nums;
}
.bug-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding: 18px 22px 14px; border-bottom: 1px solid var(--umbra-line); }
.bug-title { margin: 0; font-family: var(--font-display); font-size: 1.3rem; font-weight: 600; color: var(--bone); }
.bug-sub { margin: 4px 0 0; color: var(--stone); }
.bug-close {
  display: grid; place-items: center; width: 34px; height: 34px; flex-shrink: 0; padding: 0;
  background: none; border: 1px solid var(--umbra-line); border-radius: 3px; color: var(--stone); cursor: pointer;
}
.bug-close:hover { color: var(--bone); border-color: var(--bronze); }
.bug-body { padding: 16px 22px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; }

.bug-field { display: flex; flex-direction: column; gap: 6px; }
.bug-label { font-weight: 700; color: var(--bone); }
.bug-textarea {
  resize: vertical; min-height: 120px; padding: 10px 12px; line-height: 1.5;
  background: var(--umbra-deep); border: 1px solid var(--umbra-line); border-radius: 3px;
  font-family: var(--font-text); font-size: 1rem; color: var(--bone);
}
.bug-textarea::placeholder { color: var(--stone); opacity: 0.8; }
.bug-textarea:focus { outline: 2px solid var(--bronze); outline-offset: 1px; border-color: var(--bronze); }
.bug-count { align-self: flex-end; font-size: 0.84rem; color: var(--stone); }

.bug-file { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.bug-drop {
  display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 22px 16px;
  background: var(--umbra-deep); border: 1px dashed var(--umbra-line); border-radius: 4px; cursor: pointer;
  font-family: var(--font-text);
}
.bug-drop:hover, .bug-drop.dragging { border-color: var(--bronze); }
.bug-drop.dragging { background: var(--umbra-light); }
.bug-drop-text { color: var(--bronze-light); font-weight: 700; font-size: 1rem; }
.bug-drop-hint { color: var(--stone); font-size: 0.86rem; }
.bug-preview { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
.bug-preview-img { max-width: 100%; max-height: 220px; border: 1px solid var(--umbra-line); border-radius: 3px; }

.bug-error { margin: 0; color: var(--minium-text); }
.bug-foot { display: flex; justify-content: flex-end; gap: 8px; padding: 14px 22px 18px; border-top: 1px solid var(--umbra-line); }

.bug-thanks { padding: 22px; display: flex; flex-direction: column; align-items: flex-start; gap: 10px; }
.bug-thanks-title { margin: 0; font-family: var(--font-text); font-size: 1.1rem; font-weight: 700; color: var(--verdigris-text); }
.bug-thanks p { margin: 0 0 8px; line-height: 1.55; color: var(--bone); max-width: 60ch; }

.bug-btn {
  display: inline-flex; align-items: center; justify-content: center; padding: 8px 16px;
  background: none; border: 1px solid var(--bronze); border-radius: 3px; cursor: pointer; white-space: nowrap;
  font-family: var(--font-text); font-size: 0.95rem; font-weight: 700; color: var(--bronze-light);
}
.bug-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.bug-btn--sm { padding: 4px 10px; font-size: 0.88rem; }
.bug-btn--primary { background: var(--bronze); color: var(--umbra-deep); }
.bug-btn--primary:hover:not(:disabled) { background: var(--bronze-light); }
.bug-btn--quiet { border-color: var(--umbra-line); color: var(--stone); font-weight: 500; }
.bug-btn--quiet:hover:not(:disabled) { color: var(--bone); border-color: var(--bronze); }
.bug-close:focus-visible, .bug-btn:focus-visible, .bug-drop:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: 2px; }

@media (max-width: 560px) {
  .bug-overlay { padding: 0; }
  .bug { max-height: 100%; height: 100%; border-radius: 0; }
}
</style>
