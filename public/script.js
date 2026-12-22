
/* =========================================
   COLLEGE COMPLAINT MANAGEMENT SYSTEM
   COMPLETE JAVASCRIPT
========================================= */

const STATUSES = ["Pending", "In Progress", "Resolved", "Rejected"];

let session = {
    token: null,
    role: null,
    user: null
};

/* SESSION MANAGEMENT */

function saveSession() {
    sessionStorage.setItem("cms", JSON.stringify(session));
}

function loadSession() {
    try {
        const saved = JSON.parse(sessionStorage.getItem("cms"));
        if (saved && saved.token) session = saved;
    } catch (error) {
        session = { token: null, role: null, user: null };
    }
}

function clearSession() {
    session = { token: null, role: null, user: null };
    sessionStorage.removeItem("cms");
}

/* API CONNECTION */

async function api(url, options = {}) {
    const headers = {};

    if (!(options.body instanceof FormData)) {
        headers["Content-Type"] = "application/json";
    }

    if (session.token) {
        headers.Authorization = "Bearer " + session.token;
    }

    const response = await fetch(url, {
        ...options,
        headers
    });

    let data = {};

    try {
        data = await response.json();
    } catch (error) {
        data = {};
    }

    if (!response.ok) {
        const err = new Error(data.error || "Something went wrong.");
        err.status = response.status;
        throw err;
    }

    return data;
}

/* SECURITY HELPER */

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, function (character) {
        return {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        }[character];
    });
}

function statusClass(status) {
    return String(status).toLowerCase().replace(/\s+/g, "-");
}

/* MESSAGES */

function setMsg(id, message, success) {
    const element = document.getElementById(id);

    if (!element) return;

    element.className = "form-msg " +
        (success ? "msg-success" : "msg-error");

    element.textContent = message;
}

function clearMsgs() {
    document.querySelectorAll(".form-msg").forEach(function (element) {
        element.textContent = "";
        element.className = "form-msg";
    });
}

/* NAVIGATION */

function renderNav() {
    const nav = document.getElementById("nav");
    const who = document.getElementById("whoami");

    if (session.role === "student") {

        nav.innerHTML =
            '<button type="button" data-page="student">Submit Complaint</button>' +
            '<button type="button" data-page="tracking">Track Complaint</button>' +
            '<button type="button" class="logout" data-action="logout">Logout</button>';

        who.textContent =
            "Student: " + session.user.name +
            " (" + session.user.usn + ")";

    } else if (session.role === "admin") {

        nav.innerHTML =
            '<button type="button" data-page="adminDashboard">Dashboard</button>' +
            '<button type="button" class="logout" data-action="logout">Logout</button>';

        who.textContent = "Coordinator: " + session.user.name;

    } else {

        nav.innerHTML =
            '<button type="button" data-page="studentLogin">Student</button>' +
            '<button type="button" data-page="tracking">Track Complaint</button>' +
            '<button type="button" data-page="adminLogin">Admin</button>';

        who.textContent = "";
    }
}

/* SHOW PAGES */

function showPage(pageId) {

    if (pageId === "student" && session.role !== "student") {
        pageId = "studentLogin";
    }

    if (pageId === "adminDashboard" && session.role !== "admin") {
        pageId = "adminLogin";
    }

    const page = document.getElementById(pageId);

    if (!page) return;

    clearMsgs();

    document.querySelectorAll(".page").forEach(function (element) {
        element.classList.remove("active");
    });

    page.classList.add("active");

    if (pageId === "student") {
        document.getElementById("successMessage").innerHTML = "";
    }

    if (pageId === "adminDashboard") {
        document.getElementById("adminInfo").textContent =
            "You control: Semester " + session.user.semester +
            " - Section " + session.user.section + " - Branch " + session.user.branch;

        displayComplaints();
    }
}

/* LOGOUT */

async function logout() {
    try {
        await api("/api/logout", { method: "POST" });
    } catch (error) {
        // Clear local session even if logout endpoint fails.
    }

    clearSession();
    renderNav();

    document.getElementById("complaintList").innerHTML = "";
    document.getElementById("searchUSN").value = "";
    document.getElementById("trackingResult").innerHTML = "";

    showPage("studentLogin");
}

/* EXPIRED LOGIN */

function handleExpired(error) {
    if (error.status === 401 && session.token) {
        clearSession();
        renderNav();
        showPage("studentLogin");
        alert("Your login expired. Please login again.");
        return true;
    }

    return false;
}

/* MAIN */

document.addEventListener("DOMContentLoaded", async function () {

    /* NAVIGATION AND TABS */

    document.addEventListener("click", function (event) {

        const element = event.target.closest("[data-page], [data-action]");

        if (!element) return;

        if (element.dataset.action === "logout") {
            logout();
            return;
        }

        if (element.dataset.page) {
            showPage(element.dataset.page);
        }
    });

    /* AUTOMATIC STUDY YEAR */

    document.getElementById("srSemester").addEventListener("change", function () {

        const semester = parseInt(this.value, 10);

        document.getElementById("srYear").value =
            semester ? Math.ceil(semester / 2) : "";
    });

    /* STUDENT REGISTRATION */

    document.getElementById("studentRegisterForm")
        .addEventListener("submit", async function (event) {

        event.preventDefault();

        const form = this;

        const password = document.getElementById("srPassword").value;
        const confirm = document.getElementById("srConfirm").value;

        if (password !== confirm) {
            setMsg("studentRegisterMsg", "Passwords do not match.", false);
            return;
        }

        const payload = {
            name: document.getElementById("srName").value.trim(),
            phone: document.getElementById("srPhone").value.trim(),
            email: document.getElementById("srEmail").value.trim(),
            usn: document.getElementById("srUsn").value.trim(),
            semester: document.getElementById("srSemester").value,
            study_year: document.getElementById("srYear").value,
            branch: document.getElementById("srBranch").value,
            section: document.getElementById("srSection").value,
            password: password,
            confirmPassword: confirm
        };

        try {
            await api("/api/student/register", {
                method: "POST",
                body: JSON.stringify(payload)
            });

            form.reset();

            showPage("studentLogin");

            setMsg(
                "studentLoginMsg",
                "Registration successful! Please login.",
                true
            );

        } catch (error) {
            setMsg("studentRegisterMsg", error.message, false);
        }
    });

    /* STUDENT LOGIN */

    document.getElementById("studentLoginForm")
        .addEventListener("submit", async function (event) {

        event.preventDefault();

        const form = this;

        try {
            const data = await api("/api/student/login", {
                method: "POST",
                body: JSON.stringify({
                    identifier: document.getElementById("slIdentifier").value.trim(),
                    password: document.getElementById("slPassword").value
                })
            });

            session = {
                token: data.token,
                role: "student",
                user: data.user
            };

            saveSession();
            form.reset();
            renderNav();
            showPage("student");

        } catch (error) {
            setMsg("studentLoginMsg", error.message, false);
        }
    });

    /* STUDENT COMPLAINT SUBMISSION */

    document.getElementById("complaintForm")
        .addEventListener("submit", async function (event) {

        event.preventDefault();

        const form = this;

        try {
            const formData = new FormData();
            formData.append("category", document.getElementById("category").value);
            formData.append("description", document.getElementById("description").value.trim());
            const photo = document.getElementById("studentPhoto").files[0];
            if (photo) formData.append("photo", photo);

            const data = await api("/api/complaints", { method: "POST", body: formData });

            document.getElementById("successMessage").innerHTML =
                '<div class="msg-success">' +
                '<h3>Complaint submitted successfully!</h3>' +
                '<p>Your Complaint ID: <strong>' +
                escapeHTML(data.id) +
                '</strong></p>' +
                '<p>Please save this ID to track your complaint.</p>' +
                '</div>';

            form.reset();

        } catch (error) {
            if (!handleExpired(error)) {
                alert(error.message);
            }
        }
    });

    /* TRACK COMPLAINT */

    document.getElementById("trackingForm")
        .addEventListener("submit", async function (event) {

        event.preventDefault();

        const id = document.getElementById("trackId").value.trim();
        const result = document.getElementById("trackingResult");

        try {
            const complaint = await api(
                "/api/complaints/" + encodeURIComponent(id)
            );

            result.innerHTML =
                '<div class="complaint-card">' +
                '<h3>Complaint Details</h3>' +

                '<p><strong>Complaint ID:</strong> ' +
                escapeHTML(complaint.id) + '</p>' +

                '<p><strong>Student Name:</strong> ' +
                escapeHTML(complaint.name) + '</p>' +

                '<p><strong>USN:</strong> ' +
                escapeHTML(complaint.usn) + '</p>' +

                '<p><strong>Branch:</strong> ' + escapeHTML(complaint.branch) + '</p>' +
                '<p><strong>Semester:</strong> ' +
                escapeHTML(complaint.semester) + '</p>' +

                '<p><strong>Category:</strong> ' +
                escapeHTML(complaint.category) + '</p>' +

                '<p><strong>Description:</strong> ' +
                escapeHTML(complaint.description) + '</p>' +

                '<p><strong>Status:</strong> ' +
                '<span class="status ' +
                statusClass(complaint.status) + '">' +
                escapeHTML(complaint.status) +
                '</span></p>' +

                (complaint.student_photo ? '<p><strong>Student Photo:</strong></p><img class="proof-img" src="/uploads/' + encodeURIComponent(complaint.student_photo) + '">' : '') +
(complaint.admin_reply
                    ? '<div class="reply-box"><strong>Admin Reply:</strong><br>' +
                    escapeHTML(complaint.admin_reply) + '</div>'
                    : '') +

                (complaint.proof_image
                    ? '<p><strong>Proof Photo:</strong></p>' +
                    '<img class="proof-img" src="/uploads/' +
                    encodeURIComponent(complaint.proof_image) + '">'
                    : '') +

                '</div>';

        } catch (error) {
            result.innerHTML =
                '<p class="msg-error">' +
                escapeHTML(error.message) +
                '</p>';
        }
    });

    /* ADMIN REGISTRATION */

    document.getElementById("adminRegisterForm")
        .addEventListener("submit", async function (event) {

        event.preventDefault();

        const form = this;

        const password = document.getElementById("arPassword").value;
        const confirm = document.getElementById("arConfirm").value;

        if (password !== confirm) {
            setMsg("adminRegisterMsg", "Passwords do not match.", false);
            return;
        }

        const payload = {
            name: document.getElementById("arName").value.trim(),
            phone: document.getElementById("arPhone").value.trim(),
            email: document.getElementById("arEmail").value.trim(),
            semester: document.getElementById("arSemester").value,
            branch: document.getElementById("arBranch").value,
            section: document.getElementById("arSection").value,
            password: password,
            confirmPassword: confirm,
            secretCode: document.getElementById("arSecret").value
        };

        try {
            await api("/api/admin/register", {
                method: "POST",
                body: JSON.stringify(payload)
            });

            form.reset();

            showPage("adminLogin");

            setMsg(
                "adminLoginMsg",
                "Admin registration successful! Please login.",
                true
            );

        } catch (error) {
            setMsg("adminRegisterMsg", error.message, false);
        }
    });

    /* ADMIN LOGIN */

    document.getElementById("adminLoginForm")
        .addEventListener("submit", async function (event) {

        event.preventDefault();

        const form = this;

        try {
            const data = await api("/api/admin/login", {
                method: "POST",
                body: JSON.stringify({
                    email: document.getElementById("alEmail").value.trim(),
                    password: document.getElementById("alPassword").value
                })
            });

            session = {
                token: data.token,
                role: "admin",
                user: data.user
            };

            saveSession();
            form.reset();
            renderNav();
            showPage("adminDashboard");

        } catch (error) {
            setMsg("adminLoginMsg", error.message, false);
        }
    });

    /* ADMIN LOGOUT */

    document.getElementById("logoutBtn")
        .addEventListener("click", logout);

    /* SEARCH COMPLAINTS */

    document.getElementById("searchUSN")
        .addEventListener("input", displayComplaints);

    /* ADMIN SAVE UPDATE */

    document.getElementById("complaintList")
        .addEventListener("click", async function (event) {

        if (!event.target.classList.contains("save-btn")) return;

        const card = event.target.closest(".complaint-card");
        const id = event.target.dataset.id;

        const formData = new FormData();

        formData.append(
            "status",
            card.querySelector(".status-select").value
        );

        formData.append(
            "admin_reply",
            card.querySelector(".reply-text").value
        );

        const file = card.querySelector(".proof-file").files[0];

        if (file) {
            formData.append("photo", file);
        }

        try {
            await api(
                "/api/admin/complaints/" +
                encodeURIComponent(id) + "/update",
                {
                    method: "POST",
                    body: formData
                }
            );

            alert("Complaint update saved successfully!");

            displayComplaints();

        } catch (error) {
            if (!handleExpired(error)) {
                alert(error.message);
            }
        }
    });

    /* RESTORE SESSION */

    loadSession();

    if (session.token) {
        try {
            const me = await api("/api/me");

            session.role = me.role;
            session.user = me.user;

            saveSession();

        } catch (error) {
            clearSession();
        }
    }

    renderNav();

    if (session.role === "student") {
        showPage("student");
    } else if (session.role === "admin") {
        showPage("adminDashboard");
    } else {
        showPage("studentLogin");
    }

});

/* ADMIN COMPLAINT DISPLAY */

async function displayComplaints() {

    if (session.role !== "admin") return;

    const search = document.getElementById("searchUSN").value.trim();
    const list = document.getElementById("complaintList");

    try {
        const complaints = await api(
            "/api/admin/complaints?usn=" + encodeURIComponent(search)
        );

        if (!Array.isArray(complaints) || complaints.length === 0) {
            list.innerHTML = "<p>No complaints found.</p>";
            return;
        }

        list.innerHTML = complaints.map(function (item) {

            const statusOptions = STATUSES.map(function (status) {

                return '<option value="' + status + '"' +
                    (item.status === status ? " selected" : "") +
                    '>' + status + '</option>';

            }).join("");

            return (

                '<div class="complaint-card">' +

                '<h3>Complaint ID: ' +
                escapeHTML(item.id) + '</h3>' +

                '<p><strong>Name:</strong> ' +
                escapeHTML(item.name) + '</p>' +

                '<p><strong>USN:</strong> ' +
                escapeHTML(item.usn) + '</p>' +

                '<p><strong>Branch:</strong> ' + escapeHTML(item.branch) + '</p>' +
                '<p><strong>Semester / Section:</strong> ' +
                escapeHTML(item.semester) + ' / ' +
                escapeHTML(item.section) + '</p>' +

                '<p><strong>Phone:</strong> ' +
                escapeHTML(item.phone) + '</p>' +

                '<p><strong>Category:</strong> ' +
                escapeHTML(item.category) + '</p>' +

                '<p><strong>Description:</strong> ' +
                escapeHTML(item.description) + '</p>' +

                (item.student_photo ? '<p><strong>Student Photo:</strong></p><img class="proof-img" src="/uploads/' + encodeURIComponent(item.student_photo) + '">' : '') +
'<p><strong>Current Status:</strong> ' +
                '<span class="status ' +
                statusClass(item.status) + '">' +
                escapeHTML(item.status) +
                '</span></p>' +

                '<label>Update Status</label>' +

                '<select class="status-select">' +
                statusOptions +
                '</select>' +

                '<label>Reply to Student</label>' +

                '<textarea class="reply-text" maxlength="500" ' +
                'placeholder="Enter your reply">' +
                escapeHTML(item.admin_reply || "") +
                '</textarea>' +

                '<label>Proof Photo (optional)</label>' +

                '<input type="file" class="proof-file" accept="image/*">' +

                (item.proof_image
                    ? '<img class="proof-img" src="/uploads/' +
                    encodeURIComponent(item.proof_image) + '">'
                    : '') +

                '<button type="button" class="save-btn" data-id="' +
                escapeHTML(item.id) +
                '">Save Update</button>' +

                '</div>'

            );

        }).join("");

    } catch (error) {

        if (!handleExpired(error)) {
            list.innerHTML =
                '<p class="msg-error">' +
                escapeHTML(error.message) +
                '</p>';
        }
    }
}

/* PHOTO VIEWER */
(function viewer() {
    const style = document.createElement("style");
    style.textContent = "main img.proof-img{display:block;width:1cm!important;height:1cm!important;object-fit:cover;margin:4px 0;border-radius:6px;border:1px solid #ccc;cursor:pointer}";
    document.head.appendChild(style);

    document.addEventListener("click", function (e) {
        if (!e.target.matches("main img.proof-img")) return;
        e.preventDefault();

        const box = document.createElement("div");
        box.style.cssText = "position:fixed;inset:0;z-index:99999;background:#000;display:flex;flex-direction:column";
        const bar = document.createElement("div");
        bar.style.cssText = "display:flex;justify-content:center;gap:10px;padding:8px";
        const area = document.createElement("div");
        area.style.cssText = "flex:1;min-height:0;overflow:auto;text-align:center";
        const img = document.createElement("img");
        img.src = e.target.src;
        let size = 100;

        function zoom(step) {
            size = Math.min(400, Math.max(20, size + step));
            img.style.cssText = "width:" + size + "%;height:" + size + "%;object-fit:contain;max-width:none;max-height:none";
        }

        [["➕ Zoom In", () => zoom(30)], ["➖ Zoom Out", () => zoom(-30)], ["✖ Close", () => box.remove()]]
            .forEach(function ([text, action]) {
                const button = document.createElement("button");
                button.type = "button";
                button.textContent = text;
                button.style.cssText = "width:auto;margin:0;padding:8px 16px;background:#fff;color:#000;border:0;border-radius:6px;cursor:pointer";
                button.onclick = action;
                bar.appendChild(button);
            });

        zoom(0);
        area.appendChild(img);
        box.append(bar, area);
        document.body.appendChild(box);
    });
})();
