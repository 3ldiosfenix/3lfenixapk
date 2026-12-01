// ==========================================
// LIQUIDACIÓN SEMANAL (CORREO + CAPTURA)
// ==========================================
let settlementPhotoBase64 = "";

window.previewSettlementPhoto = function (event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function (e) {
        const img = new Image();
        img.onload = function () {
            // Comprimir un poco para no saturar Firestore / localStorage
            const maxWidth = 900;
            const scale = img.width > maxWidth ? maxWidth / img.width : 1;
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

            settlementPhotoBase64 = canvas.toDataURL("image/jpeg", 0.72);

            const previewImg = document.getElementById("settle-photo-preview-img");
            const previewBox = document.getElementById("settle-photo-preview-container");
            const uploadBox = document.getElementById("settle-photo-upload-box");

            if (previewImg) previewImg.src = settlementPhotoBase64;
            if (previewBox) previewBox.classList.remove("hidden");
            if (uploadBox) uploadBox.classList.add("hidden");
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
};

window.removeSettlementPhoto = function () {
    settlementPhotoBase64 = "";
    const fileInput = document.getElementById("settle-photo-file");
    const previewImg = document.getElementById("settle-photo-preview-img");
    const previewBox = document.getElementById("settle-photo-preview-container");
    const uploadBox = document.getElementById("settle-photo-upload-box");

    if (fileInput) fileInput.value = "";
    if (previewImg) previewImg.src = "";
    if (previewBox) previewBox.classList.add("hidden");
    if (uploadBox) uploadBox.classList.remove("hidden");
};

window.saveWeeklyEmailSettlement = async function (event) {
    event.preventDefault();

    const weekLabel = (document.getElementById("settle-week-label")?.value || "").trim();
    const dateVal = document.getElementById("settle-date")?.value || new Date().toISOString().slice(0, 10);
    const depositAmount = parseFloat(document.getElementById("settle-deposit-amount")?.value) || 0;
    const tipsAmount = parseFloat(document.getElementById("settle-tips-amount")?.value) || 0;
    const deductionsAmount = parseFloat(document.getElementById("settle-deductions-amount")?.value) || 0;
    const igvAmount = parseFloat(document.getElementById("settle-igv-amount")?.value) || 0;
    const detractionAmount = parseFloat(document.getElementById("settle-detraction-amount")?.value) || 0;
    const addToBalance = Boolean(document.getElementById("settle-add-to-balance")?.checked);

    if (depositAmount === 0 && tipsAmount === 0 && !settlementPhotoBase64) {
        if (typeof showToast === "function") {
            showToast("Ingresa un monto o sube una captura del correo", "warning");
        }
        return;
    }

    const settlementRecord = {
        id: "settle_" + Date.now(),
        type: "weekly_settlement",
        platform: document.getElementById("del-platform")?.value || "PedidosYa",
        weekLabel: weekLabel || `Liquidación (${dateVal})`,
        date: dateVal,
        depositAmount,
        tipsAmount,
        deductionsAmount,
        igvAmount,
        detractionAmount,
        photo: settlementPhotoBase64 || "",
        addedToBalance: addToBalance,
        createdAt: new Date().toISOString()
    };

    // Guardar en la colección/arreglo de turnos o liquidaciones si existe
    if (typeof deliveryShifts !== "undefined" && Array.isArray(deliveryShifts)) {
        deliveryShifts.unshift(settlementRecord);
    }

    // Opcionalmente sumar "Total a depositar" como ingreso en transacciones
    if (addToBalance && depositAmount > 0 && typeof transactions !== "undefined" && Array.isArray(transactions)) {
        transactions.unshift({
            id: "tx_settle_" + Date.now(),
            type: "income",
            amount: depositAmount,
            category: "Delivery",
            date: dateVal,
            description: `Liquidación correo ${settlementRecord.weekLabel}`,
            photo: settlementPhotoBase64 || ""
        });
    }

    // Persistir usando la función de guardado de tu app si existe
    if (typeof saveData === "function") {
        await saveData();
    } else if (typeof renderUI === "function") {
        renderUI();
    }

    // Limpiar formulario
    document.getElementById("email-settlement-form")?.reset();
    if (document.getElementById("settle-date")) {
        document.getElementById("settle-date").value = new Date().toISOString().slice(0, 10);
    }
    window.removeSettlementPhoto();

    if (typeof showToast === "function") {
        showToast("Liquidación semanal guardada", "success");
    }
};
