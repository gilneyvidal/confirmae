import { getQueryParam, getEvent, findGuest, updateGuest, getStatusInfo, getInitials, escapeHtml } from "./app.js";

const CONFIRMAE_THEME = window.CONFIRMAE_THEME;
const guestGreeting = document.getElementById("guestGreeting");
const eventIntro = document.getElementById("eventIntro");
const eventType = document.getElementById("eventType");
const eventName = document.getElementById("eventName");
const eventDate = document.getElementById("eventDate");
const eventTime = document.getElementById("eventTime");
const eventLocation = document.getElementById("eventLocation");
const confirmationMessage = document.getElementById("confirmationMessage");
const currentStatusBox = document.getElementById("currentStatusBox");
const acceptButton = document.getElementById("acceptButton");
const declineButton = document.getElementById("declineButton");
const guestInitial = document.getElementById("guestInitial");
const guestName = document.getElementById("guestName");
const guestToken = document.getElementById("guestToken");
const invitationQrCodeBox = document.getElementById("invitationQrCodeBox");
const saveQrButton = document.getElementById("saveQrButton");
const companionsArea = document.getElementById("companionsArea");
const companionsList = document.getElementById("companionsList");

const eventId = getQueryParam("evento") || CONFIRMAE_THEME.defaultEventId;
const guestId = getQueryParam("convidado") || "convidado-demo";
let currentGuest = null;

function renderStatus(status) {
  const info = getStatusInfo(status);
  currentStatusBox.innerHTML = `<span class="status-dot status-dot-${escapeHtml(info.className)}"></span><span>${escapeHtml(info.label)}</span>`;
}

function renderCompanions() {
  if (!currentGuest || !currentGuest.companions || currentGuest.companions.length === 0) {
    companionsArea.style.display = "none"; return;
  }
  companionsArea.style.display = "block";
  companionsList.innerHTML = currentGuest.companions.map(comp => {
    const isAccepted = comp.status === "accepted";
    const isDeclined = comp.status === "declined";
    return `
      <div style="display: flex; justify-content: space-between; align-items: center; background: rgba(0,0,0,0.3); padding: 10px; border-radius: 6px; margin-bottom: 6px;">
        <div>
          <strong style="color: #fff; display: block;">${escapeHtml(comp.name)}</strong>
          <small style="color: var(--color-muted);">${comp.type === 'adult' ? 'Adulto' : 'Criança'}</small>
        </div>
        <div style="display: flex; gap: 6px;">
          <button type="button" class="btn btn-small ${isAccepted ? 'btn-primary' : 'btn-secondary'}" onclick="toggleCompanionStatus('${comp.id}', 'accepted')" style="padding: 4px 8px; font-size: 0.75rem;">Vai</button>
          <button type="button" class="btn btn-small ${isDeclined ? 'btn-danger' : 'btn-secondary'}" onclick="toggleCompanionStatus('${comp.id}', 'declined')" style="padding: 4px 8px; font-size: 0.75rem;">Não vai</button>
        </div>
      </div>
    `;
  }).join("");
}

window.toggleCompanionStatus = async function(compId, newStatus) {
  const comp = currentGuest.companions.find(c => c.id === compId);
  if (!comp) return;
  comp.status = comp.status === newStatus ? "waiting" : newStatus;
  renderCompanions();
  await updateGuest(eventId, guestId, { companions: currentGuest.companions });
};

function renderEventInfo(info) {
  eventType.textContent = info.type || "Evento";
  eventName.textContent = info.name || "Evento";
  eventIntro.textContent = info.intro || "Você está recebendo este convite especial.";
  eventDate.textContent = info.date || "Data a definir";
  eventTime.textContent = info.time || "A definir";
  const loc = info.location || "Local a definir";
  eventLocation.textContent = loc;
  if (info.location) eventLocation.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(info.location)}`;
}

// FUNÇÃO CORRIGIDA DO QR CODE
function renderInvitationQrCode() {
  if (!invitationQrCodeBox) return;
  invitationQrCodeBox.innerHTML = "";
  
  // Pequeno delay para garantir que o DOM está pronto
  setTimeout(() => {
    if (typeof QRCode === "undefined") { 
      invitationQrCodeBox.innerHTML = `<p class="small-note">Erro ao carregar QR Code.</p>`; 
      return; 
    }
    new QRCode(invitationQrCodeBox, { 
      text: window.location.href, 
      width: 220, 
      height: 220, 
      colorDark: "#221b35", 
      colorLight: "#ffffff", 
      correctLevel: QRCode.CorrectLevel.H 
    });
  }, 100);
}

async function renderGuest() {
  acceptButton.disabled = true; declineButton.disabled = true;
  try {
    const eventInfo = await getEvent(eventId);
    const guest = await findGuest(eventId, guestId);
    renderEventInfo(eventInfo || CONFIRMAE_THEME.demoEvent);

    if (!guest) {
      guestGreeting.textContent = "Convite não encontrado";
      guestName.textContent = "Convidado não localizado";
      confirmationMessage.textContent = "Não encontramos este convite.";
      renderStatus("declined"); 
      renderInvitationQrCode(); // Chama mesmo se não achar o convidado, para não ficar em branco
      return;
    }

    currentGuest = guest;
    guestGreeting.textContent = `Olá, ${guest.name}!`;
    guestName.textContent = guest.name;
    guestToken.textContent = `Token: ${guest.id}`;
    guestInitial.textContent = getInitials(guest.name);
    renderStatus(guest.status);

    if (guest.status === "accepted") confirmationMessage.textContent = "Sua presença está confirmada. Confirme também quem vai com você abaixo:";
    else if (guest.status === "declined") confirmationMessage.textContent = "Você recusou o convite.";
    else confirmationMessage.textContent = "Confirme sua presença e de seus acompanhantes abaixo.";

    renderCompanions();
    renderInvitationQrCode(); // Chama aqui também
    acceptButton.disabled = false; declineButton.disabled = false;
  } catch (error) { 
    console.error(error); 
    renderInvitationQrCode(); // Garante que o QR apareça mesmo em caso de erro no banco
  }
}

async function acceptInvitation() {
  acceptButton.disabled = true; declineButton.disabled = true;
  try {
    const updated = await updateGuest(eventId, guestId, { status: "accepted" });
    if (updated) { await renderGuest(); alert("Presença confirmada!"); }
  } catch (e) { alert("Erro."); }
}

async function declineInvitation() {
  if (!confirm("Recusar o convite?")) return;
  acceptButton.disabled = true; declineButton.disabled = true;
  try {
    const updated = await updateGuest(eventId, guestId, { status: "declined" });
    if (updated) { await renderGuest(); alert("Resposta registrada."); }
  } catch (e) { alert("Erro."); }
}

async function saveQrToGallery() {
  const canvas = invitationQrCodeBox.querySelector("canvas");
  if (!canvas) {
    const img = invitationQrCodeBox.querySelector("img");
    if (img && img.src) { const a = document.createElement("a"); a.href = img.src; a.download = `qrcode.png`; a.click(); return; }
    return alert("Erro ao gerar QR.");
  }
  canvas.toBlob(async (blob) => {
    const file = new File([blob], `qrcode-${guestName.textContent}.png`, { type: 'image/png' });
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'QR Code' });
    } else {
      const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `qrcode.png`; a.click();
    }
  }, "image/png");
}

saveQrButton.addEventListener("click", saveQrToGallery);
acceptButton.addEventListener("click", acceptInvitation);
declineButton.addEventListener("click", declineInvitation);
renderGuest();
