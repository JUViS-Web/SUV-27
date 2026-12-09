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
$("refreshButton").addEventListener("click", async () => {
  await Promise.all([loadRooms(), loadSubjects()]);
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

document.querySelectorAll(".ribbon-action[data-page]").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".ribbon-action").forEach(item => item.classList.remove("active"));
    button.classList.add("active");
    const page = button.dataset.page;
    const implemented = page === "rooms";
    $("roomsPage").hidden = !implemented;
    $("placeholderPage").hidden = implemented;
    $("placeholderTitle").textContent = button.textContent.trim();
    $("pageTitle").textContent = button.textContent.trim();
  });
});

db.auth.onAuthStateChange((_event, session) => {
  if (!session) showLogin();
});
startApp();