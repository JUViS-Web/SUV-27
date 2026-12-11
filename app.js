
/* Markenlogo folgt ausschließlich dem in SUV 27 gesetzten App-Designmodus.
   Die spätere Designauswahl setzt document.documentElement.dataset.theme auf "light" oder "dark". */
function applySUV27BrandTheme() {
  const root = document.documentElement;
  const app = document.getElementById("application");
  const theme = root.dataset.theme || app?.dataset.theme || document.body.dataset.theme || "light";
  const dark = theme === "dark";
  const logo = dark ? "assets/suv27-logo-dark.svg" : "assets/suv27-logo-light.svg";
  document.querySelectorAll("[data-suv-logo]").forEach(image => {
    if (!image.src.endsWith(logo)) image.src = logo;
  });
  const favicon = document.getElementById("suv27Favicon");
  if (favicon) favicon.href = logo;
}

// Zentrale Schnittstelle für die künftig integrierte Auswahl unter "App-Aussehen".
window.setSUV27Theme = theme => {
  document.documentElement.dataset.theme = theme === "dark" ? "dark" : "light";
  applySUV27BrandTheme();
};

applySUV27BrandTheme();
new MutationObserver(applySUV27BrandTheme).observe(document.documentElement, {
  attributes: true, attributeFilter: ["data-theme"]
});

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
  const { data: { session }, error: sessionError } = await db.auth.getSession();
  if (sessionError) return showLogin("Sitzung konnte nicht geprüft werden: " + sessionError.message);
  if (!session) return showLogin();

  // Ein fehlendes oder nicht lesbares Profil ist kein fehlgeschlagener Login.
  // Die Auth-Sitzung bleibt erhalten, damit der eigentliche Fehler sichtbar bleibt.
  const { data: profile, error: profileError } = await db.from("profiles")
    .select("role").eq("id", session.user.id).maybeSingle();

  if (profileError) {
    return showLogin("Anmeldung erfolgreich, aber das Benutzerprofil ist nicht lesbar: " + profileError.message);
  }
  if (!profile) {
    return showLogin("Anmeldung erfolgreich. Für dieses Konto fehlt noch ein SUV-Profil. Bitte die Administration kontaktieren.");
  }
  if (!["administrator", "planner"].includes(profile.role)) {
    return showLogin("Anmeldung erfolgreich, aber diesem Konto fehlt die erforderliche Administrator- oder Planerrolle.");
  }

  currentProfile = profile;
  $("currentUser").textContent = session.user.email || profile.role;
  $("loginScreen").hidden = true;
  $("application").hidden = false;
  $("connectionState").textContent = "Mit SUV-Datenbank verbunden";
  await loadRooms();
  await loadSubjects();
  await loadTeachers();
  await loadClasses();
  await loadTeaching();
}

function showLogin(message = "") {
  $("loginScreen").hidden = false;
  $("application").hidden = true;
  $("loginMessage").textContent = message;
}

$("loginForm").addEventListener("submit", async event => {
  event.preventDefault();
  $("loginMessage").textContent = "Anmeldung läuft …";
  const { error } = await db.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value
  });
  if (error) return showLogin(error.message);
  await startApp();
});

$("logoutButton").addEventListener("click", async () => {
  await db.auth.signOut();
  showLogin();
});

async function loadSubjects() {
  const { data, error } = await db.from("subjects")
    .select("id,name,short_code").order("name");
  if (error) {
    setMessage("Fächer konnten nicht geladen werden: " + error.message, true);
    return;
  }
  subjects = data || [];
  const select = $("roomSubjects");
  select.replaceChildren();
  subjects.forEach(subject => {
    const option = document.createElement("option");
    option.value = subject.id;
    option.textContent = subject.name + (subject.short_code ? " (" + subject.short_code + ")" : "");
    select.append(option);
  });
}

async function loadRooms() {
  $("roomsTable").innerHTML = '<tr><td colspan="8" class="empty">Räume werden geladen …</td></tr>';
  const { data, error } = await db.from("rooms")
    .select("*, fallback_room:rooms!rooms_fallback_room_id_fkey(id,name)")
    .order("name");
  if (error) {
    // Kompatibilitätsfallback, falls die neue Schemaerweiterung noch nicht eingespielt wurde.
    const legacy = await db.from("rooms").select("*").order("name");
    if (legacy.error) {
      $("roomsTable").innerHTML = '<tr><td colspan="8" class="empty">Fehler: ' + safeText(legacy.error.message) + '</td></tr>';
      return;
    }
    rooms = legacy.data || [];
    $("connectionState").textContent = "Datenbank verbunden – Raum-Erweiterung noch nicht vollständig eingerichtet";
  } else {
    rooms = data || [];
  }
  renderRooms();
  updateFallbackOptions();
}

function renderRooms() {
  const query = $("roomSearch").value.trim().toLocaleLowerCase("de");
  const visible = rooms.filter(room => [
    room.name, room.long_name, room.room_type, room.building, room.external_name
  ].some(value => String(value || "").toLocaleLowerCase("de").includes(query)));
  const tbody = $("roomsTable");
  tbody.replaceChildren();
  if (!visible.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 8; cell.className = "empty";
    cell.textContent = query ? "Keine passenden Räume gefunden." : "Noch keine Räume vorhanden.";
    row.append(cell); tbody.append(row);
  }
  visible.forEach(room => {
    const row = document.createElement("tr");
    row.className = room.id === selectedRoomId ? "selected" : "";
    const fallback = room.fallback_room?.name || rooms.find(item => item.id === room.fallback_room_id)?.name;
    [room.name, room.long_name, room.room_type, room.capacity, room.building, fallback, room.weighting, room.is_active === false ? "Inaktiv" : "Aktiv"].forEach(value => {
      const cell = document.createElement("td");
      cell.textContent = safeText(value);
      row.append(cell);
    });
    row.addEventListener("click", () => selectRoom(room.id));
    tbody.append(row);
  });
  $("roomCount").textContent = visible.length + " von " + rooms.length + " Räumen";
  const hasSelection = Boolean(selectedRoomId);
  $("editRoomButton").disabled = !hasSelection;
  $("deleteRoomButton").disabled = !hasSelection;
}

async function updateFallbackOptions(excludeId = $("roomId").value) {
  const select = $("roomFallback");
  const previous = select.value;
  select.replaceChildren(new Option("Kein Ausweichraum", ""));
  rooms.filter(room => room.id !== excludeId).forEach(room => {
    select.add(new Option(room.name, room.id));
  });
  if ([...select.options].some(option => option.value === previous)) select.value = previous;
}

async function selectRoom(id) {
  selectedRoomId = id;
  renderRooms();
  const room = rooms.find(item => item.id === id);
  if (room) await fillForm(room);
}

async function fillForm(room) {
  resetForm(false);
  $("roomId").value = room.id;
  $("roomName").value = room.name || "";
  $("roomLongName").value = room.long_name || "";
  $("roomType").value = room.room_type || "";
  $("roomCapacity").value = room.capacity ?? "";
  $("roomBuilding").value = room.building || "";
  $("roomFallback").value = room.fallback_room_id || "";
  $("roomWeight").value = String(room.weighting ?? 2);
  $("roomDepartment").value = room.department || "";
  $("roomCorridors").value = room.corridors || "";
  $("roomExternalName").value = room.external_name || "";
  $("roomDislocated").value = String(Boolean(room.is_dislocated));
  $("roomActive").value = String(room.is_active !== false);
  (room.equipment || []).forEach(item => {
    const checkbox = [...$("equipmentOptions").querySelectorAll("input")].find(input => input.value === item);
    if (checkbox) checkbox.checked = true;
  });
  $("formTitle").textContent = "Raum " + room.name;
  $("formMode").textContent = "Ausgewählter Datensatz";
  $("saveRoomButton").textContent = "Änderungen speichern";
  $("cancelRoomButton").hidden = false;
  await updateFallbackOptions(room.id);
  const { data: links, error } = await db.from("room_subjects")
    .select("subject_id").eq("room_id", room.id);
  if (!error) {
    const selected = new Set((links || []).map(link => link.subject_id));
    [...$("roomSubjects").options].forEach(option => option.selected = selected.has(option.value));
  }
}

function resetForm(clearSelection = true) {
  $("roomForm").reset();
  $("roomId").value = "";
  $("formTitle").textContent = "Neuer Raum";
  $("formMode").textContent = "Neuer Datensatz";
  $("saveRoomButton").textContent = "Raum speichern";
  $("cancelRoomButton").hidden = false;
  $("roomWeight").value = "4";
  $("roomSubjects").selectedIndex = -1;
  $("equipmentOptions").querySelectorAll("input").forEach(input => input.checked = false);
  if (clearSelection) selectedRoomId = null;
  if (clearSelection) renderRooms();
  updateFallbackOptions("");
  setMessage("");
}

$("newRoomButton").addEventListener("click", () => resetForm());
$("cancelRoomButton").addEventListener("click", () => resetForm());
$("editRoomButton").addEventListener("click", () => {
  if (selectedRoomId) selectRoom(selectedRoomId);
});
$("roomSearch").addEventListener("input", renderRooms);

$("roomForm").addEventListener("submit", async event => {
  event.preventDefault();
  const id = $("roomId").value;
  const capacityValue = $("roomCapacity").value;
  const fallbackId = $("roomFallback").value || null;
  if (fallbackId && fallbackId === id) return setMessage("Ein Raum kann nicht sich selbst als Ausweichraum haben.", true);
  const roomData = {
    name: $("roomName").value.trim(),
    long_name: $("roomLongName").value.trim() || null,
    room_type: $("roomType").value.trim(),
    capacity: capacityValue ? Number(capacityValue) : null,
    building: $("roomBuilding").value.trim() || null,
    fallback_room_id: fallbackId,
    weighting: Number($("roomWeight").value),
    department: $("roomDepartment").value.trim() || null,
    corridors: $("roomCorridors").value.trim() || null,
    external_name: $("roomExternalName").value.trim() || null,
    is_dislocated: $("roomDislocated").value === "true",
    is_active: $("roomActive").value === "true",
    equipment: [...$("equipmentOptions").querySelectorAll("input:checked")].map(input => input.value)
  };
  if (!roomData.name || !roomData.room_type) return setMessage("Name und Raumart sind Pflichtfelder.", true);
  if (![1,2,3,4].includes(roomData.weighting)) return setMessage("Die Raumgewichtung muss zwischen 1 und 4 liegen.", true);
  $("saveRoomButton").disabled = true;
  setMessage("Raum wird gespeichert …");
  let result = id
    ? await db.from("rooms").update(roomData).eq("id", id).select("id").single()
    : await db.from("rooms").insert(roomData).select("id").single();
  if (result.error) {
    $("saveRoomButton").disabled = false;
    setMessage("Speichern fehlgeschlagen: " + result.error.message, true);
    return;
  }
  const roomId = result.data.id;
  const subjectIds = [...$("roomSubjects").selectedOptions].map(option => option.value);
  const { error: deleteError } = await db.from("room_subjects").delete().eq("room_id", roomId);
  if (deleteError) {
    $("saveRoomButton").disabled = false;
    setMessage("Raum gespeichert, Fachzuordnungen konnten aber nicht aktualisiert werden: " + deleteError.message, true);
    await loadRooms();
    return;
  }
  if (subjectIds.length) {
    const { error: insertError } = await db.from("room_subjects")
      .insert(subjectIds.map(subject_id => ({ room_id: roomId, subject_id })));
    if (insertError) {
      $("saveRoomButton").disabled = false;
      setMessage("Raum gespeichert, Fachzuordnungen fehlgeschlagen: " + insertError.message, true);
      await loadRooms();
      return;
    }
  }
  $("saveRoomButton").disabled = false;
  selectedRoomId = roomId;
  await loadRooms();
  const saved = rooms.find(room => room.id === roomId);
  if (saved) await fillForm(saved);
  setMessage(id ? "Raum und Fachzuordnungen aktualisiert." : "Raum und Fachzuordnungen gespeichert.");
});

$("deleteRoomButton").addEventListener("click", async () => {
  if (!selectedRoomId) return;
  const room = rooms.find(item => item.id === selectedRoomId);
  if (!confirm("Raum " + (room?.name || "") + " wirklich löschen? Bereits verplante Unterrichtsstunden können das Löschen verhindern.")) return;
  const { error } = await db.from("rooms").delete().eq("id", selectedRoomId);
  if (error) return setMessage("Löschen fehlgeschlagen: " + error.message, true);
  selectedRoomId = null;
  resetForm();
  await loadRooms();
  setMessage("Raum gelöscht.");
});


let selectedSubjectId = null;
function setSubjectMessage(message, isError = false) {
  $("subjectMessage").textContent = message;
  $("subjectMessage").style.color = isError ? "#a12626" : "#4e5e79";
}
async function loadSubjects() {
  const { data, error } = await db.from("subjects").select("id,name,short_code,long_name,department,required_room_type,color,is_active").order("name");
  if (error) return setMessage("Fächer konnten nicht geladen werden: " + error.message, true);
  subjects = data || [];
  const select = $("roomSubjects");
  const selectedIds = new Set([...select.selectedOptions].map(option => option.value));
  select.replaceChildren();
  subjects.forEach(subject => {
    const option = new Option(subject.name + (subject.short_code ? " (" + subject.short_code + ")" : ""), subject.id);
    option.selected = selectedIds.has(subject.id);
    select.add(option);
  });
  if (!$("subjectsPage").hidden) await renderSubjects();
}
async function renderSubjects() {
  const { data: links, error } = await db.from("room_subjects").select("subject_id,room_id");
  const linkRows = error ? [] : (links || []);
  const query = $("subjectSearch").value.trim().toLocaleLowerCase("de");
  const visible = subjects.filter(s => [s.name,s.short_code,s.long_name,s.department].some(v => String(v || "").toLocaleLowerCase("de").includes(query)));
  const tbody = $("subjectsTable"); tbody.replaceChildren();
  if (!visible.length) {
    const row=document.createElement("tr"), cell=document.createElement("td");
    cell.colSpan=8; cell.className="empty"; cell.textContent=query?"Keine passenden Fächer gefunden.":"Noch keine Fächer vorhanden.";
    row.append(cell); tbody.append(row);
  }
  visible.forEach(subject => {
    const row=document.createElement("tr"); row.className=subject.id===selectedSubjectId?"selected":"";
    const roomNames=linkRows.filter(x=>x.subject_id===subject.id).map(x=>rooms.find(r=>r.id===x.room_id)?.name).filter(Boolean).join(", ");
    const values=[subject.short_code,subject.name,subject.long_name,subject.department,subject.required_room_type,subject.color||"–",roomNames||"–",subject.is_active===false?"Inaktiv":"Aktiv"];
    values.forEach((value,index)=>{
      const cell=document.createElement("td");
      if(index===5 && subject.color){const swatch=document.createElement("span");swatch.className="color-swatch";swatch.style.backgroundColor=subject.color;cell.append(swatch,document.createTextNode(" "+subject.color));}
      else cell.textContent=safeText(value);
      row.append(cell);
    });
    row.addEventListener("click",()=>selectSubject(subject.id)); tbody.append(row);
  });
  $("subjectCount").textContent=visible.length+" von "+subjects.length+" Fächern";
  $("editSubjectButton").disabled=!selectedSubjectId; $("deleteSubjectButton").disabled=!selectedSubjectId;
}
async function updateSubjectRoomOptions(selectedIds=[]) {
  const select=$("subjectRooms"); select.replaceChildren();
  rooms.filter(r=>r.is_active!==false).forEach(r=>select.add(new Option(r.name+(r.long_name?" – "+r.long_name:""),r.id)));
  const selected=new Set(selectedIds); [...select.options].forEach(o=>o.selected=selected.has(o.value));
}
async function selectSubject(id) {
  selectedSubjectId=id; await renderSubjects();
  const s=subjects.find(x=>x.id===id); if(!s)return;
  $("subjectId").value=s.id; $("subjectName").value=s.name||""; $("subjectShortCode").value=s.short_code||"";
  $("subjectLongName").value=s.long_name||""; $("subjectDepartment").value=s.department||"";
  $("subjectRoomType").value=s.required_room_type||""; $("subjectColor").value=/^#[0-9a-f]{6}$/i.test(s.color||"")?s.color:"#2563eb";
  $("subjectActive").value=String(s.is_active!==false);
  const {data:links,error}=await db.from("room_subjects").select("room_id").eq("subject_id",id);
  if(error)return setSubjectMessage("Raumzuordnungen konnten nicht geladen werden: "+error.message,true);
  await updateSubjectRoomOptions((links||[]).map(x=>x.room_id));
  $("subjectFormTitle").textContent="Fach "+s.name; $("subjectFormMode").textContent="Ausgewählter Datensatz";
  $("saveSubjectButton").textContent="Änderungen speichern"; $("cancelSubjectButton").hidden=false;
}
function resetSubjectForm(clearSelection=true) {
  $("subjectForm").reset(); $("subjectId").value=""; $("subjectColor").value="#2563eb"; $("subjectActive").value="true";
  $("subjectFormTitle").textContent="Neues Fach"; $("subjectFormMode").textContent="Neuer Datensatz";
  $("saveSubjectButton").textContent="Fach speichern"; $("cancelSubjectButton").hidden=false;
  [...$("subjectRooms").options].forEach(o=>o.selected=false);
  if(clearSelection)selectedSubjectId=null; if(clearSelection)renderSubjects(); setSubjectMessage("");
}
$("newSubjectButton").addEventListener("click",()=>resetSubjectForm());
$("cancelSubjectButton").addEventListener("click",()=>resetSubjectForm());
$("editSubjectButton").addEventListener("click",()=>{if(selectedSubjectId)selectSubject(selectedSubjectId);});
$("subjectSearch").addEventListener("input",renderSubjects);
$("subjectForm").addEventListener("submit",async event=>{
  event.preventDefault(); const id=$("subjectId").value, name=$("subjectName").value.trim(), short_code=$("subjectShortCode").value.trim();
  if(!name||!short_code)return setSubjectMessage("Fachname und Kürzel sind Pflichtfelder.",true);
  const payload={name,short_code,long_name:$("subjectLongName").value.trim()||null,department:$("subjectDepartment").value.trim()||null,required_room_type:$("subjectRoomType").value.trim()||null,color:$("subjectColor").value,is_active:$("subjectActive").value==="true"};
  $("saveSubjectButton").disabled=true; setSubjectMessage("Fach wird gespeichert …");
  const result=id?await db.from("subjects").update(payload).eq("id",id).select("id").single():await db.from("subjects").insert(payload).select("id").single();
  if(result.error){$("saveSubjectButton").disabled=false;return setSubjectMessage("Speichern fehlgeschlagen: "+result.error.message,true);}
  const subjectId=result.data.id, roomIds=[...$("subjectRooms").selectedOptions].map(o=>o.value);
  const {error:delError}=await db.from("room_subjects").delete().eq("subject_id",subjectId);
  if(delError){$("saveSubjectButton").disabled=false;return setSubjectMessage("Fach gespeichert, Raumzuordnungen konnten nicht aktualisiert werden: "+delError.message,true);}
  if(roomIds.length){const {error}=await db.from("room_subjects").insert(roomIds.map(room_id=>({room_id,subject_id:subjectId})));if(error){$("saveSubjectButton").disabled=false;return setSubjectMessage("Fach gespeichert, Raumzuordnungen fehlgeschlagen: "+error.message,true);}}
  $("saveSubjectButton").disabled=false; selectedSubjectId=subjectId; await loadSubjects(); await selectSubject(subjectId);
  setSubjectMessage(id?"Fach und Raumzuordnungen aktualisiert.":"Fach und Raumzuordnungen gespeichert.");
});
$("deleteSubjectButton").addEventListener("click",async()=>{
  if(!selectedSubjectId)return; const s=subjects.find(x=>x.id===selectedSubjectId);
  if(!confirm("Fach "+(s?.name||"")+" wirklich löschen? Bestehende Klassen- oder Raumzuordnungen können das Löschen verhindern."))return;
  const {error}=await db.from("subjects").delete().eq("id",selectedSubjectId);
  if(error)return setSubjectMessage("Löschen fehlgeschlagen: "+error.message,true);
  selectedSubjectId=null; resetSubjectForm(); await loadSubjects(); setSubjectMessage("Fach gelöscht.");
});


let classes = [];
let gradeLevels = [];
let schoolYears = [];
let selectedClassId = null;

function setClassMessage(message, isError = false) {
  $("classMessage").textContent = message;
  $("classMessage").style.color = isError ? "#a12626" : "#4e5e79";
}

async function loadClasses() {
  const [classResult, gradeResult, yearResult] = await Promise.all([
    db.from("classes")
      .select("id,name,long_name,school_year_id,grade_level_id,room_id,main_hours_per_day,max_daily_hours,lunch_break,student_count,grade_level:grade_levels(name,sort_order),school_year:school_years(name),room:rooms(name)")
      .order("name"),
    db.from("grade_levels").select("id,name,sort_order").order("sort_order"),
    db.from("school_years").select("id,name,start_date,end_date,is_active").order("start_date", { ascending: false })
  ]);
  if (gradeResult.error) return setClassMessage("Jahrgangsstufen konnten nicht geladen werden: " + gradeResult.error.message, true);
  if (yearResult.error) return setClassMessage("Schuljahre konnten nicht geladen werden: " + yearResult.error.message, true);
  if (classResult.error) return setClassMessage("Klassen konnten nicht geladen werden: " + classResult.error.message, true);
  gradeLevels = gradeResult.data || [];
  schoolYears = yearResult.data || [];
  classes = classResult.data || [];
  updateClassOptions();
  if (!$("classesPage").hidden) renderClasses();
}

function updateClassOptions() {
  const gradeSelect = $("classGrade");
  const yearSelect = $("classSchoolYear");
  const roomSelect = $("classRoom");
  const selectedGrade = gradeSelect.value;
  const selectedYear = yearSelect.value;
  const selectedRoom = roomSelect.value;
  gradeSelect.replaceChildren(new Option("Jahrgang auswählen …", ""));
  gradeLevels.forEach(item => gradeSelect.add(new Option(item.name, item.id)));
  yearSelect.replaceChildren(new Option("Schuljahr auswählen …", ""));
  schoolYears.forEach(item => yearSelect.add(new Option(item.name + (item.is_active ? " (aktiv)" : ""), item.id)));
  roomSelect.replaceChildren(new Option("Kein Klassenraum", ""));
  rooms.filter(item => item.is_active !== false).forEach(item => roomSelect.add(new Option(item.name + (item.long_name ? " – " + item.long_name : ""), item.id)));
  if ([...gradeSelect.options].some(o => o.value === selectedGrade)) gradeSelect.value = selectedGrade;
  if ([...yearSelect.options].some(o => o.value === selectedYear)) yearSelect.value = selectedYear;
  else yearSelect.value = schoolYears.find(item => item.is_active)?.id || "";
  if ([...roomSelect.options].some(o => o.value === selectedRoom)) roomSelect.value = selectedRoom;
}

function renderClasses() {
  const query = $("classSearch").value.trim().toLocaleLowerCase("de");
  const visible = classes.filter(item => [
    item.name, item.long_name, item.grade_level?.name, item.school_year?.name, item.room?.name
  ].some(value => String(value || "").toLocaleLowerCase("de").includes(query)));
  const tbody = $("classesTable");
  tbody.replaceChildren();
  if (!visible.length) {
    const row = document.createElement("tr"), cell = document.createElement("td");
    cell.colSpan = 8; cell.className = "empty";
    cell.textContent = query ? "Keine passenden Klassen gefunden." : "Noch keine Klassen vorhanden.";
    row.append(cell); tbody.append(row);
  }
  visible.forEach(item => {
    const row = document.createElement("tr");
    row.className = item.id === selectedClassId ? "selected" : "";
    const values = [
      item.name, item.long_name, item.grade_level?.name, item.school_year?.name,
      item.room?.name || "–", item.main_hours_per_day ?? "–",
      item.max_daily_hours ?? "–", item.lunch_break ? "Ja" : "Nein"
    ];
    values.forEach(value => {
      const cell = document.createElement("td");
      cell.textContent = safeText(value);
      row.append(cell);
    });
    row.addEventListener("click", () => selectClass(item.id));
    tbody.append(row);
  });
  $("classCount").textContent = visible.length + " von " + classes.length + " Klassen";
  $("editClassButton").disabled = !selectedClassId;
  $("deleteClassButton").disabled = !selectedClassId;
}

function selectClass(id) {
  selectedClassId = id;
  renderClasses();
  const item = classes.find(entry => entry.id === id);
  if (!item) return;
  $("classId").value = item.id;
  $("className").value = item.name || "";
  $("classLongName").value = item.long_name || "";
  $("classGrade").value = item.grade_level_id || "";
  $("classSchoolYear").value = item.school_year_id || "";
  $("classRoom").value = item.room_id || "";
  $("classMainHours").value = item.main_hours_per_day ?? "";
  $("classDailyHours").value = item.max_daily_hours ?? "";
  $("classLunchBreak").value = String(Boolean(item.lunch_break));
  $("classFormTitle").textContent = "Klasse " + item.name;
  $("classFormMode").textContent = "Ausgewählter Datensatz";
  $("saveClassButton").textContent = "Änderungen speichern";
  $("cancelClassButton").hidden = false;
}

function resetClassForm(clearSelection = true) {
  $("classForm").reset();
  $("classId").value = "";
  $("classFormTitle").textContent = "Neue Klasse";
  $("classFormMode").textContent = "Neuer Datensatz";
  $("saveClassButton").textContent = "Klasse speichern";
  $("cancelClassButton").hidden = false;
  updateClassOptions();
  $("classMainHours").value = "";
  $("classDailyHours").value = "";
  $("classLunchBreak").value = "false";
  if (clearSelection) selectedClassId = null;
  if (clearSelection) renderClasses();
  setClassMessage("");
}

$("newClassButton").addEventListener("click", () => resetClassForm());
$("cancelClassButton").addEventListener("click", () => resetClassForm());
$("editClassButton").addEventListener("click", () => { if (selectedClassId) selectClass(selectedClassId); });
$("classSearch").addEventListener("input", renderClasses);

$("classForm").addEventListener("submit", async event => {
  event.preventDefault();
  const id = $("classId").value;
  const name = $("className").value.trim();
  const grade_level_id = $("classGrade").value;
  const school_year_id = $("classSchoolYear").value;
  const mainValue = $("classMainHours").value;
  const dailyValue = $("classDailyHours").value;
  if (!name) return setClassMessage("Das Klassenkürzel ist ein Pflichtfeld.", true);
  if (!grade_level_id || !school_year_id) return setClassMessage("Jahrgangsstufe und Schuljahr müssen ausgewählt werden.", true);
  if (mainValue && (!Number.isInteger(Number(mainValue)) || Number(mainValue) < 1)) return setClassMessage("Haupt/Tag muss eine positive ganze Zahl sein.", true);
  if (dailyValue && (!Number.isInteger(Number(dailyValue)) || Number(dailyValue) < 1)) return setClassMessage("Std./Tag muss eine positive ganze Zahl sein.", true);
  const payload = {
    name,
    long_name: $("classLongName").value.trim() || null,
    grade_level_id,
    school_year_id,
    room_id: $("classRoom").value || null,
    main_hours_per_day: mainValue ? Number(mainValue) : null,
    max_daily_hours: dailyValue ? Number(dailyValue) : null,
    lunch_break: $("classLunchBreak").value === "true"
  };
  $("saveClassButton").disabled = true;
  setClassMessage("Klasse wird gespeichert …");
  const result = id
    ? await db.from("classes").update(payload).eq("id", id).select("id").single()
    : await db.from("classes").insert(payload).select("id").single();
  $("saveClassButton").disabled = false;
  if (result.error) return setClassMessage("Speichern fehlgeschlagen: " + result.error.message, true);
  selectedClassId = result.data.id;
  await loadClasses();
  selectClass(selectedClassId);
  setClassMessage(id ? "Klasse aktualisiert." : "Klasse gespeichert.");
});

$("deleteClassButton").addEventListener("click", async () => {
  if (!selectedClassId) return;
  const item = classes.find(entry => entry.id === selectedClassId);
  if (!confirm("Klasse " + (item?.name || "") + " wirklich löschen? Bestehende Stundenplan- oder Fachzuordnungen können das Löschen verhindern.")) return;
  const { error } = await db.from("classes").delete().eq("id", selectedClassId);
  if (error) return setClassMessage("Löschen fehlgeschlagen: " + error.message, true);
  selectedClassId = null;
  resetClassForm();
  await loadClasses();
  setClassMessage("Klasse gelöscht.");
});

let teachers = [];
let selectedTeacherId = null;

function setTeacherMessage(message, isError = false) {
  $("teacherMessage").textContent = message;
  $("teacherMessage").style.color = isError ? "#a12626" : "#4e5e79";
}

async function loadTeachers() {
  const { data, error } = await db.from("teachers")
    .select("id,first_name,last_name,short_code,weekly_required_hours,is_active,room_id,free_periods_target,max_daily_hours,lunch_break")
    .order("last_name").order("first_name");
  if (error) {
    setTeacherMessage("Lehrkräfte konnten nicht geladen werden: " + error.message, true);
    return;
  }
  teachers = data || [];
  updateTeacherRoomOptions();
  if (!$("teachersPage").hidden) renderTeachers();
}

function updateTeacherRoomOptions(selectedId = "") {
  const select = $("teacherRoom");
  const current = selectedId || select.value;
  select.replaceChildren(new Option("Kein Stammraum", ""));
  rooms.filter(room => room.is_active !== false).forEach(room => {
    select.add(new Option(room.name + (room.long_name ? " – " + room.long_name : ""), room.id));
  });
  select.value = current;
}

function renderTeachers() {
  const query = $("teacherSearch").value.trim().toLocaleLowerCase("de");
  const visible = teachers.filter(teacher => {
    const roomName = rooms.find(room => room.id === teacher.room_id)?.name || "";
    return [teacher.first_name,teacher.last_name,teacher.short_code,roomName]
      .some(value => String(value || "").toLocaleLowerCase("de").includes(query));
  });
  const tbody = $("teachersTable");
  tbody.replaceChildren();
  if (!visible.length) {
    const row=document.createElement("tr"), cell=document.createElement("td");
    cell.colSpan=9; cell.className="empty";
    cell.textContent=query?"Keine passenden Lehrkräfte gefunden.":"Noch keine Lehrkräfte vorhanden.";
    row.append(cell); tbody.append(row);
  }
  visible.forEach(teacher => {
    const row=document.createElement("tr");
    row.className=teacher.id===selectedTeacherId?"selected":"";
    const roomName=rooms.find(room=>room.id===teacher.room_id)?.name || "–";
    const values=[teacher.short_code,teacher.first_name,teacher.last_name,roomName,
      teacher.weekly_required_hours,teacher.free_periods_target,teacher.max_daily_hours ?? "–",
      teacher.lunch_break?"Ja":"Nein",teacher.is_active===false?"Inaktiv":"Aktiv"];
    values.forEach(value=>{const cell=document.createElement("td");cell.textContent=safeText(value);row.append(cell);});
    row.addEventListener("click",()=>selectTeacher(teacher.id));
    tbody.append(row);
  });
  $("teacherCount").textContent=visible.length+" von "+teachers.length+" Lehrkräften";
  $("editTeacherButton").disabled=!selectedTeacherId;
  $("deleteTeacherButton").disabled=!selectedTeacherId;
}

function selectTeacher(id) {
  selectedTeacherId=id;
  renderTeachers();
  const teacher=teachers.find(item=>item.id===id);
  if(!teacher)return;
  $("teacherId").value=teacher.id;
  $("teacherFirstName").value=teacher.first_name||"";
  $("teacherLastName").value=teacher.last_name||"";
  $("teacherShortCode").value=teacher.short_code||"";
  $("teacherWeeklyHours").value=teacher.weekly_required_hours ?? 0;
  $("teacherRoom").value=teacher.room_id||"";
  $("teacherFreePeriods").value=teacher.free_periods_target ?? 0;
  $("teacherMaxDailyHours").value=teacher.max_daily_hours ?? "";
  $("teacherLunchBreak").value=String(Boolean(teacher.lunch_break));
  $("teacherActive").value=String(teacher.is_active!==false);
  $("teacherFormTitle").textContent="Lehrkraft "+teacher.short_code;
  $("teacherFormMode").textContent="Ausgewählter Datensatz";
  $("saveTeacherButton").textContent="Änderungen speichern";
  $("cancelTeacherButton").hidden=false;
}

function resetTeacherForm(clearSelection=true) {
  $("teacherForm").reset();
  $("teacherId").value="";
  $("teacherWeeklyHours").value="0";
  $("teacherFreePeriods").value="0";
  $("teacherFormTitle").textContent="Neue Lehrkraft";
  $("teacherFormMode").textContent="Neuer Datensatz";
  $("saveTeacherButton").textContent="Lehrkraft speichern";
  $("cancelTeacherButton").hidden=false;
  updateTeacherRoomOptions("");
  if(clearSelection)selectedTeacherId=null;
  if(clearSelection)renderTeachers();
  setTeacherMessage("");
}

$("newTeacherButton").addEventListener("click",()=>resetTeacherForm());
$("cancelTeacherButton").addEventListener("click",()=>resetTeacherForm());
$("editTeacherButton").addEventListener("click",()=>{if(selectedTeacherId)selectTeacher(selectedTeacherId);});
$("teacherSearch").addEventListener("input",renderTeachers);

$("teacherForm").addEventListener("submit",async event=>{
  event.preventDefault();
  const id=$("teacherId").value;
  const first_name=$("teacherFirstName").value.trim();
  const last_name=$("teacherLastName").value.trim();
  const short_code=$("teacherShortCode").value.trim();
  const weekly_required_hours=Number($("teacherWeeklyHours").value);
  const free_periods_target=Number($("teacherFreePeriods").value);
  const maxDaily=$("teacherMaxDailyHours").value;
  if(!first_name||!last_name||!short_code)return setTeacherMessage("Vorname, Nachname und Kürzel sind Pflichtfelder.",true);
  if(!Number.isFinite(weekly_required_hours)||weekly_required_hours<0)return setTeacherMessage("Die Wochenstunden müssen mindestens 0 betragen.",true);
  if(!Number.isInteger(free_periods_target)||free_periods_target<0)return setTeacherMessage("Die Soll-Hohlstunden müssen eine ganze Zahl ab 0 sein.",true);
  if(maxDaily && (!Number.isInteger(Number(maxDaily))||Number(maxDaily)<1))return setTeacherMessage("Std./Tag muss eine positive ganze Zahl sein.",true);
  const payload={
    first_name,last_name,short_code,weekly_required_hours,
    room_id:$("teacherRoom").value||null,
    free_periods_target,
    max_daily_hours:maxDaily?Number(maxDaily):null,
    lunch_break:$("teacherLunchBreak").value==="true",
    is_active:$("teacherActive").value==="true"
  };
  $("saveTeacherButton").disabled=true;
  setTeacherMessage("Lehrkraft wird gespeichert …");
  const result=id
    ?await db.from("teachers").update(payload).eq("id",id).select("id").single()
    :await db.from("teachers").insert(payload).select("id").single();
  $("saveTeacherButton").disabled=false;
  if(result.error)return setTeacherMessage("Speichern fehlgeschlagen: "+result.error.message,true);
  selectedTeacherId=result.data.id;
  await loadTeachers();
  selectTeacher(selectedTeacherId);
  setTeacherMessage(id?"Lehrkraft aktualisiert.":"Lehrkraft gespeichert.");
});

$("deleteTeacherButton").addEventListener("click",async()=>{
  if(!selectedTeacherId)return;
  const teacher=teachers.find(item=>item.id===selectedTeacherId);
  if(!confirm("Lehrkraft "+(teacher?.short_code||"")+" wirklich löschen? Bestehende Stundenplan- oder Fachzuordnungen können das Löschen verhindern."))return;
  const {error}=await db.from("teachers").delete().eq("id",selectedTeacherId);
  if(error)return setTeacherMessage("Löschen fehlgeschlagen: "+error.message,true);
  selectedTeacherId=null;
  resetTeacherForm();
  await loadTeachers();
  setTeacherMessage("Lehrkraft gelöscht.");
});


let teachingGroups=[], teachingClasses=[], teachingCourses=[], teachingSlots=[], distributionTeachingEntries=[], distributionGroupLinks=[], selectedTeachingId=null, selectedDistributionId=null, selectedTeachingIds=new Set(), selectedDistributionIds=new Set();
let parallelGroups=[], parallelMembers=[];
let teachingGroupRooms=[], classRoomLinks=[];
function setTeachingMessage(message,isError=false){$("teachingMessage").textContent=message;$("teachingMessage").style.color=isError?"#a12626":"#4e5e79";if(window.__teachingInlineStatus){window.__teachingInlineStatus.textContent=message;window.__teachingInlineStatus.style.color=isError?"#a12626":"";window.__teachingInlineStatus.dataset.saving="0";}}
function teachingClassLabel(c){return c.name+(c.grade_level?.name?" · Jg. "+c.grade_level.name:"");}
function updateTeachingClassFilter(preferred){
 const el=$("teachingClassFilter"),old=preferred||el.value;el.replaceChildren(new Option("Klasse auswählen …",""));
 const ordered=[...classes].sort((a,b)=>(a.grade_level?.sort_order??99)-(b.grade_level?.sort_order??99)||a.name.localeCompare(b.name,"de"));
 ordered.forEach(c=>el.add(new Option(teachingClassLabel(c),c.id)));el.add(new Option("Nicht zugeordnet","__unassigned__"));
 if(old&&[...el.options].some(o=>o.value===old))el.value=old;else{const active=ordered.find(c=>c.school_year_id===schoolYears.find(y=>y.is_active)?.id)||ordered[0];el.value=active?.id||"__unassigned__";}
}
function updateTeachingFormOptions(sel={}){
 const cls=$("teachingClass"),oldClasses=sel.classIds??[...cls.selectedOptions].map(x=>x.value);cls.replaceChildren();
 [...classes].sort((a,b)=>(a.grade_level?.sort_order??99)-(b.grade_level?.sort_order??99)||a.name.localeCompare(b.name,"de")).forEach(c=>cls.add(new Option(teachingClassLabel(c),c.id)));
 [...cls.options].forEach(o=>o.selected=oldClasses.includes(o.value));
 const sub=$("teachingSubject"),oldSub=sel.subjectId??sub.value;sub.replaceChildren(new Option("Fach auswählen …",""));
 subjects.filter(x=>x.is_active!==false).forEach(x=>sub.add(new Option(x.name+(x.short_code?" ("+x.short_code+")":""),x.id)));if(oldSub)sub.value=oldSub;
 const ts=$("teachingTeachers"),oldTs=sel.teacherIds??[...ts.selectedOptions].map(x=>x.value);ts.replaceChildren();
 teachers.filter(x=>x.is_active!==false).forEach(x=>ts.add(new Option(x.short_code+" – "+x.first_name+" "+x.last_name,x.id)));
 [...ts.options].forEach(o=>o.selected=oldTs.includes(o.value));
 for(const [id,key,label] of [["teachingRoom","roomId","Kein Fachraum festgelegt"],["teachingBaseRoom","baseRoomId","Kein Stammraum festgelegt"]]){
  const el=$(id),old=sel[key]??el.value;el.replaceChildren(new Option(label,""));rooms.filter(x=>x.is_active!==false).forEach(x=>el.add(new Option(x.name+(x.long_name?" – "+x.long_name:""),x.id)));if(old)el.value=old;
 }
 for(const [id,key] of [["teachingRoomMulti","roomIds"],["teachingBaseRoomMulti","baseRoomIds"]]){
  const el=$(id);el.replaceChildren();rooms.filter(x=>x.is_active!==false).forEach(x=>el.add(new Option(x.name+(x.long_name?" – "+x.long_name:""),x.id)));
  const selected=sel[key]??(id==="teachingRoomMulti"?(sel.roomId?[sel.roomId]:[]):(sel.baseRoomId?[sel.baseRoomId]:[]));
  [...el.options].forEach(o=>o.selected=selected.includes(o.value));
 }
}
function setTeachingBaseRoom(classId,roomId){const c=classes.find(x=>x.id===classId);$("teachingBaseRoom").value=roomId!==undefined?roomId:(c?.room_id||"");}
async function loadTeaching(){
 const [g,l,c,t,d,pg,pm,gr,cr]=await Promise.all([
  db.from("grade_course_groups").select("id,teaching_number,school_year_id,grade_level_id,subject_id,student_group,weekly_periods,annual_periods,double_lesson_pattern,block,course_count,source_class_subject_id,grade_level:grade_levels(name),subject:subjects(name,short_code,color),school_year:school_years(name,is_active)").order("teaching_number"),
  db.from("grade_course_group_classes").select("id,grade_course_group_id,class_id,class:classes(name,room_id,room:rooms(name))"),
  db.from("grade_courses").select("id,grade_course_group_id,course_number,teacher_id,room_id,teacher:teachers(first_name,last_name,short_code),room:rooms(name)").order("course_number"),
  db.from("timetable_entries").select("grade_course_id,weekday,period_number").not("grade_course_id","is",null),
  db.from("class_subjects").select("id,class_id,subject_id,weekly_periods,notes,classes:classes(id,name,school_year_id,grade_level_id,room_id,room:rooms(name),grade_level:grade_levels(name)),subject:subjects(id,name,short_code,color),class_subject_teachers(teacher_id,teacher:teachers(id,first_name,last_name,short_code))"),
  db.from("timetable_parallel_groups").select("id,school_year_id,grade_level_id,name,notes,is_active,weekly_periods").eq("is_active",true),
  db.from("timetable_parallel_group_members").select("id,parallel_group_id,grade_course_group_id"),
  db.from("grade_course_group_rooms").select("id,grade_course_group_id,room_id,room:rooms(name)"),
  db.from("class_rooms").select("id,class_id,room_id,room:rooms(name)")
 ]);
 const err=[g,l,c,t,d,pg,pm,gr,cr].find(x=>x.error);if(err)return setTeachingMessage("Unterrichts- oder Kopplungsdaten konnten nicht geladen werden: "+err.error.message,true);
 teachingGroups=g.data||[];teachingClasses=l.data||[];teachingCourses=c.data||[];teachingSlots=t.data||[];distributionTeachingEntries=d.data||[];parallelGroups=pg.data||[];parallelMembers=pm.data||[];teachingGroupRooms=gr.data||[];classRoomLinks=cr.data||[];distributionGroupLinks=(await db.from("grade_course_group_class_subjects").select("id,grade_course_group_id,class_subject_id")).data||[];
 updateTeachingClassFilter();updateTeachingFormOptions();renderTeaching();
}
function getParallelMembers(groupId){return parallelMembers.filter(x=>x.parallel_group_id===groupId).map(x=>teachingGroups.find(g=>g.id===x.grade_course_group_id)).filter(Boolean);}
function getParallelGroupForTeaching(teachingId){const m=parallelMembers.find(x=>x.grade_course_group_id===teachingId);return m?parallelGroups.find(g=>g.id===m.parallel_group_id)||null:null;}
function getTeachingParallelMembers(teachingId){const group=getParallelGroupForTeaching(teachingId),members=group?getParallelMembers(group.id):[];return members.length>1?members:[teachingGroups.find(g=>g.id===teachingId)].filter(Boolean);}
async function createTeachingCoupling(ids){
 const selected=[...new Set(ids)].map(id=>teachingGroups.find(x=>x.id===id)).filter(Boolean);
 if(selected.length<2)return setTeachingMessage("Bitte mindestens zwei Unterrichte auswählen.",true);
 const schoolYear=selected[0].school_year_id,grade=selected[0].grade_level_id,weekly=Number(selected[0].weekly_periods);
 if(selected.some(x=>x.school_year_id!==schoolYear||x.grade_level_id!==grade))return setTeachingMessage("Kopplungen sind nur innerhalb desselben Schuljahres und Jahrgangs möglich.",true);
 if(selected.some(x=>Number(x.weekly_periods)!==weekly))return setTeachingMessage("Alle ausgewählten Unterrichte müssen dieselbe Wochenstundenzahl haben.",true);
 const existing=[...new Set(selected.map(x=>getParallelGroupForTeaching(x.id)?.id).filter(Boolean))];
 if(existing.length>1)return setTeachingMessage("Die Auswahl enthält mehrere bestehende Kopplungen. Bitte diese zuerst einzeln zusammenführen.",true);
 let group=existing.length?parallelGroups.find(x=>x.id===existing[0]):null,created=false;
 if(!group){
  const first=[...selected].sort((a,b)=>a.teaching_number-b.teaching_number)[0];
  const result=await db.from("timetable_parallel_groups").insert({school_year_id:schoolYear,grade_level_id:grade,name:"Kopplung "+first.teaching_number,notes:"Gemeinsame Unterrichtsplanung ab Unterricht Nr. "+first.teaching_number,is_active:true,weekly_periods:weekly}).select("id,school_year_id,grade_level_id,name,notes,is_active,weekly_periods").single();
  if(result.error)return setTeachingMessage("Kopplung konnte nicht angelegt werden: "+result.error.message,true);
  group=result.data;created=true;
 }
 const current=getParallelMembers(group.id).map(x=>x.id),add=selected.map(x=>x.id).filter(id=>!current.includes(id));
 if(add.length){
  const result=await db.from("timetable_parallel_group_members").insert(add.map(grade_course_group_id=>({parallel_group_id:group.id,grade_course_group_id})));
  if(result.error){if(created)await db.from("timetable_parallel_groups").delete().eq("id",group.id);return setTeachingMessage("Unterricht konnte nicht zur Kopplung hinzugefügt werden: "+result.error.message,true);}
 }
 const all=[...getParallelMembers(group.id),...selected],leader=all.sort((a,b)=>a.teaching_number-b.teaching_number)[0];
 const renamed=await db.from("timetable_parallel_groups").update({name:"Kopplung "+leader.teaching_number,notes:"Gemeinsame Unterrichtsplanung ab Unterricht Nr. "+leader.teaching_number}).eq("id",group.id);
 if(renamed.error)return setTeachingMessage("Kopplung wurde angelegt, konnte aber nicht aktualisiert werden: "+renamed.error.message,true);
 selectedTeachingIds.clear();selectedTeachingId=leader.id;await loadTeaching();if(selectedTeachingId)selectTeaching(selectedTeachingId);
 setTeachingMessage("Kopplung mit "+all.length+" Unterrichtseinträgen gespeichert.");
}
function toggleTeachingSelection(id,checked){
 selectedDistributionId=null;selectedTeachingId=checked?id:null;
 const group=getParallelGroupForTeaching(id),ids=group?getParallelMembers(group.id).map(x=>x.id):[id];
 ids.forEach(memberId=>checked?selectedTeachingIds.add(memberId):selectedTeachingIds.delete(memberId));
 updateSelectionActions();renderTeaching();
}
function toggleDistributionSelection(id,checked){
 selectedTeachingId=null;selectedDistributionId=checked?id:null;
 checked?selectedDistributionIds.add(id):selectedDistributionIds.delete(id);
 updateSelectionActions();renderTeaching();
}
function updateSelectionActions(){
 const couple=$("coupleTeachingButton"),del=$("deleteTeachingButton");
 if(couple){couple.disabled=selectedTeachingIds.size<2;couple.textContent=selectedTeachingIds.size?("Koppeln ("+selectedTeachingIds.size+")"):"Koppeln";}
 const total=selectedTeachingIds.size+selectedDistributionIds.size;
 const edit=$("editTeachingButton");if(edit)edit.disabled=total!==1;
 if(del){del.disabled=total===0;del.textContent=total?("Löschen ("+total+")"):"Löschen";}
}
function setAllVisibleTeachingSelection(checked){
 const body=$("teachingTable");
 [...body.querySelectorAll("input.teaching-select")].forEach(box=>{
  const id=box.dataset.selectionId;
  if(box.dataset.selectionType==="distribution"){
   checked?selectedDistributionIds.add(id):selectedDistributionIds.delete(id);
  }else if(box.dataset.selectionType==="teaching"){
   const group=getParallelGroupForTeaching(id),ids=group?getParallelMembers(group.id).map(x=>x.id):[id];
   ids.forEach(memberId=>checked?selectedTeachingIds.add(memberId):selectedTeachingIds.delete(memberId));
  }
 });
 renderTeaching();
}
function renderTeaching(){
 const filter=$("teachingClassFilter").value,q=$("teachingSearch").value.trim().toLocaleLowerCase("de");
 const roots=teachingGroups.filter(g=>{
  const members=getTeachingParallelMembers(g.id),leader=[...members].sort((a,b)=>a.teaching_number-b.teaching_number)[0];
  if(members.length>1&&leader.id!==g.id)return false;
  const ids=new Set(members.map(x=>x.id)),links=teachingClasses.filter(x=>ids.has(x.grade_course_group_id)),selectedClass=classes.find(x=>x.id===filter);
  const belongs=links.length?links.some(x=>x.class_id===filter):!!selectedClass&&g.grade_level_id===selectedClass.grade_level_id&&g.school_year_id===selectedClass.school_year_id;
  if(filter==="__unassigned__"?links.length!==0:!belongs)return false;
  const teacherText=teachingCourses.filter(x=>ids.has(x.grade_course_group_id)).map(x=>x.teacher?.short_code||"").join(" ");
  return [g.teaching_number,members.map(x=>x.subject?.name||"").join(" "),members.map(x=>x.subject?.short_code||"").join(" "),g.grade_level?.name,links.map(x=>x.class?.name).join(" "),g.student_group,teacherText].some(v=>String(v||"").toLocaleLowerCase("de").includes(q));
 });
 const distributionRows=distributionTeachingEntries.filter(entry=>{
  if(distributionGroupLinks.some(link=>link.class_subject_id===entry.id))return false;
  if(filter==="__unassigned__"||entry.class_id!==filter)return false;
  const teacherText=(entry.class_subject_teachers||[]).map(x=>x.teacher?.short_code||"").join(" ");
  return [entry.subject?.name,entry.subject?.short_code,entry.classes?.name,teacherText,entry.notes].some(v=>String(v||"").toLocaleLowerCase("de").includes(q));
 });
 const body=$("teachingTable");body.replaceChildren();
 if(!roots.length&&!distributionRows.length){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=14;td.className="empty";td.textContent=filter==="__unassigned__"?"Keine nicht zugeordneten Einträge.":filter?"Für diese Klasse sind noch keine Unterrichtseinträge angelegt.":"Bitte zuerst eine Klasse auswählen.";tr.append(td);body.append(tr);}
 distributionRows.forEach(entry=>{
  const ts=(entry.class_subject_teachers||[]).map(x=>x.teacher?.short_code).filter(Boolean);
  const vals=["–","1, "+ts.length,"–",entry.weekly_periods,"–",ts.join(", ")||"–",entry.subject?.short_code||entry.subject?.name||"–",entry.classes?.name||"–","–","–",entry.classes?.room?.name||"–","–","–"];
  const tr=document.createElement("tr");tr.dataset.distributionId=entry.id;tr.className="distribution-teaching-row"+(entry.id===selectedDistributionId?" selected":"");
  const selectCell=document.createElement("td");const checkbox=document.createElement("input");checkbox.type="checkbox";checkbox.className="teaching-select";checkbox.dataset.selectionType="distribution";checkbox.dataset.selectionId=entry.id;checkbox.checked=selectedDistributionIds.has(entry.id);checkbox.setAttribute("aria-label","Unterricht aus Unterrichtsverteilung auswählen");checkbox.addEventListener("click",event=>event.stopPropagation());checkbox.addEventListener("change",()=>toggleDistributionSelection(entry.id,checkbox.checked));selectCell.append(checkbox);tr.append(selectCell);
  vals.forEach((v,i)=>{const td=document.createElement("td");if(i===7&&entry.subject?.color){const chip=document.createElement("span");chip.className="subject-chip";chip.textContent=v;chip.style.backgroundColor=entry.subject.color;td.append(chip);}else td.textContent=String(v);tr.append(td);});
  tr.title="Unterricht aus der Unterrichtsverteilung – anklicken und speichern, um ihn als regulären Unterricht mit Unterrichtsnummer zu übernehmen";
  tr.addEventListener("click",event=>{if(event.target.closest(".teaching-edit-cell"))return;selectDistributionTeaching(entry.id);});body.append(tr);
 });
 roots.forEach(root=>{
  const members=[...getTeachingParallelMembers(root.id)].sort((a,b)=>a.teaching_number-b.teaching_number),isCoupled=members.length>1,ids=new Set(members.map(x=>x.id));
  const links=teachingClasses.filter(x=>ids.has(x.grade_course_group_id)),courses=teachingCourses.filter(x=>ids.has(x.grade_course_group_id));
  const planned=new Set(teachingSlots.filter(x=>courses.some(c=>c.id===x.grade_course_id)).map(x=>x.weekday+"-"+x.period_number)).size;
  members.forEach((member,index)=>{
   const ownCourses=courses.filter(x=>x.grade_course_group_id===member.id),ownLinks=teachingClasses.filter(x=>x.grade_course_group_id===member.id);
   const teacherNames=[...new Map(ownCourses.filter(x=>x.teacher_id&&x.teacher).map(x=>[x.teacher_id,x.teacher])).values()].map(x=>x.short_code).join(", ")||"–";
   const vals=[index===0?root.teaching_number:"",index===0?links.length+", "+new Set(courses.map(x=>x.teacher_id).filter(Boolean)).size:"",index===0?Math.max(0,Number(root.weekly_periods||0)-planned):"",index===0?root.weekly_periods:"",index===0?(root.annual_periods??"–"):"",teacherNames,member.subject?.short_code||member.subject?.name||"–",ownLinks.map(x=>x.class?.name).filter(Boolean).join(", ")||"Nicht zugeordnet",member.student_group||"–",[...new Set(teachingGroupRooms.filter(x=>x.grade_course_group_id===member.id).map(x=>x.room?.name).filter(Boolean).concat(ownCourses.map(x=>x.room?.name).filter(Boolean)))].join(", ")||"–",[...new Set(classRoomLinks.filter(x=>ownLinks.some(link=>link.class_id===x.class_id)).map(x=>x.room?.name).filter(Boolean).concat(ownLinks.map(x=>x.class?.room?.name).filter(Boolean)))].join(", ")||"–",member.double_lesson_pattern||"–",member.block??"–"];
   const tr=document.createElement("tr");tr.dataset.teachingId=member.id;tr.className=(member.id===selectedTeachingId?"selected ":"")+(isCoupled?"coupled-teaching-row":"");
   const selectCell=document.createElement("td");
   if(index===0){const checkbox=document.createElement("input");checkbox.type="checkbox";checkbox.className="teaching-select";checkbox.dataset.selectionType="teaching";checkbox.dataset.selectionId=root.id;checkbox.checked=members.every(x=>selectedTeachingIds.has(x.id));checkbox.setAttribute("aria-label","Unterricht Nr. "+root.teaching_number+" auswählen");checkbox.addEventListener("click",event=>event.stopPropagation());checkbox.addEventListener("change",()=>toggleTeachingSelection(root.id,checkbox.checked));selectCell.append(checkbox);}
   tr.append(selectCell);
   vals.forEach((v,i)=>{const td=document.createElement("td");if(i===6&&member.subject?.color){const chip=document.createElement("span");chip.className="subject-chip";chip.textContent=v;chip.style.backgroundColor=member.subject.color;td.append(chip);}else td.textContent=String(v);tr.append(td);});
   tr.title=isCoupled?"Teil der Kopplung "+root.teaching_number:"Unterricht auswählen und über Bearbeiten öffnen.";
   tr.addEventListener("click",event=>{if(event.target.closest(".teaching-edit-cell"))return;selectedDistributionId=null;selectTeaching(member.id);});body.append(tr);
  });
 });
 $("teachingCount").textContent=(teachingGroups.length+distributionRows.length)+" Einträge ("+distributionRows.length+" aus Unterrichtsverteilung) · "+($("teachingClassFilter").selectedOptions[0]?.textContent||"keine Klasse");
 $("editTeachingButton").disabled=!(selectedTeachingIds.size===1||selectedDistributionIds.size===1||selectedTeachingId||selectedDistributionId);$("deleteTeachingButton").disabled=selectedTeachingIds.size+selectedDistributionIds.size===0;
 $("dissolveCouplingButton").disabled=!selectedTeachingId||!getParallelGroupForTeaching(selectedTeachingId);
 const visibleChecks=[...body.querySelectorAll("input.teaching-select")];
 const selectedVisible=visibleChecks.filter(x=>x.checked).length;
 const selectAll=$("selectAllTeaching");
 if(selectAll){selectAll.checked=visibleChecks.length>0&&selectedVisible===visibleChecks.length;selectAll.indeterminate=selectedVisible>0&&selectedVisible<visibleChecks.length;selectAll.disabled=visibleChecks.length===0;}
 updateSelectionActions();
}
function selectTeaching(id){
 selectedDistributionId=null;selectedTeachingId=id;const g=teachingGroups.find(x=>x.id===id);if(!g)return;
 const links=teachingClasses.filter(x=>x.grade_course_group_id===id),courses=teachingCourses.filter(x=>x.grade_course_group_id===id).sort((a,b)=>a.course_number-b.course_number);
 const classIds=links.length?links.map(x=>x.class_id):classes.filter(x=>x.grade_level_id===g.grade_level_id&&x.school_year_id===g.school_year_id).map(x=>x.id);
 $("teachingId").value=id;$("teachingNumber").value=g.teaching_number;$("teachingStudentGroup").value=g.student_group||"";$("teachingWeekly").value=g.weekly_periods;$("teachingAnnual").value=g.annual_periods??"";$("teachingDouble").value=g.double_lesson_pattern||"";$("teachingBlock").value=g.block??"";
 updateTeachingFormOptions({classIds,subjectId:g.subject_id,teacherIds:[...new Set(courses.map(x=>x.teacher_id).filter(Boolean))],roomId:courses.find(x=>x.room_id)?.room_id||"",roomIds:[...new Set(teachingGroupRooms.filter(x=>x.grade_course_group_id===id).map(x=>x.room_id).concat(courses.map(x=>x.room_id).filter(Boolean)))],baseRoomId:classes.find(x=>x.id===classIds[0])?.room_id||"",baseRoomIds:[...new Set(classRoomLinks.filter(x=>classIds.includes(x.class_id)).map(x=>x.room_id).concat(classIds.map(cid=>classes.find(x=>x.id===cid)?.room_id).filter(Boolean)))]});
 const multi=classIds.length>1;$("teachingClass").disabled=false;$("teachingClassHint").textContent="Mehrere Klassen können gleichzeitig zugeordnet werden. Ältere Einträge ohne Klassenzuordnung werden zunächst für alle Klassen des Jahrgangs angezeigt.";
 $("teachingFormTitle").textContent="Unterricht Nr. "+g.teaching_number;$("teachingFormMode").textContent=multi?"Bestehender Mehrklassen-Eintrag":"Unterricht bearbeiten";$("saveTeachingButton").textContent="Änderungen speichern";renderTeaching();
}
function selectDistributionTeaching(id){
 const entry=distributionTeachingEntries.find(x=>x.id===id);if(!entry)return;
 selectedDistributionId=id;selectedTeachingId=null;
 const teacherIds=(entry.class_subject_teachers||[]).map(x=>x.teacher_id).filter(Boolean);
 $("teachingId").value="";$("teachingNumber").value="Wird bei Übernahme vergeben";$("teachingStudentGroup").value="";$("teachingWeekly").value=entry.weekly_periods??1;$("teachingAnnual").value="";$("teachingDouble").value="";$("teachingBlock").value="";
 updateTeachingFormOptions({classIds:[entry.class_id],subjectId:entry.subject_id,teacherIds,roomId:"",baseRoomId:entry.classes?.room_id||""});
 $("teachingClass").disabled=true;$("teachingClassHint").textContent="Die Klasse dieses UV-Eintrags bleibt unverändert.";
 $("teachingFormTitle").textContent="Regulärer Unterricht · "+(entry.subject?.name||"Fach");
 $("teachingFormMode").textContent="Unterrichtsverteilung · wird als regulärer Unterricht übernommen";
 $("saveTeachingButton").textContent="Änderungen speichern";
 $("editTeachingButton").disabled=false;$("deleteTeachingButton").disabled=true;$("dissolveCouplingButton").disabled=true;
 renderTeaching();
}
function resetTeachingForm(clear=true){
 selectedDistributionId=null;selectedTeachingIds.clear();selectedDistributionIds.clear();$("teachingForm").reset();$("teachingId").value="";$("teachingStudentGroup").value="";$("teachingNumber").value="Wird automatisch vergeben";$("teachingFormTitle").textContent="Neuer Unterricht";$("teachingFormMode").textContent="Neuer Unterrichtseintrag";$("saveTeachingButton").textContent="Unterricht speichern";$("teachingClass").disabled=false;$("teachingClassHint").textContent="Ein neuer Eintrag wird zunächst einer Klasse zugeordnet.";
 if(clear)selectedTeachingId=null;const panel=$("teachingForm").closest(".detail-panel");if(panel)panel.hidden=true;const f=$("teachingClassFilter").value,defaultId=f&&f!=="__unassigned__"?f:"";
 updateTeachingFormOptions({classIds:defaultId?[defaultId]:[]});setTeachingBaseRoom(defaultId);if(clear)renderTeaching();setTeachingMessage("");
}
$("teachingClassFilter").addEventListener("change",()=>{selectedTeachingId=null;selectedTeachingIds.clear();selectedDistributionIds.clear();renderTeaching();resetTeachingForm();});
$("teachingSearch").addEventListener("input",renderTeaching);
$("teachingClass").addEventListener("change",()=>{const ids=[...$("teachingClass").selectedOptions].map(x=>x.value);if(ids.length===1)setTeachingBaseRoom(ids[0]);});
$("newTeachingButton").addEventListener("click",()=>{resetTeachingForm();$("teachingForm").closest(".detail-panel").hidden=false;$("teachingFormTitle").textContent="Neuer Unterricht";});
$("coupleTeachingButton").addEventListener("click",()=>createTeachingCoupling([...selectedTeachingIds]));
$("selectAllTeaching").addEventListener("change",event=>setAllVisibleTeachingSelection(event.target.checked));
updateSelectionActions();
$("cancelTeachingButton").addEventListener("click",()=>resetTeachingForm());
$("editTeachingButton").addEventListener("click",()=>{if(selectedDistributionIds.size===1){selectDistributionTeaching([...selectedDistributionIds][0]);}else if(selectedTeachingIds.size===1){selectTeaching([...selectedTeachingIds][0]);}else if(selectedDistributionId)selectDistributionTeaching(selectedDistributionId);else if(selectedTeachingId)selectTeaching(selectedTeachingId);else return;$("teachingForm").closest(".detail-panel").hidden=false;$("teachingFormTitle").scrollIntoView({behavior:"smooth",block:"nearest"});});
$("teachingForm").addEventListener("submit",async event=>{
 event.preventDefault();const id=$("teachingId").value,classIds=[...$("teachingClass").selectedOptions].map(x=>x.value),selectedClasses=classIds.map(classId=>classes.find(x=>x.id===classId)).filter(Boolean),cl=selectedClasses[0],subject_id=$("teachingSubject").value,weekly_periods=Number($("teachingWeekly").value),annual=$("teachingAnnual").value,block=$("teachingBlock").value,teacherIds=[...$("teachingTeachers").selectedOptions].map(x=>x.value);
 if(selectedDistributionId){
  const sourceEntry=distributionTeachingEntries.find(x=>x.id===selectedDistributionId);
  if(!sourceEntry)return setTeachingMessage("Der ausgewählte Eintrag aus der Unterrichtsverteilung ist nicht mehr verfügbar. Bitte aktualisieren.",true);
  if(!subject_id)return setTeachingMessage("Bitte ein Fach auswählen.",true);
  if(!Number.isInteger(weekly_periods)||weekly_periods<1||weekly_periods>40)return setTeachingMessage("WST muss zwischen 1 und 40 liegen.",true);
  if(teacherIds.length>50)return setTeachingMessage("Es können höchstens 50 Lehrkräfte zugeordnet werden.",true);
  $("saveTeachingButton").disabled=true;setTeachingMessage("Unterricht wird übernommen und erhält eine Unterrichtsnummer …");
  const saved=await db.from("class_subjects").update({subject_id,weekly_periods}).eq("id",selectedDistributionId);
  if(saved.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Speichern fehlgeschlagen: "+saved.error.message,true);}
  const removed=await db.from("class_subject_teachers").delete().eq("class_subject_id",selectedDistributionId);
  if(removed.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Fach gespeichert, Lehrkraftzuordnungen konnten nicht aktualisiert werden: "+removed.error.message,true);}
  if(teacherIds.length){const added=await db.from("class_subject_teachers").insert(teacherIds.map(teacher_id=>({class_subject_id:selectedDistributionId,teacher_id})));if(added.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Fach gespeichert, Lehrkraftzuordnungen fehlgeschlagen: "+added.error.message,true);}}
  const sourceClass=classes.find(x=>x.id===sourceEntry.class_id);
  if(!sourceClass){$("saveTeachingButton").disabled=false;return setTeachingMessage("Die Klasse des UV-Eintrags wurde nicht gefunden.",true);}
  let targetGroup=teachingGroups.find(group=>group.school_year_id===sourceClass.school_year_id&&group.grade_level_id===sourceClass.grade_level_id&&group.subject_id===subject_id);
  if(targetGroup){const upd=await db.from("grade_course_groups").update({weekly_periods,student_group:$("teachingStudentGroup").value.trim()||null}).eq("id",targetGroup.id);if(upd.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Unterricht konnte nicht aktualisiert werden: "+upd.error.message,true);}}
  else {const made=await db.from("grade_course_groups").insert({school_year_id:sourceClass.school_year_id,grade_level_id:sourceClass.grade_level_id,subject_id,student_group:$("teachingStudentGroup").value.trim()||null,weekly_periods,course_count:Math.max(1,teacherIds.length)}).select("id,teaching_number").single();if(made.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Unterrichtsnummer konnte nicht vergeben werden: "+made.error.message,true);}targetGroup=made.data;}
  const groupId=targetGroup.id;
  const selectedRoomIds=[...$("teachingRoomMulti").selectedOptions].map(x=>x.value),selectedBaseRoomIds=[...$("teachingBaseRoomMulti").selectedOptions].map(x=>x.value);
  const oldTeachingRooms=await db.from("grade_course_group_rooms").delete().eq("grade_course_group_id",groupId);
  if(oldTeachingRooms.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Fachraumzuordnungen konnten nicht gespeichert werden: "+oldTeachingRooms.error.message,true);}
  if(selectedRoomIds.length){const roomLinks=await db.from("grade_course_group_rooms").insert(selectedRoomIds.map(room_id=>({grade_course_group_id:groupId,room_id})));if(roomLinks.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Fachräume konnten nicht gespeichert werden: "+roomLinks.error.message,true);}}
  const removedClassRooms=await db.from("class_rooms").delete().eq("class_id",sourceEntry.class_id);
  if(removedClassRooms.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Stammraumzuordnungen konnten nicht aktualisiert werden: "+removedClassRooms.error.message,true);}
  if(selectedBaseRoomIds.length){const baseLinks=await db.from("class_rooms").insert(selectedBaseRoomIds.map(room_id=>({class_id:sourceEntry.class_id,room_id})));if(baseLinks.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Stammräume konnten nicht gespeichert werden: "+baseLinks.error.message,true);}}
  const primaryBase=await db.from("classes").update({room_id:selectedBaseRoomIds[0]||null}).eq("id",sourceEntry.class_id);
  if(primaryBase.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Hauptstammraum konnte nicht gespeichert werden: "+primaryBase.error.message,true);}
  const mapping=await db.from("grade_course_group_class_subjects").insert({grade_course_group_id:groupId,class_subject_id:selectedDistributionId});
  if(mapping.error&&mapping.error.code!=="23505"){$("saveTeachingButton").disabled=false;return setTeachingMessage("UV-Verknüpfung fehlgeschlagen: "+mapping.error.message,true);}
  const exists=await db.from("grade_course_group_classes").select("id").eq("grade_course_group_id",groupId).eq("class_id",sourceEntry.class_id).maybeSingle();
  if(exists.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Klassenzuordnung konnte nicht geprüft werden: "+exists.error.message,true);}
  if(!exists.data){const link=await db.from("grade_course_group_classes").insert({grade_course_group_id:groupId,class_id:sourceEntry.class_id});if(link.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Klassenzuordnung fehlgeschlagen: "+link.error.message,true);}}
  const loaded=await db.from("grade_courses").select("id,course_number,teacher_id").eq("grade_course_group_id",groupId).order("course_number");
  if(loaded.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Kurse konnten nicht geladen werden: "+loaded.error.message,true);}
  const current=loaded.data||[],wanted=teacherIds.length?teacherIds:[null],missing=wanted.filter(tid=>!current.some(x=>x.teacher_id===tid));
  const add=missing.map((teacher_id,i)=>({grade_course_group_id:groupId,course_number:current.reduce((m,x)=>Math.max(m,x.course_number),0)+i+1,course_name:(subjects.find(x=>x.id===subject_id)?.name||"Unterricht")+" "+(current.length+i+1),teacher_id,room_id:$("teachingRoom").value||null}));
  if(add.length){const inserted=await db.from("grade_courses").insert(add);if(inserted.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Unterrichtskurse konnten nicht angelegt werden: "+inserted.error.message,true);}}
  const allCourses=await db.from("grade_courses").select("id,teacher_id").eq("grade_course_group_id",groupId);
  await db.from("grade_course_groups").update({course_count:Math.max(1,(allCourses.data||[]).length)}).eq("id",groupId);
  const oldSlots=await db.from("timetable_entries").select("id,teacher_id").eq("class_subject_id",selectedDistributionId);
  if(allCourses.error||oldSlots.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Bestehende Stundenplanverknüpfungen konnten nicht geladen werden: "+(allCourses.error||oldSlots.error).message,true);}
  for(const slot of oldSlots.data||[]){const match=(allCourses.data||[]).find(x=>x.teacher_id===slot.teacher_id);if(match){const linked=await db.from("timetable_entries").update({grade_course_id:match.id,class_subject_id:null,class_id:null}).eq("id",slot.id);if(linked.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Unterricht übernommen, aber ein Stundenplaneintrag konnte nicht umgestellt werden: "+linked.error.message,true);}}}
  $("saveTeachingButton").disabled=false;selectedDistributionId=null;selectedTeachingId=groupId;await loadTeaching();selectTeaching(groupId);setTeachingMessage("Unterricht wurde übernommen. Unterrichtsnummer: "+(teachingGroups.find(x=>x.id===groupId)?.teaching_number||targetGroup.teaching_number||"vergeben")+".");return;
 }
 if(!classIds.length||selectedClasses.length!==classIds.length||!subject_id)return setTeachingMessage("Bitte mindestens eine gültige Klasse und ein Fach auswählen.",true);
 if(selectedClasses.some(item=>item.school_year_id!==cl.school_year_id||item.grade_level_id!==cl.grade_level_id))return setTeachingMessage("Ein Unterricht kann nur Klassen desselben Jahrgangs und Schuljahres umfassen.",true);
 if(teacherIds.length>50)return setTeachingMessage("Es können höchstens 50 Lehrkräfte zugeordnet werden.",true);
 if(!Number.isInteger(weekly_periods)||weekly_periods<1||weekly_periods>40)return setTeachingMessage("WST muss zwischen 1 und 40 liegen.",true);
 if(annual&&(!Number.isInteger(Number(annual))||Number(annual)<0))return setTeachingMessage("JST muss eine ganze Zahl ab 0 sein.",true);
 if(block&&(!Number.isInteger(Number(block))||Number(block)<1))return setTeachingMessage("Block muss eine positive ganze Zahl sein.",true);
 const payload={school_year_id:cl.school_year_id,grade_level_id:cl.grade_level_id,subject_id,student_group:$("teachingStudentGroup").value.trim()||null,weekly_periods,annual_periods:annual?Number(annual):null,double_lesson_pattern:$("teachingDouble").value.trim()||null,block:block?Number(block):null,course_count:Math.max(1,teacherIds.length)};
 $("saveTeachingButton").disabled=true;setTeachingMessage("Unterricht wird gespeichert …");
 const existingGroup=!id?teachingGroups.find(group=>group.school_year_id===payload.school_year_id&&group.grade_level_id===payload.grade_level_id&&group.subject_id===subject_id):null;
 if(existingGroup)payload.course_count=Math.max(Number(existingGroup.course_count||1),payload.course_count);
 const saved=id?await db.from("grade_course_groups").update(payload).eq("id",id).select("id,teaching_number").single():existingGroup?await db.from("grade_course_groups").update(payload).eq("id",existingGroup.id).select("id,teaching_number").single():await db.from("grade_course_groups").insert(payload).select("id,teaching_number").single();
 if(saved.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Speichern fehlgeschlagen: "+saved.error.message,true);}
 const groupId=saved.data.id,links=teachingClasses.filter(x=>x.grade_course_group_id===groupId);
 const currentIds=links.map(x=>x.class_id);
 const toRemove=id?links.filter(x=>!classIds.includes(x.class_id)):[];
 const toAdd=classIds.filter(classId=>!currentIds.includes(classId));
 if(toRemove.length){
  const r=await db.from("grade_course_group_classes").delete().in("id",toRemove.map(x=>x.id));
  if(r.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Klassenzuordnungen konnten nicht aktualisiert werden: "+r.error.message,true);}
 }
 if(toAdd.length){
  const r=await db.from("grade_course_group_classes").insert(toAdd.map(class_id=>({grade_course_group_id:groupId,class_id})));
  if(r.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Klassenzuordnung fehlgeschlagen: "+r.error.message,true);}
 }
 const roomIds=[...$("teachingRoomMulti").selectedOptions].map(x=>x.value),baseRoomIds=[...$("teachingBaseRoomMulti").selectedOptions].map(x=>x.value);
 const room_id=roomIds[0]||$("teachingRoom").value||null,baseRoom=baseRoomIds[0]||$("teachingBaseRoom").value||null;
 const oldGroupRooms=await db.from("grade_course_group_rooms").delete().eq("grade_course_group_id",groupId);
 if(oldGroupRooms.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Fachraumzuordnungen konnten nicht aktualisiert werden: "+oldGroupRooms.error.message,true);}
 if(roomIds.length){const insertedRooms=await db.from("grade_course_group_rooms").insert(roomIds.map(room_id=>({grade_course_group_id:groupId,room_id})));if(insertedRooms.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Fachräume konnten nicht gespeichert werden: "+insertedRooms.error.message,true);}}
 for(const classId of classIds){
  const removedClassRooms=await db.from("class_rooms").delete().eq("class_id",classId);
  if(removedClassRooms.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Stammraumzuordnungen konnten nicht aktualisiert werden: "+removedClassRooms.error.message,true);}
  if(baseRoomIds.length){const insertedClassRooms=await db.from("class_rooms").insert(baseRoomIds.map(room_id=>({class_id:classId,room_id})));if(insertedClassRooms.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Stammräume konnten nicht gespeichert werden: "+insertedClassRooms.error.message,true);}}
  const primaryRoom=await db.from("classes").update({room_id:baseRoom}).eq("id",classId);
  if(primaryRoom.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Hauptstammraum konnte nicht gespeichert werden: "+primaryRoom.error.message,true);}
 }
 const existing=teachingCourses.filter(x=>x.grade_course_group_id===groupId).sort((a,b)=>a.course_number-b.course_number);
 if(existingGroup&&!id){
  const missingTeachers=teacherIds.filter(teacherId=>!existing.some(course=>course.teacher_id===teacherId));
  for(const teacher_id of missingTeachers){
   const number=existing.reduce((max,course)=>Math.max(max,course.course_number),0)+1;
   const added=await db.from("grade_courses").insert({grade_course_group_id:groupId,course_number:number,course_name:"Unterricht "+number,teacher_id,room_id});
   if(added.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Zusätzliche Lehrkraft konnte nicht zugeordnet werden: "+added.error.message,true);}
   existing.push({course_number:number,teacher_id});
  }
  const countSaved=await db.from("grade_course_groups").update({course_count:Math.max(1,existing.length)}).eq("id",groupId);
  if(countSaved.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Lehrkräfte wurden zugeordnet, die Kursanzahl konnte aber nicht aktualisiert werden: "+countSaved.error.message,true);}
 }else{
  for(let i=0;i<Math.max(existing.length,teacherIds.length,1);i++){
   const teacher_id=teacherIds[i]||null;
   const r=existing[i]?await db.from("grade_courses").update({teacher_id,room_id}).eq("id",existing[i].id):await db.from("grade_courses").insert({grade_course_group_id:groupId,course_number:i+1,course_name:"Unterricht "+(i+1),teacher_id,room_id});
   if(r.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Lehrkraft-/Raumzuordnung fehlgeschlagen: "+r.error.message,true);}
  }
 }
 if(id){
  const original=teachingGroups.find(x=>x.id===groupId)?.source_class_subject_id;
  if(original){
   const legacyUpdate=await db.from("class_subjects").update({class_id:classIds[0],subject_id,weekly_periods}).eq("id",original);
   if(legacyUpdate.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Regulärer Unterricht wurde gespeichert, die ursprüngliche UV-Verknüpfung konnte aber nicht synchronisiert werden: "+legacyUpdate.error.message,true);}
   const legacyDelete=await db.from("class_subject_teachers").delete().eq("class_subject_id",original);
   if(legacyDelete.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Unterricht gespeichert, Lehrkraftzuordnungen der ursprünglichen UV konnten nicht synchronisiert werden: "+legacyDelete.error.message,true);}
   if(teacherIds.length){const legacyInsert=await db.from("class_subject_teachers").insert(teacherIds.map(teacher_id=>({class_subject_id:original,teacher_id})));if(legacyInsert.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Unterricht gespeichert, Lehrkraftzuordnungen der ursprünglichen UV konnten nicht synchronisiert werden: "+legacyInsert.error.message,true);}}
  }
 }
 if(id){
  for(const mapped of distributionGroupLinks.filter(link=>link.grade_course_group_id===groupId)){
   const upd=await db.from("class_subjects").update({subject_id,weekly_periods}).eq("id",mapped.class_subject_id);
   if(upd.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Unterricht gespeichert, aber die Unterrichtsverteilung konnte nicht synchronisiert werden: "+upd.error.message,true);}
   const del=await db.from("class_subject_teachers").delete().eq("class_subject_id",mapped.class_subject_id);
   if(del.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Lehrkraftzuordnungen der Unterrichtsverteilung konnten nicht aktualisiert werden: "+del.error.message,true);}
   if(teacherIds.length){const ins=await db.from("class_subject_teachers").insert(teacherIds.map(teacher_id=>({class_subject_id:mapped.class_subject_id,teacher_id})));if(ins.error){$("saveTeachingButton").disabled=false;return setTeachingMessage("Lehrkraftzuordnungen der Unterrichtsverteilung konnten nicht gespeichert werden: "+ins.error.message,true);}}
  }
 }
 $("saveTeachingButton").disabled=false;selectedTeachingId=groupId;await loadTeaching();selectTeaching(groupId);setTeachingMessage(id?"Unterricht aktualisiert.":"Unterricht gespeichert. Unterrichtsnummer "+saved.data.teaching_number+" wurde vergeben.");
});
$("deleteTeachingButton").addEventListener("click",async()=>{
 const groupIds=[...selectedTeachingIds],distributionIds=[...selectedDistributionIds];
 if(!groupIds.length&&!distributionIds.length)return;
 const total=groupIds.length+distributionIds.length;
 if(!confirm(total+" ausgewählte Unterrichtseinträge wirklich löschen? Zugeordnete Stundenplaneinträge können das Löschen verhindern."))return;
 $("deleteTeachingButton").disabled=true;
 if(distributionIds.length){
  const removed=await db.from("class_subjects").delete().in("id",distributionIds);
  if(removed.error){updateSelectionActions();return setTeachingMessage("Löschen der Unterrichtsverteilung fehlgeschlagen: "+removed.error.message,true);}
  distributionIds.forEach(id=>selectedDistributionIds.delete(id));
 }
 if(groupIds.length){
  const removed=await db.from("grade_course_groups").delete().in("id",groupIds);
  if(removed.error){updateSelectionActions();await loadTeaching();return setTeachingMessage("Die UV-Einträge wurden gelöscht, aber Kursunterrichte konnten nicht vollständig gelöscht werden: "+removed.error.message,true);}
 }
 selectedTeachingId=null;selectedDistributionId=null;selectedTeachingIds.clear();selectedDistributionIds.clear();
 resetTeachingForm();await loadTeaching();setTeachingMessage(total+" Unterrichtseinträge gelöscht.");
});
async function dissolveTeachingCoupling(){
 if(!selectedTeachingId)return;
 const m=parallelMembers.find(x=>x.grade_course_group_id===selectedTeachingId);
 const group=m?parallelGroups.find(x=>x.id===m.parallel_group_id):null;
 if(!group)return;
 const members=parallelMembers.filter(x=>x.parallel_group_id===group.id).map(x=>teachingGroups.find(g=>g.id===x.grade_course_group_id)).filter(Boolean);
 if(!confirm("Kopplung "+group.name+" mit "+members.length+" Unterrichten auflösen? Die Unterrichtsdaten bleiben erhalten."))return;
 const {error}=await db.from("timetable_parallel_groups").delete().eq("id",group.id);
 if(error)return setTeachingMessage("Kopplung konnte nicht aufgelöst werden: "+error.message,true);
 selectedTeachingId=members.sort((a,b)=>a.teaching_number-b.teaching_number)[0]?.id||null;
 await loadTeaching();if(selectedTeachingId)selectTeaching(selectedTeachingId);
 setTeachingMessage("Kopplung aufgelöst. Die Unterrichte sind wieder einzeln verfügbar.");
}
$("dissolveCouplingButton").addEventListener("click",dissolveTeachingCoupling);

/* Die Unterrichtstabelle bleibt eine reine Anzeige. Bearbeitet wird ausschließlich
   über die separate Detailmaske nach Auswahl und Klick auf „Bearbeiten“. */

function createTeachingDragPicker(items, selectedIds, label){
  const root=document.createElement("div");root.className="teaching-dnd-picker"+(label==="Lehrkräfte"?" teaching-teacher-picker":"");
  const chosen=new Set(selectedIds||[]);
  const selected=document.createElement("div");selected.className="teaching-dnd-selected";selected.setAttribute("aria-label",label+" – ausgewählt");
  const details=document.createElement("details");details.className="teaching-dnd-options";
  const summary=document.createElement("summary");summary.textContent="＋ "+label+" hinzufügen";details.append(summary);
  const available=document.createElement("div");available.className="teaching-dnd-available";available.setAttribute("aria-label",label+" – zum Ziehen");
  details.addEventListener("toggle",()=>{if(!details.open)root.dispatchEvent(new Event("selectioncommit"));});
  const render=()=>{
    selected.replaceChildren();
    if(!chosen.size){const empty=document.createElement("span");empty.className="teaching-dnd-empty";empty.textContent="Hierher ziehen";selected.append(empty);}
    [...chosen].forEach(id=>{
      const item=items.find(x=>x.id===id);if(!item)return;
      const chip=document.createElement("span");chip.className="teaching-dnd-chip";chip.textContent=item.label;chip.draggable=true;
      chip.addEventListener("dragstart",e=>{e.dataTransfer.setData("text/plain",id);e.dataTransfer.effectAllowed="move";});
      const remove=document.createElement("button");remove.type="button";remove.textContent="×";remove.title=item.label+" entfernen";
      remove.addEventListener("click",()=>{chosen.delete(id);render();root.dispatchEvent(new Event("selectionchange"));});
      chip.append(remove);selected.append(chip);
    });
    available.replaceChildren();
    items.filter(x=>!chosen.has(x.id)).forEach(item=>{
      const option=document.createElement("button");option.type="button";option.className="teaching-dnd-option";option.textContent=item.label;option.draggable=true;
      option.addEventListener("dragstart",e=>{e.dataTransfer.setData("text/plain",item.id);e.dataTransfer.effectAllowed="move";});
      option.addEventListener("click",()=>{chosen.add(item.id);render();root.dispatchEvent(new Event("selectionchange"));});
      available.append(option);
    });
  };
  const acceptDrop=(target,remove)=>{
    target.addEventListener("dragover",e=>{e.preventDefault();e.dataTransfer.dropEffect="move";target.classList.add("drag-over");});
    target.addEventListener("dragleave",()=>target.classList.remove("drag-over"));
    target.addEventListener("drop",e=>{e.preventDefault();target.classList.remove("drag-over");const id=e.dataTransfer.getData("text/plain");if(!items.some(x=>x.id===id))return;if(remove)chosen.delete(id);else chosen.add(id);render();root.dispatchEvent(new Event("selectionchange"));});
  };
  acceptDrop(selected,false);acceptDrop(available,true);
  details.append(available);root.append(selected,details);render();
  root.getSelectedIds=()=>[...chosen];
  return root;
}

function teachingRoomItems(){return rooms.filter(x=>x.is_active!==false).map(x=>({id:x.id,label:x.name+(x.long_name?" – "+x.long_name:"")}));}
function teachingTeacherItems(){return teachers.filter(x=>x.is_active!==false).map(x=>({id:x.id,label:(x.short_code||"")+" – "+x.first_name+" "+x.last_name}));}
function teachingClassItems(){return [...classes].sort((a,b)=>(a.grade_level?.sort_order??99)-(b.grade_level?.sort_order??99)||a.name.localeCompare(b.name,"de")).map(x=>({id:x.id,label:teachingClassLabel(x)}));}
function setHiddenMultiSelect(id,ids){
  const el=$(id);if(!el)return;
  [...el.options].forEach(o=>o.selected=ids.includes(o.value));
}
function setHiddenSingleSelect(id,ids){const el=$(id);if(el)el.value=ids[0]||"";}
function submitTeachingInline(status,controls){
  if(status?.dataset.saving==="1")return;
  const teacherIds=controls.teachers.getSelectedIds(),classIds=controls.classes.getSelectedIds();
  const roomIds=controls.rooms.getSelectedIds(),baseRoomIds=controls.baseRooms.getSelectedIds();
  if(!controls.weekly.value||!controls.subject.value||!classIds.length){
    if(status){status.textContent="WST, Fach und Klasse erforderlich";status.style.color="#a12626";}
    return;
  }
  if(status){status.dataset.saving="1";status.textContent="Speichert …";status.style.color="";}
  $("teachingId").value=controls.teachingId||"";
  $("teachingWeekly").value=controls.weekly.value;
  $("teachingAnnual").value=controls.annual.value;
  $("teachingSubject").value=controls.subject.value;
  $("teachingDouble").value=controls.double.value;
  $("teachingBlock").value=controls.block.value;
  $("teachingClass").disabled=false;
  [...$("teachingClass").options].forEach(o=>o.selected=classIds.includes(o.value));
  [...$("teachingTeachers").options].forEach(o=>o.selected=teacherIds.includes(o.value));
  setHiddenMultiSelect("teachingRoomMulti",roomIds);
  setHiddenMultiSelect("teachingBaseRoomMulti",baseRoomIds);
  setHiddenSingleSelect("teachingRoom",roomIds);
  setHiddenSingleSelect("teachingBaseRoom",baseRoomIds);
  window.__teachingInlineStatus=status||null;
  $("teachingForm").requestSubmit();
}

function makeInlineControls(tr, data){
  const cells=tr.cells;
  const makeInput=(type,value,placeholder)=>{
    const el=document.createElement("input");el.type=type;el.value=value??"";el.placeholder=placeholder||"";el.className="teaching-cell-input";el.style.width="100%";el.style.minWidth="55px";el.style.boxSizing="border-box";return el;
  };
  const weekly=makeInput("number",data.weekly,"WST");weekly.min="1";weekly.max="40";weekly.step="1";
  const annual=makeInput("number",data.annual,"JST");annual.min="0";annual.max="1200";
  const subject=document.createElement("select");subject.className="teaching-cell-input";subject.style.width="100%";
  subject.add(new Option("Fach …",""));subjects.filter(x=>x.is_active!==false).forEach(x=>subject.add(new Option(x.short_code||x.name,x.id)));subject.value=data.subjectId||"";
  const double=makeInput("text",data.double,"Doppelstunden");double.maxLength=30;
  const block=makeInput("number",data.block,"Block");block.min="1";block.max="40";
  const teachersPicker=createTeachingDragPicker(teachingTeacherItems(),data.teacherIds,"Lehrkräfte");
  const classesPicker=createTeachingDragPicker(teachingClassItems(),data.classIds,"Klassen");
  const roomsPicker=createTeachingDragPicker(teachingRoomItems(),data.roomIds,"Fachräume");
  const baseRoomsPicker=createTeachingDragPicker(teachingRoomItems(),data.baseRoomIds,"Stammräume");
  if(data.lockClass){classesPicker.style.pointerEvents="none";classesPicker.style.opacity=".65";classesPicker.title="Die Klasse des UV-Eintrags bleibt bestehen.";classesPicker.setAttribute("aria-disabled","true");}
  const status=document.createElement("span");status.className="teaching-inline-status";status.textContent="Enter = speichern";
  const save=document.createElement("button");save.type="button";save.className="teaching-inline-save";save.textContent="✓";save.title="Unterricht speichern";
  const controls={teachingId:data.teachingId,weekly,annual,subject,double,block,teachers:teachersPicker,classes:classesPicker,rooms:roomsPicker,baseRooms:baseRoomsPicker};
  const saveNow=()=>submitTeachingInline(status,controls);
  save.addEventListener("click",saveNow);
  [weekly,annual,subject,double,block].forEach(el=>el.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();saveNow();}}));
  subject.addEventListener("change",saveNow);
  [teachersPicker,classesPicker,roomsPicker,baseRoomsPicker].forEach(p=>p.addEventListener("selectioncommit",saveNow));
  const setCell=(index,node)=>{if(cells[index]){cells[index].replaceChildren(node);cells[index].classList.add("teaching-edit-cell");}};
  setCell(4,weekly);setCell(5,annual);setCell(6,teachersPicker);setCell(7,subject);setCell(8,classesPicker);setCell(9,roomsPicker);setCell(10,baseRoomsPicker);setCell(11,double);
  const blockWrap=document.createElement("div");blockWrap.className="teaching-inline-block";blockWrap.append(block,status,save);setCell(12,blockWrap);
  window.__teachingInlineStatus=status;
  return controls;
}

function decorateSelectedTeachingRow(){
  const body=$("teachingTable");if(!body)return;
  if(selectedTeachingId){
    const row=[...body.querySelectorAll("tr")].find(item=>item.dataset.teachingId===selectedTeachingId);
    if(row&&!row.dataset.inlineEditing){
      row.dataset.inlineEditing="1";
      const group=teachingGroups.find(x=>x.id===selectedTeachingId);
      if(group){
        const courseRows=teachingCourses.filter(x=>x.grade_course_group_id===selectedTeachingId);
        const linkedClassIds=teachingClasses.filter(x=>x.grade_course_group_id===selectedTeachingId).map(x=>x.class_id);
        const classIds=linkedClassIds.length?linkedClassIds:classes.filter(x=>x.grade_level_id===group.grade_level_id&&x.school_year_id===group.school_year_id).map(x=>x.id);
        const roomIds=[...new Set(teachingGroupRooms.filter(x=>x.grade_course_group_id===selectedTeachingId).map(x=>x.room_id).concat(courseRows.map(x=>x.room_id).filter(Boolean)))];
        const baseRoomIds=[...new Set(classRoomLinks.filter(x=>classIds.includes(x.class_id)).map(x=>x.room_id).concat(classIds.map(cid=>classes.find(x=>x.id===cid)?.room_id).filter(Boolean)))];
        makeInlineControls(row,{teachingId:selectedTeachingId,weekly:group.weekly_periods,annual:group.annual_periods,subjectId:group.subject_id,double:group.double_lesson_pattern,block:group.block,teacherIds:[...new Set(courseRows.map(x=>x.teacher_id).filter(Boolean))],classIds,roomIds,baseRoomIds});
      }
    }
  }else if(selectedDistributionId){
    const row=[...body.querySelectorAll("tr")].find(item=>item.dataset.distributionId===selectedDistributionId);
    if(row&&!row.dataset.inlineEditing){
      row.dataset.inlineEditing="1";
      const entry=distributionTeachingEntries.find(x=>x.id===selectedDistributionId);
      if(entry){
        const classRoomIds=classRoomLinks.filter(x=>x.class_id===entry.class_id).map(x=>x.room_id);
        const baseRoomIds=[...new Set(classRoomIds.concat(classes.find(x=>x.id===entry.class_id)?.room_id||[]).filter(Boolean))];
        makeInlineControls(row,{teachingId:"",weekly:entry.weekly_periods,annual:"",subjectId:entry.subject_id,double:"",block:"",teacherIds:(entry.class_subject_teachers||[]).map(x=>x.teacher_id).filter(Boolean),classIds:[entry.class_id],roomIds:[],baseRoomIds,lockClass:true});
      }
    }
  }
}

function appendTeachingEntryRow(){
  const body=$("teachingTable");
  if(!body || body.querySelector(".teaching-new-row")) return;
  const tr=document.createElement("tr");tr.className="teaching-new-row";
  const addCell=(node)=>{const td=document.createElement("td");td.append(node);tr.append(td);return td;};
  const blank=document.createElement("span");blank.textContent="＋";blank.title="Neuer Unterricht";addCell(blank);
  addCell(document.createTextNode("Neu"));addCell(document.createTextNode("–"));addCell(document.createTextNode("–"));
  const weekly=document.createElement("input");weekly.type="number";weekly.min="1";weekly.max="40";weekly.placeholder="WST";weekly.className="teaching-cell-input";addCell(weekly);
  const annual=document.createElement("input");annual.type="number";annual.min="0";annual.placeholder="JST";annual.className="teaching-cell-input";addCell(annual);
  const subject=document.createElement("select");subject.className="teaching-cell-input";subject.add(new Option("Fach …",""));subjects.filter(x=>x.is_active!==false).forEach(x=>subject.add(new Option(x.short_code||x.name,x.id)));addCell(document.createTextNode("")); // placeholder cell for teacher picker
  const teacherPicker=createTeachingDragPicker(teachingTeacherItems(),[],"Lehrkräfte");tr.cells[6].append(teacherPicker);
  addCell(subject);
  const classPicker=createTeachingDragPicker(teachingClassItems(),[],"Klassen");addCell(classPicker);
  const roomPicker=createTeachingDragPicker(teachingRoomItems(),[],"Fachräume");addCell(roomPicker);
  const baseRoomPicker=createTeachingDragPicker(teachingRoomItems(),[],"Stammräume");addCell(baseRoomPicker);
  const double=document.createElement("input");double.placeholder="Doppelstunden";double.className="teaching-cell-input";addCell(double);
  const block=document.createElement("input");block.type="number";block.min="1";block.placeholder="Block";block.className="teaching-cell-input";addCell(block);
  const status=document.createElement("span");status.className="teaching-inline-status";status.textContent="Enter = speichern";
  const save=document.createElement("button");save.type="button";save.className="teaching-inline-save";save.textContent="＋";save.title="Unterricht anlegen";
  const controls={teachingId:"",weekly,annual,subject,double,block,teachers:teacherPicker,classes:classPicker,rooms:roomPicker,baseRooms:baseRoomPicker};
  const saveNow=()=>submitTeachingInline(status,controls);save.addEventListener("click",saveNow);
  [weekly,annual,subject,double,block].forEach(el=>el.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();saveNow();}}));
  /* Neue Zeile wird erst mit Enter oder Plus verbindlich angelegt. */
  tr.cells[12].append(status,save);
  body.append(tr);
}



/* Excel-Import für Unterricht */
let teachingImportRows = [];
let teachingImportWorkbookYear = "";

function normalizeImportValue(value) {
  return String(value ?? "").trim().toLocaleLowerCase("de")
    .replace(/ä/g,"ae").replace(/ö/g,"oe").replace(/ü/g,"ue").replace(/ß/g,"ss")
    .replace(/[^a-z0-9]/g,"");
}
function splitImportValues(value, splitWhitespace = false) {
  const raw = String(value ?? "").trim();
  if (!raw) return [];
  const parts = raw.split(/[,\n;]+/).flatMap(part => splitWhitespace ? part.trim().split(/\s+/) : [part.trim()]);
  return [...new Set(parts.map(x => x.trim()).filter(Boolean))];
}
function importFindByName(list, value, fields) {
  const key = normalizeImportValue(value);
  return list.find(item => fields.some(field => normalizeImportValue(item[field]) === key));
}
function setTeachingImportMessage(message, isError = false) {
  $("teachingImportMessage").textContent = message;
  $("teachingImportMessage").style.color = isError ? "#a12626" : "";
}
function updateTeachingImportYears(preferredName = "") {
  const select = $("teachingImportYear");
  const current = preferredName || select.value;
  select.replaceChildren(new Option("Schuljahr auswählen …", ""));
  schoolYears.forEach(year => select.add(new Option(year.name + (year.is_active ? " (aktiv)" : ""), year.id)));
  const preferred = schoolYears.find(y => normalizeImportValue(y.name) === normalizeImportValue(current) || (parseImportSchoolYear(y.name) && parseImportSchoolYear(y.name) === parseImportSchoolYear(current)));
  if (preferred) select.value = preferred.id;
  else if (!current) select.value = schoolYears.find(y => y.is_active)?.id || "";
}
function parseImportSchoolYear(text) {
  const match = String(text || "").match(/(20\d{2})\s*[\/-]\s*(\d{2,4})/);
  if (!match) return "";
  const end = match[2].length === 2 ? "20" + match[2] : match[2];
  return match[1] + "/" + end;
}
function importColumnIndex(headers, candidates) {
  return headers.findIndex(header => candidates.includes(normalizeImportValue(header)) ||
    candidates.some(candidate => candidate.endsWith("*") && normalizeImportValue(header).startsWith(candidate.slice(0,-1))));
}
function renderTeachingImportPreview() {
  const preview = $("teachingImportPreview");
  const summary = $("teachingImportSummary");
  const groups = $("teachingImportGroups");
  preview.hidden = false;
  const invalid = teachingImportRows.filter(row => row.errors.length);
  const classesUsed = [...new Set(teachingImportRows.flatMap(row => row.classes.map(c => c.name)))];
  summary.innerHTML = "";
  [
    [teachingImportRows.length, "Unterrichtszeilen"],
    [classesUsed.length, "Klassen"],
    [teachingImportRows.filter(row => !row.errors.length).length, "Importierbar"],
    [invalid.length, "Mit Zuordnungsfehlern"]
  ].forEach(([value,label]) => {
    const card = document.createElement("div"); card.className = "import-stat";
    const strong = document.createElement("strong"); strong.textContent = value;
    const span = document.createElement("span"); span.textContent = label;
    card.append(strong,span); summary.append(card);
  });
  groups.replaceChildren();
  const classNames = [...classesUsed].sort((a,b) => {
    const ca = classes.find(x => x.name === a), cb = classes.find(x => x.name === b);
    return (ca?.grade_level?.sort_order ?? 99) - (cb?.grade_level?.sort_order ?? 99) || a.localeCompare(b,"de");
  });
  classNames.forEach(className => {
    const details = document.createElement("details"); details.className = "import-class-group"; details.open = classNames.length <= 8;
    const heading = document.createElement("summary");
    const count = teachingImportRows.filter(row => row.classes.some(c => c.name === className)).length;
    heading.textContent = className + " · " + count + " Unterrichtseinträge"; details.append(heading);
    const wrap = document.createElement("div"); wrap.className = "table-wrap";
    const table = document.createElement("table");
    const thead = document.createElement("thead"); const hr = document.createElement("tr");
    ["WST","JST","Lehrer","Fach","Schülergruppe","Fachraum","Stammraum","Doppelstunde","Block","Prüfung"].forEach(label => { const th=document.createElement("th");th.textContent=label;hr.append(th); });
    thead.append(hr); table.append(thead);
    const tbody = document.createElement("tbody");
    teachingImportRows.filter(row => row.classes.some(c => c.name === className)).forEach(row => {
      const tr = document.createElement("tr");
      const values = [row.weekly,row.annual ?? "–",row.teacherNames.join(", ") || "–",row.subjectName,row.studentGroup || "–",row.roomNames.join(", ") || "–",row.baseRoomNames.join(", ") || "–",row.double || "–",row.block ?? "–",row.errors.join(" · ") || "OK"];
      values.forEach((value,index) => { const td=document.createElement("td");td.textContent=String(value);if(index===9&&row.errors.length)td.className="import-error-cell";tr.append(td); });
      tbody.append(tr);
    });
    table.append(tbody);wrap.append(table);details.append(wrap);groups.append(details);
  });
  const selectedYearId=$("teachingImportYear").value;
  const yearMismatch=!!selectedYearId&&teachingImportRows.some(row=>row.classes.some(cls=>cls.school_year_id!==selectedYearId));
  $("runTeachingImportButton").disabled = !teachingImportRows.length || invalid.length > 0 || !selectedYearId || yearMismatch;
  $("teachingImportResult").textContent = invalid.length ? "Bitte zuerst alle markierten Zuordnungsfehler beheben. Der Import ist noch gesperrt." : yearMismatch ? "Mindestens eine Klasse gehört nicht zum ausgewählten Schuljahr. Bitte Klassen- und Schuljahreszuordnung prüfen." : "Vorschau geprüft. Der Import kann gestartet werden.";
}
async function readTeachingImportFile(file) {
  if (!window.XLSX) return setTeachingImportMessage("Die Excel-Bibliothek konnte nicht geladen werden. Bitte Seite neu laden.", true);
  setTeachingImportMessage("Excel-Datei wird eingelesen …");
  $("teachingImportPreview").hidden = true;
  teachingImportRows = [];
  try {
    const workbook = XLSX.read(await file.arrayBuffer(), {type:"array"});
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json(sheet, {header:1,defval:"",raw:false});
    let headerRow = -1;
    for (let i=0;i<Math.min(matrix.length,30);i++) {
      const normalized = matrix[i].map(normalizeImportValue);
      if (normalized.some(x => x === "lehrer") && normalized.some(x => x === "fach") && normalized.some(x => x === "klassen")) { headerRow=i; break; }
    }
    if (headerRow < 0) return setTeachingImportMessage("Keine passende Unterrichtstabelle gefunden. Erwartet werden mindestens die Spalten Lehrer, Fach und Klassen.", true);
    const headers = matrix[headerRow];
    const col = {
      weekly:importColumnIndex(headers,["wst","wsd"]), annual:importColumnIndex(headers,["jst"]),
      teacher:importColumnIndex(headers,["lehrer"]), subject:importColumnIndex(headers,["fach"]),
      classes:importColumnIndex(headers,["klassen"]), studentGroup:importColumnIndex(headers,["schuelergruppe*"]),
      room:importColumnIndex(headers,["fachraum"]), baseRoom:importColumnIndex(headers,["stammraum"]),
      double:importColumnIndex(headers,["doppstd","doppelstunde"]), block:importColumnIndex(headers,["block"])
    };
    if ([col.weekly,col.teacher,col.subject,col.classes].some(index => index < 0)) return setTeachingImportMessage("Pflichtspalten fehlen: WST/WSD, Lehrer, Fach oder Klassen.", true);
    let yearText = "";
    for (let i=0;i<headerRow;i++) for (const cell of matrix[i]) { const parsed=parseImportSchoolYear(cell); if(parsed){yearText=parsed;break;} }
    teachingImportWorkbookYear = yearText;
    updateTeachingImportYears(yearText);
    const parsedRows = [];
    for (let i=headerRow+1;i<matrix.length;i++) {
      const cells = matrix[i];
      if (!cells.some(value => String(value ?? "").trim())) continue;
      const raw = index => index >= 0 ? cells[index] : "";
      const classNames = splitImportValues(raw(col.classes));
      const subjectName = String(raw(col.subject) || "").trim();
      const teacherNames = splitImportValues(raw(col.teacher));
      const roomNames = splitImportValues(raw(col.room),true);
      const baseRoomNames = splitImportValues(raw(col.baseRoom),true);
      const row = {
        sourceRow:i+1, weekly:Number(String(raw(col.weekly)).replace(",",".")),
        annual:String(raw(col.annual)).trim()?Number(String(raw(col.annual)).replace(",",".")):null,
        teacherNames, subjectName, classNames, studentGroup:String(raw(col.studentGroup)).trim(),
        roomNames, baseRoomNames, double:String(raw(col.double)).trim(),
        block:String(raw(col.block)).trim()?Number(String(raw(col.block)).replace(",",".")):null,
        classes:[], teachers:[], subject:null, rooms:[], baseRooms:[], errors:[]
      };
      if (!Number.isInteger(row.weekly) || row.weekly < 1 || row.weekly > 40) row.errors.push("Ungültige WST");
      if (row.annual !== null && (!Number.isInteger(row.annual) || row.annual < 0)) row.errors.push("Ungültige JST");
      if (row.block !== null && (!Number.isInteger(row.block) || row.block < 1)) row.errors.push("Ungültiger Block");
      row.subject = importFindByName(subjects,subjectName,["short_code","name"]);
      if (!row.subject) row.errors.push("Fach nicht gefunden: " + subjectName);
      classNames.forEach(name => {
        const item=importFindByName(classes,name,["name"]);
        if(item){if(!row.classes.some(x=>x.id===item.id))row.classes.push(item);}
        else row.errors.push("Klasse nicht gefunden: " + name);
      });
      if (!classNames.length) row.errors.push("Keine Klasse angegeben");
      teacherNames.forEach(name => {
        const item=importFindByName(teachers,name,["short_code"]);
        if(item){if(!row.teachers.some(x=>x.id===item.id))row.teachers.push(item);}
        else row.errors.push("Lehrkraft nicht gefunden: " + name);
      });
      roomNames.forEach(name => {
        const item=importFindByName(rooms,name,["name","long_name"]);
        if(item){if(!row.rooms.some(x=>x.id===item.id))row.rooms.push(item);}
        else row.errors.push("Fachraum nicht gefunden: " + name);
      });
      baseRoomNames.forEach(name => {
        const item=importFindByName(rooms,name,["name","long_name"]);
        if(item){if(!row.baseRooms.some(x=>x.id===item.id))row.baseRooms.push(item);}
        else row.errors.push("Stammraum nicht gefunden: " + name);
      });
      const years = new Set(row.classes.map(x=>x.school_year_id));
      if (years.size > 1) row.errors.push("Klassen liegen in mehreren Schuljahren");
      parsedRows.push(row);
    }
    teachingImportRows = parsedRows;
    if (!parsedRows.length) return setTeachingImportMessage("Die Tabelle enthält keine Unterrichtsdaten.", true);
    renderTeachingImportPreview();
    setTeachingImportMessage("Datei „" + file.name + "“ erkannt · Tabellenblatt „" + sheetName + "“ · " + parsedRows.length + " Unterrichtszeilen.");
  } catch (error) {
    setTeachingImportMessage("Excel-Datei konnte nicht verarbeitet werden: " + error.message, true);
  }
}
async function executeTeachingImport() {
  const yearId = $("teachingImportYear").value;
  if (!yearId || !teachingImportRows.length || teachingImportRows.some(row=>row.errors.length)) return;
  if (teachingImportRows.some(row=>row.classes.some(cls=>cls.school_year_id!==yearId))) {
    return setTeachingImportMessage("Mindestens eine Klasse gehört nicht zum ausgewählten Schuljahr. Bitte Schuljahr prüfen.",true);
  }
  const button=$("runTeachingImportButton");button.disabled=true;button.textContent="Import läuft …";
  let created=0, updated=0, linkedClasses=0, linkedTeachers=0;
  const importedGroups = new Map();
  try {
    for (const row of teachingImportRows) {
      // Eine Excel-Zeile darf Klassen aus mehreren Jahrgängen enthalten.
      // SUV 27 speichert dafür je Jahrgang eine Unterrichtsgruppe.
      const gradeBuckets = new Map();
      row.classes.forEach(cls=>{
        if(!gradeBuckets.has(cls.grade_level_id))gradeBuckets.set(cls.grade_level_id,[]);
        gradeBuckets.get(cls.grade_level_id).push(cls);
      });
      for (const [gradeId, gradeClasses] of gradeBuckets) {
        const importKey=[yearId,gradeId,row.subject.id,row.studentGroup].join("|");
        const existing = importedGroups.get(importKey) || teachingGroups.find(group =>
          group.school_year_id===yearId && group.grade_level_id===gradeId &&
          group.subject_id===row.subject.id && String(group.student_group||"")===row.studentGroup
        );
        const payload={
          school_year_id:yearId,grade_level_id:gradeId,subject_id:row.subject.id,
          student_group:row.studentGroup||null,weekly_periods:row.weekly,
          annual_periods:row.annual,double_lesson_pattern:row.double||null,
          block:row.block,course_count:Math.max(1,row.teachers.length)
        };
        let group;
        if(existing){
          const result=await db.from("grade_course_groups").update(payload).eq("id",existing.id).select("id,teaching_number").single();
          if(result.error)throw new Error("Unterrichtsgruppe konnte nicht aktualisiert werden: "+result.error.message);
          group=result.data;updated++;
        }else{
          const result=await db.from("grade_course_groups").insert(payload).select("id,teaching_number").single();
          if(result.error)throw new Error("Unterrichtsgruppe konnte nicht angelegt werden: "+result.error.message);
          group=result.data;created++;
        }
        importedGroups.set(importKey,group);
        const classLinks=await db.from("grade_course_group_classes").select("id,class_id").eq("grade_course_group_id",group.id);
        if(classLinks.error)throw new Error(classLinks.error.message);
        const knownClassIds=new Set((classLinks.data||[]).map(x=>x.class_id));
        const newClassIds=gradeClasses.map(x=>x.id).filter(id=>!knownClassIds.has(id));
        if(newClassIds.length){
          const result=await db.from("grade_course_group_classes").insert(newClassIds.map(class_id=>({grade_course_group_id:group.id,class_id})));
          if(result.error)throw new Error("Klassenzuordnung fehlgeschlagen: "+result.error.message);
          linkedClasses+=newClassIds.length;
        }
        const oldCourses=await db.from("grade_courses").select("id,course_number,teacher_id").eq("grade_course_group_id",group.id).order("course_number");
        if(oldCourses.error)throw new Error(oldCourses.error.message);
        const currentCourses=oldCourses.data||[];
        const missingTeachers=row.teachers.filter(t=>!currentCourses.some(c=>c.teacher_id===t.id));
        for(const teacher of missingTeachers){
          const number=currentCourses.reduce((max,c)=>Math.max(max,c.course_number||0),0)+1;
          const result=await db.from("grade_courses").insert({
            grade_course_group_id:group.id,course_number:number,
            course_name:(row.subject.name||"Unterricht")+" "+number,teacher_id:teacher.id,
            room_id:row.rooms[0]?.id||null
          });
          if(result.error)throw new Error("Lehrkraftzuordnung fehlgeschlagen: "+result.error.message);
          currentCourses.push({course_number:number,teacher_id:teacher.id});linkedTeachers++;
        }
        const countUpdate=await db.from("grade_course_groups").update({course_count:Math.max(1,currentCourses.length)}).eq("id",group.id);
        if(countUpdate.error)throw new Error("Kursanzahl konnte nicht aktualisiert werden: "+countUpdate.error.message);
        const oldGroupRooms=await db.from("grade_course_group_rooms").select("room_id").eq("grade_course_group_id",group.id);
        if(oldGroupRooms.error)throw new Error(oldGroupRooms.error.message);
        const knownRoomIds=new Set((oldGroupRooms.data||[]).map(x=>x.room_id));
        const newRoomIds=row.rooms.map(x=>x.id).filter(id=>!knownRoomIds.has(id));
        if(newRoomIds.length){
          const result=await db.from("grade_course_group_rooms").insert(newRoomIds.map(room_id=>({grade_course_group_id:group.id,room_id})));
          if(result.error)throw new Error("Fachraumzuordnung fehlgeschlagen: "+result.error.message);
        }
      }
      for(const cls of row.classes){
        if(row.baseRooms.length){
          const removed=await db.from("class_rooms").delete().eq("class_id",cls.id);
          if(removed.error)throw new Error("Bisherige Stammraumzuordnung konnte nicht ersetzt werden: "+removed.error.message);
          const inserted=await db.from("class_rooms").insert(row.baseRooms.map(room=>({class_id:cls.id,room_id:room.id})));
          if(inserted.error)throw new Error("Stammraumzuordnung fehlgeschlagen: "+inserted.error.message);
          const primary=await db.from("classes").update({room_id:row.baseRooms[0].id}).eq("id",cls.id);
          if(primary.error)throw new Error("Hauptstammraum konnte nicht gespeichert werden: "+primary.error.message);
        }
      }
    }
    await loadTeaching();
    setTeachingImportMessage("Import abgeschlossen: "+created+" neue Unterrichtsgruppen, "+updated+" aktualisierte Gruppen, "+linkedClasses+" neue Klassenzuordnungen und "+linkedTeachers+" Lehrkraftzuordnungen.");
    $("teachingImportResult").textContent="Die Daten wurden in SUV 27 gespeichert.";
    button.textContent="Import abgeschlossen";
  } catch(error) {
    await loadTeaching();
    setTeachingImportMessage("Import wurde mit einem Fehler angehalten: "+error.message,true);
    $("teachingImportResult").textContent="Bitte Datenbank prüfen. Bereits erfolgreich gespeicherte Teilschritte bleiben erhalten.";
    button.disabled=false;button.textContent="Import erneut starten";
  }
}
$("teachingImportFile").addEventListener("change",event=>{
  const file=event.target.files?.[0];if(file)readTeachingImportFile(file);
});
$("teachingImportYear").addEventListener("change",renderTeachingImportPreview);
$("runTeachingImportButton").addEventListener("click",executeTeachingImport);
$("cancelTeachingImportButton").addEventListener("click",()=>{
  teachingImportRows=[];$("teachingImportFile").value="";$("teachingImportPreview").hidden=true;
  $("teachingImportResult").textContent="";setTeachingImportMessage("Vorschau verworfen. Bitte eine neue Datei auswählen.");
});

function showPage(page,button){
  document.querySelectorAll(".ribbon-action[data-page]").forEach(item=>item.classList.toggle("active",item===button));
  const isRooms=page==="rooms", isSubjects=page==="subjects", isTeachers=page==="teachers", isClasses=page==="classes", isTeaching=page==="unterricht", isImport=page==="import";
  $("roomsPage").hidden=!isRooms; $("subjectsPage").hidden=!isSubjects; $("teachersPage").hidden=!isTeachers; $("classesPage").hidden=!isClasses; $("unterrichtPage").hidden=!isTeaching; $("importPage").hidden=!isImport;
  $("placeholderPage").hidden=isRooms||isSubjects||isTeachers||isClasses||isTeaching||isImport;
  $("placeholderTitle").textContent=button.textContent.trim(); $("pageTitle").textContent=button.textContent.trim();
  const breadcrumb=document.querySelector(".breadcrumb"); if(breadcrumb)breadcrumb.textContent=isImport?"SUV 27 / Eingabe / Import":"SUV 27 / Stammdaten";
  if(isSubjects)renderSubjects();
  if(isTeachers)renderTeachers();
  if(isClasses)renderClasses();
  if(isTeaching){updateTeachingClassFilter();renderTeaching();}
  if(isImport){updateTeachingImportYears();$("pageTitle").textContent="Import";}
}
document.querySelectorAll(".ribbon-action[data-page]").forEach(button=>button.addEventListener("click",()=>showPage(button.dataset.page,button)));
$("refreshButton").addEventListener("click",async()=>{await loadRooms();await loadSubjects();await loadTeachers();await loadClasses();await loadTeaching();});

db.auth.onAuthStateChange((_event, session) => {
  if (!session) showLogin();
});
startApp();