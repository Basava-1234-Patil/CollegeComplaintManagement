const express = require("express");
const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");
const multer = require("multer");
const crypto = require("crypto");
const path = require("path");
const fs = require("fs");

// CHANGE THESE TWO
const ADMIN_SECRET = process.env.ADMIN_SECRET;

const db = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl: { minVersion: "TLSv1.2" }
});

const uploadDir = path.join(__dirname, "uploads");
fs.mkdirSync(uploadDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (req, file, cb) =>
      cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase())
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) =>
    cb(null, /\.(jpe?g|png|gif|webp)$/i.test(file.originalname))
});

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));
app.use("/uploads", express.static(uploadDir));

const sessions = new Map();
const fail = (res, code, error) => res.status(code).json({ error });

function auth(role) {
  return (req, res, next) => {
    const token = (req.headers.authorization || "").replace("Bearer ", "");
    const s = sessions.get(token);
    if (!s || (role && s.role !== role)) return fail(res, 401, "Please login again.");
    req.session = s;
    req.token = token;
    next();
  };
}

function startSession(res, role, row) {
  const { password, ...user } = row;
  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, { role, user });
  res.json({ token, user });
}

app.post("/api/student/register", async (req, res) => {
  const b = req.body || {};
  const semester = Number(b.semester);
  if (!b.name || !b.phone || !b.email || !b.usn || !semester || !b.section || !b.branch || !b.password)
    return fail(res, 400, "Please fill all fields.");
  await db.execute(
    "INSERT INTO students (name, phone, email, usn, semester, study_year, section, branch, password) VALUES (?,?,?,?,?,?,?,?,?)",
    [b.name, b.phone, b.email, b.usn.toUpperCase(), semester,
     Math.ceil(semester / 2), b.section, b.branch, await bcrypt.hash(b.password, 10)]
  );
  res.json({ message: "Registered" });
});

app.post("/api/student/login", async (req, res) => {
  const { identifier = "", password = "" } = req.body || {};
  const [rows] = await db.execute(
    "SELECT * FROM students WHERE email = ? OR usn = ?", [identifier, identifier]);
  if (!rows[0] || !(await bcrypt.compare(password, rows[0].password)))
    return fail(res, 400, "Wrong Email/USN or password.");
  startSession(res, "student", rows[0]);
});

app.post("/api/admin/register", async (req, res) => {
  const b = req.body || {};
  if (b.secretCode !== ADMIN_SECRET) return fail(res, 403, "Wrong secret code.");
  if (!b.name || !b.phone || !b.email || !b.semester || !b.section || !b.branch || !b.password)
    return fail(res, 400, "Please fill all fields.");
  await db.execute(
    "INSERT INTO admins (name, phone, email, semester, section, branch, password) VALUES (?,?,?,?,?,?,?)",
    [b.name, b.phone, b.email, Number(b.semester), b.section, b.branch, await bcrypt.hash(b.password, 10)]
  );
  res.json({ message: "Registered" });
});

app.post("/api/admin/login", async (req, res) => {
  const { email = "", password = "" } = req.body || {};
  const [rows] = await db.execute("SELECT * FROM admins WHERE email = ?", [email]);
  if (!rows[0] || !(await bcrypt.compare(password, rows[0].password)))
    return fail(res, 400, "Wrong email or password.");
  startSession(res, "admin", rows[0]);
});

app.get("/api/me", auth(), (req, res) => res.json(req.session));

app.post("/api/logout", auth(), (req, res) => {
  sessions.delete(req.token);
  res.json({ message: "Logged out" });
});

app.post("/api/complaints", auth("student"), upload.single("photo"), async (req, res) => {
  const { category, description } = req.body || {};
  if (!category || !description) return fail(res, 400, "Please fill all fields.");
  const id = "CMP" + crypto.randomBytes(5).toString("hex").toUpperCase();
  await db.execute(
    "INSERT INTO complaints (id, student_id, category, description, student_photo) VALUES (?,?,?,?,?)",
    [id, req.session.user.id, category, description, req.file ? req.file.filename : null]
  );
  res.json({ id });
});

const SELECT = `SELECT c.*, s.name, s.usn, s.semester, s.section, s.branch, s.phone
  FROM complaints c JOIN students s ON s.id = c.student_id`;

app.get("/api/complaints/:id", async (req, res) => {
  const [rows] = await db.execute(SELECT + " WHERE c.id = ?", [req.params.id]);
  if (!rows[0]) return fail(res, 404, "Complaint not found.");
  const { phone, student_id, ...complaint } = rows[0];
  res.json(complaint);
});

app.get("/api/admin/complaints", auth("admin"), async (req, res) => {
  const { semester, section, branch } = req.session.user;
  const [rows] = await db.execute(
    SELECT + " WHERE s.semester = ? AND s.section = ? AND s.branch = ? AND s.usn LIKE ? ORDER BY c.created_at DESC",
    [semester, section, branch, "%" + (req.query.usn || "") + "%"]
  );
  res.json(rows);
});

app.post("/api/admin/complaints/:id/update", auth("admin"), upload.single("photo"), async (req, res) => {
  const { status, admin_reply = "" } = req.body || {};
  if (!["Pending", "In Progress", "Resolved", "Rejected"].includes(status))
    return fail(res, 400, "Invalid status.");
  const { semester, section, branch } = req.session.user;
  const [result] = await db.execute(
    `UPDATE complaints c JOIN students s ON s.id = c.student_id
     SET c.status = ?, c.admin_reply = ?, c.proof_image = COALESCE(?, c.proof_image)
     WHERE c.id = ? AND s.semester = ? AND s.section = ? AND s.branch = ?`,
    [status, admin_reply, req.file ? req.file.filename : null, req.params.id, semester, section, branch]
  );
  if (!result.affectedRows) return fail(res, 404, "Complaint not found.");
  res.json({ message: "Updated" });
});

app.use((err, req, res, next) => {
  console.error("SERVER ERROR:", err.code, err.message);
  if (err.code === "ER_DUP_ENTRY") return fail(res, 409, "Already registered.");
  fail(res, 500, "Server error: " + err.message);
}
        app.listen(process.env.PORT || 3000, () => console.log("Server running"));
