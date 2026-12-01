
document.addEventListener("DOMContentLoaded", () => {
    "use strict";

    /* =========================================================
       VELORIAN BANK — ADMIN DASHBOARD
    ========================================================= */

    const session =
        typeof vbGetSession === "function"
            ? vbGetSession()
            : null;

    if (
        (!session || session.role !== "admin") &&
        localStorage.getItem("velorian_admin_logged_in") !== "true"
    ) {
        window.location.href = "login.html";
        return;
    }

    const $ = (selector) => document.querySelector(selector);
    const $$ = (selector) => Array.from(document.querySelectorAll(selector));

    const esc = (value) =>
        String(value ?? "").replace(/[&<>'"]/g, (char) => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            "'": "&#39;",
            '"': "&quot;"
        }[char]));

    function toast(message, type = "success") {
        const element = $("#toast");

        if (!element) {
            console.log(message);
            return;
        }

        element.textContent = message;
        element.className = `toast show ${type}`;

        clearTimeout(window.velorianToastTimer);

        window.velorianToastTimer = setTimeout(() => {
            element.className = "toast";
        }, 3500);
    }

    function modal(id, open = true) {
        const element = $(`#${id}`);
        if (!element) return;

        if (open) {
            element.classList.add("open");
            element.style.display = "flex";
        } else {
            element.classList.remove("open");
            element.style.display = "none";
        }
    }

    function closeModal(id) {
        modal(id, false);
    }

    function getAdminToken() {
        return sessionStorage.getItem("vb_api_admin_token") || "";
    }

    function formatDate(value) {
        if (!value) return "—";

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) return "—";

        return date.toLocaleDateString();
    }

    function formatMoney(amount, currency) {
        const supported = ["USD", "GBP", "EUR"];
        const code = supported.includes(currency) ? currency : "USD";

        try {
            return new Intl.NumberFormat(undefined, {
                style: "currency",
                currency: code,
                minimumFractionDigits: 2
            }).format(Number(amount) || 0);
        } catch (error) {
            return `${code} ${(Number(amount) || 0).toFixed(2)}`;
        }
    }

    /* =========================================================
       MOBILE MENU & NAVIGATION
    ========================================================= */

    const menuBtn = $("#menuBtn");
    const sidebar = $("#sidebar");
    const mobileOverlay = $("#mobileOverlay");

    if (menuBtn) {
        menuBtn.addEventListener("click", () => {
            sidebar?.classList.toggle("open");
            mobileOverlay?.classList.toggle("open");
        });
    }

    if (mobileOverlay) {
        mobileOverlay.addEventListener("click", () => {
            sidebar?.classList.remove("open");
            mobileOverlay?.classList.remove("open");
        });
    }

    function switchSection(name) {
        $$(".dashboard-section").forEach((section) => {
            section.classList.remove("active");
        });

        const section = $(`#${name}Section`);

        if (section) {
            section.classList.add("active");
        }

        $$(".nav-item").forEach((button) => {
            button.classList.toggle(
                "active",
                button.dataset.section === name
            );
        });

        sidebar?.classList.remove("open");
        mobileOverlay?.classList.remove("open");
    }

    $$("[data-section]").forEach((button) => {
        button.addEventListener("click", () => {
            switchSection(button.dataset.section);
        });
    });

    /* =========================================================
       CLIENT DATA FROM CENTRAL DATABASE
    ========================================================= */

    let allClientsCache = [];
    let pendingClientsCache = [];

    async function loadClients() {
        const clientsTable = $("#clientsTable");
        const pendingTable = $("#pendingClientsTable");

        const token = getAdminToken();

        if (!token || typeof vbOnlineAdminClients !== "function") {
            const message = `
                <tr>
                    <td colspan="7">
                        <div class="empty-state">
                            Secure online admin session not found.
                            Please sign out and sign in again.
                        </div>
                    </td>
                </tr>
            `;

            if (clientsTable) {
                clientsTable.innerHTML = message.replace(
                    'colspan="7"',
                    'colspan="6"'
                );
            }

            if (pendingTable) {
                pendingTable.innerHTML = message;
            }

            return;
        }

        if (clientsTable) {
            clientsTable.innerHTML = `
                <tr>
                    <td colspan="6">
                        <div class="empty-state">
                            Loading clients from the central database…
                        </div>
                    </td>
                </tr>
            `;
        }

        if (pendingTable) {
            pendingTable.innerHTML = `
                <tr>
                    <td colspan="7">
                        <div class="empty-state">
                            Loading applications…
                        </div>
                    </td>
                </tr>
            `;
        }

        try {
            const response = await vbOnlineAdminClients(token);

            if (!response || !Array.isArray(response.clients)) {
                throw new Error("The server returned an invalid clients list.");
            }

            allClientsCache = response.clients;

pendingClientsCache = allClientsCache.filter(
    client =>
        String(client.status || "").toLowerCase() === "pending"
);

renderClients();
renderPendingClients();
populateTransactionClients();

        } catch (error) {
            console.error("Could not load admin clients:", error);

            if (clientsTable) {
                clientsTable.innerHTML = `
                    <tr>
                        <td colspan="6">
                            <div class="empty-state">
                                ${esc(error.message || "Could not load clients.")}
                            </div>
                        </td>
                    </tr>
                `;
            }

            if (pendingTable) {
                pendingTable.innerHTML = `
                    <tr>
                        <td colspan="7">
                            <div class="empty-state">
                                ${esc(error.message || "Could not load applications.")}
                            </div>
                        </td>
                    </tr>
                `;
            }
        }
    }

    /* =========================================================
       CLIENT DIRECTORY
    ========================================================= */

    function renderClients() {
        const table = $("#clientsTable");

        if (!table) return;

        const search = ($("#clientSearch")?.value || "")
            .trim()
            .toLowerCase();

        const selectedStatus = (
            $("#clientStatusFilter")?.value || "all"
        ).toLowerCase();

        const filteredClients = allClientsCache.filter(client => {
            const searchable = [
                client.name,
                client.email,
                client.phone,
                client.country,
                client.accountNumber,
                client.accountType
            ].join(" ").toLowerCase();

            const matchesSearch = searchable.includes(search);

            const clientStatus = String(
                client.status || ""
            ).toLowerCase();

            const matchesStatus =
                selectedStatus === "all" ||
                clientStatus === selectedStatus;

            return matchesSearch && matchesStatus;
        });

        const count = $("#clientCount");

        if (count) {
            count.textContent = filteredClients.length;
        }

        table.innerHTML = filteredClients.map(client => {
            const status = String(client.status || "Unknown");
            const statusClass = status.toLowerCase().replace(/[^a-z0-9_-]/g, "");

            return `
                <tr>
                    <td>
                        <strong>${esc(client.name)}</strong><br>
                        <small>${esc(client.email)}</small>
                    </td>

                    <td>
                        ${esc(client.accountNumber || "—")}<br>
                        <small>${esc(client.accountType || "Savings Account")}</small>
                    </td>

                    <td>
                        ${esc(formatMoney(client.balance, client.currency))}
                    </td>

                    <td>
                        ${esc(formatDate(client.updatedAt || client.createdAt))}
                    </td>

                    <td>
                        <span class="status-badge ${esc(statusClass)}">
                            ${esc(status)}
                        </span>
                    </td>

                    <td>
                        <span>—</span>
                    </td>
                </tr>
            `;
        }).join("") || `
            <tr>
                <td colspan="6">
                    <div class="empty-state">
                        ${allClientsCache.length
                            ? "No clients match your search or selected filter."
                            : "No client accounts are available yet."}
                    </div>
                </td>
            </tr>
        `;
    }

    $("#clientSearch")?.addEventListener("input", renderClients);
    $("#clientStatusFilter")?.addEventListener("change", renderClients);

    /* =========================================================
       PENDING APPLICATIONS
    ========================================================= */

    function renderPendingClients() {
        const table = $("#pendingClientsTable");

        if (!table) return;

        const count = $("#pendingApplicationsCount");
        const headingCount = $("#pendingApplicationsHeadingCount");

        if (count) count.textContent = pendingClientsCache.length;
        if (headingCount) headingCount.textContent = pendingClientsCache.length;

        table.innerHTML = pendingClientsCache.map(client => `
            <tr>
                <td>
                    <strong>${esc(client.name)}</strong><br>
                    <small>${esc(client.email)}</small><br>
                    <small>${esc(client.accountNumber || "")}</small>
                </td>

                <td>${esc(client.phone || "—")}</td>

                <td>${esc(client.country || "—")}</td>

                <td>${esc(client.accountType || "Savings Account")}</td>

                <td>${esc(client.currency || "USD")}</td>

                <td>${esc(formatDate(client.createdAt))}</td>

                <td>
                    <button
                        type="button"
                        class="action-btn success-action"
                        data-approve-client="${esc(client.id)}"
                    >
                        Accept
                    </button>

                    <button
                        type="button"
                        class="action-btn danger-action"
                        data-reject-client="${esc(client.id)}"
                    >
                        Reject
                    </button>
                </td>
            </tr>
        `).join("") || `
            <tr>
                <td colspan="7">
                    <div class="empty-state">
                        No pending client requests.
                    </div>
                </td>
            </tr>
        `;
    }

    /* =========================================================
       APPROVE / REJECT APPLICATIONS
    ========================================================= */

    async function updateApplicationStatus(clientId, status) {
        const client = pendingClientsCache.find(
            item => String(item.id) === String(clientId)
        );

        const token = getAdminToken();

        if (
            !client ||
            !token ||
            typeof vbOnlineAdminUpdateClient !== "function"
        ) {
            toast(
                "The online admin session is missing. Please sign in again.",
                "error"
            );
            return;
        }

        try {
            await vbOnlineAdminUpdateClient(token, {
                id: clientId,
                status
            });

            toast(
                status === "Active"
                    ? `Client account for ${client.name} has been approved.`
                    : `Application for ${client.name} has been rejected.`,
                "success"
            );

            // Reload ALL clients, not just pending applications.
            await loadClients();

        } catch (error) {
            console.error("Application update failed:", error);

            toast(
                error.message || "The application could not be updated.",
                "error"
            );
        }
    }


/* =========================================================
   ADMIN — TRANSACTION HISTORY
========================================================= */

let allTransactionsCache = [];

async function loadAdminTransactions() {
    const table = $("#transactionsTable");

    if (!table) return;

    const token = getAdminToken();

    if (!token || typeof vbOnlineAdminTransactions !== "function") {
        table.innerHTML = `
            <tr>
                <td colspan="7">
                    <div class="empty-state">
                        Admin session unavailable. Please sign in again.
                    </div>
                </td>
            </tr>
        `;
        return;
    }

    table.innerHTML = `
        <tr>
            <td colspan="7">
                <div class="empty-state">Loading transaction history…</div>
            </td>
        </tr>
    `;

    try {
        const response = await vbOnlineAdminTransactions(token);

        allTransactionsCache = Array.isArray(response.transactions)
            ? response.transactions
            : [];

        renderAdminTransactions();

    } catch (error) {
        console.error("Transaction history error:", error);

        table.innerHTML = `
            <tr>
                <td colspan="7">
                    <div class="empty-state">
                        ${esc(error.message || "Could not load transaction history.")}
                    </div>
                </td>
            </tr>
        `;
    }
}

function renderAdminTransactions() {
    const table = $("#transactionsTable");

    if (!table) return;

    const search = ($("#transactionSearch")?.value || "")
        .trim()
        .toLowerCase();

    const typeFilter = (
        $("#transactionFilter")?.value || "all"
    ).toLowerCase();

    const statusFilter = (
        $("#transactionStatusFilter")?.value || "all"
    ).toLowerCase();

    const filtered = allTransactionsCache.filter(tx => {
        const searchable = [
            tx.clientName,
            tx.client_name,
            tx.clientAccountNumber,
            tx.client_account_number,
            tx.type,
            tx.description,
            tx.reference,
            tx.id
        ].join(" ").toLowerCase();

        const type = String(tx.type || "").toLowerCase();
        const status = String(tx.status || "").toLowerCase();

        return searchable.includes(search) &&
            (typeFilter === "all" || type === typeFilter) &&
            (statusFilter === "all" || status === statusFilter);
    });

    table.innerHTML = filtered.map(tx => {
        const type = String(tx.type || "Transaction");
        const amount = Number(tx.amount) || 0;
        const currency = tx.currency || "USD";
        const incoming = ["deposit", "transfer_in"].includes(type.toLowerCase());

        return `
            <tr>
                <td>${esc(tx.timestamp || tx.createdAt || "—")}</td>
                <td>
                    <strong>${esc(tx.clientName || tx.client_name || "—")}</strong><br>
                    <small>${esc(tx.clientAccountNumber || tx.client_account_number || "")}</small>
                </td>
                <td>${esc(type.replace(/_/g, " "))}</td>
                <td>${esc(formatMoney(amount, currency))}</td>
                <td>${incoming ? "Credit" : "Debit"}</td>
                <td>${esc(tx.status || "—")}</td>
                <td>${esc(tx.reference || tx.id || "—")}</td>
            </tr>
        `;
    }).join("") || `
        <tr>
            <td colspan="7">
                <div class="empty-state">
                    No transactions found.
                </div>
            </td>
        </tr>
    `;
}

$("#transactionSearch")?.addEventListener("input", renderAdminTransactions);
$("#transactionFilter")?.addEventListener("change", renderAdminTransactions);
$("#transactionStatusFilter")?.addEventListener("change", renderAdminTransactions);


/* =========================================================
   ADMIN — POST DEPOSIT / WITHDRAWAL
========================================================= */

function populateTransactionClients() {
    const select = $("#transactionClient");

    if (!select) return;

    const previousValue = select.value;

    const activeClients = allClientsCache.filter(
        client => String(client.status).toLowerCase() === "active"
    );

    select.innerHTML = `
        <option value="">Select a client account</option>
        ${activeClients.map(client => `
            <option value="${esc(client.id)}">
                ${esc(client.name)} — ${esc(client.accountNumber || "")}
                (${esc(client.currency || "USD")})
            </option>
        `).join("")}
    `;

    if (
        previousValue &&
        activeClients.some(client => String(client.id) === previousValue)
    ) {
        select.value = previousValue;
    }

    if (activeClients.length === 0) {
        select.innerHTML = `
            <option value="">No active client accounts available</option>
        `;
    }
}

$("#postTransactionForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const form = event.currentTarget;
    const submitButton = $("#submitTransaction");

    const clientId = $("#transactionClient")?.value || "";
    const type = ($("#transactionType")?.value || "").toLowerCase();
    const amount = Number($("#transactionAmount")?.value);
    const description = (
        $("#transactionDescription")?.value || ""
    ).trim();

    const token = getAdminToken();

    if (!clientId) {
        toast("Please select a client account.", "error");
        return;
    }

    if (!["deposit", "withdrawal"].includes(type)) {
        toast("Please select Deposit or Withdrawal.", "error");
        return;
    }

    if (!Number.isFinite(amount) || amount <= 0) {
        toast("Please enter a valid transaction amount.", "error");
        return;
    }

    if (!description) {
        toast("Please enter a transaction description.", "error");
        return;
    }

    if (
        !token ||
        typeof vbOnlineAdminTransaction !== "function"
    ) {
        toast("Admin session unavailable. Please sign in again.", "error");
        return;
    }

    if (submitButton) {
        submitButton.disabled = true;
        submitButton.textContent = "Processing...";
    }

    try {
        const response = await vbOnlineAdminTransaction(token, {
            clientId: clientId,
            type: type,
            amount: amount,
            description: description
        });

        await loadClients();
await loadAdminTransactions();

        const updatedClient = allClientsCache.find(
            client => String(client.id) === String(clientId)
        );

        toast(
            `${type === "deposit" ? "Deposit" : "Withdrawal"} posted successfully.`,
            "success"
        );

        form.reset();
        closeModal("postTransactionModal");

        // Refresh client balances from the central database.
        await loadClients();

        console.log("Transaction successfully posted:", response);

    } catch (error) {
        console.error("Transaction posting failed:", error);

        toast(
            error.message || "Transaction could not be posted.",
            "error"
        );

    } finally {
        if (submitButton) {
            submitButton.disabled = false;
            submitButton.textContent = "Post Transaction";
        }
    }
});


    /* =========================================================
       ADMIN SECURE LOGOUT
    ========================================================= */

    let logoutInProgress = false;

    async function handleAdminLogout(event) {
        event.preventDefault();

        if (logoutInProgress) return;

        logoutInProgress = true;

        const logoutButton = event.target.closest("#adminLogout");

        if (logoutButton) {
            logoutButton.style.pointerEvents = "none";
            logoutButton.style.opacity = "0.6";
        }

        try {
            if (typeof vbLogout === "function") {
                await vbLogout("admin");
            } else {
                sessionStorage.removeItem("vb_api_admin_token");
                sessionStorage.removeItem("vb_api_client_token");
                sessionStorage.removeItem("velorian_bank_session_v2");
                localStorage.removeItem("velorian_admin_logged_in");
            }
        } catch (error) {
            console.error("Admin logout error:", error);
        } finally {
            window.location.replace("/control-center/login.html");
        }
    }

    /* =========================================================
       MODALS, BUTTONS & ACTIONS
    ========================================================= */

    document.addEventListener("click", async (e) => {

        if (e.target.closest("#adminLogout")) {
            await handleAdminLogout(e);
            return;
        }

        if (
            e.target.closest("#quickAddClient") ||
            e.target.closest("#addClientBtn")
        ) {
            e.preventDefault();
            modal("clientModal", true);
        }

        if (e.target.closest("#openPostTransaction")) {
            e.preventDefault();
            modal("postTransactionModal", true);
        }

        const closeBtn = e.target.closest(".modal-close, [data-close]");

        if (closeBtn) {
            e.preventDefault();

            const targetId = closeBtn.getAttribute("data-close");

            if (targetId) {
                closeModal(targetId);
            } else {
                const backdrop = closeBtn.closest(".modal-backdrop");

                if (backdrop) {
                    backdrop.classList.remove("open");
                    backdrop.style.display = "none";
                }
            }
        }

        const backdrop = e.target.closest(".modal-backdrop");

        if (backdrop && e.target === backdrop) {
            backdrop.classList.remove("open");
            backdrop.style.display = "none";
        }

        const approveBtn = e.target.closest("[data-approve-client]");

        if (approveBtn) {
            await updateApplicationStatus(
                approveBtn.dataset.approveClient,
                "Active"
            );
            return;
        }

        const rejectBtn = e.target.closest("[data-reject-client]");

        if (
            rejectBtn &&
            confirm("Are you sure you want to reject this account application?")
        ) {
            await updateApplicationStatus(
                rejectBtn.dataset.rejectClient,
                "Rejected"
            );
        }
    });

    /* =========================================================
       INITIAL DASHBOARD LOAD
    ========================================================= */

    async function renderAll() {
    await Promise.all([
        loadClients(),
        loadAdminTransactions()
    ]);
}

renderAll();
});
