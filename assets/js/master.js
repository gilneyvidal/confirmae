import {
  auth, googleProvider, signInWithPopup, signOut, onAuthStateChanged,
  db, collection, doc, setDoc // Importações que faltavam
} from "./firebase-config.js";

import {
  buildAdminLink, buildGateLink, buildClientAccessWhatsappLink,
  generateAccessPin, getPlanOptions, getPlanById, calculateEventPricing,
  normalizeCouponCode, createOrUpdateCoupon, getCoupon, listCoupons,
  toggleCouponActive, deleteCoupon, isCouponValid, getCouponEffectiveStatus,
  getCouponValidityLabel, getCouponUsageLabel, listEventAccessRecords,
  releaseEvent, blockEvent, deleteManagedEvent, escapeHtml
} from "./app.js";

const CONFIRMAE_THEME = window.CONFIRMAE_THEME;
const ALLOWED_MASTER_EMAILS = ["gw.vidal@gmail.com"];

const masterLoadingSection = document.getElementById("masterLoadingSection");
const masterLoginSection = document.getElementById("masterLoginSection");
const masterDeniedSection = document.getElementById("masterDeniedSection");
const masterAppSection = document.getElementById("masterAppSection");

const googleSignInButton = document.getElementById("googleSignInButton");
const deniedLogoutButton = document.getElementById("deniedLogoutButton");
const deniedEmailText = document.getElementById("deniedEmailText");
const masterUserName = document.getElementById("masterUserName");
const masterUserEmail = document.getElementById("masterUserEmail");
const masterLogoutButton = document.getElementById("masterLogoutButton");

const masterEventForm = document.getElementById("masterEventForm");
const masterEventIdInput = document.getElementById("masterEventIdInput");
const masterCustomerNameInput = document.getElementById("masterCustomerNameInput");
const masterCustomerWhatsappInput = document.getElementById("masterCustomerWhatsappInput");
const masterCustomerEmailInput = document.getElementById("masterCustomerEmailInput");
const masterPlanSelect = document.getElementById("masterPlanSelect");
const masterCouponCodeInput = document.getElementById("masterCouponCodeInput");
const masterOriginalAmountInput = document.getElementById("masterOriginalAmountInput");
const masterDiscountAmountInput = document.getElementById("masterDiscountAmountInput");
const masterFinalAmountInput = document.getElementById("masterFinalAmountInput");
const masterStatusCommercialSelect = document.getElementById("masterStatusCommercialSelect");
const masterStatusOperationalSelect = document.getElementById("masterStatusOperationalSelect");
const masterEventDateIsoInput = document.getElementById("masterEventDateIsoInput");
const masterPanelPinInput = document.getElementById("masterPanelPinInput");
const masterGatePinInput = document.getElementById("masterGatePinInput");
const masterEventNameInput = document.getElementById("masterEventNameInput");
const masterEventTypeInput = document.getElementById("masterEventTypeInput");
const masterNotesInput = document.getElementById("masterNotesInput");

const generatePinsButton = document.getElementById("generatePinsButton");
const clearMasterFormButton = document.getElementById("clearMasterFormButton");
const reloadMasterListButton = document.getElementById("reloadMasterListButton");
const masterEventsTableBody = document.getElementById("masterEventsTableBody");

const couponForm = document.getElementById("couponForm");
const couponCodeInput = document.getElementById("couponCodeInput");
const couponReferrerNameInput = document.getElementById("couponReferrerNameInput");
const couponReferrerWhatsappInput = document.getElementById("couponReferrerWhatsappInput");
const couponDiscountAmountInput = document.getElementById("couponDiscountAmountInput");
const couponActiveSelect = document.getElementById("couponActiveSelect");
const couponNotesInput = document.getElementById("couponNotesInput");
const clearCouponFormButton = document.getElementById("clearCouponFormButton");
const reloadCouponsButton = document.getElementById("reloadCouponsButton");
const couponsTableBody = document.getElementById("couponsTableBody");

const couponValidityTypeSelect = document.getElementById("couponValidityTypeSelect");
const couponValidityDaysGroup = document.getElementById("couponValidityDaysGroup");
const couponValidityDaysInput = document.getElementById("couponValidityDaysInput");
const couponValidityDateGroup = document.getElementById("couponValidityDateGroup");
const couponValidUntilInput = document.getElementById("couponValidUntilInput");
const couponUsageLimitTypeSelect = document.getElementById("couponUsageLimitTypeSelect");
const couponMaxUsesGroup = document.getElementById("couponMaxUsesGroup");
const couponMaxUsesInput = document.getElementById("couponMaxUsesInput");
const couponCurrentUsesGroup = document.getElementById("couponCurrentUsesGroup");
const couponCurrentUsesDisplay = document.getElementById("couponCurrentUsesDisplay");

const importEventIdInput = document.getElementById("importEventIdInput");
const importV1Button = document.getElementById("importV1Button");

let currentMasterUser = null;
let lastReleasedRecord = null;

function normalizeEmail(email) { return String(email || "").trim().toLowerCase(); }
function isAuthorizedMaster(user) { return ALLOWED_MASTER_EMAILS.map(normalizeEmail).includes(normalizeEmail(user ? user.email : "")); }

function hideAllMasterSections() {
  masterLoadingSection.hidden = true; masterLoginSection.hidden = true; masterDeniedSection.hidden = true; masterAppSection.hidden = true;
}
function showLoading() { hideAllMasterSections(); masterLoadingSection.hidden = false; }
function showLogin() { hideAllMasterSections(); masterLoginSection.hidden = false; }
function showAccessDenied(user) { hideAllMasterSections(); deniedEmailText.textContent = user?.email || "Não identificado"; masterDeniedSection.hidden = false; }
function showMasterApp(user) {
  hideAllMasterSections();
  masterUserName.textContent = user.displayName || "Administrador";
  masterUserEmail.textContent = user.email || "--";
  masterAppSection.hidden = false;
  fillPlanOptions();
  if (!masterPanelPinInput.value || !masterGatePinInput.value) generateNewPins();
  updatePricingPreview();
}

function fillPlanOptions() {
  const plans = getPlanOptions();
  masterPlanSelect.innerHTML = plans.map((plan) => `<option value="${escapeHtml(plan.id)}">${escapeHtml(plan.name)} - ${escapeHtml(plan.priceLabel)} - ${plan.guestLimit === null ? "Ilimitado" : "Até " + plan.guestLimit + " convidados"}</option>`).join("");
}

function generateNewPins() { masterPanelPinInput.value = generateAccessPin(); masterGatePinInput.value = generateAccessPin(); }
function clearMasterForm() { masterEventForm.reset(); masterPlanSelect.value = "essential"; masterStatusCommercialSelect.value = "paid"; masterStatusOperationalSelect.value = "active"; masterEventDateIsoInput.value = ""; generateNewPins(); updatePricingPreview(); }
function clearCouponForm() { couponForm.reset(); couponActiveSelect.value = "true"; couponValidityTypeSelect.value = "none"; couponUsageLimitTypeSelect.value = "unlimited"; couponCurrentUsesGroup.hidden = true; couponCurrentUsesDisplay.value = ""; updateCouponFormVisibility(); }
function updateCouponFormVisibility() { couponValidityDaysGroup.hidden = couponValidityTypeSelect.value !== "days"; couponValidityDateGroup.hidden = couponValidityTypeSelect.value !== "date"; couponMaxUsesGroup.hidden = couponUsageLimitTypeSelect.value !== "limited"; }
function setTableMessage(msg) { masterEventsTableBody.innerHTML = `<tr><td colspan="7">${escapeHtml(msg)}</td></tr>`; }
function setCouponTableMessage(msg) { couponsTableBody.innerHTML = `<tr><td colspan="7">${escapeHtml(msg)}</td></tr>`; }

async function updatePricingPreview() {
  const planId = masterPlanSelect.value || "essential";
  const couponCode = normalizeCouponCode(masterCouponCodeInput.value);
  let coupon = null;
  if (couponCode) coupon = await getCoupon(couponCode);
  const pricing = calculateEventPricing(planId, coupon);
  masterOriginalAmountInput.value = pricing.originalAmountFormatted;
  masterDiscountAmountInput.value = pricing.discountAmountFormatted;
  masterFinalAmountInput.value = pricing.finalAmountFormatted;
  return { pricing, coupon };
}

function getFormData() {
  return {
    eventId: masterEventIdInput.value.trim(), customerName: masterCustomerNameInput.value.trim(),
    customerWhatsapp: masterCustomerWhatsappInput.value.trim(), customerEmail: masterCustomerEmailInput.value.trim(),
    planId: masterPlanSelect.value, couponCode: normalizeCouponCode(masterCouponCodeInput.value),
    statusCommercial: masterStatusCommercialSelect.value, operationalStatus: masterStatusOperationalSelect.value,
    eventDateIso: masterEventDateIsoInput.value.trim(), panelPin: masterPanelPinInput.value.trim(),
    gatePin: masterGatePinInput.value.trim(), eventName: masterEventNameInput.value.trim(),
    eventType: masterEventTypeInput.value.trim(), notes: masterNotesInput.value.trim()
  };
}

function getReleaseDataFromRecord(record) {
  return {
    eventId: record.id || record.eventId || "", customerName: record.customerName || "", customerWhatsapp: record.customerWhatsapp || "",
    customerEmail: record.customerEmail || "", planId: record.planId || "essential", couponCode: record.couponCode || "",
    statusCommercial: record.statusCommercial || "paid", operationalStatus: "active", eventDateIso: record.eventDateIso || "",
    panelPin: record.panelPin || generateAccessPin(), gatePin: record.gatePin || generateAccessPin(),
    eventName: record.eventName || "", eventType: record.eventType || "", notes: record.notes || ""
  };
}

function fillFormFromRecord(record) {
  masterEventIdInput.value = record.id || ""; masterCustomerNameInput.value = record.customerName || "";
  masterCustomerWhatsappInput.value = record.customerWhatsapp || ""; masterCustomerEmailInput.value = record.customerEmail || "";
  masterPlanSelect.value = record.planId || "essential"; masterCouponCodeInput.value = record.couponCode || "";
  masterStatusCommercialSelect.value = record.statusCommercial || "paid"; masterStatusOperationalSelect.value = record.operationalStatus || "active";
  masterEventDateIsoInput.value = record.eventDateIso || ""; masterPanelPinInput.value = record.panelPin || generateAccessPin();
  masterGatePinInput.value = record.gatePin || generateAccessPin(); masterEventNameInput.value = record.eventName || "";
  masterEventTypeInput.value = record.eventType || ""; masterNotesInput.value = record.notes || "";
  updatePricingPreview();
}

function fillCouponForm(coupon) {
  couponCodeInput.value = coupon.code || coupon.id || ""; couponReferrerNameInput.value = coupon.referrerName || "";
  couponReferrerWhatsappInput.value = coupon.referrerWhatsapp || ""; couponDiscountAmountInput.value = coupon.discountAmountFormatted || "";
  couponActiveSelect.value = coupon.active === false ? "false" : "true"; couponNotesInput.value = coupon.notes || "";
  couponValidityTypeSelect.value = coupon.validityType || "none"; couponValidityDaysInput.value = coupon.validityDays || "";
  couponValidUntilInput.value = coupon.validUntil || ""; couponUsageLimitTypeSelect.value = coupon.usageLimitType || "unlimited";
  couponMaxUsesInput.value = coupon.maxUses || "";
  if (coupon.currentUses !== undefined) { couponCurrentUsesGroup.hidden = false; couponCurrentUsesDisplay.value = String(coupon.currentUses); }
  else { couponCurrentUsesGroup.hidden = true; couponCurrentUsesDisplay.value = ""; }
  updateCouponFormVisibility();
}

function formatDateIsoToBrazil(dateIso) { if (!dateIso) return ""; const [y, m, d] = String(dateIso).split("-"); return (y && m && d) ? `${d}/${m}/${y}` : dateIso; }
function getDaysDifference(dateIso) { if (!dateIso) return null; const [y, m, d] = String(dateIso).split("-").map(Number); if (!y || !m || !d) return null; const eventDate = new Date(y, m - 1, d); const today = new Date(); eventDate.setHours(0,0,0,0); today.setHours(0,0,0,0); return Math.round((eventDate.getTime() - today.getTime()) / 86400000); }

function getEventDateAdvice(record) {
  if (record.enabled === false || record.operationalStatus === "blocked") return { label: "Evento bloqueado", className: "declined" };
  const diff = getDaysDifference(record.eventDateIso);
  if (diff === null) return { label: "Aguardando data", className: "waiting" };
  if (diff > 0) return { label: `Faltam ${diff} dia(s)`, className: "accepted" };
  if (diff === 0) return { label: "Evento é hoje", className: "present" };
  const overdue = Math.abs(diff);
  if (overdue >= 7) return { label: `Vencido há ${overdue} dias — excluir`, className: "declined" };
  if (overdue >= 3) return { label: `Vencido há ${overdue} dias — bloquear`, className: "waiting" };
  return { label: `Finalizado há ${overdue} dia(s)`, className: "created" };
}

function getCommercialStatusLabel(status) { return { paid: "Pago", pending: "Pendente", courtesy: "Cortesia", beta: "Beta" }[status] || "Pago"; }
function getOperationalStatusLabel(status) { return { active: "Ativo", blocked: "Bloqueado", finished: "Finalizado", waiting_delete: "Aguardando exclusão" }[status] || "Ativo"; }
function openClientAccessWhatsapp(record) { const link = buildClientAccessWhatsappLink(record); if (!link) return alert("Cliente sem WhatsApp cadastrado."); window.open(link, "_blank"); }

async function handleGoogleSignIn() {
  googleSignInButton.disabled = true; googleSignInButton.textContent = "Entrando...";
  try { await signInWithPopup(auth, googleProvider); }
  catch (error) { console.error(error); alert("Erro ao entrar com Google."); }
  finally { googleSignInButton.disabled = false; googleSignInButton.textContent = "Entrar com Google"; }
}

async function handleLogout() { try { await signOut(auth); } catch (e) { alert("Erro ao sair."); } }

// =========================================================
// FUNÇÃO MÁGICA: IMPORTAR E CLONAR DO V1
// =========================================================
async function handleImportV1() {
  const eventId = importEventIdInput.value.trim();
  if (!eventId) return alert("Digite o ID do evento antigo.");

  importV1Button.disabled = true; importV1Button.textContent = "Importando...";

  const configV1 = {
    apiKey: "AIzaSyAd_csKRHD2dEzyszjzCC3bTJvpHH_YUf8",
    authDomain: "confirmae-e629a.firebaseapp.com",
    projectId: "confirmae-e629a",
    storageBucket: "confirmae-e629a.firebasestorage.app",
    messagingSenderId: "372030861002",
    appId: "1:372030861002:web:d688248aef7a5297b8ce33"
  };

  try {
    // 1. Puxa Dados Base do Evento V1
    const resEvent = await fetch(`https://firestore.googleapis.com/v1/projects/${configV1.projectId}/databases/(default)/documents/events/${eventId}`);
    if (resEvent.status === 403) throw new Error("O Google bloqueou a leitura direta. Use o script anterior do console para migrar este evento (o banco V1 tem regras de bloqueio).");
    
    const dataEvent = await resEvent.json();
    if (!dataEvent.fields) throw new Error("Evento não encontrado no banco antigo.");

    // 2. Puxa Dados de Acesso V1
    const resAccess = await fetch(`https://firestore.googleapis.com/v1/projects/${configV1.projectId}/databases/(default)/documents/eventAccess/${eventId}`);
    const dataAccess = await resAccess.json();

    // 3. Prepara payload do V2
    const importData = {
      eventId: eventId,
      customerName: dataAccess.fields?.customerName?.stringValue || "Cliente Migrado",
      customerWhatsapp: dataAccess.fields?.customerWhatsapp?.stringValue || "",
      customerEmail: dataAccess.fields?.customerEmail?.stringValue || "",
      planId: dataAccess.fields?.planId?.stringValue || "max",
      statusCommercial: "paid",
      operationalStatus: "active",
      eventDateIso: dataEvent.fields?.eventDateIso?.stringValue || "",
      panelPin: dataEvent.fields?.panelPin?.stringValue || generateAccessPin(),
      gatePin: dataEvent.fields?.gatePin?.stringValue || generateAccessPin(),
      eventName: dataEvent.fields?.name?.stringValue || "Evento Importado",
      eventType: dataEvent.fields?.type?.stringValue || "",
      notes: "Importado do sistema V1 via Master."
    };

    // 4. Salva Evento e Acesso no V2
    await releaseEvent(eventId, importData);

    // 5. Puxa e Salva Convidados
    const resGuests = await fetch(`https://firestore.googleapis.com/v1/projects/${configV1.projectId}/databases/(default)/documents/events/${eventId}/guests`);
    const dataGuests = await resGuests.json();
    
    let countGuests = 0;
    if (dataGuests.documents) {
      const guestsColl = collection(db, "events", eventId, "guests");
      for (const docData of dataGuests.documents) {
        const guestId = docData.name.split('/').pop();
        const fields = docData.fields || {};
        
        let comps = [];
        if (fields.companions?.integerValue) {
          const num = parseInt(fields.companions.integerValue);
          comps = Array.from({ length: num }).map((_, i) => ({ id: `comp-${i}`, name: `Acompanhante ${i+1}`, type: "adult", status: "waiting" }));
        } else if (fields.companions?.arrayValue?.values) {
          comps = fields.companions.arrayValue.values.map(v => {
             const f = v.mapValue.fields;
             return { id: f.id.stringValue, name: f.name.stringValue, type: f.type.stringValue, status: f.status.stringValue };
          });
        }

        await setDoc(doc(guestsColl, guestId), {
          name: fields.name?.stringValue || "Convidado", phone: fields.phone?.stringValue || "",
          email: fields.email?.stringValue || "", status: fields.status?.stringValue || "waiting",
          companions: comps, eventId: eventId
        });
        countGuests++;
      }
    }

    alert(`🎉 SUCESSO!\n\nO evento "${importData.eventName}" foi importado.\n${countGuests} convidados clonados.\n\nA lista será atualizada na tela.`);
    importEventIdInput.value = "";
    await renderMasterList();

  } catch (error) {
    console.error(error);
    alert("Erro na importação: " + error.message);
  } finally {
    importV1Button.disabled = false; importV1Button.textContent = "Importar e Clonar";
  }
}

async function renderCoupons() {
  if (!currentMasterUser || !isAuthorizedMaster(currentMasterUser)) return;
  setCouponTableMessage("Carregando cupons...");
  try {
    const coupons = await listCoupons();
    if (!coupons.length) return setCouponTableMessage("Nenhum cupom cadastrado.");
    couponsTableBody.innerHTML = coupons.map((coupon) => {
      const effectiveStatus = getCouponEffectiveStatus(coupon); const isActive = coupon.active !== false;
      const toggleLabel = isActive ? "Inativar" : "Ativar"; const toggleClass = isActive ? "btn-secondary" : "btn-primary";
      return `<tr>
        <td><div class="guest-name-cell"><strong>${escapeHtml(coupon.code || coupon.id)}</strong><small>${escapeHtml(coupon.notes || "")}</small></div></td>
        <td><div class="guest-contact-cell"><strong>${escapeHtml(coupon.referrerName || "-")}</strong><small>${escapeHtml(coupon.referrerWhatsapp || "")}</small></div></td>
        <td><strong>${escapeHtml(coupon.discountAmountFormatted || "R$ 0,00")}</strong></td>
        <td><div class="guest-contact-cell"><strong>${escapeHtml(getCouponUsageLabel(coupon))}</strong><small>usos</small></div></td>
        <td><div class="guest-contact-cell"><strong>${escapeHtml(getCouponValidityLabel(coupon))}</strong><small>validade</small></div></td>
        <td><span class="status-pill status-pill-${effectiveStatus.className}"><span class="status-dot status-dot-${effectiveStatus.className}"></span>${escapeHtml(effectiveStatus.label)}</span></td>
        <td><div class="table-actions">
          <button type="button" class="btn btn-secondary btn-small" data-action="edit-coupon" data-coupon='${escapeHtml(JSON.stringify(coupon))}'>Editar</button>
          <button type="button" class="btn ${toggleClass} btn-small" data-action="toggle-coupon" data-coupon-code="${escapeHtml(coupon.code || coupon.id)}" data-coupon-active="${isActive}">${toggleLabel}</button>
          <button type="button" class="btn btn-danger btn-small" data-action="delete-coupon" data-coupon-code="${escapeHtml(coupon.code || coupon.id)}">Apagar</button>
        </div></td>
      </tr>`;
    }).join("");
  } catch (error) { console.error(error); setCouponTableMessage("Erro ao carregar cupons."); }
}

async function renderMasterList() {
  if (!currentMasterUser || !isAuthorizedMaster(currentMasterUser)) return;
  setTableMessage("Carregando eventos...");
  try {
    const records = await listEventAccessRecords();
    if (!records.length) return setTableMessage("Nenhum evento cadastrado.");
    masterEventsTableBody.innerHTML = records.map((record) => {
      const statusText = record.enabled ? "Liberado" : "Bloqueado"; const statusClass = record.enabled ? "accepted" : "declined";
      const advice = getEventDateAdvice(record); const plan = getPlanById(record.planId || "essential");
      const limitText = record.guestLimit === null || record.guestLimit === undefined ? "Ilimitado" : `até ${record.guestLimit}`;
      const blockLabel = record.enabled ? "Bloquear" : "Desbloquear"; const blockAction = record.enabled ? "block" : "unblock";
      const blockClass = record.enabled ? "btn-secondary" : "btn-primary";
      return `<tr>
        <td><div class="guest-name-cell"><strong>${escapeHtml(record.id)}</strong><small>${escapeHtml(record.eventName || "")}</small></div></td>
        <td><div class="guest-contact-cell"><strong>${escapeHtml(record.customerName || "-")}</strong><small>${escapeHtml(record.customerWhatsapp || "")}</small></div></td>
        <td><div class="guest-contact-cell"><strong>${escapeHtml(record.planName || plan.name)}</strong><small>${escapeHtml(record.finalAmountFormatted || plan.priceLabel)} • ${escapeHtml(limitText)}</small></div></td>
        <td><div class="guest-contact-cell"><strong>${escapeHtml(record.couponCode || "Sem cupom")}</strong><small>${escapeHtml(record.discountAmountFormatted || "")}</small></div></td>
        <td><div class="guest-contact-cell"><strong>${escapeHtml(formatDateIsoToBrazil(record.eventDateIso) || "Sem data")}</strong><small><span class="status-pill status-pill-${advice.className}">${escapeHtml(advice.label)}</span></small></div></td>
        <td><div class="guest-contact-cell"><strong>${statusText}</strong><small>${getCommercialStatusLabel(record.statusCommercial)} • ${getOperationalStatusLabel(record.operationalStatus)}</small></div></td>
        <td><div class="table-actions">
          <button type="button" class="btn btn-secondary btn-small" data-action="edit" data-record='${escapeHtml(JSON.stringify(record))}'>Editar</button>
          <button type="button" class="btn btn-primary btn-small" data-action="open-event" data-record='${escapeHtml(JSON.stringify(record))}'>Abrir</button>
          <a href="${escapeHtml(buildGateLink(record.id))}" class="btn btn-secondary btn-small" target="_blank">Portaria</a>
          <button type="button" class="btn btn-secondary btn-small" data-action="send-access" data-record='${escapeHtml(JSON.stringify(record))}'>Enviar acesso</button>
          <button type="button" class="btn ${blockClass} btn-small" data-action="${blockAction}" data-event-id="${escapeHtml(record.id)}" data-record='${escapeHtml(JSON.stringify(record))}'>${blockLabel}</button>
          <button type="button" class="btn btn-danger btn-small" data-action="delete" data-event-id="${escapeHtml(record.id)}">Apagar</button>
        </div></td>
      </tr>`;
    }).join("");
  } catch (error) { console.error(error); setTableMessage("Erro ao carregar eventos."); }
}

async function handleCouponSubmit(event) {
  event.preventDefault();
  if (!currentMasterUser || !isAuthorizedMaster(currentMasterUser)) return alert("Sem permissão.");
  const btn = couponForm.querySelector("button[type='submit']"); btn.disabled = true; btn.textContent = "Salvando...";
  try {
    await createOrUpdateCoupon({
      code: couponCodeInput.value, referrerName: couponReferrerNameInput.value.trim(), referrerWhatsapp: couponReferrerWhatsappInput.value.trim(),
      discountAmount: couponDiscountAmountInput.value.trim(), active: couponActiveSelect.value === "true", notes: couponNotesInput.value.trim(),
      validityType: couponValidityTypeSelect.value, validityDays: couponValidityDaysInput.value, validUntil: couponValidUntilInput.value,
      usageLimitType: couponUsageLimitTypeSelect.value, maxUses: couponMaxUsesInput.value
    });
    alert("Cupom salvo!"); clearCouponForm(); await renderCoupons(); await updatePricingPreview();
  } catch (e) { console.error(e); alert("Erro ao salvar cupom."); }
  finally { btn.disabled = false; btn.textContent = "Salvar cupom"; }
}

async function handleMasterEventSubmit(event) {
  event.preventDefault();
  if (!currentMasterUser || !isAuthorizedMaster(currentMasterUser)) return alert("Sem permissão.");
  const data = getFormData();
  if (!data.eventId) return alert("Informe o ID do evento.");
  if (!data.panelPin) data.panelPin = generateAccessPin();
  if (!data.gatePin) data.gatePin = generateAccessPin();

  if (data.couponCode) {
    const coupon = await getCoupon(data.couponCode);
    if (!coupon) return alert("Cupom não encontrado.");
    const val = isCouponValid(coupon);
    if (!val.valid) return alert(`Cupom inválido: ${val.message}`);
  }

  const btn = masterEventForm.querySelector("button[type='submit']"); btn.disabled = true; btn.textContent = "Salvando...";
  try {
    const released = await releaseEvent(data.eventId, data);
    lastReleasedRecord = { ...released, customerName: data.customerName, customerWhatsapp: data.customerWhatsapp, panelPin: data.panelPin, gatePin: data.gatePin, eventName: data.eventName };
    alert("Evento salvo!");
    if (confirm("Deseja enviar o acesso via WhatsApp?")) openClientAccessWhatsapp(lastReleasedRecord);
    clearMasterForm(); await renderMasterList(); await renderCoupons();
  } catch (e) { console.error(e); alert("Erro ao salvar."); }
  finally { btn.disabled = false; btn.textContent = "Liberar / atualizar evento"; }
}

async function handleMasterTableClick(event) {
  const btn = event.target.closest("button"); if (!btn) return;
  const action = btn.dataset.action; const eventId = btn.dataset.eventId;

  if (action === "edit") {
    try { fillFormFromRecord(JSON.parse(btn.dataset.record)); window.scrollTo({ top: 0, behavior: "smooth" }); } catch (e) { alert("Erro."); } return;
  }
  if (action === "open-event") {
    btn.disabled = true; btn.textContent = "Abrindo...";
    try { const record = JSON.parse(btn.dataset.record); if (!record.enabled) throw new Error("Bloqueado."); await releaseEvent(record.id, getReleaseDataFromRecord(record)); window.open(buildAdminLink(record.id), "_blank"); }
    catch (e) { alert("Erro ao abrir."); } finally { btn.disabled = false; btn.textContent = "Abrir"; } return;
  }
  if (action === "send-access") { try { openClientAccessWhatsapp(JSON.parse(btn.dataset.record)); } catch (e) { alert("Erro."); } return; }
  if (action === "block") {
    if (!confirm("Bloquear este evento?")) return;
    try { await blockEvent(eventId); await renderMasterList(); } catch (e) { alert("Erro."); } return;
  }
  if (action === "unblock") {
    const record = JSON.parse(btn.dataset.record); if (!confirm("Desbloquear?")) return;
    btn.disabled = true; btn.textContent = "Liberando...";
    try { await releaseEvent(record.id, getReleaseDataFromRecord(record)); await renderMasterList(); } catch (e) { alert("Erro."); }
    finally { btn.disabled = false; btn.textContent = "Desbloquear"; } return;
  }
  if (action === "delete") {
    if (!confirm("Apagar evento permanentemente?") || !confirm("Tem certeza?")) return;
    try { await deleteManagedEvent(eventId); await renderMasterList(); } catch (e) { alert("Erro."); } return;
  }
}

async function handleCouponTableClick(event) {
  const btn = event.target.closest("button"); if (!btn) return;
  if (btn.dataset.action === "edit-coupon") { fillCouponForm(JSON.parse(btn.dataset.coupon)); couponCodeInput.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
  if (btn.dataset.action === "toggle-coupon") {
    btn.disabled = true;
    try { await toggleCouponActive(btn.dataset.couponCode, !btn.dataset.couponActive); await renderCoupons(); } catch (e) { alert("Erro."); } return;
  }
  if (btn.dataset.action === "delete-coupon") {
    if (!confirm("Apagar cupom?")) return;
    try { await deleteCoupon(btn.dataset.couponCode); await renderCoupons(); } catch (e) { alert("Erro."); }
  }
}

googleSignInButton.addEventListener("click", handleGoogleSignIn);
masterLogoutButton.addEventListener("click", handleLogout);
deniedLogoutButton.addEventListener("click", handleLogout);
importV1Button.addEventListener("click", handleImportV1);
masterEventForm.addEventListener("submit", handleMasterEventSubmit);
couponForm.addEventListener("submit", handleCouponSubmit);
generatePinsButton.addEventListener("click", generateNewPins);
clearMasterFormButton.addEventListener("click", clearMasterForm);
clearCouponFormButton.addEventListener("click", clearCouponForm);
reloadMasterListButton.addEventListener("click", renderMasterList);
reloadCouponsButton.addEventListener("click", renderCoupons);
masterEventsTableBody.addEventListener("click", handleMasterTableClick);
couponsTableBody.addEventListener("click", handleCouponTableClick);

masterPlanSelect.addEventListener("change", updatePricingPreview);
masterCouponCodeInput.addEventListener("blur", updatePricingPreview);
masterCouponCodeInput.addEventListener("change", updatePricingPreview);
couponValidityTypeSelect.addEventListener("change", updateCouponFormVisibility);
couponUsageLimitTypeSelect.addEventListener("change", updateCouponFormVisibility);

showLoading();
onAuthStateChanged(auth, async (user) => {
  currentMasterUser = user;
  if (!user) return showLogin();
  if (!isAuthorizedMaster(user)) return showAccessDenied(user);
  showMasterApp(user);
  await renderCoupons();
  await renderMasterList();
});
