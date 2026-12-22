<template>
  <Teleport to="body">
    <Transition name="cookie-slide">
      <div v-if="visible" class="cookie-banner" role="dialog" aria-modal="false" aria-label="Aviso de cookies">
        <div class="cookie-content">
          <div class="cookie-text">
            <strong>Hispania 210 a.C.</strong> solo usa una cookie técnica, <code>access_token</code>,
            para mantener tu sesión abierta. No usamos cookies de publicidad ni de analítica.
            <a href="/legal/privacidad.html" target="_blank" rel="noopener">Más información</a>
          </div>
          <div class="cookie-actions">
            <button type="button" class="cookie-btn cookie-btn--secondary" :aria-expanded="showDetails" aria-controls="cookie-details" @click="showDetails = !showDetails">
              {{ showDetails ? 'Ocultar detalles' : 'Ver detalles' }}
            </button>
            <button type="button" class="cookie-btn cookie-btn--primary" @click="accept">
              Entendido
            </button>
          </div>
        </div>

        <Transition name="fade">
          <div v-if="showDetails" id="cookie-details" class="cookie-details">
            <table class="cookie-table">
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Tipo</th>
                  <th>Duración</th>
                  <th>Finalidad</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><code>access_token</code></td>
                  <td>Técnica (necesaria)</td>
                  <td>24 horas</td>
                  <td>Mantener tu sesión iniciada. Sin ella el juego no funciona.</td>
                </tr>
              </tbody>
            </table>
            <p class="cookie-note">
              Como es imprescindible, no se puede rechazar sin dejar de jugar.
              Puedes borrarla cuando quieras desde tu navegador o cerrando sesión.
            </p>
          </div>
        </Transition>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, onMounted } from 'vue';

const STORAGE_KEY = 'hispania_cookie_notice';

const visible   = ref(false);
const showDetails = ref(false);

onMounted(() => {
  if (!localStorage.getItem(STORAGE_KEY)) {
    visible.value = true;
  }
});

function accept() {
  localStorage.setItem(STORAGE_KEY, '1');
  visible.value = false;
}
</script>

<style scoped>
.cookie-banner {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 9999;
  padding: 14px 20px;
  background: var(--umbra);
  border-top: 3px solid var(--bronze);
  box-shadow: 0 -10px 30px rgba(0, 0, 0, 0.55);
  font-family: var(--font-text); font-size: 0.95rem; font-variant-numeric: lining-nums;
  color: var(--stone);
}
.cookie-content { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; max-width: 1100px; margin: 0 auto; }
.cookie-text { flex: 1; min-width: 260px; line-height: 1.55; max-width: 80ch; }
.cookie-text strong { color: var(--bone); font-family: var(--font-display); font-weight: 600; }
.cookie-text code, .cookie-table code {
  padding: 0 5px; border: 1px solid var(--umbra-line); border-radius: 3px; background: var(--umbra-deep);
  font-size: 0.88em; color: var(--bone);
}
.cookie-text a { margin-left: 4px; color: var(--bronze-light); text-underline-offset: 2px; }
.cookie-text a:hover { color: var(--bone); }

.cookie-actions { display: flex; gap: 8px; flex-shrink: 0; }
.cookie-btn {
  padding: 8px 18px; border: 1px solid var(--bronze); border-radius: 3px; cursor: pointer;
  font-family: var(--font-text); font-size: 0.95rem; font-weight: 700;
}
.cookie-btn:focus-visible { outline: 2px solid var(--bronze-light); outline-offset: 2px; }
.cookie-btn--primary { background: var(--bronze); color: var(--umbra-deep); }
.cookie-btn--primary:hover { background: var(--bronze-light); }
.cookie-btn--secondary { background: none; border-color: var(--umbra-line); color: var(--stone); font-weight: 500; }
.cookie-btn--secondary:hover { border-color: var(--bronze); color: var(--bone); }

.cookie-details { max-width: 1100px; margin: 12px auto 0; padding-top: 12px; border-top: 1px solid var(--umbra-line); }
.cookie-table { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 0.92rem; }
.cookie-table th { padding: 6px 10px; text-align: left; font-weight: 700; color: var(--bone); border-bottom: 1px solid var(--umbra-line); }
.cookie-table td { padding: 6px 10px; color: var(--stone); vertical-align: top; }
.cookie-note { margin: 0; color: var(--stone); line-height: 1.5; font-size: 0.9rem; }

.cookie-slide-enter-active, .cookie-slide-leave-active { transition: transform 0.35s ease, opacity 0.35s ease; }
.cookie-slide-enter-from, .cookie-slide-leave-to { transform: translateY(100%); opacity: 0; }
.fade-enter-active, .fade-leave-active { transition: opacity 0.2s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .cookie-slide-enter-active, .cookie-slide-leave-active { transition: none; }
}
@media (max-width: 600px) {
  .cookie-table thead { display: none; }
  .cookie-table tr { display: grid; gap: 2px; }
  .cookie-table td { padding: 2px 0; }
  .cookie-actions { width: 100%; }
  .cookie-btn { flex: 1; }
}
</style>
