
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

    function getState() {
        if (typeof vbGetState === "function") {
            return vbGetState();
        }

        let state = {
            clients: [],
            transactions: [],
            audit: [],
            bank: {}
        };

        try {
            const raw = localStorage.getItem("velorian_state");
            if (raw) state = JSON.parse(raw);
        } catch (error) {}

        if (!Array.isArray(state.clients)) state.clients = [];
        if (!Array.isArray(state.transactions)) state.transactions = [];

        return state;
    }

    function saveState(state) {
        if (typeof vbSaveState === "function") {
            vbSaveState(state);
            return;
        }

        localStorage.setItem(
            "velorian_state",
            JSON.stringify(state)
        );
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
                // Emergency local cleanup if storage.js is unavailable.
                sessionStorage.removeItem("vb_api_admin_token");
                sessionStorage.removeItem("vb_api_client_token");
                sessionStorage.removeItem("velorian_bank_session_v2");
                localStorage.removeItem("velorian_admin_logged_in");
            }

        } catch (error) {
            console.error("Admin logout error:", error);

        } finally {
            // Always leave the dashboard after a logout attempt.
            window.location.replace("/control-center/login.html");
        }
    }

    /* =========================================================
       MODAL, BUTTON & NAVIGATION TRIGGERS
    ========================================================= */

    document.addEventListener("click", async (e) => {

        // Admin sign out.
        if (e.target.closest("#adminLogout")) {
            await handleAdminLogout(e);
            return;
        }

        // Open New Client Modal.
        if (
            e.target.closest("#quickAddClient") ||
            e.target.closest("#addClientBtn")
        ) {
            e.preventDefault();
            modal("clientModal", true);
        }

        // Open Post Transaction Modal.
        if (e.target.closest("#openPostTransaction")) {
            e.preventDefault();
            modal("postTransactionModal", true);
        }

        // Close buttons inside modals.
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

        // Close modal by clicking its backdrop.
        const backdrop = e.target.closest(".modal-backdrop");

        if (backdrop && e.target === backdrop) {
            backdrop.classList.remove("open");
            backdrop.style.display = "none";
        }

        // Approve client application.
        const approveBtn = e.target.closest("[data-approve-client]");

        if (approveBtn) {
            updateApplicationStatus(
                approveBtn.dataset.approveClient,
                "Active"
            );
        }

        // Reject client application.
        const rejectBtn = e.target.closest("[data-reject-client]");

        if (
            rejectBtn &&
            confirm("Are you sure you want to reject this account application?")
        ) {
            updateApplicationStatus(
                rejectBtn.dataset.rejectClient,
                "Rejected"
            );
        }
    });

    /* =========================================================
       PENDING CLIENT APPROVAL WORKFLOW
    ========================================================= */

    let pendingClientsCache = [];

    async function loadPendingClients() {
        const table = $("#pendingClientsTable");

        if (!table) return;

        const token =
            sessionStorage.getItem("vb_api_admin_token") || "";

        if (
            !token ||
            typeof vbOnlineAdminClients !== "function"
        ) {
            table.innerHTML = `
                <tr>
                    <td colspan="4">
                        <div class="empty-state">
                            Secure online admin session not found.
                            Please sign out and sign in again.
                        </div>
                    </td>
                </tr>
            `;
            return;
        }

        table.innerHTML = `
            <tr>
                <td colspan="4">
                    <div class="empty-state">
                        Loading applications from the central database…
                    </div>
                </td>
            </tr>
        `;

        try {
            const response = await vbOnlineAdminClients(token);

            pendingClientsCache =
                (response.clients || []).filter(
                    client => client.status === "Pending"
                );

            table.innerHTML = pendingClientsCache.map(client => `
                <tr>
                    <td>
                        <strong>${esc(client.name)}</strong><br>
                        <small>${esc(client.email)}</small><br>
                        <small>${esc(client.accountNumber || "")}</small>
                    </td>

                    <td>
                        ${esc(client.accountType)} — ${esc(client.currency)}
                    </td>

                    <td>
                        ${client.createdAt
                            ? new Date(client.createdAt).toLocaleDateString()
                            : "—"}
                    </td>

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
                    <td colspan="4">
                        <div class="empty-state">
                            No pending client requests.
                        </div>
                    </td>
                </tr>
            `;

        } catch (error) {
            table.innerHTML = `
                <tr>
                    <td colspan="4">
                        <div class="empty-state">
                            ${esc(error.message || "Could not load applications from the server.")}
                        </div>
                    </td>
                </tr>
            `;
        }
    }

    async function updateApplicationStatus(clientId, status) {
        const client = pendingClientsCache.find(
            c => String(c.id) === String(clientId)
        );

        const token =
            sessionStorage.getItem("vb_api_admin_token") || "";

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
            await vbOnlineAdminUpdateClient(
                token,
                {
                    id: clientId,
                    status
                }
            );

            toast(
                status === "Active"
                    ? `Client account for ${client.name} has been approved.`
                    : "Client application rejected.",
                "success"
            );

            await loadPendingClients();

        } catch (error) {
            toast(
                error.message || "The application could not be updated.",
                "error"
            );
        }
    }

    function renderPendingClients() {
        loadPendingClients();
    }

    /* =========================================================
       RENDER CONTROLLER
    ========================================================= */

    function renderAll() {
        renderPendingClients();
    }

    renderAll();

});
