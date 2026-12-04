const json = (data, status = 200) => Response.json(data, { status });
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));

async function hash(password, salt) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 100000 }, key, 256));
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const route = req.method + " " + url.pathname;
    const db = env.DB;
    const q = (sql, ...args) => db.prepare(sql).bind(...args);
    try {
      const body = req.method === "POST" ? await req.json() : {};
      const text = k => String(body[k] ?? "").trim();

      if (route === "POST /api/login") {
        let role, studentId = null;
        if (body.role === "admin") {
          if (env.ADMIN_PASSWORD && text("id") === "admin" && body.password === env.ADMIN_PASSWORD) role = "admin";
        } else {
          const s = await q("SELECT * FROM students WHERE id = ?", text("id")).first();
          if (s && await hash(String(body.password), s.salt) === s.pass_hash) { role = "student"; studentId = s.id; }
        }
        if (!role) return json({ error: "Wrong ID or password." }, 401);
        const token = random();
        await q("INSERT INTO sessions VALUES (?,?,?,?)", token, role, studentId, Date.now() + 8 * 3600e3).run();
        return json({ token });
      }

      const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
      const session = await q("SELECT * FROM sessions WHERE token = ? AND expires > ?", token, Date.now()).first();
      if (!session) return json({ error: "Please log in." }, 401);

      if (route === "GET /api/me" && session.role === "student") {
        const student = await q("SELECT st.id, st.name, s.name AS section FROM students st JOIN sections s ON s.id = st.section_id WHERE st.id = ?", session.student_id).first();
        const { results } = await q("SELECT date, status FROM attendance WHERE student_id = ? ORDER BY date DESC", session.student_id).all();
        return json({ student, records: results });
      }

      if (session.role !== "admin") return json({ error: "Not allowed." }, 403);

      if (route === "GET /api/admin/data") {
        const sections = (await q("SELECT * FROM sections ORDER BY name").all()).results;
        const students = (await q("SELECT st.id, st.name, st.section_id, a.status FROM students st LEFT JOIN attendance a ON a.student_id = st.id AND a.date = ? ORDER BY st.name", url.searchParams.get("date")).all()).results;
        return json({ sections, students });
      }
      if (route === "POST /api/admin/section") {
        if (!text("name")) return json({ error: "Name required." }, 400);
        await q("INSERT INTO sections (name) VALUES (?)", text("name")).run();
        return json({ ok: true });
      }
      if (route === "POST /api/admin/student") {
        if (!text("id") || !text("name") || !body.section_id || String(body.password).length < 8)
          return json({ error: "Complete all fields. Password needs 8+ characters." }, 400);
        const salt = random();
        await q("INSERT INTO students VALUES (?,?,?,?,?)", text("id"), text("name"), body.section_id, salt, await hash(String(body.password), salt)).run();
        return json({ ok: true });
      }
      if (route === "POST /api/admin/attendance") {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(text("date"))) return json({ error: "Invalid date." }, 400);
        if (body.status)
          await q("INSERT INTO attendance VALUES (?,?,?) ON CONFLICT(student_id, date) DO UPDATE SET status = excluded.status", text("student_id"), text("date"), body.status).run();
        else
          await q("DELETE FROM attendance WHERE student_id = ? AND date = ?", text("student_id"), text("date")).run();
        return json({ ok: true });
      }
      return json({ error: "Not found." }, 404);
    } catch (e) {
      console.error(e);
      return json({ error: "Request failed. Check for a duplicate or invalid entry." }, 400);
    }
  }
};
