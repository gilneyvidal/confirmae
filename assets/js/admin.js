import {
  getQueryParam, buildInvitationLink, buildWhatsappUnlockLink, getEvent, saveEvent,
  getGuestsByEvent, updateGuest, addGuest, removeGuest, resetDemoGuests,
  getGuestStatusInfo, getInitials, escapeHtml
} from "./app.js";

const CONFIRMAE_THEME = window.CONFIRMAE_THEME;
const BUSINESS_CONFIG = CONFIRMAE_THEME.business;

const eventIdInput = document.getElementById("eventIdInput");
const eventPanelPinInput = document.getElementById("eventPanelPinInput");
const panelPinHelpText = document.getElementById("panelPinHelpText");
const loadEventButton = document.getElementById("loadEventButton");
const accessLockedSection = document.getElementById("accessLockedSection");
const lockedEventIdText = document.getElementById("lockedEventIdText");
const unlockPriceText = document.getElementById("unlockPriceText");
const pixBankText = document.getElementById("pixBankText");
const pixKeyText = document.getElementById("pixKeyText");
const pixHolderText = document.getElementById("pixHolderText");
const unlockWhatsappLink = document.getElementById("unlockWhatsappLink");
const copyPixButton = document.getElementById("copyPixButton");
const eventWorkspaceSections = document.querySelectorAll("[data-event-workspace]");
const eventConfigForm = document.getElementById("eventConfigForm");
const eventNameInput = document.getElementById("eventNameInput");
const eventTypeInput = document.getElementById("eventTypeInput");
const eventHostInput = document.getElementById("eventHostInput");
const eventDateIsoInput = document.getElementById("eventDateIsoInput");
const eventTimeInput = document.getElementById("eventTimeInput");
const eventLocationInput = document.getElementById("eventLocationInput");
const eventIntroInput = document.getElementById("eventIntroInput");

const guestForm = document.getElementById("guestForm");
const guestTableBody = document.getElementById("guestTableBody");
const resetDemoButton = document.getElementById("resetDemoButton");
const exportAllGuestsButton = document.getElementById("exportAllGuestsButton");
const totalGuests = document.getElementById("totalGuests");
const waitingGuests = document.getElementById("waitingGuests");
const acceptedGuests = document.getElementById("acceptedGuests");
const declinedGuests = document.getElementById("declinedGuests");
const presentGuests = document.getElementById("presentGuests");

const qrModal = document.getElementById("qrModal");
const closeQrModal = document.getElementById("closeQrModal");
const qrGuestInitial = document.getElementById("qrGuestInitial");
const qrGuestName = document.getElementById("qrGuestName");
const qrGuestLink = document.getElementById("qrGuestLink");
const qrCodeBox = document.getElementById("qrCodeBox");
const copyQrLinkButton = document.getElementById("copyQrLinkButton");
const downloadQrButton = document.getElementById("downloadQrButton");

const guestCreatedModal = document.getElementById("guestCreatedModal");
const closeGuestCreatedModal = document.getElementById("closeGuestCreatedModal");
const createdGuestName = document.getElementById("createdGuestName");
const createdGuestPhoneNote = document.getElementById("createdGuestPhoneNote");
const sendWhatsappCreatedBtn = document.getElementById("sendWhatsappCreatedBtn");
const copyCreatedLinkBtn = document.getElementById("copyCreatedLinkBtn");

// NOVOS ELEMENTOS PARA ACOMPANHANTES DO CADASTRO
const companionsList = document.getElementById("companionsList");
const compNameInput = document.getElementById("compNameInput");
const compTypeInput = document.getElementById("compTypeInput");
const addCompanionBtn = document.getElementById("addCompanionBtn");

// NOVOS ELEMENTOS PARA EDIÇÃO
const editGuestModal = document.getElementById("editGuestModal");
const closeEditModal = document.getElementById("closeEditModal");
const editGuestForm = document.getElementById("editGuestForm");
const editGuestId = document.getElementById("editGuestId");
const editGuestName = document.getElementById("editGuestName");
const editGuestPhone = document.getElementById("editGuestPhone");
const editGuestEmail = document.getElementById("editGuestEmail");
const editCompanionsList = document.getElementById("editCompanionsList");
const editCompName = document.getElementById("editCompName");
const editCompType = document.getElementById("editCompType");
const addEditCompanionBtn = document.getElementById("addEditCompanionBtn");

let currentEventId = getQueryParam("evento") || CONFIRMAE_THEME.defaultEventId;
let currentQrLink = ""; let currentQrGuestName = ""; let currentEventInfo = null;
let currentGuests = []; 
let tempCompanions = []; // Para o form de criação
let tempEditCompanions = []; // Para o form de edição

eventIdInput.value = currentEventId;
eventPanelPinInput.value = getQueryParam("pin") || "";

// Lógica para adicionar acompanhantes no ato do cadastro
function renderTempCompanions() {
  companionsList.innerHTML = tempCompanions.map((comp, index) => `
    <div style="display: flex; justify-content: space-between; align-items: center; background: rgba(0,0,0,0.4); padding: 8px 12px; border-radius: 6px; font-size: 0.9rem;">
      <span>${escapeHtml(comp.name)} <small style="color: var(--color-primary);">(${comp.type === 'adult' ? 'Adulto' : 'Criança'})</small></span>
      <button type="button" onclick="removeCompanion(${index})" style="background: none; border: none; color: #ef4444; cursor: pointer; font-weight: bold;">×</button>
    </div>
  `).join("");
}
window.removeCompanion = function(index) { tempCompanions.splice(index, 1); renderTempCompanions(); };

addCompanionBtn.addEventListener("click", () => {
  const name = compNameInput.value.trim();
  if (!name) return alert("Digite o nome do acompanhante.");
  tempCompanions.push({ id: `comp-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`, name: name, type: compTypeInput.value, status: "waiting" });
  compNameInput.value = ""; renderTempCompanions();
});

// Lógica para adicionar acompanhantes na edição
function renderTempEditCompanions() {
  editCompanionsList.innerHTML = tempEditCompanions.map((comp, index) => `
    <div style="display: flex; justify-content: space-between; align-items: center; background: rgba(0,0,0,0.4); padding: 8px 12px; border-radius: 6px; font-size: 0.9rem;">
      <span>${escapeHtml(comp.name)} <small style="color: var(--color-primary);">(${comp.type === 'adult' ? 'Adulto' : 'Criança'})</small></span>
      <button type="button" onclick="removeEditCompanion(${index})" style="background: none; border: none; color: #ef4444; cursor: pointer; font-weight: bold;">×</button>
    </div>
  `).join("");
}
window.removeEditCompanion = function(index) { tempEditCompanions.splice(index, 1); renderTempEditCompanions(); };

addEditCompanionBtn.addEventListener("click", () => {
  const name = editCompName.value.trim();
  if (!name) return alert("Digite o nome do acompanhante.");
  tempEditCompanions.push({ id: `comp-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`, name: name, type: editCompType.value, status: "waiting" });
  editCompName.value = ""; renderTempEditCompanions();
});

function getPanelStorageKey(eventId) { return `confirmae_panel_pin_${eventId}`; }
function hideEventWorkspace() { eventWorkspaceSections.forEach((s) => s.hidden = true); }
function showEventWorkspace() { accessLockedSection.hidden = true; eventWorkspaceSections.forEach((s) => s.hidden = false); }
function setTableLoading(msg) { guestTableBody.innerHTML = `<tr><td colspan="5">${escapeHtml(msg)}</td></tr>`; }

function isPanelPinValid(eventInfo) {
  if (currentEventId === CONFIRMAE_THEME.defaultEventId || !eventInfo.panelPin) return true;
  const typedPin = eventPanelPinInput.value.trim();
  const storedPin = sessionStorage.getItem(getPanelStorageKey(currentEventId));
  return typedPin === eventInfo.panelPin || storedPin === eventInfo.panelPin;
}

function rememberPanelPin(eventInfo) { if (eventInfo?.panelPin) sessionStorage.setItem(getPanelStorageKey(currentEventId), eventInfo.panelPin); }

function showAccessLocked(eventId) {
  lockedEventIdText.textContent = eventId; unlockPriceText.textContent = "Planos a partir de R$ 29,90";
  pixBankText.textContent = BUSINESS_CONFIG.pixBank; pixKeyText.textContent = BUSINESS_CONFIG.pixKey; pixHolderText.textContent = BUSINESS_CONFIG.pixHolder;
  unlockWhatsappLink.href = buildWhatsappUnlockLink(eventId); accessLockedSection.hidden = false; hideEventWorkspace(); updateStats([]);
}

function showPanelPinDenied() {
  accessLockedSection.hidden = true; hideEventWorkspace(); updateStats([]);
  panelPinHelpText.textContent = "PIN incorreto. Tente novamente.";
  eventPanelPinInput.value = ""; eventPanelPinInput.focus(); alert("PIN do painel incorreto.");
}

function showPinRequiredMessage() {
  accessLockedSection.hidden = true; hideEventWorkspace(); updateStats([]);
  panelPinHelpText.textContent = "Digite o PIN do painel para acessar.";
  setTableLoading("Informe o ID e o PIN.");
}

function updateStats(guests
