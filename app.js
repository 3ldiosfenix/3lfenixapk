import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import {
    getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
    sendPasswordResetEmail, signOut, onAuthStateChanged, updateProfile,
    EmailAuthProvider, reauthenticateWithCredential, updatePassword, deleteUser
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import {
    getFirestore, collection, getDocs, getDocsFromServer, doc,
    setDoc, getDoc, getDocFromServer, deleteDoc, updateDoc, enableIndexedDbPersistence
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

// =====================================================================
// 1. FIREBASE, OFFLINE, TOASTS Y PWA
// =====================================================================
const firebaseConfig = {
    apiKey: "AIzaSyCuwUQojfewTYO-A2iaO75HHp234r-Z0Tg",
    authDomain: "misfinanzasapp-dc2d1.firebaseapp.com",
    projectId: "misfinanzasapp-dc2d1",
    storageBucket: "misfinanzasapp-dc2d1.firebasestorage.app",
    messagingSenderId: "735407911555",
    appId: "1:735407911555:web:2333eeb95dd41548ce21b6"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

enableIndexedDbPersistence(db).catch((err) => {
    console.warn('Persistencia offline de Firestore:', err.code);
});

function escapeAttr(str = '') {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

window.showToast = (message, type = 'success') => {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const styles = {
        success: 'bg-slate-900/95 text-emerald-300 border-emerald-500/40',
        warning: 'bg-slate-900/95 text-amber-300 border-amber-500/40',
        error: 'bg-slate-900/95 text-rose-300 border-rose-500/40',
        info: 'bg-slate-900/95 text-cyan-300 border-cyan-500/40'
    };
    const icons = {
        success: 'fa-circle-check text-emerald-400',
        warning: 'fa-triangle-exclamation text-amber-400',
        error: 'fa-circle-xmark text-rose-400',
        info: 'fa-circle-info text-cyan-400'
    };

    const toast = document.createElement('div');
    toast.className = `${styles[type] || styles.info} border px-3.5 py-2.5 rounded-2xl shadow-2xl backdrop-blur-md text-xs font-semibold flex items-center gap-2.5 transition-all duration-300 opacity-0 -translate-y-2`;
    toast.innerHTML = `<i class="fa-solid ${icons[type] || icons.info} text-sm shrink-0"></i><span class="leading-snug">${message}</span>`;

    container.appendChild(toast);
    requestAnimationFrame(() => toast.classList.remove('opacity-0', '-translate-y-2'));
    setTimeout(() => {
        toast.classList.add('opacity-0', '-translate-y-2');
        setTimeout(() => toast.remove(), 300);
    }, 2600);
};

function updateOnlineStatus() {
    document.getElementById('offline-banner')?.classList.toggle('hidden', navigator.onLine);
}
window.addEventListener('online', () => { updateOnlineStatus(); showToast('Conexión restablecida', 'info'); });
window.addEventListener('offline', () => { updateOnlineStatus(); showToast('Modo sin conexión activo', 'warning'); });
updateOnlineStatus();

let deferredPrompt;
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
});

window.installPWA = async () => {
    const isIOS = /iphone|ipad|ipod/.test(navigator.userAgent.toLowerCase());
    if (isIOS) {
        showToast("En iPhone: toca Compartir (↗️) y luego 'Agregar a inicio'.", "info");
    } else if (deferredPrompt) {
        deferredPrompt.prompt();
        await deferredPrompt.userChoice;
        deferredPrompt = null;
    } else {
        showToast("Abre el menú del navegador (⋮) y elige 'Instalar aplicación'.", "info");
    }
};

// =====================================================================
// 2. ESTADO GLOBAL Y UTILIDADES DE FECHA / IMAGEN
// =====================================================================
const ADMIN_EMAILS = ["jesus1609@gmail.com"];
const DEFAULT_BUDGET_FALLBACK = 100;
const DEFAULT_CATEGORIES = [
    { name: 'Alimentación', color: '#EF4444', budget: 300 },
    { name: 'Transporte', color: '#3B82F6', budget: 200 },
    { name: 'Servicios', color: '#F59E0B', budget: 150 },
    { name: 'Ingresos', color: '#10B981', budget: 100 },
    { name: 'Deudas', color: '#8B5CF6', budget: 100 },
    { name: 'Otros', color: '#64748B', budget: 100 }
];
const BALANCE_VIEWS = [
    { value: "week-prev-2", label: "BALANCE HACE 2 SEMANAS", short: "Sem. -2" },
    { value: "week-prev-1", label: "BALANCE SEMANA ANTERIOR", short: "Sem. -1" },
    { value: "week", label: "BALANCE DE ESTA SEMANA", short: "Sem. Actual" },
    { value: "month-prev-1", label: "BALANCE MES ANTERIOR", short: "Mes -1" },
    { value: "month", label: "BALANCE DE ESTE MES", short: "Mes Actual" },
    { value: "month-2026-09", label: "BALANCE DE SEPTIEMBRE 2026", short: "Sep 2026" },
    { value: "month-2026-10", label: "BALANCE DE OCTUBRE 2026", short: "Oct 2026" },
    { value: "all", label: "BALANCE TOTAL", short: "Total" }
];
const MONTHS_FULL = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

let isAdmin = false;
let registeredUsers = [];
let deletedAccounts = [];
let globalAnnouncement = "";

let currentUser = null;
let currentType = 'expense';
let currentHistoryTypeFilter = 'all';
let categories = DEFAULT_CATEGORIES.map(c => ({ ...c }));
let transactions = [];
let savingsGoals = [];
let motoSpares = [];
let motoServices = [];
let tasksList = [];
let deliveryShifts = [];
let deliveryGroupMode = 'daily';
let deliveryPlatforms = ['PedidosYa', 'inDrive'];

let soatPhotoBase64 = null;
let tarjetaPdfBase64 = null;
let vehiculoPhotoBase64 = null;
let motoMainPhotoBase64 = null;
let currentPhotoBase64 = null;

window.openMotoDocImage = (docType) => {
    const src = docType === 'soat' ? soatPhotoBase64 : vehiculoPhotoBase64;
    if (!src) {
        showToast("No hay imagen disponible para mostrar.", "warning");
        return;
    }
    window.openImageModal(src);
};

let isBalanceVisible = false;
let isRegister = false;
let showAllDebts = false;
const defaultWeekIdx = BALANCE_VIEWS.findIndex(v => v.value === "week");
let currentBalanceViewIndex = defaultWeekIdx !== -1 ? defaultWeekIdx : 0;
let isBalanceAnimating = false;

let currentMotoKmAceite = null;
let currentMotoKmAfinamiento = null;
let currentMotoOdometer = null;

let chartInstance = null;
let barChartInstance = null;
let dailyChartInstance = null;

function parseLocalDateParts(dateStr) {
    if (!dateStr) return null;
    const parts = dateStr.split('T')[0].split('-');
    if (parts.length !== 3) return null;
    return {
        year: parseInt(parts[0], 10),
        month: parseInt(parts[1], 10) - 1,
        day: parseInt(parts[2], 10)
    };
}

function getStartOfCurrentWeek(referenceDate = new Date()) {
    const now = new Date(referenceDate);
    const day = now.getDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday);
    start.setHours(0, 0, 0, 0);
    return start;
}

function getLocalDateString(dateObj = new Date()) {
    return `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
}

function getLocalDateTimeISO() {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function formatNowDateTime(dateISO = null) {
    if (dateISO && dateISO.includes("T")) {
        const [fecha, hora] = dateISO.split("T");
        const [anio, mes, dia] = fecha.split("-");
        return `${dia}/${mes}/${anio} ${hora.slice(0, 5)}`;
    }
    const now = new Date();
    return `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function getPeriodDateRangeText(filterValue, referenceDate = new Date()) {
    const now = new Date(referenceDate);
    const startOfCurrentWeek = getStartOfCurrentWeek(now);

    if (filterValue === 'week' || filterValue === 'week-prev-1' || filterValue === 'week-prev-2') {
        const weeksBack = filterValue === 'week' ? 0 : (filterValue === 'week-prev-1' ? 1 : 2);
        const startWeek = new Date(startOfCurrentWeek);
        startWeek.setDate(startOfCurrentWeek.getDate() - 7 * weeksBack);
        const endWeek = new Date(startWeek);
        endWeek.setDate(startWeek.getDate() + 6);

        const startLabel = `${startWeek.getDate()} ${MONTHS_SHORT[startWeek.getMonth()]}`;
        const endLabel = `${endWeek.getDate()} ${MONTHS_SHORT[endWeek.getMonth()]}`;
        return startWeek.getFullYear() === endWeek.getFullYear()
            ? `${startLabel} – ${endLabel} ${endWeek.getFullYear()}`
            : `${startLabel} ${startWeek.getFullYear()} – ${endLabel} ${endWeek.getFullYear()}`;
    }

    if (filterValue === 'month') return `${MONTHS_FULL[now.getMonth()]} ${now.getFullYear()}`;
    if (filterValue === 'month-prev-1') {
        const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        return `${MONTHS_FULL[prev.getMonth()]} ${prev.getFullYear()}`;
    }
    if (filterValue.startsWith('month-')) {
        const [, yStr, mStr] = filterValue.split('-');
        return `${MONTHS_FULL[parseInt(mStr, 10) - 1]} ${yStr}`;
    }
    return "Todo el registro guardado";
}

function matchesTimeFilter(txDateStr, filterValue, currentDate = new Date()) {
    const parsed = parseLocalDateParts(txDateStr);
    if (!parsed) return false;

    const txDate = new Date(parsed.year, parsed.month, parsed.day);
    const now = new Date(currentDate);
    const startOfCurrentWeek = getStartOfCurrentWeek(now);

    if (filterValue === 'week') {
        const endOfWeek = new Date(startOfCurrentWeek);
        endOfWeek.setDate(startOfCurrentWeek.getDate() + 6);
        endOfWeek.setHours(23, 59, 59, 999);
        return txDate >= startOfCurrentWeek && txDate <= endOfWeek;
    }
    if (filterValue === 'week-prev-1' || filterValue === 'week-prev-2') {
        const weeksBack = filterValue === 'week-prev-1' ? 1 : 2;
        const startPrev = new Date(startOfCurrentWeek);
        startPrev.setDate(startOfCurrentWeek.getDate() - 7 * weeksBack);
        const endPrev = new Date(startPrev);
        endPrev.setDate(startPrev.getDate() + 6);
        endPrev.setHours(23, 59, 59, 999);
        return txDate >= startPrev && txDate <= endPrev;
    }
    if (filterValue === 'month') return parsed.year === now.getFullYear() && parsed.month === now.getMonth();
    if (filterValue === 'month-prev-1') {
        const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        return parsed.year === prev.getFullYear() && parsed.month === prev.getMonth();
    }
    if (filterValue.startsWith('month-')) {
        const [, y, m] = filterValue.split('-');
        return parsed.year === parseInt(y, 10) && parsed.month === parseInt(m, 10) - 1;
    }
    return true;
}

function getMondayOfDate(dateStr) {
    const parsed = parseLocalDateParts(dateStr);
    if (!parsed) return null;
    const day = new Date(parsed.year, parsed.month, parsed.day).getDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const monday = new Date(parsed.year, parsed.month, parsed.day + diffToMonday);
    monday.setHours(0, 0, 0, 0);
    return monday;
}

function getWeekIdentifier(dateStr) {
    const monday = getMondayOfDate(dateStr);
    if (!monday) return dateStr || 'Desconocido';

    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    const startLabel = `${monday.getDate()} ${MONTHS_SHORT[monday.getMonth()]}`;
    const endLabel = `${sunday.getDate()} ${MONTHS_SHORT[sunday.getMonth()]}`;

    return monday.getFullYear() === sunday.getFullYear()
        ? `Semana del ${startLabel} al ${endLabel} ${sunday.getFullYear()}`
        : `Semana del ${startLabel} ${monday.getFullYear()} al ${endLabel} ${sunday.getFullYear()}`;
}

function getMonthIdentifier(dateStr) {
    const parsed = parseLocalDateParts(dateStr);
    if (!parsed) return dateStr || 'Desconocido';
    return `${MONTHS_FULL[parsed.month]} ${parsed.year}`;
}

function getContrastTextColor(hexColor) {
    if (!hexColor) return '#FFFFFF';
    let hex = hexColor.replace('#', '');
    if (hex.length === 3) hex = hex.split('').map(ch => ch + ch).join('');
    const r = parseInt(hex.substring(0, 2), 16) || 0;
    const g = parseInt(hex.substring(2, 4), 16) || 0;
    const b = parseInt(hex.substring(4, 6), 16) || 0;
    return (((r * 299) + (g * 587) + (b * 114)) / 1000 >= 150) ? '#1E293B' : '#FFFFFF';
}

function compressImageFileToDataURL(file, maxSize = 800, quality = 0.8) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.src = e.target.result;
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                let { width, height } = img;
                if (width > height) {
                    if (width > maxSize) { height *= maxSize / width; width = maxSize; }
                } else if (height > maxSize) {
                    width *= maxSize / height; height = maxSize;
                }
                canvas.width = width;
                canvas.height = height;
                ctx.drawImage(img, 0, 0, width, height);
                resolve(canvas.toDataURL('image/jpeg', quality));
            };
            img.onerror = reject;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

function setDefaultDates() {
    const today = getLocalDateString();
    ['tx-date', 'spare-date', 'del-date', 'service-date'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = today;
    });
}
setDefaultDates();

// =====================================================================
// 3. TEMA, MENÚ, NAVEGACIÓN, FILTROS Y CARRUSEL DE BALANCE
// =====================================================================
let isDarkMode = localStorage.getItem('app_dark_mode') !== 'false';
applyDarkMode(isDarkMode);

function applyDarkMode(dark) {
    document.getElementById('html-root').classList.toggle('dark', dark);
    const icon = document.getElementById('theme-toggle-icon');
    if (icon) icon.className = dark ? "fa-solid fa-sun text-amber-400" : "fa-solid fa-moon text-slate-300";
}

window.toggleDarkMode = () => {
    isDarkMode = !isDarkMode;
    localStorage.setItem('app_dark_mode', isDarkMode);
    applyDarkMode(isDarkMode);
    renderUI();
};

window.toggleMenuDropdown = () => {
    document.getElementById('header-dropdown-menu')?.classList.toggle('hidden');
    document.getElementById('menu-chevron')?.classList.toggle('rotate-180');
};

window.toggleBalanceVisibility = () => {
    isBalanceVisible = !isBalanceVisible;
    const icon = document.getElementById('toggle-eye-icon');
    if (icon) icon.className = isBalanceVisible ? "fa-solid fa-eye" : "fa-solid fa-eye-slash";
    renderUI();
};

window.setHistoryTypeFilter = (type) => {
    currentHistoryTypeFilter = ['all', 'expense', 'income'].includes(type) ? type : 'all';
    const styles = {
        all: {
            active: 'py-1.5 rounded-lg bg-emerald-600 text-white transition',
            inactive: 'py-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-emerald-500 transition'
        },
        expense: {
            active: 'py-1.5 rounded-lg bg-rose-600 text-white transition',
            inactive: 'py-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-500 transition'
        },
        income: {
            active: 'py-1.5 rounded-lg bg-emerald-600 text-white transition',
            inactive: 'py-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-emerald-500 transition'
        }
    };
    ['all', 'expense', 'income'].forEach((key) => {
        const btn = document.getElementById(`history-filter-${key}`);
        if (btn) btn.className = key === currentHistoryTypeFilter ? styles[key].active : styles[key].inactive;
    });
    renderUI();
};

window.switchTab = (tab) => {
    ['dashboard', 'add', 'history', 'gallery', 'moto', 'tasks', 'delivery'].forEach(t => {
        document.getElementById(`tab-${t}`)?.classList.add('hidden');
    });
    const navDash = document.getElementById('nav-btn-dashboard');
    const navHist = document.getElementById('nav-btn-history');
    if (navDash) navDash.className = "flex flex-col items-center text-slate-400 text-[11px] font-semibold";
    if (navHist) navHist.className = "flex flex-col items-center text-slate-400 text-[11px] font-semibold";

    document.getElementById(`tab-${tab}`)?.classList.remove('hidden');
    if (tab === 'dashboard') {
        if (navDash) navDash.className = "flex flex-col items-center text-emerald-600 dark:text-emerald-400 text-[11px] font-bold";
        renderDashboardNotesWidget();
    } else if (tab === 'history') {
        if (navHist) navHist.className = "flex flex-col items-center text-emerald-600 dark:text-emerald-400 text-[11px] font-bold";
    } else if (tab === 'gallery') renderGallery();
    else if (tab === 'moto') renderMotoUI();
    else if (tab === 'tasks') renderTasksUI();
    else if (tab === 'delivery') renderDeliveryUI();
};

const MODAL_CLOSE_HANDLERS = [
    { id: 'service-log-modal', close: () => window.closeServiceLogModal() },
    { id: 'goal-create-modal', close: () => window.closeGoalCreateModal() },
    { id: 'goal-contribution-modal', close: () => window.closeGoalContributionModal() },
    { id: 'admin-panel-modal', close: () => window.closeAdminModal() },
    { id: 'debt-history-modal', close: () => window.closeDebtHistoryModal() },
    { id: 'moto-spare-modal', close: () => window.closeMotoSpareModal() },
    { id: 'calc-modal', close: () => window.toggleCalcModal() },
    { id: 'image-modal', close: () => window.closeImageModal() },
    { id: 'settings-modal', close: () => window.toggleSettingsModal() }
];

document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const dropdown = document.getElementById('header-dropdown-menu');
    if (dropdown && !dropdown.classList.contains('hidden')) {
        window.toggleMenuDropdown();
        return;
    }
    for (let i = MODAL_CLOSE_HANDLERS.length - 1; i >= 0; i--) {
        const { id, close } = MODAL_CLOSE_HANDLERS[i];
        const el = document.getElementById(id);
        if (el && !el.classList.contains('hidden')) {
            close();
            break;
        }
    }
});

function refreshTimeFilterLabels(referenceDate = new Date()) {
    const selectEl = document.getElementById('time-filter');
    if (!selectEl) return;
    const labels = {
        'week': 'Esta Semana',
        'week-prev-1': 'Semana Anterior',
        'week-prev-2': 'Hace 2 Semanas',
        'month': 'Este Mes',
        'month-prev-1': 'Mes Anterior',
        'month-2026-10': '📅 Octubre 2026',
        'month-2026-09': '📅 Septiembre 2026',
        'all': 'Todo el Historial'
    };
    [...selectEl.options].forEach(opt => {
        const base = labels[opt.value] || opt.textContent;
        opt.textContent = opt.value.startsWith('week') ? `${base} (${getPeriodDateRangeText(opt.value, referenceDate)})` : base;
    });
}

function renderBalanceDots() {
    const dotsEl = document.getElementById("balance-period-dots");
    if (!dotsEl) return;
    dotsEl.innerHTML = BALANCE_VIEWS.map((view, idx) => `
        <button type="button" onclick="selectBalancePeriodIndex(${idx})" title="${view.short}"
            class="h-1.5 rounded-full transition-all duration-200 ${idx === currentBalanceViewIndex ? "w-5 bg-white" : "w-1.5 bg-white/40 hover:bg-white/70"}"></button>
    `).join("");
}

function syncBalanceViewWithSelect() {
    const selectEl = document.getElementById("time-filter");
    if (!selectEl) return;
    const idx = BALANCE_VIEWS.findIndex(v => v.value === selectEl.value);
    if (idx !== -1) currentBalanceViewIndex = idx;
    renderBalanceDots();
}

function applyBalancePeriodChange(index, direction = 0) {
    const total = BALANCE_VIEWS.length;
    if (index < 0 || index >= total) return;

    currentBalanceViewIndex = index;
    const view = BALANCE_VIEWS[currentBalanceViewIndex];
    const selectEl = document.getElementById("time-filter");
    if (selectEl) selectEl.value = view.value;
    renderBalanceDots();
    renderUI();

    const card = document.getElementById("balance-card");
    if (card && direction !== 0) {
        isBalanceAnimating = true;
        card.style.transition = "none";
        card.style.opacity = "0.65";
        card.style.transform = `translateX(${direction > 0 ? 44 : -44}px) rotate(${direction > 0 ? 1.1 : -1.1}deg)`;
        requestAnimationFrame(() => requestAnimationFrame(() => {
            card.style.transition = "transform 0.25s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.25s ease";
            card.style.opacity = "1";
            card.style.transform = "translateX(0px) rotate(0deg)";
            setTimeout(() => { isBalanceAnimating = false; }, 260);
        }));
    }
}

window.selectBalancePeriodIndex = (index) => applyBalancePeriodChange(index, index === currentBalanceViewIndex ? 0 : (index > currentBalanceViewIndex ? 1 : -1));
window.stepBalancePeriod = (direction) => applyBalancePeriodChange(currentBalanceViewIndex + direction, direction);

function setupSwipeBalanceCard() {
    const card = document.getElementById("balance-card");
    if (!card) return;
    let startX = 0, deltaX = 0, isDragging = false;

    const onStart = (x) => { if (!isBalanceAnimating) { startX = x; deltaX = 0; isDragging = true; card.style.transition = "none"; } };
    const onMove = (x) => {
        if (!isDragging) return;
        deltaX = x - startX;
        const offset = Math.max(-105, Math.min(105, deltaX * 0.52));
        card.style.transform = `translateX(${offset}px) rotate(${(offset / 105) * 1.6}deg)`;
    };
    const onEnd = () => {
        if (!isDragging) return;
        isDragging = false;
        if (Math.abs(deltaX) > 36) {
            const dir = deltaX < 0 ? 1 : -1;
            const nextIdx = currentBalanceViewIndex + dir;
            if (nextIdx < 0 || nextIdx >= BALANCE_VIEWS.length) {
                card.style.transition = "transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease";
                card.style.opacity = "1";
                card.style.transform = "translateX(0px) rotate(0deg)";
                deltaX = 0;
                return;
            }
            isBalanceAnimating = true;
            card.style.transition = "transform 0.14s ease-in, opacity 0.14s ease-in";
            card.style.opacity = "0.4";
            card.style.transform = `translateX(${dir > 0 ? -78 : 78}px) rotate(${dir > 0 ? -1.4 : 1.4}deg)`;
            setTimeout(() => applyBalancePeriodChange(nextIdx, dir), 135);
        } else {
            card.style.transition = "transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease";
            card.style.opacity = "1";
            card.style.transform = "translateX(0px) rotate(0deg)";
        }
        deltaX = 0;
    };

    card.addEventListener("touchstart", (e) => { if (e.touches.length === 1) onStart(e.touches[0].clientX); }, { passive: true });
    card.addEventListener("touchmove", (e) => { if (e.touches.length === 1) onMove(e.touches[0].clientX); }, { passive: true });
    card.addEventListener("touchend", onEnd);
    card.addEventListener("mousedown", (e) => { if (e.button === 0 && !e.target.closest("button")) onStart(e.clientX); });
    window.addEventListener("mousemove", (e) => onMove(e.clientX));
    window.addEventListener("mouseup", onEnd);
}

setupSwipeBalanceCard();
renderBalanceDots();
refreshTimeFilterLabels(new Date());

// =====================================================================
// 4. AUTENTICACIÓN, ADMIN Y ELIMINACIÓN DE CUENTA
// =====================================================================
function isProtectedAdminEmail(email) {
    return ADMIN_EMAILS.map(e => e.toLowerCase()).includes((email || "").trim().toLowerCase());
}

function resetSessionStateToDefaults() {
    categories = DEFAULT_CATEGORIES.map(c => ({ ...c }));
    transactions = [];
    savingsGoals = [];
    motoSpares = [];
    motoServices = [];
    tasksList = [];
    deliveryShifts = [];
    deliveryGroupMode = 'daily';
    currentHistoryTypeFilter = 'all';
    deliveryPlatforms = ['PedidosYa', 'inDrive'];
    soatPhotoBase64 = null;
    tarjetaPdfBase64 = null;
    vehiculoPhotoBase64 = null;
    motoMainPhotoBase64 = null;
    currentPhotoBase64 = null;
    currentMotoKmAceite = null;
    currentMotoKmAfinamiento = null;
    currentMotoOdometer = null;
    isAdmin = false;
    registeredUsers = [];
    deletedAccounts = [];
    currentBalanceViewIndex = defaultWeekIdx !== -1 ? defaultWeekIdx : 0;
    const selectEl = document.getElementById("time-filter");
    if (selectEl) selectEl.value = "week";

    document.getElementById('app-brand-name').textContent = "Mis Finanzas";
    document.getElementById('setting-app-name').value = "Mis Finanzas";
    document.getElementById('moto-soat-date').value = "";
    document.getElementById('moto-km-aceite-input').value = "";
    document.getElementById('moto-km-afinamiento-input').value = "";
    document.getElementById('moto-current-odometer-input').value = "";
    document.getElementById('moto-proximos-mantenimientos').classList.add('hidden');
    document.getElementById('admin-menu-btn').classList.add('hidden');

    updateMotoMainPhotoUI();
    updateMotoDocsUI();
    updateMotoKmUI();
    renderMotoServicesUI();
    renderDashboardNotesWidget();
    renderBalanceDots();
}

window.togglePasswordVisibility = (inputId, iconId) => {
    const input = document.getElementById(inputId);
    const icon = document.getElementById(iconId);
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    icon.className = show ? "fa-solid fa-eye text-emerald-400" : "fa-solid fa-eye-slash";
};

window.handleForgotPassword = async () => {
    const email = document.getElementById('auth-email').value.trim();
    const errDiv = document.getElementById('auth-error');
    const successDiv = document.getElementById('auth-success');
    errDiv.classList.add('hidden');
    successDiv.classList.add('hidden');
    if (!email) { errDiv.textContent = "Escribe tu correo primero."; errDiv.classList.remove('hidden'); return; }
    try {
        await sendPasswordResetEmail(auth, email);
        successDiv.textContent = "¡Correo de recuperación enviado!";
        successDiv.classList.remove('hidden');
    } catch (err) {
        errDiv.textContent = "No se pudo enviar el correo.";
        errDiv.classList.remove('hidden');
    }
};

window.handleChangePassword = async (e) => {
    e.preventDefault();
    const currentPass = document.getElementById('current-password').value;
    const newPass = document.getElementById('new-password').value;
    const confirmPass = document.getElementById('confirm-password').value;
    if (newPass !== confirmPass) { showToast("Las nuevas contraseñas no coinciden.", "warning"); return; }
    if (newPass.length < 6) { showToast("La nueva contraseña debe tener al menos 6 caracteres.", "warning"); return; }
    const user = auth.currentUser;
    if (!user || !user.email) { showToast("No hay una sesión activa válida.", "error"); return; }

    try {
        const credential = EmailAuthProvider.credential(user.email, currentPass);
        await reauthenticateWithCredential(user, credential);
        await updatePassword(user, newPass);
        showToast("Contraseña actualizada con éxito.", "success");
        document.getElementById('change-password-form').reset();
    } catch (err) {
        showToast((err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') ? "La contraseña actual es incorrecta." : "Error al actualizar la contraseña.", "error");
    }
};

window.logout = async () => {
    toggleMenuDropdown();
    localStorage.removeItem('offline_cached_user');
    resetSessionStateToDefaults();
    await signOut(auth);
    showToast("Sesión cerrada.", "info");
};

window.toggleAuthMode = (e) => {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    isRegister = !isRegister;
    document.getElementById('name-field').classList.toggle('hidden', !isRegister);
    document.getElementById('auth-title').textContent = isRegister ? 'Crear Cuenta' : 'Iniciar Sesión';
    document.getElementById('auth-btn').textContent = isRegister ? 'Registrarse' : 'Iniciar Sesión';
    document.getElementById('auth-switch').textContent = isRegister ? '¿Ya tienes cuenta? Inicia Sesión' : '¿No tienes cuenta? Regístrate';
};

window.handleAuthSubmit = async (e) => {
    if (e) e.preventDefault();
    const email = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value.trim();
    const name = document.getElementById('auth-name').value.trim();
    const errDiv = document.getElementById('auth-error');
    const submitBtn = document.getElementById('auth-btn');
    errDiv.classList.add('hidden');

    if (!email || !password) { errDiv.textContent = "Completa todos los campos."; errDiv.classList.remove('hidden'); return; }
    submitBtn.disabled = true;
    submitBtn.textContent = isRegister ? "Registrando..." : "Ingresando...";

    try {
        if (isRegister) {
            const res = await createUserWithEmailAndPassword(auth, email, password);
            if (name) await updateProfile(res.user, { displayName: name });
            localStorage.setItem('offline_cached_user', JSON.stringify({ uid: res.user.uid, email: res.user.email, displayName: res.user.displayName || email }));
        } else {
            const res = await signInWithEmailAndPassword(auth, email, password);
            localStorage.setItem('offline_cached_user', JSON.stringify({ uid: res.user.uid, email: res.user.email, displayName: res.user.displayName || email }));
        }
    } catch (err) {
        if (!navigator.onLine && err.code === 'auth/network-request-failed') {
            const cached = JSON.parse(localStorage.getItem('offline_cached_user') || 'null');
            if (cached && cached.email.toLowerCase() === email.toLowerCase()) {
                await enterAuthenticatedSession(cached);
                return;
            }
        }
        errDiv.textContent = "Error al conectar: " + (err.message || "Verifica tus datos o tu conexión.");
        errDiv.classList.remove('hidden');
    } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = isRegister ? 'Registrarse' : 'Iniciar Sesión';
    }
};

async function enterAuthenticatedSession(userObj) {
    currentUser = userObj;
    resetSessionStateToDefaults();
    localStorage.setItem('offline_cached_user', JSON.stringify({ uid: userObj.uid, email: userObj.email, displayName: userObj.displayName || userObj.email }));
    const allowed = await syncUserProfileAndRole(userObj);
    if (!allowed) return;
    document.getElementById('auth-screen').classList.add('hidden');
    document.getElementById('app-screen').classList.remove('hidden');
    document.getElementById('user-display-name').textContent = userObj.displayName || userObj.email;
    await loadUserData();
}

onAuthStateChanged(auth, async (user) => {
    if (user) {
        const prev = JSON.parse(localStorage.getItem('offline_cached_user') || 'null');
        if (!prev || prev.uid !== user.uid) localStorage.removeItem('offline_cached_user');
        await enterAuthenticatedSession(user);
    } else {
        const cached = JSON.parse(localStorage.getItem('offline_cached_user') || 'null');
        if (!navigator.onLine && cached) {
            await enterAuthenticatedSession(cached);
            return;
        }
        currentUser = null;
        resetSessionStateToDefaults();
        document.getElementById('app-screen').classList.add('hidden');
        document.getElementById('auth-screen').classList.remove('hidden');
    }
});

async function deleteAllUserFirestoreData(uid, userEmail) {
    if (isProtectedAdminEmail(userEmail)) throw new Error("Cuenta de administrador protegida.");
    const subcollections = ['transactions', 'deliveryShifts', 'savingsGoals', 'motoSpares', 'motoServices', 'tasks'];
    for (const sub of subcollections) {
        try {
            const snap = await getDocs(collection(db, `users/${uid}/${sub}`));
            await Promise.all(snap.docs.map(d => deleteDoc(doc(db, `users/${uid}/${sub}/${d.id}`))));
        } catch (e) {}
    }
    for (const path of [`users_config/${uid}`, `users_registry/${uid}`, `users/${uid}`]) {
        try { await deleteDoc(doc(db, path)); } catch (e) {}
    }
}

window.handleDeleteAccount = async () => {
    if (!navigator.onLine) { showToast("Necesitas conexión a internet para eliminar tu cuenta.", "warning"); return; }
    const user = auth.currentUser;
    if (!user) { showToast("No hay una sesión activa.", "error"); return; }
    if (isProtectedAdminEmail(user.email)) { showToast("Tu cuenta de administrador está protegida.", "info"); return; }

    const word = prompt(`⚠️ Esta acción eliminará permanentemente tu cuenta (${user.email}) y todos tus datos.\n\nEscribe ELIMINAR para confirmar:`);
    if (word !== "ELIMINAR") {
        if (word !== null) showToast("Eliminación cancelada. Escribe ELIMINAR exactamente.", "warning");
        return;
    }

    const btn = document.getElementById("delete-account-btn");
    if (btn) { btn.disabled = true; btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> <span>Eliminando cuenta...</span>`; }

    try {
        await setDoc(doc(db, `account_deletions/${user.uid}`), {
            uid: user.uid, email: user.email || "", displayName: user.displayName || user.email || "Usuario",
            deletedAt: Date.now(), deletedDateLabel: new Date().toLocaleString("es-PE")
        }).catch(() => {});
        await deleteAllUserFirestoreData(user.uid, user.email);
        await deleteUser(user);
        localStorage.removeItem("offline_cached_user");
        resetSessionStateToDefaults();
        document.getElementById("settings-modal").classList.add("hidden");
        showToast("Cuenta eliminada correctamente.", "success");
    } catch (err) {
        if (err.code === "auth/requires-recent-login" && user.email) {
            const pass = prompt("Por seguridad, ingresa tu contraseña actual para confirmar la eliminación de tu cuenta:");
            if (pass) {
                try {
                    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, pass));
                    await deleteAllUserFirestoreData(user.uid, user.email);
                    await deleteUser(user);
                    localStorage.removeItem("offline_cached_user");
                    resetSessionStateToDefaults();
                    document.getElementById("settings-modal").classList.add("hidden");
                    showToast("Cuenta eliminada correctamente.", "success");
                    return;
                } catch (e) { showToast("No se pudo verificar tu contraseña.", "error"); }
            }
        } else {
            showToast("No se pudo completar la eliminación: " + (err.message || "Inténtalo de nuevo."), "error");
        }
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = `<i class="fa-solid fa-user-xmark"></i> <span>Eliminar mi cuenta</span>`; }
    }
};

async function syncUserProfileAndRole(user) {
    const isWhitelisted = isProtectedAdminEmail(user.email);
    try {
        const ref = doc(db, `users_registry/${user.uid}`);
        const snap = await getDoc(ref);
        const base = { uid: user.uid, email: user.email || "", displayName: user.displayName || user.email || "Usuario", lastLogin: Date.now() };
        if (!snap.exists()) await setDoc(ref, { ...base, createdAt: Date.now(), status: "active" });
        else await setDoc(ref, base, { merge: true });

        const updated = (await getDoc(ref)).data();
        if (updated?.status === "suspended" && !isWhitelisted) {
            showToast("Tu cuenta ha sido suspendida por el administrador.", "error");
            await signOut(auth);
            return false;
        }
        let roleAdmin = false;
        try {
            const rSnap = await getDoc(doc(db, `roles/${user.uid}`));
            roleAdmin = rSnap.exists() && rSnap.data()?.role === "admin";
        } catch (e) {}
        isAdmin = isWhitelisted || roleAdmin;
    } catch (e) {
        isAdmin = isWhitelisted;
    }
    document.getElementById("admin-menu-btn").classList.toggle("hidden", !isAdmin);
    document.getElementById("delete-account-section").classList.toggle("hidden", isProtectedAdminEmail(user.email));
    return true;
}

window.openAdminModal = async () => {
    if (!isAdmin) return;
    document.getElementById("admin-panel-modal").classList.remove("hidden");
    await loadAdminPanelData();
};
window.closeAdminModal = () => document.getElementById("admin-panel-modal").classList.add("hidden");

async function loadAdminPanelData() {
    if (!isAdmin) return;
    try {
        const uSnap = navigator.onLine ? await getDocsFromServer(collection(db, "users_registry")) : await getDocs(collection(db, "users_registry"));
        registeredUsers = uSnap.docs.map(d => ({ id: d.id, ...d.data() }));

        try {
            const dSnap = navigator.onLine ? await getDocsFromServer(collection(db, "account_deletions")) : await getDocs(collection(db, "account_deletions"));
            deletedAccounts = dSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        } catch (e) {}

        try {
            const aSnap = navigator.onLine ? await getDocFromServer(doc(db, "app_config/global")) : await getDoc(doc(db, "app_config/global"));
            globalAnnouncement = aSnap.exists() ? (aSnap.data().announcement || "") : "";
        } catch (e) {}

        renderAdminUI();
    } catch (err) {
        document.getElementById("admin-users-list").innerHTML = `<div class="bg-rose-500/15 border border-rose-500/40 text-rose-300 p-3 rounded-2xl text-xs"><p class="font-bold">No se pudo leer usuarios</p><p class="text-[11px]">${err.message || ""}</p></div>`;
    }
}

function renderAdminUI() {
    document.getElementById("admin-total-users").textContent = registeredUsers.length;
    document.getElementById("admin-active-users").textContent = registeredUsers.filter(u => u.status !== "suspended").length;
    document.getElementById("admin-suspended-users").textContent = registeredUsers.filter(u => u.status === "suspended").length;
    document.getElementById("admin-announcement-input").value = globalAnnouncement;

    const listEl = document.getElementById("admin-users-list");
    listEl.innerHTML = registeredUsers.length === 0
        ? `<p class="text-xs text-slate-400 text-center py-3">Aún no hay usuarios en el directorio.</p>`
        : [...registeredUsers].sort((a, b) => (b.lastLogin || 0) - (a.lastLogin || 0)).map(u => {
            const suspended = u.status === "suspended";
            const badge = suspended
                ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-400">Suspendido</span>`
                : `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400">Activo</span>`;
            const removeBtn = isProtectedAdminEmail(u.email) ? "" : `<button type="button" onclick="removeRegistryUser('${u.uid}', '${(u.email || "").replace(/'/g, "\\'")}')" class="bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 px-2 py-1 rounded-xl text-[10px] font-bold transition"><i class="fa-solid fa-trash-can"></i></button>`;
            return `<div class="bg-slate-900 border border-slate-800 p-3 rounded-2xl flex justify-between items-center gap-2 text-xs">
                <div class="min-w-0"><p class="font-bold text-white truncate">${u.displayName || "Usuario"}</p><p class="text-[10px] text-slate-400 truncate">${u.email || ""}</p></div>
                <div class="flex items-center gap-1.5 shrink-0">${badge}${removeBtn}<button type="button" onclick="toggleUserStatus('${u.uid}', '${suspended ? "active" : "suspended"}')" class="px-2.5 py-1 rounded-xl text-[10px] font-bold ${suspended ? "bg-emerald-600 text-white" : "bg-amber-500/20 text-amber-300 border border-amber-500/30"}">${suspended ? "Activar" : "Suspender"}</button></div>
            </div>`;
        }).join("");

    const delCount = document.getElementById("admin-deleted-count");
    const delList = document.getElementById("admin-deleted-users-list");
    delCount.textContent = deletedAccounts.length;
    delList.innerHTML = deletedAccounts.length === 0
        ? `<p class="text-[11px] text-slate-500 text-center py-2">No hay cuentas eliminadas registradas.</p>`
        : [...deletedAccounts].sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0)).map(item => `
            <div class="bg-slate-950 border border-rose-500/20 p-2.5 rounded-xl flex justify-between items-center gap-2 text-xs">
                <div class="min-w-0"><p class="font-bold text-slate-200 truncate">${item.displayName || "Usuario"}</p><p class="text-[10px] text-slate-400 truncate">${item.email || ""}</p><p class="text-[9px] text-rose-400/90 mt-0.5">Eliminada: ${item.deletedDateLabel || ""}</p></div>
                <button type="button" onclick="deleteSingleDeletionLog('${item.id}')" class="text-slate-500 hover:text-rose-400 text-xs px-1.5 shrink-0"><i class="fa-solid fa-xmark"></i></button>
            </div>`).join("");
}

window.removeRegistryUser = async (uid, email) => {
    if (!isAdmin || isProtectedAdminEmail(email)) return;
    if (!confirm(`¿Quitar a "${email || uid}" de la lista de usuarios registrados?`)) return;
    await deleteDoc(doc(db, `users_registry/${uid}`));
    await loadAdminPanelData();
    showToast("Registro eliminado del panel.", "success");
};
window.deleteSingleDeletionLog = async (id) => {
    if (!isAdmin) return;
    await deleteDoc(doc(db, `account_deletions/${id}`));
    deletedAccounts = deletedAccounts.filter(d => d.id !== id);
    renderAdminUI();
};
window.clearDeletedAccountsLog = async () => {
    if (!isAdmin || deletedAccounts.length === 0 || !confirm("¿Borrar todo el historial de cuentas eliminadas?")) return;
    for (const item of deletedAccounts) await deleteDoc(doc(db, `account_deletions/${item.id}`));
    deletedAccounts = [];
    renderAdminUI();
};
window.toggleUserStatus = async (uid, status) => {
    if (!isAdmin) return;
    await updateDoc(doc(db, `users_registry/${uid}`), { status });
    await loadAdminPanelData();
    showToast(`Estado actualizado a ${status === 'active' ? 'Activo' : 'Suspendido'}.`, "success");
};
window.saveGlobalAnnouncement = async () => {
    if (!isAdmin) return;
    const val = document.getElementById("admin-announcement-input").value.trim();
    await setDoc(doc(db, "app_config/global"), { announcement: val, updatedAt: Date.now() }, { merge: true });
    globalAnnouncement = val;
    await loadGlobalAnnouncementForUser();
    showToast("Aviso global actualizado.", "success");
};
async function loadGlobalAnnouncementForUser() {
    try {
        const snap = navigator.onLine ? await getDocFromServer(doc(db, "app_config/global")) : await getDoc(doc(db, "app_config/global"));
        const msg = snap.exists() ? (snap.data().announcement || "").trim() : "";
        globalAnnouncement = msg;
        document.getElementById("global-announcement-text").textContent = msg;
        document.getElementById("global
