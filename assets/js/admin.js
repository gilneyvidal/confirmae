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

// NOVOS CONTADORES
const totalGuestsEl = document.getElementById("totalGuests");
const adultsGuestsEl = document.getElementById("adultsGuests");
const childrenGuestsEl = document.getElementById("childrenGuests");
const waitingGuestsEl = document.getElementById("waitingGuests");
const acceptedGuestsEl = document.getElementById("acceptedGuests");
const presentGuestsEl = document.getElementById("presentGuests");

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

const companionsList = document.getElementById("companionsList");
const compNameInput = document.getElementById("compNameInput");
const compTypeInput = document.getElementById("compTypeInput");
const addCompanionBtn = document.getElementById("addCompanionBtn");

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
let tempCompanions = []; 
let tempEditCompanions = []; 

eventIdInput.value = currentEventId;
eventPanelPinInput.value = getQueryParam("pin") || "";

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

// NOVA FUNÇÃO DE CONTAGEM COM ADULTOS E CRIANÇAS
function updateStats(guests) {
  let totalPeople = 0, adults = 0, children = 0, waiting = 0, accepted = 0, present = 0;

  guests.forEach(g => {
    totalPeople += 1 + (g.companions?.length || 0);
    
    // Conta o principal (assume adulto por padrão)
    if (g.status === "accepted") { accepted++; adults++; }
    else if (g.status === "waiting" || g.status === "created") { waiting++; adults++; }
    else if (g.status === "present") { present++; adults++; }
    // Se recusou, não entra na conta de adultos/crianças

    // Conta os acompanhantes
    (g.companions || []).forEach(c => {
      if (c.type === "adult") adults++;
      else if (c.type === "child") children++;
    });
  });

  totalGuestsEl.textContent = totalPeople;
  adultsGuestsEl.textContent = adults;
  childrenGuestsEl.textContent = children;
  waitingGuestsEl.textContent = waiting;
  acceptedGuestsEl.textContent = accepted;
  presentGuestsEl.textContent = present;
}

function formatDateToLongText(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = String(dateStr).split("-").map(Number);
  if (!y || !m || !d) return "";
  return new Date(y, m - 1, d).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
}
function formatTimeToText(timeStr) { return timeStr ? timeStr.replace(":", "h") : ""; }
function sanitizeFileName(val) { return String(val || "evento").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""); }
function createCsvCell(val) { let safe = String(val ?? ""); if (/^[=+\-@]/.test(safe)) safe = `'${safe}`; return `"${safe.replaceAll('"', '""')}"`; }

function downloadCsv(filename, rows) {
  const csv = rows.map((r) => r.map(createCsvCell).join(";")).join("\n");
  const blob = new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
}

function exportGuests() {
  if (!currentGuests.length) return alert("Nenhum convidado para exportar.");
  const header = ["Evento", "Tipo", "Nome", "Status", "Telefone", "E-mail"];
  let rows = [];
  currentGuests.forEach(g => {
    rows.push([currentEventInfo?.name || currentEventId, "Principal", g.name, getGuestStatusInfo(g).label, g.phone || "", g.email || ""]);
    (g.companions || []).forEach(c => {
      rows.push([currentEventInfo?.name || currentEventId, c.type === 'adult' ? "Acompanhante Adulto" : "Acompanhante Criança", c.name, c.status === 'accepted' ? 'Aceito' : c.status === 'declined' ? 'Recusado' : c.status === 'present' ? 'Presente' : 'Aguardando', "-", "-"]);
    });
  });
  downloadCsv(`confirmae-${sanitizeFileName(currentEventId)}-lista.csv`, [header, ...rows]);
}

function renderEventConfig(eventInfo) {
  eventNameInput.value = eventInfo.name || ""; eventTypeInput.value = eventInfo.type || ""; eventHostInput.value = eventInfo.hostName || "";
  eventDateIsoInput.value = eventInfo.eventDateIso || "";
  let t = eventInfo.time || ""; if (t.includes("h")) t = t.replace("h", ":"); eventTimeInput.value = t;
  eventLocationInput.value = eventInfo.location || ""; eventIntroInput.value = eventInfo.intro || "";
}

async function renderGuests() {
  setTableLoading("Carregando convidados...");
  const guests = await getGuestsByEvent(currentEventId);
  currentGuests = guests; updateStats(guests);
  if (!guests.length) return setTableLoading("Nenhum convidado cadastrado.");
  
  guestTableBody.innerHTML = guests.map((guest) => {
    const s = getGuestStatusInfo(guest); const link = buildInvitationLink(guest.eventId, guest.id);
    const comps = guest.companions || [];
    
    let tooltipHtml = "";
    if (comps.length > 0) {
      tooltipHtml = `<div class="companions-tooltip">`;
      comps.forEach(c => {
        tooltipHtml += `<div class="tooltip-item"><strong>${escapeHtml(c.name)}</strong> <span style="color:var(--color-muted);font-size:0.75rem;">(${c.type === 'adult' ? 'Adulto' : 'Criança'})</span></div>`;
      });
      tooltipHtml += `</div>`;
    }

    const compText = comps.length > 0 ? `<small style="color: var(--color-primary); margin-top: 4px; display: block;">+ ${comps.length} acompanhante(s)</small>` : "";
    
    return `
      <tr>
        <td>
          <div class="guest-name-cell">
            <strong>${escapeHtml(guest.name)}</strong>
            ${compText}
            ${tooltipHtml}
          </div>
        </td>
        <td><div class="guest-contact-cell"><strong>${escapeHtml(guest.phone || "Sem telefone")}</strong><small>${escapeHtml(guest.email || "Sem e-mail")}</small></div></td>
        <td><span class="status-pill status-pill-${escapeHtml(s.className)}"><span class="status-dot status-dot-${escapeHtml(s.className)}"></span>${escapeHtml(s.label)}</span></td>
        <td><div class="invitation-actions"><button type="button" class="btn btn-secondary btn-small" data-action="copy-link" data-link="${escapeHtml(link)}">Copiar link</button><button type="button" class="btn btn-primary btn-small" data-action="show-qr" data-link="${escapeHtml(link)}" data-guest-name="${escapeHtml(guest.name)}">Ver QR</button></div></td>
        <td>
          <div class="table-actions">
            <button type="button" class="btn btn-secondary btn-small" data-action="edit" data-guest='${escapeHtml(JSON.stringify(guest))}'>Editar</button>
            <button type="button" class="btn btn-danger btn-small" data-action="remove" data-guest-id="${escapeHtml(guest.id)}">Remover</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

async function loadCurrentEvent(options = {}) {
  const { silent = false } = options; currentEventId = eventIdInput.value.trim() || CONFIRMAE_THEME.defaultEventId; eventIdInput.value = currentEventId;
  panelPinHelpText.textContent = "Verificando..."; loadEventButton.disabled = true; loadEventButton.textContent = "Carregando...";
  try {
    const eventInfo = await getEvent(currentEventId); currentEventInfo = eventInfo;
    if (!eventInfo || eventInfo.accessEnabled === false) return showAccessLocked(currentEventId);
    if (!isPanelPinValid(eventInfo)) { if (silent) showPinRequiredMessage(); else showPanelPinDenied(); return; }
    rememberPanelPin(eventInfo); panelPinHelpText.textContent = "Acesso liberado."; renderEventConfig(eventInfo); await renderGuests(); showEventWorkspace();
  } catch (error) {
    console.error(error);
    if (error.code === "event-not-released") showAccessLocked(currentEventId);
    else { alert("Erro ao carregar evento."); showAccessLocked(currentEventId); }
  } finally { loadEventButton.disabled = false; loadEventButton.textContent = "Acessar evento"; }
}

function openQrModal(name, link) {
  currentQrLink = link; currentQrGuestName = name; qrGuestInitial.textContent = getInitials(name); qrGuestName.textContent = name; qrGuestLink.textContent = link; qrCodeBox.innerHTML = "";
  if (typeof QRCode !== "undefined") new QRCode(qrCodeBox, { text: link, width: 220, height: 220, colorDark: "#221b35", colorLight: "#ffffff", correctLevel: QRCode.CorrectLevel.H });
  qrModal.classList.add("is-open"); qrModal.setAttribute("aria-hidden", "false");
}

function closeModal() { qrModal.classList.remove("is-open"); qrModal.setAttribute("aria-hidden", "true"); currentQrLink = ""; currentQrGuestName = ""; qrCodeBox.innerHTML = ""; }

async function downloadCurrentQrCode() {
  const canvas = qrCodeBox.querySelector("canvas"); const image = qrCodeBox.querySelector("img");
  const url = canvas ? canvas.toDataURL("image/png") : (image ? image.src : "");
  if (!url) return alert("Gere o QR novamente.");
  const a = document.createElement("a"); a.href = url; a.download = `qrcode-${currentQrGuestName.replace(/\s+/g, '-').toLowerCase()}.png`; a.click();
}

async function copyText(text, btn, defaultText) {
  try { await navigator.clipboard.writeText(text); if (btn) { btn.textContent = "Copiado!"; setTimeout(() => btn.textContent = defaultText, 1400); } } catch (e) { alert(`Copie:\n${text}`); }
}

async function handleEventConfigSubmit(event) {
  event.preventDefault();
  const btn = eventConfigForm.querySelector("button[type='submit']"); btn.disabled = true; btn.textContent = "Salvando...";
  const dateIso = eventDateIsoInput.value; const timeRaw = eventTimeInput.value; const finalIntro = eventIntroInput.value;
  try {
    await saveEvent(currentEventId, { name: eventNameInput.value.trim(), type: eventTypeInput.value.trim(), hostName: eventHostInput.value.trim(), eventDateIso: dateIso, date: formatDateToLongText(dateIso), time: formatTimeToText(timeRaw), location: eventLocationInput.value.trim(), intro: finalIntro.trim() });
    alert("Dados do evento salvos!"); await loadCurrentEvent({ silent: true });
  } catch (error) { console.error(error); alert("Erro."); }
  finally { btn.disabled = false; btn.textContent = "Salvar dados do evento"; }
}

async function handleGuestFormSubmit(event) {
  event.preventDefault();
  const name = document.getElementById("guestNameInput").value.trim(); const phone = document.getElementById("guestPhoneInput").value.trim(); const email = document.getElementById("guestEmailInput").value.trim();
  if (!name) return alert("Informe o nome.");
  const btn = guestForm.querySelector("button[type='submit']"); btn.disabled = true; btn.textContent = "Criando...";
  try {
    const newGuest = await addGuest({ eventId: currentEventId, name, phone, email, companions: tempCompanions });
    guestForm.reset(); tempCompanions = []; renderTempCompanions(); await renderGuests();
    
    createdGuestName.textContent = newGuest.name; const link = buildInvitationLink(newGuest.eventId, newGuest.id);
    const msg = encodeURIComponent(`Olá, ${newGuest.name}! Você está convidado(a) para o evento "${currentEventInfo.name}". Confirme sua presença pelo link abaixo:\n\n${link}`);
    let waUrl = `https://wa.me/?text=${msg}`;
    if (newGuest.phone) {
      const digits = newGuest.phone.replace(/\D/g, "");
      if (digits.length >= 10) { const intl = digits.startsWith("55") ? digits : `55${digits}`; waUrl = `https://wa.me/${intl}?text=${msg}`; createdGuestPhoneNote.textContent = `Enviar para: ${newGuest.phone}`; }
    } else { createdGuestPhoneNote.textContent = "Nenhum telefone."; }
    sendWhatsappCreatedBtn.onclick = () => window.open(waUrl, "_blank"); copyCreatedLinkBtn.onclick = () => copyText(link, copyCreatedLinkBtn, "Copiar link");
    guestCreatedModal.classList.add("is-open"); guestCreatedModal.setAttribute("aria-hidden", "false");
  } catch (error) {
    console.error(error);
    if (error.code === "guest-limit-reached") alert(`Limite de pessoas atingido. Seu plano permite até ${error.limit}.`);
    else alert("Erro ao criar convite.");
  } finally { btn.disabled = false; btn.textContent = "Criar convite"; }
}

function openEditModal(guest) {
  editGuestId.value = guest.id;
  editGuestName.value = guest.name;
  editGuestPhone.value = guest.phone || "";
  editGuestEmail.value = guest.email || "";
  tempEditCompanions = guest.companions ? [...guest.companions] : [];
  renderTempEditCompanions();
  editGuestModal.classList.add("is-open"); editGuestModal.setAttribute("aria-hidden", "false");
}

async function handleEditSubmit(e) {
  e.preventDefault();
  const btn = editGuestForm.querySelector("button[type='submit']"); btn.disabled = true; btn.textContent = "Salvando...";
  const id = editGuestId.value;
  try {
    await updateGuest(currentEventId, id, {
      name: editGuestName.value.trim(), phone: editGuestPhone.value.trim(), email: editGuestEmail.value.trim(), companions: tempEditCompanions
    });
    alert("Convidado atualizado com sucesso!");
    editGuestModal.classList.remove("is-open"); editGuestModal.setAttribute("aria-hidden", "true");
    await renderGuests();
  } catch (error) { console.error(error); alert("Erro ao salvar."); }
  finally { btn.disabled = false; btn.textContent = "Salvar Alterações"; }
}

editGuestForm.addEventListener("submit", handleEditSubmit);
closeEditModal.addEventListener("click", () => { editGuestModal.classList.remove("is-open"); editGuestModal.setAttribute("aria-hidden", "true"); });

async function handleTableClick(event) {
  const btn = event.target.closest("button"); if (!btn) return; const action = btn.dataset.action;
  if (action === "copy-link") return await copyText(btn.dataset.link, btn, "Copiar link");
  if (action === "show-qr") return openQrModal(btn.dataset.guestName, btn.dataset.link);
  if (action === "edit") { const guest = JSON.parse(btn.dataset.guest); return openEditModal(guest); }
  if (action === "remove") { if (!confirm("Remover este convidado?")) return; try { await removeGuest(currentEventId, btn.dataset.guestId); await renderGuests(); } catch (e) { alert("Erro."); } }
}

async function handleResetDemo() {
  if (!confirm("Restaurar a demonstração?")) return; resetDemoButton.disabled = true; resetDemoButton.textContent = "Restaurando...";
  try { await resetDemoGuests(); currentEventId = CONFIRMAE_THEME.defaultEventId; eventIdInput.value = currentEventId; await loadCurrentEvent({ silent: true }); }
  catch (e) { alert("Erro."); } finally { resetDemoButton.disabled = false; resetDemoButton.textContent = "Restaurar demo"; }
}

eventConfigForm.addEventListener("submit", handleEventConfigSubmit);
guestForm.addEventListener("submit", handleGuestFormSubmit);
guestTableBody.addEventListener("click", handleTableClick);
loadEventButton.addEventListener("click", () => loadCurrentEvent({ silent: false }));
resetDemoButton.addEventListener("click", handleResetDemo);
exportAllGuestsButton.addEventListener("click", exportGuests);

copyPixButton.addEventListener("click", () => copyText(BUSINESS_CONFIG.pixKey, copyPixButton, "Copiar chave Pix"));
closeQrModal.addEventListener("click", closeModal);
qrModal.addEventListener("click", (e) => { if (e.target === qrModal) closeModal(); });
copyQrLinkButton.addEventListener("click", () => copyText(currentQrLink, copyQrLinkButton, "Copiar link"));
downloadQrButton.addEventListener("click", downloadCurrentQrCode);

closeGuestCreatedModal.addEventListener("click", () => { guestCreatedModal.classList.remove("is-open"); guestCreatedModal.setAttribute("aria-hidden", "true"); });
guestCreatedModal.addEventListener("click", (e) => { if (e.target === guestCreatedModal) { guestCreatedModal.classList.remove("is-open"); guestCreatedModal.setAttribute("aria-hidden", "true"); } });
editGuestModal.addEventListener("click", (e) => { if (e.target === editGuestModal) { editGuestModal.classList.remove("is-open"); editGuestModal.setAttribute("aria-hidden", "true"); } });

hideEventWorkspace();
(function tryInitialLoad() {
  const id = eventIdInput.value.trim() || CONFIRMAE_THEME.defaultEventId;
  const pin = eventPanelPinInput.value.trim();
  const stored = sessionStorage.getItem(getPanelStorageKey(id));
  if (id === CONFIRMAE_THEME.defaultEventId || Boolean(pin) || Boolean(stored)) loadCurrentEvent({ silent: true });
  else showPinRequiredMessage();
})();
