import { getQueryParam, getEvent, findGuest, updateGuest, getGuestStatusInfo, getInitials, escapeHtml } from "./app.js";
import { db, collection, getDocs } from "./firebase-config.js"; // Importação direta para a lista de presentes

const CONFIRMAE_THEME = window.CONFIRMAE_THEME;
const gateEventIdInput = document.getElementById("gateEventIdInput");
const gatePinInput = document.getElementById("gatePinInput");
const gateAccessHelpText = document.getElementById("gateAccessHelpText");
const unlockGateButton = document.getElementById("unlockGateButton");
const gateWorkspaceSections = document.querySelectorAll("[data-gate-workspace]");
const authorizedEventName = document.getElementById("authorizedEventName");

const qrReader = document.getElementById("qrReader");
const scannerIdleContent = document.getElementById("scannerIdleContent");
const startScannerButton = document.getElementById("startScannerButton");
const stopScannerButton = document.getElementById("stopScannerButton");

const manualValidationForm = document.getElementById("manualValidationForm");
const qrInput = document.getElementById("qrInput");
const validationResult = document.getElementById("validationResult");

const presentList = document.getElementById("presentList");
const exportPresentButton = document.getElementById("exportPresentButton");

let html5QrCode = null; let scannerRunning = false; let lastScannedValue = "";
let currentGateEventId = ""; let currentGateEventInfo = null;
let currentGuest = null;

gateEventIdInput.value = getQueryParam("evento") || CONFIRMAE_THEME.defaultEventId;
gatePinInput.value = getQueryParam("pin") || "";

function getGateStorageKey(eventId) { return `confirmae_gate_pin_${eventId}`; }
function hideGateWorkspace() { gateWorkspaceSections.forEach((s) => s.hidden = true); }
function showGateWorkspace() { gateWorkspaceSections.forEach((s) => s.hidden = false); }
function setResult(html) { validationResult.innerHTML = html; }

function renderBasicResult(title, message, statusClass = "waiting") {
  setResult(`<div class="guest-summary-card"><span class="status-dot status-dot-${escapeHtml(statusClass)}"></span><div><strong>${escapeHtml(title)}</strong><small>${escapeHtml(message)}</small></div></div>`);
}

// VALIDAÇÃO RÍGIDA: Compara o PIN digitado com o gatePin do banco
function isGatePinValid(eventInfo, eventId) {
  if (eventId === CONFIRMAE_THEME.defaultEventId) return true;
  if (!eventInfo.gatePin) return false;
  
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
    
    if (!eventInfo || eventInfo.accessEnabled === false) { 
      hideGateWorkspace(); gateAccessHelpText.textContent = "Evento bloqueado ou não encontrado."; 
      if (!silent) alert("Evento bloqueado."); return; 
    }
    
    if (!isGatePinValid(eventInfo, eventId)) { 
      hideGateWorkspace(); gateAccessHelpText.textContent = "PIN da portaria incorreto."; 
      if (!silent) alert("PIN da portaria incorreto. Lembre-se: use o PIN da portaria, não o do painel."); 
      return; 
    }

    currentGateEventId = eventId; currentGateEventInfo = eventInfo;
    sessionStorage.setItem(getGateStorageKey(eventId), eventInfo.gatePin);
    
    // Corrigido: Agora usa o nome correto
    authorizedEventName.textContent = `${eventInfo.name || eventId} (ID: ${eventId})`;
    gateAccessHelpText.textContent = "Portaria liberada com sucesso.";
    
    showGateWorkspace();
    renderBasicResult("Portaria liberada", "Aguardando leitura de QR Code.", "accepted");
    
    await renderPresentList(); // Carrega a lista de presentes
    
  } catch (error) {
    console.error(error);
    hideGateWorkspace(); 
    if (!silent) alert("Erro ao carregar dados.");
  } finally { 
    unlockGateButton.disabled = false; unlockGateButton.textContent = "Liberar portaria"; 
  }
}

// NOVA FUNÇÃO: Renderiza a lista de presentes no rodapé lendo direto do Firebase
async function renderPresentList() {
  if (!currentGateEventId) return;
  try {
    const guestsRef = collection(db, "events", currentGateEventId, "guests");
    const snap = await getDocs(guestsRef);
    let presentes = [];
    
    snap.docs.forEach(doc => {
      const g = doc.data();
      if (g.status === "present") {
        presentes.push({ name: g.name, type: "Principal", arrivedAt: g.arrivedAt });
      }
      (g.companions || []).forEach(c => {
        if (c.status === "present") {
          presentes.push({ name: c.name, type: c.type === 'adult' ? "Adulto" : "Criança", arrivedAt: c.arrivedAt || g.arrivedAt });
        }
      });
    });

    // Ordena por hora de chegada
    presentes.sort((a, b) => new Date(a.arrivedAt || 0) - new Date(b.arrivedAt || 0));

    if (presentes.length === 0) {
      presentList.innerHTML = `<p class="small-note">Nenhum convidado validado ainda.</p>`;
      return;
    }

    presentList.innerHTML = presentes.map(p => `
      <div class="checkin-item is-present">
        <div>
          <strong>${escapeHtml(p.name)}</strong><br>
          <small style="color: var(--color-muted);">${p.type}</small>
        </div>
        <span style="font-size: 0.8rem; color: #22c55e;">${p.arrivedAt ? new Date(p.arrivedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '--'}</span>
      </div>
    `).join("");
  } catch (error) { console.error("Erro ao listar presentes:", error); }
}

// Lógica de check-in individual
function renderGuestListForCheckin() {
  if (!currentGuest) return;
  
  let companionsHtml = "";
  if (currentGuest.companions && currentGuest.companions.length > 0) {
    companionsHtml = currentGuest.companions.map(comp => {
      const isPresent = comp.status === "present";
      return `
        <div class="checkin-item ${isPresent ? 'is-present' : 'is-waiting'}">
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
    ${companionsHtml ? `<p style="font-weight: bold; color: var(--color-primary); margin-bottom: 8px; margin-top: 16px;">Acompanhantes:</p>${companionsHtml}` : ""}
  `);
}

window.checkinMainGuest = async function() {
  try {
    const updated = await updateGuest(currentGateEventId, currentGuest.id, { status: "present", arrivedAt: new Date().toISOString(), gateOverride: false });
    currentGuest = updated;
    renderGuestListForCheckin();
    renderPresentList();
  } catch (e) { alert("Erro no check-in."); }
};

window.checkinCompanion = async function(compId) {
  const comp = currentGuest.companions.find(c => c.id === compId);
  if (!comp) return;
  comp.status = "present";
  comp.arrivedAt = new Date().toISOString();
  
  try {
    const updated = await updateGuest(currentGateEventId, currentGuest.id, { companions: currentGuest.companions });
    currentGuest = updated;
    renderGuestListForCheckin();
    renderPresentList();
  } catch (e) { alert("Erro no check-in."); }
};

async function validateGuestEntry(inputValue) {
  if (!currentGateEventId) return alert("Libere a portaria primeiro.");
  
  let guestId = inputValue;
  if (inputValue.includes("?")) {
    try {
      const url = new URL(inputValue);
      guestId = url.searchParams.get("convidado") || inputValue;
    } catch (e) { }
  }

  renderBasicResult("Buscando...", "Carregando informações...", "waiting");
  
  try {
    const guest = await findGuest(currentGateEventId, guestId);
    if (!guest) return renderBasicResult("Não encontrado", "Convidado não encontrado.", "declined");
    
    if (guest.status === "declined") {
      return renderBasicResult("Recusado", "Este convidado recusou o convite.", "declined");
    }

    currentGuest = guest;
    renderGuestListForCheckin();
    
  } catch (error) { 
    console.error(error);
    renderBasicResult("Erro", "Falha na busca. Verifique a conexão.", "declined"); 
  }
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

exportPresentButton.addEventListener("click", () => {
  const items = presentList.querySelectorAll(".checkin-item");
  if (items.length === 0 || presentList.innerHTML.includes("Nenhum convidado")) {
    return alert("Nenhum convidado presente para exportar.");
  }
  
  const header = ["Nome", "Tipo", "Hora de Chegada"];
  const rows = Array.from(items).map(item => {
    const name = item.querySelector("strong").textContent;
    const type = item.querySelector("small").textContent;
    const time = item.querySelector("span").textContent;
    return [name, type, time];
  });

  const csvContent = [header, ...rows].map(row => row.join(";")).join("\n");
  const blob = new Blob([`\ufeff${csvContent}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `presentes-${currentGateEventId}.csv`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
});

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
