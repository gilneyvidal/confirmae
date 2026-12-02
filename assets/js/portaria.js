import { getQueryParam, getEvent, parseInvitationInput, findGuest, updateGuest, getGuestStatusInfo, escapeHtml } from "./app.js";

const CONFIRMAE_THEME = window.CONFIRMAE_THEME;
const gateEventIdInput = document.getElementById("gateEventIdInput");
const gatePinInput = document.getElementById("gatePinInput");
const gateAccessHelpText = document.getElementById("gateAccessHelpText");
const unlockGateButton = document.getElementById("unlockGateButton");
const gateWorkspaceSections = document.querySelectorAll("[data-gate-workspace]");
const qrReader = document.getElementById("qrReader");
const scannerIdleContent = document.getElementById("scannerIdleContent");
const startScannerButton = document.getElementById("startScannerButton");
const stopScannerButton = document.getElementById("stopScannerButton");
const manualValidationForm = document.getElementById("manualValidationForm");
const qrInput = document.getElementById("qrInput");
const validationResult = document.getElementById("validationResult");

let html5QrCode = null; let scannerRunning = false; let lastScannedValue = "";
let currentGateEventId = ""; let currentGateEventInfo = null;
let currentGuest = null; // Guarda o convidado atual para check-in

gateEventIdInput.value = getQueryParam("evento") || CONFIRMAE_THEME.defaultEventId;
gatePinInput.value = getQueryParam("pin") || "";

function getGateStorageKey(eventId) { return `confirmae_gate_pin_${eventId}`; }
function hideGateWorkspace() { gateWorkspaceSections.forEach((s) => s.hidden = true); }
function showGateWorkspace() { gateWorkspaceSections.forEach((s) => s.hidden = false); }
function setResult(html) { validationResult.innerHTML = html; }

function renderBasicResult(title, message, statusClass = "waiting") {
  setResult(`<div class="guest-summary-card"><span class="status-dot status-dot-${escapeHtml(statusClass)}"></span><div><strong>${escapeHtml(title)}</strong><small>${escapeHtml(message)}</small></div></div>`);
}

function isGatePinValid(eventInfo, eventId) {
  if (eventId === CONFIRMAE_THEME.defaultEventId || !eventInfo.gatePin) return true;
  const typedPin = gatePinInput.value.trim();
  const storedPin = sessionStorage.getItem(getGateStorageKey(eventId));
  return typedPin === eventInfo.gatePin || storedPin === eventInfo.gatePin;
}

async function unlockGateAccess(options = {}) {
  const { silent = false } = options;
  const eventId = gateEventIdInput.value.trim() || CONFIRMAE_THEME.defaultEventId;
  unlockGateButton.disabled = true; unlockGateButton.textContent = "Verificando...";
  gateAccessHelpText.textContent = "Verificando acesso...";

  try {
    const eventInfo = await getEvent(eventId);
    if (!eventInfo || eventInfo.accessEnabled === false) { hideGateWorkspace(); gateAccessHelpText.textContent = "Evento bloqueado."; if (!silent) alert("Evento bloqueado."); return; }
    if (!isGatePinValid(eventInfo, eventId)) { hideGateWorkspace(); gateAccessHelpText.textContent = "PIN incorreto."; if (!silent) alert("PIN incorreto."); return; }

    currentGateEventId = eventId; currentGateEventInfo = eventInfo;
    sessionStorage.setItem(getGateStorageKey(eventId), eventInfo.gatePin);
    gateAccessHelpText.textContent = "Portaria liberada.";
    showGateWorkspace();
    renderBasicResult("Portaria liberada", "Aguardando leitura de QR Code.", "accepted");
  } catch (error) {
    hideGateWorkspace(); if (!silent) alert("Erro ao carregar.");
  } finally { unlockGateButton.disabled = false; unlockGateButton.textContent = "Liberar portaria"; }
}

// NOVA FUNÇÃO: Desenha a lista completa com botões de check-in
function renderGuestListForCheckin() {
  if (!currentGuest) return;
  
  const mainStatus = currentGuest.status === "present" ? "accepted" : "waiting";
  const mainLabel = currentGuest.status === "present" ? "Presente ✅" : "Check-in";
  
  let companionsHtml = "";
  if (currentGuest.companions && currentGuest.companions.length > 0) {
    companionsHtml = currentGuest.companions.map(comp => {
      const isPresent = comp.status === "present";
      return `
        <div style="display: flex; justify-content: space-between; align-items: center; background: rgba(0,0,0,0.2); padding: 8px 12px; border-radius: 6px; margin-top: 6px;">
          <div>
            <strong>${escapeHtml(comp.name)}</strong><br>
            <small style="color: var(--color-muted);">${comp.type === 'adult' ? 'Adulto' : 'Criança'}</small>
          </div>
          ${isPresent 
            ? `<span class="status-pill status-pill-accepted">Presente ✅</span>` 
            : `<button onclick="checkinCompanion('${comp.id}')" class="btn btn-small btn-secondary">Check-in</button>`}
        </div>
      `;
    }).join("");
  }

  setResult(`
    <div class="guest-summary-card" style="margin-bottom: 20px;">
      <span class="guest-avatar">${escapeHtml(getInitials(currentGuest.name))}</span>
      <div style="width: 100%;">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div>
            <strong style="font-size: 1.2rem; color: #fff;">${escapeHtml(currentGuest.name)}</strong>
            <small>Status Principal</small>
          </div>
          ${currentGuest.status === "present" 
            ? `<span class="status-pill status-pill-accepted">Presente ✅</span>` 
            : `<button onclick="checkinMainGuest()" class="btn btn-primary btn-small">Check-in</button>`}
        </div>
      </div>
    </div>
    ${companionsHtml ? `<p style="font-weight: bold; color: var(--color-primary); margin-bottom: 8px;">Acompanhantes:</p>${companionsHtml}` : ""}
  `);
}

// Funções globais para os botões funcionarem
window.checkinMainGuest = async function() {
  try {
    const updated = await updateGuest(currentGateEventId, currentGuest.id, { status: "present", arrivedAt: new Date().toISOString(), gateOverride: false });
    currentGuest = updated;
    renderGuestListForCheckin();
  } catch (e) { alert("Erro no check-in."); }
};

window.checkinCompanion = async function(compId) {
  const comp = currentGuest.companions.find(c => c.id === compId);
  if (!comp) return;
  comp.status = "present"; // Atualiza localmente
  
  try {
    const updated = await updateGuest(currentGateEventId, currentGuest.id, { companions: currentGuest.companions });
    currentGuest = updated;
    renderGuestListForCheckin();
  } catch (e) { alert("Erro no check-in."); }
};

async function validateGuestEntry(inputValue) {
  if (!currentGateEventId) return alert("Libere a portaria primeiro.");
  const parsed = parseInvitationInput(inputValue);
  if (!parsed || !parsed.guestId) return renderBasicResult("Inválido", "Link ou token inválido.", "declined");
  if (parsed.eventId !== currentGateEventId) return renderBasicResult("Evento diferente", "Este convite é de outro evento.", "declined");

  renderBasicResult("Buscando...", "Carregando informações...", "waiting");
  try {
    const guest = await findGuest(parsed.eventId, parsed.guestId);
    if (!guest) return renderBasicResult("Não encontrado", "Convidado não encontrado.", "declined");
    
    // Verifica se TODOS já entraram
    const allPresent = guest.status === "present" && (!guest.companions || guest.companions.every(c => c.status === "present"));
    if (allPresent) {
      currentGuest = guest;
      return renderGuestListForCheckin(); // Mostra a lista mas com todos verdes
    }

    if (guest.status === "declined") {
      return renderBasicResult("Recusado", "Este convidado recusou o convite.", "declined");
    }

    currentGuest = guest;
    renderGuestListForCheckin();
    
  } catch (error) { renderBasicResult("Erro", "Falha na busca.", "declined"); }
}

async function startScanner() {
  if (!currentGateEventId) return alert("Libere a portaria primeiro.");
  if (typeof Html5Qrcode === "undefined") return alert("Leitor não carregou.");
  startScannerButton.disabled = true; startScannerButton.textContent = "Iniciando...";
  try {
    if (!html5QrCode) html5QrCode = new Html5Qrcode("qrReader");
    scannerIdleContent.style.display = "none";
    await html5QrCode.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 250, height: 250 } }, async (decodedText) => {
      if (!decodedText || decodedText === lastScannedValue) return;
      lastScannedValue = decodedText;
      await stopScanner();
      await validateGuestEntry(decodedText);
      setTimeout(() => { lastScannedValue = ""; }, 1500);
    });
    scannerRunning = true;
  } catch (error) { scannerIdleContent.style.display = "block"; alert("Erro na câmera."); }
  finally { startScannerButton.disabled = false; startScannerButton.textContent = "Iniciar câmera"; }
}

async function stopScanner() {
  if (!html5QrCode || !scannerRunning) { scannerIdleContent.style.display = "block"; return; }
  try { await html5QrCode.stop(); } catch (e) {}
  finally { scannerRunning = false; scannerIdleContent.style.display = "block"; }
}

unlockGateButton.addEventListener("click", () => unlockGateAccess({ silent: false }));
startScannerButton.addEventListener("click", startScanner);
stopScannerButton.addEventListener("click", stopScanner);
manualValidationForm.addEventListener("submit", async (e) => { e.preventDefault(); const v = qrInput.value.trim(); if (v) await validateGuestEntry(v); });

hideGateWorkspace();
(function tryInitialGateLoad() {
  const id = gateEventIdInput.value.trim() || CONFIRMAE_THEME.defaultEventId;
  const pin = gatePinInput.value.trim();
  const stored = sessionStorage.getItem(getGateStorageKey(id));
  if (id === CONFIRMAE_THEME.defaultEventId || Boolean(pin) || Boolean(stored)) unlockGateAccess({ silent: true });
  else gateAccessHelpText.textContent = "Digite o PIN da portaria.";
})();
