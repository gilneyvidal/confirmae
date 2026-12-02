import {
  db, collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  writeBatch, serverTimestamp, query, orderBy
} from "./firebase-config.js";

const CONFIRMAE_THEME = window.CONFIRMAE_THEME;
const DEFAULT_EVENT_ID = CONFIRMAE_THEME.defaultEventId;

const CONFIRMAE_PLANS = [
  { id: "essential", name: "Confirmaê Essencial", price: 29.9, priceLabel: "R$ 29,90", guestLimit: 30, description: "Até 30 convidados" },
  { id: "pro", name: "Confirmaê Pro", price: 49.9, priceLabel: "R$ 49,90", guestLimit: 60, description: "Até 60 convidados" },
  { id: "max", name: "Confirmaê Max", price: 89.99, priceLabel: "R$ 89,99", guestLimit: null, description: "Convidados ilimitados" }
];

const CONFIRMAE_STATUS = {
  created: { label: "Convite feito", className: "created" },
  waiting: { label: "Aguardando confirmação", className: "waiting" },
  accepted: { label: "Aceito", className: "accepted" },
  declined: { label: "Recusado", className: "declined" },
  present: { label: "Presente", className: "present" },
  presentManual: { label: "Presente com liberação manual", className: "manual" }
};

function createEventNotReleasedError(eventId) {
  const error = new Error(`O evento ${eventId} ainda não foi liberado.`);
  error.code = "event-not-released";
  return error;
}

function createGuestLimitError(limit) {
  const error = new Error(`Este plano permite até ${limit} convidados.`);
  error.code = "guest-limit-reached";
  error.limit = limit;
  return error;
}

function getQueryParam(name) {
  return new URLSearchParams(window.location.search).get(name);
}

function generateAccessPin() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function getPlanOptions() { return CONFIRMAE_PLANS; }
function getPlanById(planId) { return CONFIRMAE_PLANS.find((p) => p.id === planId) || CONFIRMAE_PLANS[0]; }

function formatCurrency(value) {
  return Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function parseCurrencyToNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const raw = String(value || "").trim();
  if (!raw) return 0;
  let normalized = raw.replace(/[^\d,.\-]/g, "");
  if (!normalized) return 0;
  const hasComma = normalized.includes(",");
  const hasDot = normalized.includes(".");
  if (hasComma && hasDot) {
    const lastComma = normalized.lastIndexOf(",");
    const lastDot = normalized.lastIndexOf(".");
    if (lastComma > lastDot) normalized = normalized.replace(/\./g, "").replace(",", ".");
    else normalized = normalized.replace(/,/g, "");
  } else if (hasComma) normalized = normalized.replace(",", ".");
  else if (hasDot) {
    const parts = normalized.split(".");
    if (parts[parts.length - 1].length > 2) normalized = normalized.replace(/\./g, "");
  }
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeCouponCode(value) {
  return String(value || "").trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9_-]/g, "");
}

function calculateEventPricing(planId, coupon = null) {
  const plan = getPlanById(planId);
  const originalAmount = plan.price;
  const discountAmount = coupon && coupon.active !== false ? Number(coupon.discountAmount || 0) : 0;
  const finalAmount = Math.max(0, originalAmount - discountAmount);
  return {
    planId: plan.id, planName: plan.name, planPrice: plan.price, planPriceLabel: plan.priceLabel,
    guestLimit: plan.guestLimit, originalAmount, originalAmountFormatted: formatCurrency(originalAmount),
    discountAmount, discountAmountFormatted: formatCurrency(discountAmount),
    finalAmount, finalAmountFormatted: formatCurrency(finalAmount)
  };
}

function isCouponValid(coupon) {
  if (!coupon) return { valid: false, reason: "not-found", message: "Cupom não encontrado." };
  if (coupon.active === false) return { valid: false, reason: "inactive", message: "Este cupom está inativo." };
  if (coupon.validityType === "days" && Number(coupon.validityDays) > 0) {
    const created = coupon.createdAt;
    let createdDate = null;
    if (created && typeof created.toDate === "function") createdDate = created.toDate();
    else if (created instanceof Date) createdDate = created;
    else if (created) createdDate = new Date(created);
    if (createdDate && !Number.isNaN(createdDate.getTime())) {
      const daysDiff = (new Date().getTime() - createdDate.getTime()) / (1000 * 60 * 60 * 24);
      if (daysDiff > Number(coupon.validityDays)) {
        const expirationDate = new Date(createdDate.getTime() + Number(coupon.validityDays) * 24 * 60 * 60 * 1000);
        return { valid: false, reason: "expired", message: `Este cupom venceu em ${expirationDate.toLocaleDateString("pt-BR")}.` };
      }
    }
  }
  if (coupon.validityType === "date" && coupon.validUntil) {
    const [year, month, day] = String(coupon.validUntil).split("-").map(Number);
    if (year && month && day) {
      const validUntilDate = new Date(year, month - 1, day);
      validUntilDate.setHours(23, 59, 59, 999);
      if (new Date() > validUntilDate) return { valid: false, reason: "expired", message: `Este cupom venceu.` };
    }
  }
  if (coupon.usageLimitType === "limited" && Number(coupon.maxUses) > 0) {
    if (Number(coupon.currentUses || 0) >= Number(coupon.maxUses)) return { valid: false, reason: "exhausted", message: `Este cupom esgotou.` };
  }
  return { valid: true, reason: "ok", message: "Cupom válido." };
}

function getCouponEffectiveStatus(coupon) {
  if (!coupon) return { label: "Não encontrado", className: "declined" };
  const v = isCouponValid(coupon);
  if (v.valid) return { label: "Ativo", className: "accepted" };
  if (v.reason === "inactive") return { label: "Inativo", className: "declined" };
  if (v.reason === "expired") return { label: "Vencido", className: "waiting" };
  if (v.reason === "exhausted") return { label: "Esgotado", className: "declined" };
  return { label: "Inválido", className: "declined" };
}

function getCouponValidityLabel(coupon) {
  if (!coupon) return "--";
  if (coupon.validityType === "days" && Number(coupon.validityDays) > 0) return `${coupon.validityDays} dia(s)`;
  if (coupon.validityType === "date" && coupon.validUntil) {
    const [y, m, d] = String(coupon.validUntil).split("-");
    if (y && m && d) return `${d}/${m}/${y}`;
  }
  return "Sem prazo";
}

function getCouponUsageLabel(coupon) {
  if (!coupon) return "--";
  const uses = Number(coupon.currentUses || 0);
  if (coupon.usageLimitType === "limited" && Number(coupon.maxUses) > 0) return `${uses} / ${coupon.maxUses}`;
  return `${uses} / ∞`;
}

function createGuestToken(name) {
  const normalizedName = String(name || "convidado").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 24);
  return `${normalizedName || "convidado"}-${Math.random().toString(36).slice(2, 8)}`;
}

function getBaseUrl() {
  const currentPath = window.location.pathname;
  const folderPath = currentPath.substring(0, currentPath.lastIndexOf("/") + 1);
  return `${window.location.origin}${folderPath}`;
}

function buildInvitationLink(eventId, guestId) {
  return `${getBaseUrl()}convite.html?evento=${encodeURIComponent(eventId)}&convidado=${encodeURIComponent(guestId)}`;
}

function buildAdminLink(eventId) { return `${getBaseUrl()}admin.html?evento=${encodeURIComponent(eventId)}`; }
function buildGateLink(eventId) { return `${getBaseUrl()}portaria.html?evento=${encodeURIComponent(eventId)}`; }

function formatBrazilianWhatsappNumber(rawNumber) {
  const digits = String(rawNumber || "").replace(/\D/g, "");
  if (!digits) return "";
  return digits.startsWith("55") ? digits : `55${digits}`;
}

function buildWhatsappUnlockLink(eventId) {
  const business = CONFIRMAE_THEME.business;
  const message = ["Olá! Quero liberar um novo evento no Confirmaê.", "", `ID do evento: ${eventId}`, "", "Gostaria de contratar um plano e enviar o comprovante para liberação."].join("\n");
  return `https://wa.me/${business.whatsappNumberInternational}?text=${encodeURIComponent(message)}`;
}

function buildClientAccessWhatsappLink(record) {
  const customerWhatsapp = formatBrazilianWhatsappNumber(record.customerWhatsapp);
  if (!customerWhatsapp) return "";
  const eventId = record.id || record.eventId || "";
  const adminLink = buildAdminLink(eventId);
  const gateLink = buildGateLink(eventId);
  const message = [
    `Olá, ${record.customerName || "tudo bem"}! Seu evento foi liberado no Confirmaê. ✅`, "",
    "Resumo da contratação:", `Plano: ${record.planName || "Não informado"}`, `Valor final: ${record.finalAmountFormatted || "Não informado"}`, "",
    "Acesso do anfitrião:", `Link do painel: ${adminLink}`, `ID do evento: ${eventId}`, `PIN do painel: ${record.panelPin || "não informado"}`, "",
    "Acesso da portaria:", `Link da portaria: ${gateLink}`, `PIN da portaria: ${record.gatePin || "não informado"}`, "",
    "Orientação:", "1. Use o painel do anfitrião para personalizar o evento e cadastrar convidados.", "2. Use a portaria apenas no dia do evento.", "3. Não compartilhe o PIN do painel.", "", "Qualquer dúvida, pode me chamar por aqui."
  ].join("\n");
  return `https://wa.me/${customerWhatsapp}?text=${encodeURIComponent(message)}`;
}

function getDemoGuestsSeed() {
  return [
    { id: "convidado-demo", eventId: DEFAULT_EVENT_ID, name: "Gilney Vidal", phone: "(11) 99999-0000", email: "gilney@email.com", companions: [], status: "waiting", arrivedAt: "", gateOverride: false },
    { id: "maria-oliveira", eventId: DEFAULT_EVENT_ID, name: "Maria Oliveira", phone: "(11) 98888-1111", email: "maria@email.com", companions: [{ id: "comp-1", name: "João Oliveira", type: "adult", status: "accepted" }], status: "accepted", arrivedAt: "", gateOverride: false }
  ];
}

function getDefaultEventData(eventId) {
  const defaultPlan = getPlanById("essential");
  if (eventId === DEFAULT_EVENT_ID) {
    return { ...CONFIRMAE_THEME.demoEvent, id: eventId, accessEnabled: true, panelPin: "", gatePin: "", planId: "max", planName: "Demonstração", guestLimit: null, eventDateIso: "" };
  }
  return { id: eventId, type: "Evento", name: "Evento personalizado", intro: "Você está recebendo este convite especial.", date: "Data a definir", eventDateIso: "", time: "Horário a definir", location: "Local a definir", hostName: "Anfitrião", accessEnabled: true, panelPin: "", gatePin: "", planId: defaultPlan.id, planName: defaultPlan.name, guestLimit: defaultPlan.guestLimit };
}

function getEventReference(eventId) { return doc(db, "events", eventId); }
function getEventAccessReference(eventId) { return doc(db, "eventAccess", eventId); }
function getCouponReference(couponCode) { return doc(db, "coupons", normalizeCouponCode(couponCode)); }
function getGuestReference(eventId, guestId) { return doc(db, "events", eventId, "guests", guestId); }
function getGuestsCollectionReference(eventId) { return collection(db, "events", eventId, "guests"); }

async function createOrUpdateCoupon(data) {
  const code = normalizeCouponCode(data.code);
  if (!code) throw new Error("Informe o código do cupom.");
  const numericDiscount = parseCurrencyToNumber(data.discountAmount);
  const validityType = ["none", "days", "date"].includes(data.validityType) ? data.validityType : "none";
  let validityDays = 0; let validUntil = "";
  if (validityType === "days") validityDays = Math.max(1, Number(data.validityDays || 0));
  else if (validityType === "date") validUntil = String(data.validUntil || "").trim();
  const usageLimitType = data.usageLimitType === "limited" ? "limited" : "unlimited";
  let maxUses = 0;
  if (usageLimitType === "limited") maxUses = Math.max(1, Number(data.maxUses || 0));
  const couponData = { code, referrerName: data.referrerName || "", referrerWhatsapp: data.referrerWhatsapp || "", discountType: "fixed", discountAmount: numericDiscount, discountAmountFormatted: formatCurrency(numericDiscount), active: data.active !== false, notes: data.notes || "", validityType, validityDays, validUntil, usageLimitType, maxUses, updatedAt: serverTimestamp() };
  const couponSnapshot = await getDoc(getCouponReference(code));
  if (!couponSnapshot.exists()) couponData.currentUses = 0;
  await setDoc(getCouponReference(code), { ...couponData, createdAt: couponSnapshot.exists() ? couponSnapshot.data().createdAt || serverTimestamp() : serverTimestamp() }, { merge: true });
  return getCoupon(code);
}

async function getCoupon(couponCode) {
  const code = normalizeCouponCode(couponCode);
  if (!code) return null;
  try {
    const snap = await getDoc(getCouponReference(code));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  } catch (error) { throw error; }
}

async function listCoupons() {
  const snap = await getDocs(collection(db, "coupons"));
  const coupons = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  coupons.sort((a, b) => String(a.code || a.id).localeCompare(String(b.code || b.id)));
  return coupons;
}

async function toggleCouponActive(couponCode, newActiveValue) {
  const code = normalizeCouponCode(couponCode);
  await updateDoc(getCouponReference(code), { active: Boolean(newActiveValue), updatedAt: serverTimestamp() });
  return getCoupon(code);
}

async function deleteCoupon(couponCode) {
  const exactCode = String(couponCode).trim();
  const normalizedCode = normalizeCouponCode(couponCode);
  await deleteDoc(doc(db, "coupons", exactCode));
  if (normalizedCode !== exactCode) {
    try { await deleteDoc(doc(db, "coupons", normalizedCode)); } catch (e) {}
  }
  return exactCode;
}

async function getEventAccess(eventId) {
  if (eventId === DEFAULT_EVENT_ID) return { id: eventId, enabled: true, paid: true, customerName: "Demo", statusCommercial: "beta", operationalStatus: "active" };
  const snap = await getDoc(getEventAccessReference(eventId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : { id: eventId, enabled: false, paid: false };
}

async function listEventAccessRecords() {
  const snap = await getDocs(collection(db, "eventAccess"));
  const records = await Promise.all(snap.docs.map(async (accessDoc) => {
    const accessData = { id: accessDoc.id, ...accessDoc.data() };
    try {
      const eventSnap = await getDoc(getEventReference(accessDoc.id));
      if (eventSnap.exists()) {
        const eventData = eventSnap.data();
        return { ...accessData, eventDate: eventData.date || "", eventDateIso: eventData.eventDateIso || "", eventName: eventData.name || "", eventType: eventData.type || "" };
      }
    } catch (e) {}
    return accessData;
  }));
  records.sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return records;
}

async function releaseEvent(eventId, data) {
  const safeId = String(eventId || "").trim();
  if (!safeId) throw new Error("Informe o ID do evento.");
  const prevSnap = await getDoc(getEventAccessReference(safeId));
  const prevData = prevSnap.exists() ? prevSnap.data() : {};
  const eventSnap = await getDoc(getEventReference(safeId));
  const currData = eventSnap.exists() ? eventSnap.data() : {};
  const plan = getPlanById(data.planId || prevData.planId || currData.planId || "essential");
  const couponCode = normalizeCouponCode(data.couponCode || prevData.couponCode || "");
  const coupon = couponCode ? await getCoupon(couponCode) : null;
  const pricing = calculateEventPricing(plan.id, coupon);
  const panelPin = String(data.panelPin || prevData.panelPin || currData.panelPin || generateAccessPin()).trim();
  const gatePin = String(data.gatePin || prevData.gatePin || currData.gatePin || generateAccessPin()).trim();
  const statusCommercial = data.statusCommercial || prevData.statusCommercial || "paid";
  const operationalStatus = data.operationalStatus || prevData.operationalStatus || "active";

  const accessData = {
    id: safeId, enabled: true, paid: ["paid", "beta", "courtesy"].includes(statusCommercial),
    customerName: data.customerName || "", customerWhatsapp: data.customerWhatsapp || "", customerEmail: data.customerEmail || "",
    amountPaid: pricing.finalAmountFormatted, planId: pricing.planId, planName: pricing.planName, planPrice: pricing.planPrice,
    planPriceLabel: pricing.planPriceLabel, guestLimit: pricing.guestLimit, originalAmount: pricing.originalAmount,
    originalAmountFormatted: pricing.originalAmountFormatted, discountAmount: pricing.discountAmount,
    discountAmountFormatted: pricing.discountAmountFormatted, finalAmount: pricing.finalAmount, finalAmountFormatted: pricing.finalAmountFormatted,
    couponCode, couponValid: Boolean(coupon && coupon.active !== false), couponReferrerName: coupon?.referrerName || "", couponReferrerWhatsapp: coupon?.referrerWhatsapp || "",
    eventName: data.eventName || currData.name || "", eventType: data.eventType || currData.type || "",
    eventDate: currData.date || prevData.eventDate || "", eventDateIso: data.eventDateIso || currData.eventDateIso || "",
    panelPin, gatePin, statusCommercial, operationalStatus, notes: data.notes || "", releasedAt: prevData.releasedAt || serverTimestamp(), updatedAt: serverTimestamp()
  };

  await setDoc(getEventAccessReference(safeId), accessData, { merge: true });
  if (!eventSnap.exists()) {
    const defData = getDefaultEventData(safeId);
    await setDoc(getEventReference(safeId), { ...defData, name: data.eventName || defData.name, type: data.eventType || defData.type, hostName: data.customerName || defData.hostName, accessEnabled: true, panelPin, gatePin, planId: pricing.planId, planName: pricing.planName, guestLimit: pricing.guestLimit, statusCommercial, operationalStatus, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  } else {
    await setDoc(getEventReference(safeId), { name: data.eventName || currData.name, type: data.eventType || currData.type, accessEnabled: true, panelPin, gatePin, planId: pricing.planId, planName: pricing.planName, guestLimit: pricing.guestLimit, statusCommercial, operationalStatus, updatedAt: serverTimestamp() }, { merge: true });
  }

  if (couponCode && normalizeCouponCode(prevData.couponCode) !== couponCode && coupon) {
    try {
      const cRef = getCouponReference(couponCode);
      const cSnap = await getDoc(cRef);
      if (cSnap.exists()) await updateDoc(cRef, { currentUses: Number(cSnap.data().currentUses || 0) + 1, lastUsedAt: serverTimestamp(), updatedAt: serverTimestamp() });
    } catch (e) {}
  }
  return getEventAccess(safeId);
}

async function blockEvent(eventId) {
  await setDoc(getEventAccessReference(eventId), { enabled: false, operationalStatus: "blocked", updatedAt: serverTimestamp() }, { merge: true });
  await setDoc(getEventReference(eventId), { accessEnabled: false, operationalStatus: "blocked", updatedAt: serverTimestamp() }, { merge: true });
  return getEventAccess(eventId);
}

async function deleteManagedEvent(eventId) {
  const guestsSnap = await getDocs(getGuestsCollectionReference(eventId));
  for (let i = 0; i < guestsSnap.docs.length; i += 450) {
    const batch = writeBatch(db);
    guestsSnap.docs.slice(i, i + 450).forEach(d => batch.delete(d.ref));
    await batch.commit();
  }
  await deleteDoc(getEventReference(eventId));
  await deleteDoc(getEventAccessReference(eventId));
}

async function ensureEventExists(eventId) {
  const ref = getEventReference(eventId);
  const snap = await getDoc(ref);
  if (snap.exists()) return { id: snap.id, ...snap.data() };
  if (eventId !== DEFAULT_EVENT_ID) throw createEventNotReleasedError(eventId);
  const data = getDefaultEventData(eventId);
  await setDoc(ref, { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  return data;
}

async function getEvent(eventId) {
  await ensureEventExists(eventId);
  const snap = await getDoc(getEventReference(eventId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

async function saveEvent(eventId, eventData) {
  const curr = await ensureEventExists(eventId);
  await setDoc(getEventReference(eventId), { ...curr, ...eventData, id: eventId, updatedAt: serverTimestamp() }, { merge: true });
  return getEvent(eventId);
}

async function ensureDemoGuestsExist() {
  await ensureEventExists(DEFAULT_EVENT_ID);
  const snap = await getDocs(getGuestsCollectionReference(DEFAULT_EVENT_ID));
  if (!snap.empty) return;
  const batch = writeBatch(db);
  getDemoGuestsSeed().forEach((guest) => {
    batch.set(getGuestReference(DEFAULT_EVENT_ID, guest.id), { ...guest, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  });
  await batch.commit();
}

// FUNÇÃO AUXILIAR: Normaliza os acompanhantes para o novo formato (Array de objetos)
function normalizeCompanions(companionsData) {
  if (!companionsData) return [];
  if (Array.isArray(companionsData)) return companionsData; // Já é o novo formato
  if (typeof companionsData === 'number') {
    // Se for do formato antigo (número), converte para array de acompanhantes genéricos
    return Array.from({ length: companionsData }).map((_, i) => ({
      id: `comp-${Date.now()}-${i}`,
      name: `Acompanhante ${i + 1}`,
      type: "adult",
      status: "waiting"
    }));
  }
  return [];
}

async function getGuestsByEvent(eventId) {
  if (eventId === DEFAULT_EVENT_ID) await ensureDemoGuestsExist();
  else await ensureEventExists(eventId);
  const q = query(getGuestsCollectionReference(eventId), orderBy("name", "asc"));
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data();
    return { id: d.id, ...data, companions: normalizeCompanions(data.companions) };
  });
}

async function findGuest(eventId, guestId) {
  await ensureEventExists(eventId);
  const snap = await getDoc(getGuestReference(eventId, guestId));
  if (!snap.exists()) return null;
  const data = snap.data();
  return { id: snap.id, ...data, companions: normalizeCompanions(data.companions) };
}

async function updateGuest(eventId, guestId, updates) {
  const ref = getGuestReference(eventId, guestId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  await updateDoc(ref, { ...updates, updatedAt: serverTimestamp() });
  return findGuest(eventId, guestId);
}

async function addGuest(guestData) {
  const eventId = guestData.eventId || DEFAULT_EVENT_ID;
  const eventInfo = await ensureEventExists(eventId);
  if (eventId !== DEFAULT_EVENT_ID && eventInfo.guestLimit !== null && eventInfo.guestLimit !== undefined) {
    const guestsSnap = await getDocs(getGuestsCollectionReference(eventId));
    let totalPeople = 0;
    guestsSnap.docs.forEach(doc => {
      const data = doc.data();
      const comps = normalizeCompanions(data.companions);
      totalPeople += 1 + comps.length;
    });
    if (totalPeople + 1 + (guestData.companions?.length || 0) > Number(eventInfo.guestLimit)) {
      throw createGuestLimitError(Number(eventInfo.guestLimit));
    }
  }

  const newGuest = {
    id: createGuestToken(guestData.name), eventId, name: guestData.name, phone: guestData.phone || "", email: guestData.email || "",
    companions: normalizeCompanions(guestData.companions), status: "created", arrivedAt: "", gateOverride: false, createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  };
  await setDoc(getGuestReference(eventId, newGuest.id), newGuest);
  return newGuest;
}

async function removeGuest(eventId, guestId) {
  await deleteDoc(getGuestReference(eventId, guestId));
}

async function resetDemoGuests() {
  await ensureEventExists(DEFAULT_EVENT_ID);
  const snap = await getDocs(getGuestsCollectionReference(DEFAULT_EVENT_ID));
  const delBatch = writeBatch(db);
  snap.docs.forEach(d => delBatch.delete(d.ref));
  await delBatch.commit();
  const createBatch = writeBatch(db);
  getDemoGuestsSeed().forEach((g) => createBatch.set(getGuestReference(DEFAULT_EVENT_ID, g.id), { ...g, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  await createBatch.commit();
  return getGuestsByEvent(DEFAULT_EVENT_ID);
}

function getStatusInfo(status) { return CONFIRMAE_STATUS[status] || CONFIRMAE_STATUS.created; }
function getGuestStatusInfo(guest) {
  if (guest?.status === "present" && guest.gateOverride === true) return CONFIRMAE_STATUS.presentManual;
  return getStatusInfo(guest ? guest.status : "created");
}

function getInitials(name) {
  const clean = String(name || "Convidado").trim();
  return clean ? clean.charAt(0).toUpperCase() : "C";
}

function parseInvitationInput(inputValue) {
  const value = String(inputValue || "").trim();
  if (!value) return null;
  if (value.includes("?")) {
    try {
      const url = new URL(value, window.location.origin);
      const eventId = url.searchParams.get("evento");
      const guestId = url.searchParams.get("convidado");
      if (eventId && guestId) return { eventId, guestId };
    } catch (e) {}
  }
  return { eventId: DEFAULT_EVENT_ID, guestId: value };
}

function escapeHtml(value) {
  return String(value || "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}

export {
  CONFIRMAE_STATUS, getQueryParam, generateAccessPin, getPlanOptions, getPlanById, calculateEventPricing,
  formatCurrency, parseCurrencyToNumber, normalizeCouponCode, isCouponValid, getCouponEffectiveStatus,
  getCouponValidityLabel, getCouponUsageLabel, createGuestToken, getBaseUrl, buildInvitationLink,
  buildAdminLink, buildGateLink, buildWhatsappUnlockLink, buildClientAccessWhatsappLink, createOrUpdateCoupon,
  getCoupon, listCoupons, toggleCouponActive, deleteCoupon, getEventAccess, listEventAccessRecords,
  releaseEvent, blockEvent, deleteManagedEvent, getEvent, saveEvent, getGuestsByEvent, findGuest,
  updateGuest, addGuest, removeGuest, resetDemoGuests, getStatusInfo, getGuestStatusInfo, getInitials,
  parseInvitationInput, escapeHtml
};
