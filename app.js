/* SUV 27 – Raumverwaltung. Die Datenbank ist dieselbe Instanz wie im Projekt SUV. */
const db = window.supabase.createClient(
  window.SUV27_CONFIG.SUPABASE_URL,
  window.SUV27_CONFIG.SUPABASE_KEY
);

const $ = id => document.getElementById(id);
let rooms = [];
let subjects = [];
let selectedRoomId = null;
let currentProfile = null;

function setMessage(message, isError = false) {
  $("roomMessage").textContent = message;
  $("roomMessage").style.color = isError ? "#a12626" : "#4e5e79";
}

function safeText(value) {
  return value == null || value === "" ? "–" : String(value);
}

async function startApp() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) return showLogin();

  const { data: profile, error } = await db.from("profiles")
    .select("role").eq("id", session.user.id).single();
  if (error || !profile) {
    await db.auth.signOut();
    return showLogin("Benutzerprofil konnte nicht geladen werden.");
  }
  if (!["administrator", "planner"].includes(profile.role)) {
    await db.auth.signOut();
    return showLogin("Für SUV 27 ist eine Administrator- oder Planerrolle erforderlich.");
  }
  currentProfile = profile;
  $("currentUser").textContent = session.user.email || profile.role;
  $("loginScreen").hidden = true;
  $("application").hidden = false;
  $("connectionState").textContent = "Mit SUV-Datenbank verbunden";
  await Promise.all([loadRooms(), loadSubjects()]);
}


let selectedSubjectId = null;

function setSubjectMessage(message, isError = false) {
  $("subjectMessage").textContent = message;
  $("subjectMessage").style.color = isError ? "#a12626" : "#4e5e79";
}

async function loadSubjects() {
  const { data, error } = await db.from("subjects")
    .select("id,name,short_code,long_name,department,required_room_type,color,is_active")
    .order("name");
  if (error) {
    setMessage("Fächer konnten nicht geladen werden: " + error.message, true);
    return;
  }
  subjects = data || [];
  const roomSelect = $("roomSubjects");
  const previouslySelected = new Set([...roomSelect.selectedOptions].map(option => option.value));
  roomSelect.replaceChildren();
  subjects.forEach(subject => {
    const option = document.createElement("option");
    option.value = subject.id;
    option.textContent = subject.name + (subject.short_code ? " (" + subject.short_code + ")" : "");
    option.selected = previouslySelected.has(subject.id);
    roomSelect.append(option);
  });
  if (!$("subjectsPage").hidden) await renderSubjects();
}

async function renderSubjects() {
  const { data: links, error: linksError } = await db.from("room_subjects")
    .select("subject_id,room_id");
  const linkRows = linksError ? [] : (links || []);
  const query = $("subjectSearch").value.trim().toLocaleLowerCase("de");
  const visible = subjects.filter(subject => [
    subject.name, subject.short_code, subject.long_name, subject.department
  ].some(value => String(value || "").toLocaleLowerCase("de").includes(query)));
  const tbody = $("subjectsTable");
  tbody.replaceChildren();
  if (!visible.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 8; cell.className = "empty";
    cell.textContent = query ? "Keine passenden Fächer gefunden." : "Noch keine Fächer vorhanden.";
    row.append(cell); tbody.append(row);
  }
  visible.forEach(subject => {
    const row = document.createElement("tr");
    row.className = subject.id === selectedSubjectId ? "selected" : "";
    const roomNames = linkRows.filter(link => link.subject_id === subject.id)
      .map(link => rooms.find(room => room.id === link.room_id)?.name)
      .filter(Boolean).join(", ");
    const cells = [
      subject.short_code, subject.name, subject.long_name, subject.department,
      subject.required_room_type, subject.color || "–", roomNames || "–",
      subject.is_active === false ? "Inaktiv" : "Aktiv"
    ];
    cells.forEach((value, index) => {
      const cell = document.createElement("td");
      if (index === 5 && subject.color) {
        const swatch = document.createElement("span");
        swatch.className = "color-swatch";
        swatch.style.backgroundColor = subject.color;
        cell.append(swatch, document.createTextNode(" " + subject.color));
      } else {
        cell.textContent = safeText(value);
      }
      row.append(cell);
    });
    row.addEventListener("click", () => selectSubject(subject.id));
    tbody.append(row);
  });
  $("subjectCount").textContent = visible.length + " von " + subjects.length + " Fächern";
  $("editSubjectButton").disabled = !selectedSubjectId;
  $("deleteSubjectButton").disabled = !selectedSubjectId;
}

async function updateSubjectRoomOptions(selectedIds = []) {
  const select = $("subjectRooms");
  select.replaceChildren();
  rooms.filter(room => room.is_active !== false).forEach(room => {
    select.add(new Option(room.name + (room.long_name ? " – " + room.long_name : ""), room.id));
  });
  const selected = new Set(selectedIds);
  [...select.options].forEach(option => option.selected = selected.has(option.value));
}

async function selectSubject(id) {
  selectedSubjectId = id;
  await renderSubjects();
  const subject = subjects.find(item => item.id === id);
  if (!subject) return;
  $("subjectId").value = subject.id;
  $("subjectName").value = subject.name || "";
  $("subjectShortCode").value = subject.short_code || "";
  $("subjectLongName").value = subject.long_name || "";
  $("subjectDepartment").value = subject.department || "";
  $("subjectRoomType").value = subject.required_room_type || "";
  $("subjectColor").value = /^#[0-9a-f]{6}$/i.test(subject.color || "") ? subject.color : "#2563eb";
  $("subjectActive").value = String(subject.is_active !== false);
  const { data: links } = await db.from("room_subjects").select("room_id").eq("subject_id", id);
  await updateSubjectRoomOptions((links || []).map(link => link.room_id));
  $("subjectFormTitle").textContent = "Fach " + subject.name;
  $("subjectFormMode").textContent = "Ausgewählter Datensatz";
  $("saveSubjectButton").textContent = "Änderungen speichern";
  $("cancelSubjectButton").hidden = false;
}

function resetSubjectForm(clearSelection = true) {
  $("subjectForm").reset();
  $("subjectId").value = "";
  $("subjectColor").value = "#2563eb";
  $("subjectActive").value = "true";
  $("subjectFormTitle").textContent = "Neues Fach";
  $("subjectFormMode").textContent = "Neuer Datensatz";
  $("saveSubjectButton").textContent = "Fach speichern";
  $("cancelSubjectButton").hidden = false;
  [...$("subjectRooms").options].forEach(option => option.selected = false);
  if (clearSelection) selectedSubjectId = null;
  if (clearSelection) renderSubjects();
  setSubjectMessage("");
}

$("newSubjectButton").addEventListener("click", () => resetSubjectForm());
$("cancelSubjectButton").addEventListener("click", () => resetSubjectForm());
$("editSubjectButton").addEventListener("click", () => {
  if (selectedSubjectId) selectSubject(selectedSubjectId);
});
$("subjectSearch").addEventListener("input", renderSubjects);

$("subjectForm").addEventListener("submit", async event => {
  event.preventDefault();
  const id = $("subjectId").value;
  const name = $("subjectName").value.trim();
  const shortCode = $("subjectShortCode").value.trim();
  if (!name || !shortCode) return setSubjectMessage("Fachname und Kürzel sind Pflichtfelder.", true);
  const subjectData = {
    name,
    short_code: shortCode,
    long_name: $("subjectLongName").value.trim() || null,
    department: $("subjectDepartment").value.trim() || null,
    required_room_type: $("subjectRoomType").value.trim() || null,
    color: $("subjectColor").value,
    is_active: $("subjectActive").value === "true"
  };
  $("saveSubjectButton").disabled = true;
  setSubjectMessage("Fach wird gespeichert …");
  const result = id
    ? await db.from("subjects").update(subjectData).eq("id", id).select("id").single()
    : await db.from("subjects").insert(subjectData).select("id").single();
  if (result.error) {
    $("saveSubjectButton").disabled = false;
    return setSubjectMessage("Speichern fehlgeschlagen: " + result.error.message, true);
  }
  const subjectId = result.data.id;
  const roomIds = [...$("subjectRooms").selectedOptions].map(option => option.value);
  const { error: deleteError } = await db.from("room_subjects").delete().eq("subject_id", subjectId);
  if (deleteError) {
    $("saveSubjectButton").disabled = false;
    return setSubjectMessage("Fach gespeichert, Raumzuordnungen konnten nicht aktualisiert werden: " + deleteError.message, true);
  }
  if (roomIds.length) {
    const { error: insertError } = await db.from("room_subjects")
      .insert(roomIds.map(room_id => ({ room_id, subject_id: subjectId })));
    if (insertError) {
      $("saveSubjectButton").disabled = false;
      return setSubjectMessage("Fach gespeichert, Raumzuordnungen fehlgeschlagen: " + insertError.message, true);
    }
  }
  $("saveSubjectButton").disabled = false;
  selectedSubjectId = subjectId;
  await loadSubjects();
  await selectSubject(subjectId);
  setSubjectMessage(id ? "Fach und Raumzuordnungen aktualisiert." : "Fach und Raumzuordnungen gespeichert.");
});

$("deleteSubjectButton").addEventListener("click", async () => {
  if (!selectedSubjectId) return;
  const subject = subjects.find(item => item.id === selectedSubjectId);
  if (!confirm("Fach " + (subject?.name || "") + " wirklich löschen? Bestehende Klassen- oder Raumzuordnungen können das Löschen verhindern.")) return;
  const { error } = await db.from("subjects").delete().eq("id", selectedSubjectId);
  if (error) return setSubjectMessage("Löschen fehlgeschlagen: " + error.message, true);
  selectedSubjectId = null;
  resetSubjectForm();
  await loadSubjects();
  setSubjectMessage("Fach gelöscht.");
});

function showPage(page, button) {
  