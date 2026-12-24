import "./components/math-grid/math-grid.js";
import "./components/plane/plane.js";
import "./components/tasks/index.js";
import { TaskRegistry } from "./components/task-registry.js";
import { TaskRenderer } from "./components/task-renderer.js";

const form = document.querySelector("#workbook-form");
const workbookModeBanner = document.querySelector("#workbook-mode-banner");
const workbookModeBannerText = document.querySelector("#workbook-mode-banner-text");
const emptyState = document.querySelector("#empty-state");
const emptyStateTitle = document.querySelector("#empty-state-title");
const emptyStateDescription = document.querySelector("#empty-state-description");
const emptyOpenButton = document.querySelector("#empty-open");
const emptyCreateButton = document.querySelector("#empty-create");
const assignmentList = document.querySelector("#assignment-list");
const status = document.querySelector("#status");
const statusText = document.querySelector("#status-text");
const statusUndoButton = document.querySelector("#status-undo");
const workbookDescriptionInput = document.querySelector("#workbook-description");
const verificationSection = document.querySelector("#verification-section");
const ratingPicker = document.querySelector("#rating-picker");
const RATING_EMOJIS = Object.freeze(["😟", "😐", "🙂", "😊", "🤩"]);
const settingsDialog = document.querySelector("#settings-dialog");
const settingsForm = document.querySelector("#settings-form");
const settingsProfileContext = document.querySelector("#settings-profile-context");
const settingsCancelButton = document.querySelector("#settings-cancel");
const settingsFormError = document.querySelector("#settings-form-error");
const profileNameError = document.querySelector("#profile-name-error");
const profileClassError = document.querySelector("#profile-class-error");
const profileEmailError = document.querySelector("#profile-email-error");
const aboutDialog = document.querySelector("#about-dialog");
const aboutVersion = document.querySelector("#about-version");
const profileNameLabel = document.querySelector("#profile-name-label");
const profileEmailLabel = document.querySelector("#profile-email-label");
const profileNameInput = document.querySelector("#profile-name");
const profileEmailInput = document.querySelector("#profile-email");
const profileClassField = document.querySelector("#profile-class-field");
const profileClassInput = document.querySelector("#profile-class");
const addAssignmentButton = document.querySelector("#add-assignment");
const senderSection = document.querySelector("#sender-section");
const senderName = document.querySelector("#sender-name");
const toolbarCreate = document.querySelector("#toolbar-create");
const toolbarOpen = document.querySelector("#toolbar-open");
const toolbarSave = document.querySelector("#toolbar-save");
const toolbarSaveAs = document.querySelector("#toolbar-save-as");
const toolbarSettings = document.querySelector("#toolbar-settings");
const toolbarProfile = document.querySelector("#toolbar-profile");
const toolbarProfileRole = document.querySelector("#toolbar-profile-role");
const toolbarProfileName = document.querySelector("#toolbar-profile-name");
const toolbarSaveStatus = document.querySelector("#toolbar-save-status");
const toolbarSaveStatusLabel = document.querySelector("#toolbar-save-status-label");

const USER_MODES = Object.freeze({
  TEACHER: "teacher",
  STUDENT: "student"
});
const TEACHER_DETAILS_STORAGE_KEY = "pensum-author-details";
const STUDENT_DETAILS_STORAGE_KEY = "pensum-student-details";
const MAX_GRID_ROWS = 200;
const MAX_GRID_COLUMNS = 200;
const PLANE_GRID_SPAN = 20;
const MAX_PLANE_POINTS = 100;
const MAX_PLANE_SEGMENTS = 200;
const PLANE_LABEL_PATTERN = /^[A-Z](?:[1-9][0-9]?)?$/;
const MAX_TASKS_PER_ASSIGNMENT = 100;

let pendingUndo = null;

function clearPendingUndo() {
  pendingUndo = null;
  statusUndoButton.hidden = true;
}

function showStatus(message, type = "") {
  clearPendingUndo();
  statusText.textContent = message;
  status.className = type ? `status status-${type}` : "status";
}

statusUndoButton.addEventListener("click", () => {
  const undo = pendingUndo;
  if (!undo) return;
  clearPendingUndo();
  undo();
});

function serializeDocument(documentData) {
  const serializable = { ...documentData };
  delete serializable["created-at"];
  return JSON.stringify(serializable);
}

function getDocumentSnapshot() {
  return serializeDocument(createDocument());
}

function isDirty() {
  return workbookOpen && savedSnapshot !== null && getDocumentSnapshot() !== savedSnapshot;
}

function markWorkbookSaved() {
  savedSnapshot = getDocumentSnapshot();
  syncToolbar();
}

function updateSaveStatus(dirty, canSaveWorkbook) {
  toolbarSaveStatus.hidden = !workbookOpen;
  if (!workbookOpen) return;

  let state;
  let label;
  if (saveInProgress) {
    state = "is-saving";
    label = "Պահպանվում է…";
  } else if (dirty) {
    state = "is-dirty";
    label = "Չպահպանված";
  } else if (canSaveWorkbook && !currentWorkbookPath) {
    state = "is-neutral";
    label = "Դեռ չի պահպանվել";
  } else {
    state = "is-saved";
    label = "Պահպանված է";
  }
  toolbarSaveStatus.classList.remove("is-dirty", "is-saved", "is-neutral", "is-saving");
  toolbarSaveStatus.classList.add(state);
  toolbarSaveStatusLabel.textContent = label;
  toolbarSaveStatus.setAttribute("aria-label", `Տետրակի կարգավիճակ՝ ${label}`);
}

function syncToolbar() {
  if (toolbarSyncTimer !== null) {
    clearTimeout(toolbarSyncTimer);
    toolbarSyncTimer = null;
  }

  const isTeacher = userMode === USER_MODES.TEACHER;
  const canSaveWorkbook = isTeacher || !workbookVerified;
  const dirty = isDirty();
  toolbarCreate.hidden = !isTeacher;
  toolbarCreate.disabled = saveInProgress;
  toolbarOpen.disabled = saveInProgress;
  toolbarSave.hidden = !canSaveWorkbook;
  toolbarSave.disabled =
    !canSaveWorkbook || !workbookOpen || saveInProgress || !dirty;
  toolbarSaveAs.hidden = !canSaveWorkbook;
  toolbarSaveAs.disabled = !canSaveWorkbook || !workbookOpen || saveInProgress;
  updateSaveStatus(dirty, canSaveWorkbook);
}

function scheduleToolbarSync() {
  if (toolbarSyncTimer !== null) clearTimeout(toolbarSyncTimer);
  toolbarSyncTimer = setTimeout(() => {
    toolbarSyncTimer = null;
    syncToolbar();
  }, 200);
}

function loadProfileDetails(storageKey, profileName, includeClass = false) {
  const emptyDetails = includeClass
    ? { name: "", email: "", class: "" }
    : { name: "", email: "" };
  try {
    const savedDetails = localStorage.getItem(storageKey);
    if (!savedDetails) return emptyDetails;

    const details = JSON.parse(savedDetails);
    if (
      !details ||
      typeof details.name !== "string" ||
      typeof details.email !== "string" ||
      (details.class !== undefined && typeof details.class !== "string")
    ) {
      throw new Error(`Պահպանված ${profileName} տվյալները սխալ ձևաչափ ունեն։`);
    }
    return {
      name: details.name,
      email: details.email,
      ...(includeClass ? { class: details.class ?? "" } : {})
    };
  } catch (error) {
    showStatus(`Չհաջողվեց կարդալ ${profileName} կարգավորումները։ ${error.message}`, "error");
    return emptyDetails;
  }
}

let userMode = USER_MODES.STUDENT;
let teacherDetails = loadProfileDetails(TEACHER_DETAILS_STORAGE_KEY, "դասատուի");
let studentDetails = loadProfileDetails(STUDENT_DETAILS_STORAGE_KEY, "սովորողի", true);
let savedSnapshot = null;
let saveInProgress = false;
let currentWorkbookPath = null;
let documentGeneration = 0;
let workbookCreatedAt = null;
let workbookRating = "";
let workbookOpen = false;
let hasLoadedWorkbook = false;
let workbookSolved = false;
let workbookVerified = false;
let workbookTeacher = null;
let workbookStudent = null;
let pendingWorkbookProcessing = Promise.resolve();
let toolbarSyncTimer = null;

function updateProfileDisplay() {
  const isTeacher = userMode === USER_MODES.TEACHER;
  const details = isTeacher ? teacherDetails : studentDetails;
  const name = details.name.trim();
  const roleLabel = isTeacher ? "Դասատու" : "Սովորող";
  toolbarProfileRole.textContent = roleLabel;
  toolbarProfileName.textContent = name;
  toolbarProfileName.hidden = !name;
  toolbarProfile.title = name ? `${roleLabel}՝ ${name}` : roleLabel;
  emptyStateTitle.textContent = isTeacher ? "Բացիր կամ ստեղծիր տետրակ" : "Բացիր տետրակը";
  emptyStateDescription.textContent = isTeacher
    ? "Ստեղծիր նոր տետրակ կամ բացիր արդեն գոյություն ունեցող .pdw ֆայլը։"
    : "Բացիր ուսուցչի ուղարկած .pdw տետրակը, լրացրու առաջադրանքները և պահպանիր լուծումը։";
  emptyCreateButton.hidden = !isTeacher;
}

function updateWorkbookModeBanner() {
  let tone = "";
  let message = "";
  if (!workbookOpen) {
    workbookModeBanner.hidden = true;
    return;
  }
  if (userMode === USER_MODES.STUDENT && workbookVerified) {
    tone = "mode-banner-locked";
    message = "Ստուգված տետրակ․ միայն դիտման համար։";
  } else if (userMode === USER_MODES.TEACHER && workbookSolved) {
    tone = "mode-banner-review";
    message = "Լուծված տետրակ․ պայմաններն ու լուծումները միայն դիտման համար են։ Կարող ես ավելացնել մեկնաբանություններ և գնահատական։";
  } else if (userMode === USER_MODES.STUDENT && hasLoadedWorkbook) {
    tone = "mode-banner-info";
    message = "Պայմանները միայն դիտման համար են։ Լրացրու լուծումները և պահպանիր տետրակը։";
  }
  workbookModeBanner.hidden = !message;
  workbookModeBanner.className = tone ? `mode-banner ${tone}` : "mode-banner";
  workbookModeBannerText.textContent = message;
}

function applyUserMode(assignments = collectAssignments()) {
  const isTeacher = userMode === USER_MODES.TEACHER;
  const canEditTeacherContent = isTeacher && !workbookSolved;
  emptyState.hidden = workbookOpen;
  form.hidden = !workbookOpen;
  updateWorkbookModeBanner();
  form.elements.title.readOnly = !canEditTeacherContent;
  workbookDescriptionInput.readOnly = !canEditTeacherContent;
  addAssignmentButton.hidden = !canEditTeacherContent;
  assignmentList.replaceChildren(addAssignmentButton);
  assignments.forEach(createAssignment);
  updateReviewControls();
  updateSenderInfo();
  updateProfileDisplay();
  updateSettingsProfileFields();
  syncToolbar();
}

function updateSenderInfo() {
  const name = workbookStudent?.name?.trim() ?? "";
  const studentClass = workbookStudent?.class?.trim() ?? "";
  const senderText = [name, studentClass].filter(Boolean).join(", ");
  const showSender = userMode === USER_MODES.TEACHER && Boolean(senderText);
  senderSection.hidden = !showSender;
  senderName.textContent = showSender ? senderText : "";
}

function updateReviewControls() {
  const canEditReview = workbookSolved && userMode === USER_MODES.TEACHER;
  verificationSection.hidden = !workbookSolved;
  renderRatingPicker(canEditReview);
}

function renderRatingPicker(enabled) {
  ratingPicker.querySelectorAll("button").forEach(button => {
    button.setAttribute("aria-checked", String(button.dataset.emoji === workbookRating));
    button.disabled = !enabled;
  });
}

ratingPicker.addEventListener("click", event => {
  const button = event.target.closest("button[data-emoji]");
  if (!button || button.disabled) return;
  // Նույն ժպտիկին կրկին սեղմելը ընտրությունը հանում է։
  workbookRating = workbookRating === button.dataset.emoji ? "" : button.dataset.emoji;
  renderRatingPicker(true);
  clearOutput();
});

const SETTINGS_FIELDS = Object.freeze([
  { input: profileNameInput, error: profileNameError },
  { input: profileClassInput, error: profileClassError },
  { input: profileEmailInput, error: profileEmailError }
]);

function setSettingsFieldError(input, errorElement, message) {
  const hasError = Boolean(message);
  errorElement.textContent = message;
  errorElement.hidden = !hasError;
  if (hasError) {
    input.setAttribute("aria-invalid", "true");
  } else {
    input.removeAttribute("aria-invalid");
  }
}

function clearSettingsErrors() {
  for (const { input, error } of SETTINGS_FIELDS) {
    setSettingsFieldError(input, error, "");
  }
  settingsFormError.textContent = "";
  settingsFormError.hidden = true;
}

function updateSettingsProfileFields() {
  const isTeacher = userMode === USER_MODES.TEACHER;
  const details = isTeacher ? teacherDetails : studentDetails;
  settingsProfileContext.textContent = isTeacher ? "Դասատուի պրոֆիլ" : "Սովորողի պրոֆիլ";
  profileNameLabel.textContent = "Անուն և ազգանուն";
  profileEmailLabel.textContent = "Էլ․ փոստ";
  profileNameInput.value = details.name;
  profileEmailInput.value = details.email;
  profileClassField.hidden = isTeacher;
  profileClassInput.required = !isTeacher;
  profileClassInput.value = isTeacher ? "" : details.class;
  clearSettingsErrors();
}

function openSettings() {
  updateSettingsProfileFields();
  if (!settingsDialog.open) settingsDialog.showModal();
}

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function saveSettings() {
  clearSettingsErrors();
  const isTeacher = userMode === USER_MODES.TEACHER;
  const name = profileNameInput.value.trim();
  const email = profileEmailInput.value.trim();
  const studentClass = profileClassInput.value.trim();
  profileNameInput.value = name;
  profileEmailInput.value = email;
  if (!isTeacher) profileClassInput.value = studentClass;

  let firstInvalidInput = null;
  if (!name) {
    setSettingsFieldError(profileNameInput, profileNameError, "Լրացրու անունն ու ազգանունը։");
    firstInvalidInput ??= profileNameInput;
  }
  if (!isTeacher && !studentClass) {
    setSettingsFieldError(profileClassInput, profileClassError, "Լրացրու դասարանը։");
    firstInvalidInput ??= profileClassInput;
  }
  if (!email) {
    setSettingsFieldError(profileEmailInput, profileEmailError, "Լրացրու էլ․ փոստը։");
    firstInvalidInput ??= profileEmailInput;
  } else if (!profileEmailInput.checkValidity()) {
    setSettingsFieldError(profileEmailInput, profileEmailError, "Մուտքագրիր վավեր էլ․ փոստ։");
    firstInvalidInput ??= profileEmailInput;
  }
  if (firstInvalidInput) {
    firstInvalidInput.focus();
    return;
  }

  const updatedDetails = {
    name,
    email,
    ...(isTeacher ? {} : { class: studentClass })
  };
  const previousEmail = isTeacher ? teacherDetails.email : studentDetails.email;
  const detailsStorageKey = isTeacher ? TEACHER_DETAILS_STORAGE_KEY : STUDENT_DETAILS_STORAGE_KEY;
  try {
    localStorage.setItem(detailsStorageKey, JSON.stringify(updatedDetails));
  } catch (error) {
    settingsFormError.textContent = `Չհաջողվեց պահպանել կարգավորումները։ ${error.message}`;
    settingsFormError.hidden = false;
    return;
  }

  if (isTeacher) {
    teacherDetails = updatedDetails;
  } else {
    studentDetails = updatedDetails;
  }
  applyUserMode();
  if (normalizeEmail(updatedDetails.email) !== normalizeEmail(previousEmail)) {
    documentGeneration += 1;
    currentWorkbookPath = null;
    syncToolbar();
  }
  settingsDialog.close("save");
  showStatus("Կարգավորումները պահպանվեցին։");
}

settingsForm.addEventListener("submit", event => {
  event.preventDefault();
  saveSettings();
});
settingsCancelButton.addEventListener("click", () => settingsDialog.close("cancel"));
for (const { input, error } of SETTINGS_FIELDS) {
  input.addEventListener("input", () => {
    setSettingsFieldError(input, error, "");
    settingsFormError.textContent = "";
    settingsFormError.hidden = true;
  });
}

async function listenForSettingsMenu() {
  try {
    await window.__TAURI__.event.listen("open-settings", openSettings);
  } catch (error) {
    showStatus(`Չհաջողվեց միացնել կարգավորումների մենյուն։ ${error.message}`, "error");
  }
}

async function importTeacherCertificate() {
  let path;
  try {
    path = await window.__TAURI__.dialog.open({
      title: "Հավաստագիր",
      multiple: false,
      directory: false,
      filters: [{ name: "Դասատուի հավաստագիր", extensions: ["pdcert"] }]
    });
  } catch (error) {
    showStatus(`Չհաջողվեց բացել հավաստագրի ընտրության պատուհանը։ ${error.message}`, "error");
    return;
  }
  if (!path) return;

  if (isDirty()) {
    if (!(await saveWorkbook())) {
      showStatus("Հավաստագիրը չներմուծվեց․ նախ պահպանիր բաց տետրակը։", "error");
      return;
    }
    if (isDirty()) {
      showStatus(
        "Հավաստագիրը չներմուծվեց․ տետրակում դեռ չպահպանված փոփոխություններ կան։",
        "error"
      );
      return;
    }
  }

  try {
    const role = await window.__TAURI__.core.invoke("import_teacher_certificate", { path });
    if (role !== USER_MODES.TEACHER) {
      throw new Error("Backend-ը չհաստատեց դասատուի դերը։");
    }
    userMode = USER_MODES.TEACHER;
    closeWorkbook();
    await syncNativeMenuMode();
    openSettings();
    showStatus(
      "Դասատուի հավաստագիրը ներմուծվեց։ Լրացրու դասատուի տվյալները կարգավորումներում։",
      "success"
    );
  } catch (error) {
    console.error("Դասատուի հավաստագրի ներմուծումը ձախողվեց։", error);
    showStatus(
      "Հավաստագիրը չընդունվեց։ Ստուգիր, որ ընտրել ես ճիշտ .pdcert ֆայլ։",
      "error"
    );
  }
}

async function listenForCertificateImportMenu() {
  try {
    await window.__TAURI__.event.listen("import-teacher-certificate", importTeacherCertificate);
  } catch (error) {
    showStatus(
      `Չհաջողվեց միացնել հավաստագրի ներմուծման մենյուն։ ${error.message}`,
      "error"
    );
  }
}

async function listenForAboutMenu() {
  try {
    await window.__TAURI__.event.listen("open-about", event => {
      if (typeof event.payload !== "string") {
        showStatus("Ծրագրի տարբերակի տվյալները սխալ ձևաչափ ունեն։", "error");
        return;
      }
      aboutVersion.textContent = event.payload;
      if (!aboutDialog.open) aboutDialog.showModal();
    });
  } catch (error) {
    showStatus(`Չհաջողվեց միացնել «Հուշում» մենյուն։ ${error.message}`, "error");
  }
}

async function syncNativeMenuMode() {
  try {
    await window.__TAURI__.core.invoke("set_workbook_verified", {
      verified: workbookVerified
    });
  } catch (error) {
    showStatus(`Չհաջողվեց կիրառել մենյուն։ ${error.message}`, "error");
  }
}

async function checkForUpdates() {
  await new Promise(resolve => setTimeout(resolve, 3000));
  await pendingWorkbookProcessing;

  try {
    const version = await window.__TAURI__.core.invoke("check_for_updates");
    if (!version) return;

    if (isDirty()) {
      showStatus(
        `Հասանելի է ${version} տարբերակը․ նախ պահպանիր տետրակը, ապա վերագործարկիր ծրագիրը։`,
        "error"
      );
      return;
    }

    const confirmed = await window.__TAURI__.dialog.confirm(
      `Հասանելի է հավելվածի նոր՝ ${version} տարբերակը։ Ներբեռնե՞լ և տեղադրե՞լ այն հիմա։`,
      { title: "Հավելվածի թարմացում", kind: "info" }
    );
    if (!confirmed) return;

    if (isDirty()) {
      showStatus("Թարմացումից առաջ պահպանիր տետրակի փոփոխությունները։", "error");
      return;
    }

    showStatus(`Ներբեռնվում է ${version} թարմացումը…`);
    const unlisten = await window.__TAURI__.event.listen("update-progress", ({ payload }) => {
      if (payload.contentLength) {
        const percent = Math.min(
          100,
          Math.round(payload.downloadedBytes / payload.contentLength * 100)
        );
        showStatus(`Ներբեռնվում է ${version} թարմացումը… ${percent}%`);
      } else {
        const megabytes = (payload.downloadedBytes / 1024 / 1024).toFixed(1);
        showStatus(`Ներբեռնվում է ${version} թարմացումը… ${megabytes} ՄԲ`);
      }
    });
    try {
      await window.__TAURI__.core.invoke("install_update", { expectedVersion: version });
    } finally {
      unlisten();
    }
  } catch (error) {
    showStatus(`Թարմացման գործընթացը չհաջողվեց։ ${error.message}`, "error");
  }
}

async function confirmDiscardChanges(message) {
  if (!isDirty()) return true;
  return window.__TAURI__.dialog.confirm(
    `Չպահպանված փոփոխությունները կկորչեն։ ${message}`,
    { title: "Չպահպանված փոփոխություններ", kind: "warning" }
  );
}

async function createWorkbook() {
  if (userMode !== USER_MODES.TEACHER) return;

  try {
    if (!(await confirmDiscardChanges("Ստեղծե՞լ նոր դատարկ տետրակ։"))) return;

    clearPendingUndo();
    documentGeneration += 1;
    workbookOpen = true;
    form.elements.title.value = "";
    workbookDescriptionInput.value = "";
    assignmentList.replaceChildren(addAssignmentButton);
    hasLoadedWorkbook = false;
    workbookSolved = false;
    workbookVerified = false;
    workbookTeacher = null;
    workbookStudent = null;
    workbookRating = "";
    workbookCreatedAt = null;
    currentWorkbookPath = null;
    markWorkbookSaved();
    applyUserMode();
    await syncNativeMenuMode();
    showStatus("Ստեղծվեց նոր դատարկ տետրակ։", "success");
  } catch (error) {
    showStatus(`Չհաջողվեց ստեղծել նոր տետրակը։ ${error.message}`, "error");
  }
}

function closeWorkbook() {
  clearPendingUndo();
  documentGeneration += 1;
  workbookOpen = false;
  form.elements.title.value = "";
  workbookDescriptionInput.value = "";
  assignmentList.replaceChildren(addAssignmentButton);
  hasLoadedWorkbook = false;
  workbookSolved = false;
  workbookVerified = false;
  workbookTeacher = null;
  workbookStudent = null;
  workbookRating = "";
  workbookCreatedAt = null;
  currentWorkbookPath = null;
  applyUserMode();
  markWorkbookSaved();
}

async function listenForCreateMenu() {
  try {
    await window.__TAURI__.event.listen("create-workbook", createWorkbook);
  } catch (error) {
    showStatus(`Չհաջողվեց միացնել ստեղծման մենյուն։ ${error.message}`, "error");
  }
}

// Լռելյայն ֆայլի անունը՝ «վերնագիր[-սովորող]-լուծված[-գնահատված].pdw»։
// Սովորողի անունը վերցվում է documentData.student-ից, որ լինի և՛ սովորողի, և՛ դասատուի
// ռեժիմում (դասատուի ռեժիմում studentDetails-ը դասատուի սեփական տվյալներն են)։
function buildWorkbookFileName(documentData) {
  const invalidFileNameCharacters = /[<>:"/\\|?*\u0000-\u001f]/g;
  const sanitize = text => text.trim().replace(invalidFileNameCharacters, "-");
  const parts = [sanitize(documentData.title) || "workbook"];
  const studentName = documentData.student?.name?.trim();
  if (documentData.solved && studentName) {
    parts.push(sanitize(studentName).replace(/\s+/g, "-"));
  }
  if (documentData.solved) {
    parts.push("լուծված");
  }
  if (documentData.solved && documentData.verified !== undefined) {
    parts.push("գնահատված");
  }
  return `${parts.join("-")}.pdw`;
}

async function saveWorkbook({ saveAs = false } = {}) {
  if (!workbookOpen) {
    showStatus(
      userMode === USER_MODES.TEACHER ? "Նախ ստեղծիր կամ բացիր տետրակ։" : "Նախ բացիր տետրակը։",
      "error"
    );
    return false;
  }
  if (userMode === USER_MODES.STUDENT && workbookVerified) {
    showStatus("Ստուգված տետրակը միայն դիտման համար է։", "error");
    return false;
  }
  if (userMode === USER_MODES.STUDENT && !hasLoadedWorkbook) {
    showStatus("Պահպանելու համար նախ բացիր ուսուցչի տետրակը։", "error");
    return false;
  }
  if (saveInProgress) {
    showStatus("Պահպանումն արդեն ընթացքի մեջ է։", "error");
    return false;
  }
  if (!form.reportValidity()) return false;
  if (userMode === USER_MODES.TEACHER) {
    if (!teacherDetails.name.trim() || !teacherDetails.email.trim()) {
      showStatus("Կարգավորումներում լրացրու դասատուի անունն ու էլ․ փոստը։", "error");
      return false;
    }
    const emailValidator = document.createElement("input");
    emailValidator.type = "email";
    emailValidator.value = teacherDetails.email;
    if (!emailValidator.checkValidity()) {
      showStatus("Կարգավորումներում լրացրու դասատուի վավեր էլ․ փոստը։", "error");
      return false;
    }
  } else {
    if (!studentDetails.name.trim() || !studentDetails.email.trim()) {
      showStatus("Կարգավորումներում լրացրու սովորողի անունն ու էլ․ փոստը։", "error");
      return false;
    }
    if (!studentDetails.class?.trim()) {
      showStatus("Կարգավորումներում լրացրու սովորողի դասարանը։", "error");
      return false;
    }
    const emailValidator = document.createElement("input");
    emailValidator.type = "email";
    emailValidator.value = studentDetails.email;
    if (!emailValidator.checkValidity()) {
      showStatus("Կարգավորումներում լրացրու սովորողի վավեր էլ․ փոստը։", "error");
      return false;
    }
  }

  saveInProgress = true;
  syncToolbar();
  try {
    const generationAtStart = documentGeneration;
    const modeAtStart = userMode;
    const documentData = createDocument();
    const snapshotAtStart = serializeDocument(documentData);
    let path = saveAs ? null : currentWorkbookPath;
    if (!path) {
      path = await window.__TAURI__.dialog.save({
        title: "Պահպանել տետրակը",
        defaultPath: buildWorkbookFileName(documentData),
        filters: [{ name: "PDW տետրակ (ZIP)", extensions: ["pdw"] }]
      });
      if (!path) return false;
    }

    await window.__TAURI__.core.invoke("save_workbook", {
      path,
      workbook: documentData
    });
    const documentUnchanged =
      documentGeneration === generationAtStart && userMode === modeAtStart;
    if (documentUnchanged) {
      workbookSolved = documentData.solved;
      workbookVerified = workbookRating !== "";
      workbookCreatedAt = documentData["created-at"];
      currentWorkbookPath = path;
      savedSnapshot = snapshotAtStart;
      updateWorkbookModeBanner();
    }
    await syncNativeMenuMode();
    if (!documentUnchanged) {
      showStatus("Տետրակը պահպանվեց, բայց պահպանման ընթացքում ընթացիկ տետրակը փոխվեց։", "error");
    } else if (isDirty()) {
      showStatus("Տետրակը պահպանվեց, բայց պահպանման ընթացքում նոր փոփոխություններ կան։", "error");
    } else {
      showStatus("Տետրակը պահպանվեց PDW ֆայլով։", "success");
    }
    return true;
  } catch (error) {
    showStatus(`Չհաջողվեց պահպանել տետրակը։ ${error.message}`, "error");
    return false;
  } finally {
    saveInProgress = false;
    syncToolbar();
  }
}

async function listenForSaveMenu() {
  try {
    await window.__TAURI__.event.listen("save-workbook", () => saveWorkbook());
  } catch (error) {
    showStatus(`Չհաջողվեց միացնել պահպանման մենյուն։ ${error.message}`, "error");
  }
}

async function listenForSaveAsMenu() {
  try {
    await window.__TAURI__.event.listen("save-workbook-as", () => saveWorkbook({ saveAs: true }));
  } catch (error) {
    showStatus(`Չհաջողվեց միացնել «Պահպանել որպես» մենյուն։ ${error.message}`, "error");
  }
}

async function openWorkbookFromPath(path) {
  if (!(await confirmDiscardChanges("Բացե՞լ ընտրված տետրակը։"))) return;
  const documentData = await window.__TAURI__.core.invoke("open_workbook", { path });
  loadWorkbookDocument(documentData);
  currentWorkbookPath = isOwnWorkbook(documentData) ? path : null;
  syncToolbar();
  await syncNativeMenuMode();
}

// Ֆայլը կարելի է պահել նույն տեղում միայն, եթե այն ստեղծել է ընթացիկ օգտվողը։
// Ուրիշի ֆայլը (օր․ ուսուցչի տետրակը սովորողի համար կամ սովորողի լուծումը ուսուցչի համար)
// միշտ պահվում է որպես նոր ֆայլ, որպեսզի օրիգինալը չվերագրվի։
function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

function isOwnWorkbook(documentData) {
  if (userMode === USER_MODES.TEACHER) {
    return documentData.student === undefined
      && normalizeEmail(documentData.teacher.email) === normalizeEmail(teacherDetails.email);
  }
  return documentData.student !== undefined
    && normalizeEmail(documentData.student.email) === normalizeEmail(studentDetails.email);
}

async function openWorkbook() {
  try {
    const path = await window.__TAURI__.dialog.open({
      title: "Բացել տետրակը",
      multiple: false,
      directory: false,
      filters: [{ name: "PDW տետրակ (ZIP)", extensions: ["pdw"] }]
    });
    if (!path) return;

    await openWorkbookFromPath(path);
  } catch (error) {
    showStatus(`Չհաջողվեց բացել տետրակը։ ${error.message}`, "error");
  }
}

async function listenForOpenMenu() {
  try {
    await window.__TAURI__.event.listen("open-workbook", openWorkbook);
  } catch (error) {
    showStatus(`Չհաջողվեց միացնել բացման մենյուն։ ${error.message}`, "error");
  }
}

function processPendingWorkbookFiles() {
  pendingWorkbookProcessing = pendingWorkbookProcessing.then(async () => {
    const paths = await window.__TAURI__.core.invoke("take_pending_workbook_paths");
    for (const path of paths) {
      try {
        await openWorkbookFromPath(path);
      } catch (error) {
        showStatus(`Չհաջողվեց բացել ստացված տետրակը։ ${error.message}`, "error");
      }
    }
  }).catch(error => {
    showStatus(`Չհաջողվեց ստանալ բացվող տետրակի ուղին։ ${error.message}`, "error");
  });
  return pendingWorkbookProcessing;
}

async function listenForPendingWorkbookFiles() {
  try {
    await window.__TAURI__.event.listen("open-workbook-files", processPendingWorkbookFiles);
    await processPendingWorkbookFiles();
  } catch (error) {
    showStatus(`Չհաջողվեց միացնել ֆայլի բացման հոսքը։ ${error.message}`, "error");
  }
}

async function exitWorkbook() {
  if (saveInProgress) {
    showStatus("Պահպանումն ընթացքի մեջ է․ սպասիր, ապա փակիր ծրագիրը։", "error");
    return;
  }
  try {
    if (!(await confirmDiscardChanges("Դո՞ւրս գալ ծրագրից։"))) return;
    await window.__TAURI__.core.invoke("exit_app");
  } catch (error) {
    showStatus(`Չհաջողվեց փակել ծրագիրը։ ${error.message}`, "error");
  }
}

async function listenForExitMenu() {
  try {
    await window.__TAURI__.event.listen("exit-workbook", exitWorkbook);
    await window.__TAURI__.event.listen("close-requested", exitWorkbook);
  } catch (error) {
    showStatus(`Չհաջողվեց միացնել ելքի մենյուն։ ${error.message}`, "error");
  }
}

function makeButton(text, className, onClick, type = "button") {
  const button = document.createElement("button");
  button.type = type;
  button.className = className;
  button.textContent = text;
  if (onClick) button.addEventListener("click", onClick);
  return button;
}

function addButtonIcon(button, iconName) {
  const icon = document.createElement("img");
  icon.src = new URL(`./assets/icons/${iconName}.svg`, import.meta.url).href;
  icon.alt = "";
  icon.draggable = false;
  button.append(icon);
}

function updateAssignmentNumbers() {
  assignmentList.querySelectorAll(".assignment-card").forEach((card, index) => {
    card.querySelector(".assignment-number").textContent = `Առաջադրանք ${index + 1}`;
  });
}

function isValidSquaredContent(content) {
  if (!content || typeof content !== "object" || Array.isArray(content)) return false;

  if (
    content.version !== 2 ||
    !Number.isSafeInteger(content.rows) ||
    content.rows < 1 ||
    content.rows > MAX_GRID_ROWS ||
    !Number.isSafeInteger(content.columns) ||
    content.columns < 1 ||
    content.columns > MAX_GRID_COLUMNS ||
    typeof content.cells !== "string" ||
    !Array.isArray(content.borders)
  ) {
    return false;
  }

  const gridRows = content.cells.split("\n");
  return gridRows.length === content.rows &&
    gridRows.every(row => [...row].length === content.columns &&
      [...row].every(character => character === " " || /^[0-9+\-−*/×÷=()]$/u.test(character))) &&
    content.borders.every(border => border &&
      Number.isInteger(border.cell) &&
      border.cell >= 0 &&
      border.cell < content.rows * content.columns &&
      ["bottom", "left"].includes(border.edge));
}

function isValidPlaneContent(content) {
  if (!content || typeof content !== "object" || Array.isArray(content)) return false;
  if (
    content.version !== 2 ||
    !content.origin ||
    typeof content.origin !== "object" ||
    Array.isArray(content.origin) ||
    !Number.isInteger(content.origin.x) ||
    content.origin.x < 0 ||
    content.origin.x > PLANE_GRID_SPAN ||
    !Number.isInteger(content.origin.y) ||
    content.origin.y < 0 ||
    content.origin.y > PLANE_GRID_SPAN ||
    !Array.isArray(content.points) ||
    !Array.isArray(content.segments) ||
    content.points.length > MAX_PLANE_POINTS ||
    content.segments.length > MAX_PLANE_SEGMENTS
  ) {
    return false;
  }

  const minX = -content.origin.x;
  const maxX = PLANE_GRID_SPAN - content.origin.x;
  const minY = -content.origin.y;
  const maxY = PLANE_GRID_SPAN - content.origin.y;
  const labels = new Set();
  const coordinates = new Set();
  for (const point of content.points) {
    if (!point || typeof point !== "object" || Array.isArray(point)) return false;
    const { label, x, y } = point;
    if (
      typeof label !== "string" ||
      !PLANE_LABEL_PATTERN.test(label) ||
      labels.has(label) ||
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      x < minX ||
      x > maxX ||
      y < minY ||
      y > maxY
    ) {
      return false;
    }
    const coordinateKey = `${x}:${y}`;
    if (coordinates.has(coordinateKey)) return false;
    labels.add(label);
    coordinates.add(coordinateKey);
  }

  const segmentKeys = new Set();
  return content.segments.every(segment => {
    if (!segment || typeof segment !== "object" || Array.isArray(segment)) return false;
    const { from, to } = segment;
    if (
      typeof from !== "string" ||
      typeof to !== "string" ||
      !labels.has(from) ||
      !labels.has(to) ||
      from === to
    ) {
      return false;
    }
    const segmentKey = from < to ? `${from}|${to}` : `${to}|${from}`;
    if (segmentKeys.has(segmentKey)) return false;
    segmentKeys.add(segmentKey);
    return true;
  });
}

const COPY_BLOCK_CONFIG = Object.freeze({
  squared: {
    selector: "math-grid",
    isValid: isValidSquaredContent,
    ariaLabel: "Պատճենել վանդակավոր դաշտը լուծման մեջ",
    readError: "Չհաջողվեց կարդալ վանդակավոր դաշտը։",
    invalidError: "Վանդակավոր դաշտի տվյալները վավեր չեն և չեն կարող պատճենվել։",
    successMessage: "Վանդակավոր դաշտը պատճենվեց լուծման մեջ։",
  },
  plane: {
    selector: "math-plane",
    isValid: isValidPlaneContent,
    ariaLabel: "Պատճենել կոորդինատական հարթությունը լուծման մեջ",
    readError: "Չհաջողվեց կարդալ կոորդինատական հարթությունը։",
    invalidError: "Կոորդինատական հարթության տվյալները վավեր չեն և չեն կարող պատճենվել։",
    successMessage: "Կոորդինատական հարթությունը պատճենվեց լուծման մեջ։",
  },
});

function createSquaredEditor(initialContent, editable = true) {
  const scroll = document.createElement("div");
  scroll.className = "grid-scroll";
  const grid = document.createElement("math-grid");
  grid.setAttribute("aria-label", "Վանդակավոր դաշտ");
  grid.toggleAttribute("disabled", !editable);
  if (initialContent && typeof initialContent === "object" && !Array.isArray(initialContent)) {
    grid.value = JSON.stringify(initialContent);
  }
  grid.addEventListener("input", () => clearOutput());
  scroll.append(grid);
  return scroll;
}

function createPlaneEditor(initialContent, editable = true) {
  const scroll = document.createElement("div");
  scroll.className = "plane-scroll";
  const plane = document.createElement("math-plane");
  plane.setAttribute("aria-label", "Կոորդինատական հարթություն");
  plane.toggleAttribute("disabled", !editable);
  if (initialContent && typeof initialContent === "object" && !Array.isArray(initialContent)) {
    plane.value = JSON.stringify(initialContent);
  }
  plane.addEventListener("input", () => clearOutput());
  scroll.append(plane);
  return scroll;
}

function createContentBlock(type, imageUrl, initialContent = "", editable = true) {
  const block = document.createElement("div");
  block.className = "content-block";
  block.classList.toggle("is-readonly", !editable);
  block.dataset.type = type;

  const removeButton = makeButton("", "button button-danger remove-block-button", () => {
    const parent = block.parentNode;
    const nextSibling = block.nextSibling;
    block.remove();
    clearOutputWithUndo("Բլոկը ջնջվեց։", () => {
      const reference = nextSibling?.parentNode === parent ? nextSibling : null;
      parent.insertBefore(block, reference);
      clearOutput("Ջնջումը հետարկվեց։");
    });
  });
  addButtonIcon(removeButton, "x");
  removeButton.hidden = !editable;
  removeButton.setAttribute("aria-label", "Հեռացնել բլոկը");
  removeButton.title = "Հեռացնել";

  if (type === "text") {
    block.classList.add("content-block-text");
    const textarea = document.createElement("textarea");
    textarea.setAttribute("aria-label", "Տեքստի բովանդակություն");
    textarea.placeholder = "Տեքստ";
    textarea.value = initialContent;
    textarea.readOnly = !editable;
    block.append(textarea, removeButton);
    return block;
  }

  if (type === "image") {
    block.classList.add("content-block-image");
    block.dataset.url = imageUrl;
    const image = document.createElement("img");
    image.className = "content-block-image-preview";
    image.src = imageUrl;
    image.alt = "Ընտրված պատկեր";
    block.append(image, removeButton);
    return block;
  }

  if (type === "plane") {
    block.classList.add("content-block-plane");
    removeButton.classList.add("content-block-actions-remove");
    const actions = document.createElement("div");
    actions.className = "content-block-actions";
    actions.hidden = !editable;
    actions.append(removeButton);
    block.append(createPlaneEditor(initialContent, editable), actions);
    return block;
  }

  block.classList.add("content-block-squared");
  removeButton.classList.add("content-block-actions-remove");
  const actions = document.createElement("div");
  actions.className = "content-block-actions";
  actions.hidden = !editable;
  actions.append(removeButton);
  block.append(createSquaredEditor(initialContent, editable), actions);
  return block;
}

function addBlockCopyAction(problemBlock, solutionSection) {
  const type = problemBlock.dataset.type;
  const config = COPY_BLOCK_CONFIG[type];
  if (!config) return;
  const sourceEditor = problemBlock.querySelector(config.selector);
  const actions = problemBlock.querySelector(".content-block-actions");
  if (!sourceEditor || !actions) return;

  const copyButton = makeButton("", "button button-secondary copy-grid-button", () => {
    let content;
    try {
      content = JSON.parse(sourceEditor.value);
    } catch (error) {
      showStatus(`${config.readError} ${error.message}`, "error");
      return;
    }
    if (!config.isValid(content)) {
      showStatus(config.invalidError, "error");
      return;
    }

    const copiedBlock = createContentBlock(type, undefined, content, true);
    solutionSection.querySelector(".block-list").append(copiedBlock);
    clearOutput(config.successMessage);
    copiedBlock.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
  addButtonIcon(copyButton, "copy");
  copyButton.setAttribute("aria-label", config.ariaLabel);
  copyButton.title = "Պատճենել լուծման մեջ";
  actions.hidden = false;
  actions.append(copyButton);
}

function openImagePicker(blocks) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/png,image/jpeg";
  input.hidden = true;
  input.setAttribute("aria-label", "Ընտրել պատկեր");
  document.body.append(input);

  input.addEventListener("cancel", () => input.remove(), { once: true });
  input.addEventListener("change", () => {
    const file = input.files[0];
    input.remove();
    if (!file) return;
    if (!["image/png", "image/jpeg"].includes(file.type)) {
      showStatus("Ընտրիր PNG կամ JPEG պատկեր։", "error");
      return;
    }

    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result !== "string") {
        showStatus("Չհաջողվեց կարդալ ընտրված պատկերը։", "error");
        return;
      }
      blocks.append(createContentBlock("image", reader.result));
      clearOutput();
    });
    reader.addEventListener("error", () => {
      showStatus("Չհաջողվեց կարդալ ընտրված պատկերը։", "error");
    });
    reader.readAsDataURL(file);
  }, { once: true });
  input.click();
}

function createContentSection(name, title, initialBlocks = [], editable = true) {
  const section = document.createElement("section");
  section.className = "content-section";
  section.dataset.section = name;

  const heading = title ? document.createElement("div") : null;
  if (heading) {
    heading.className = "section-heading";
    const titleElement = document.createElement("h4");
    titleElement.textContent = title;
    heading.append(titleElement);
  }

  const blocks = document.createElement("div");
  blocks.className = "block-list";
  initialBlocks.forEach(savedBlock => {
    let block;
    if (savedBlock.type === "text") {
      block = createContentBlock("text", undefined, savedBlock.content, editable);
    } else if (savedBlock.type === "image") {
      block = createContentBlock("image", savedBlock.url, "", editable);
    } else if (savedBlock.type === "plane") {
      block = createContentBlock("plane", undefined, savedBlock.content, editable);
    } else {
      block = createContentBlock("squared", undefined, savedBlock.content, editable);
    }
    blocks.append(block);
  });
  const tools = document.createElement("div");
  tools.className = "add-block-tools";
  tools.append(
    makeButton("", "add-block-button add-block-button-text", () => {
      blocks.append(createContentBlock("text"));
      clearOutput();
    }),
    makeButton("", "add-block-button add-block-button-image", () => openImagePicker(blocks)),
    makeButton("", "add-block-button add-block-button-grid", () => {
      blocks.append(createContentBlock("squared"));
      clearOutput();
    }),
    makeButton("", "add-block-button add-block-button-plane", () => {
      blocks.append(createContentBlock("plane"));
      clearOutput();
    })
  );
  tools.children[0].setAttribute("aria-label", "Ավելացնել տեքստային բլոկ");
  tools.children[0].title = "Տեքստ";
  tools.children[1].setAttribute("aria-label", "Ավելացնել պատկերի բլոկ");
  tools.children[1].title = "Պատկեր";
  tools.children[2].setAttribute("aria-label", "Ավելացնել վանդակավոր դաշտ");
  tools.children[2].title = "Վանդակավոր դաշտ";
  tools.children[3].setAttribute("aria-label", "Ավելացնել կոորդինատական հարթություն");
  tools.children[3].title = "Կոորդինատական հարթություն";
  tools.hidden = !editable;
  if (heading) section.append(heading);
  section.append(blocks, tools);
  return section;
}

function createTeacherComment(value, readOnly, assignmentNumber, onRemove) {
  const field = document.createElement("div");
  field.className = "teacher-comment field";
  const heading = document.createElement("div");
  heading.className = "teacher-comment-heading";
  const label = document.createElement("label");
  label.htmlFor = `teacher-comment-${assignmentNumber}`;
  label.textContent = "Մեկնաբանություն";
  const textarea = document.createElement("textarea");
  textarea.id = label.htmlFor;
  textarea.setAttribute("aria-label", `Առաջադրանք ${assignmentNumber}-ի մեկնաբանություն`);
  textarea.value = value;
  textarea.readOnly = readOnly;
  heading.append(label);
  if (!readOnly) {
    const removeButton = makeButton("", "button button-danger remove-block-button", onRemove);
    addButtonIcon(removeButton, "x");
    removeButton.setAttribute("aria-label", "Հեռացնել մեկնաբանությունը");
    removeButton.title = "Հեռացնել մեկնաբանությունը";
    heading.append(removeButton);
  }
  field.append(heading, textarea);
  return field;
}

function removeTeacherComment(commentField, assignmentNumber, sections) {
  const addButton = createAddCommentButton(assignmentNumber, sections);
  commentField.replaceWith(addButton);
  clearOutputWithUndo("Մեկնաբանությունը ջնջվեց։", () => {
    addButton.replaceWith(commentField);
    clearOutput("Ջնջումը հետարկվեց։");
  });
}

function createAddCommentButton(assignmentNumber, sections) {
  const button = makeButton("", "button button-secondary add-comment-button");
  const icon = document.createElement("img");
  icon.src = new URL("./assets/icons/message-square-plus.svg", import.meta.url).href;
  icon.alt = "";
  icon.draggable = false;
  button.append(icon);
  button.setAttribute(
    "aria-label",
    `Ավելացնել մեկնաբանություն առաջադրանք ${assignmentNumber}-ին`
  );
  button.title = "Մեկնաբանություն";
  button.addEventListener("click", () => {
    const commentField = createTeacherComment("", false, assignmentNumber, () => {
      removeTeacherComment(commentField, assignmentNumber, sections);
    });
    button.replaceWith(commentField);
    commentField.querySelector("textarea").focus();
    clearOutput();
  });
  return button;
}

function nextTaskId(taskList) {
  const ids = new Set(
    [...taskList.querySelectorAll(".task-component")]
      .map(component => component.taskData?.id)
      .filter(Boolean),
  );
  let index = Number(taskList.dataset.nextTaskIndex) || 1;
  while (ids.has(`task-${index}`)) index += 1;
  taskList.dataset.nextTaskIndex = String(index + 1);
  return `task-${index}`;
}

function createTaskItem(definition, solution, { authoring, readOnly }) {
  const item = document.createElement("div");
  item.className = "task-item";

  const host = document.createElement("div");
  host.className = "task-host";
  TaskRenderer.render({
    container: host,
    definition,
    solution,
    authoring,
    readOnly,
  });
  item.append(host);

  if (authoring) {
    const removeButton = makeButton(
      "",
      "button button-danger remove-block-button",
      () => {
        const parent = item.parentNode;
        const nextSibling = item.nextSibling;
        item.remove();
        clearOutputWithUndo("Առաջադրանքը ջնջվեց։", () => {
          const reference = nextSibling?.parentNode === parent ? nextSibling : null;
          parent?.insertBefore(item, reference);
          clearOutput("Ջնջումը հետարկվեց։");
        });
      },
    );
    addButtonIcon(removeButton, "x");
    removeButton.setAttribute("aria-label", "Հեռացնել առաջադրանքը");
    removeButton.title = "Հեռացնել";
    item.append(removeButton);
  }

  return item;
}

function createTasksSection(savedTasks, savedSolutions, { authoring, readOnly }) {
  const section = document.createElement("section");
  section.className = "content-section assignment-tasks";
  section.dataset.section = "tasks";

  const heading = document.createElement("div");
  heading.className = "section-heading";
  const title = document.createElement("h4");
  title.textContent = "Ինտերակտիվ առաջադրանքներ";
  heading.append(title);

  const taskList = document.createElement("div");
  taskList.className = "task-list";
  const solutionsByTaskId = new Map(
    savedSolutions
      .filter(solution => solution && typeof solution.taskId === "string")
      .map(solution => [solution.taskId, solution]),
  );
  for (const definition of savedTasks) {
    taskList.append(
      createTaskItem(
        definition,
        solutionsByTaskId.get(definition.id) ?? null,
        { authoring, readOnly },
      ),
    );
  }

  const tools = document.createElement("div");
  tools.className = "add-task-tools";
  tools.hidden = !authoring;
  if (authoring) {
    for (const entry of TaskRegistry.list()) {
      if (typeof entry.createDefault !== "function") continue;
      const button = makeButton(
        entry.label,
        "button button-secondary add-task-button",
        () => {
          const definition = entry.createDefault(nextTaskId(taskList));
          taskList.append(
            createTaskItem(definition, null, { authoring: true, readOnly: false }),
          );
          clearOutput();
        },
      );
      button.title = `Ավելացնել՝ ${entry.label}`;
      button.setAttribute("aria-label", `Ավելացնել՝ ${entry.label}`);
      tools.append(button);
    }
  }

  section.append(heading, taskList, tools);
  return section;
}

function createAssignment(savedAssignment = { problem: [], solution: [] }) {
  const card = document.createElement("article");
  card.className = "assignment-card";
  const isTeacher = userMode === USER_MODES.TEACHER;
  const canEditTeacherContent = isTeacher && !workbookSolved;
  const canEditStudentSolution = !isTeacher && !workbookVerified;
  const savedSolution = savedAssignment.solution;
  const savedTasks = Array.isArray(savedAssignment.tasks) ? savedAssignment.tasks : [];
  const savedTaskSolutions = Array.isArray(savedAssignment["task-solutions"])
    ? savedAssignment["task-solutions"]
    : [];

  const heading = document.createElement("div");
  heading.className = "assignment-heading";
  const title = document.createElement("h4");
  title.className = "assignment-number";
  const removeButton = makeButton("", "button button-danger assignment-action-button remove-block-button", () => {
    const nextSibling = card.nextSibling;
    card.remove();
    updateAssignmentNumbers();
    clearOutputWithUndo("Առաջադրանքը ջնջվեց։", () => {
      const reference = nextSibling?.parentNode === assignmentList ? nextSibling : addAssignmentButton;
      assignmentList.insertBefore(card, reference);
      updateAssignmentNumbers();
      clearOutput("Ջնջումը հետարկվեց։");
    });
  });
  addButtonIcon(removeButton, "x");
  removeButton.hidden = !canEditTeacherContent;
  removeButton.setAttribute("aria-label", "Հեռացնել առաջադրանքը");
  removeButton.title = "Հեռացնել առաջադրանքը";
  heading.append(
    title,
    removeButton
  );

  const sections = document.createElement("div");
  sections.className = "assignment-sections";
  const problemSection = createContentSection(
    "problem",
    null,
    savedAssignment.problem,
    canEditTeacherContent
  );
  sections.append(problemSection);
  if (savedTasks.length > 0 || canEditTeacherContent) {
    const taskReadOnly = isTeacher ? workbookSolved : workbookVerified;
    sections.append(
      createTasksSection(savedTasks, savedTaskSolutions, {
        authoring: canEditTeacherContent,
        readOnly: taskReadOnly,
      }),
    );
  }
  let solutionSection = null;
  if (!isTeacher || savedSolution.length > 0 || workbookSolved) {
    solutionSection = createContentSection(
      "solution",
      "Լուծում",
      savedSolution,
      canEditStudentSolution
    );
    sections.append(solutionSection);
  }
  if (canEditStudentSolution && solutionSection) {
    problemSection
      .querySelectorAll('.content-block[data-type="squared"], .content-block[data-type="plane"]')
      .forEach(block => {
        addBlockCopyAction(block, solutionSection);
      });
  }
  if (workbookSolved) {
    const assignmentNumber = assignmentList.querySelectorAll(".assignment-card").length + 1;
    const savedComment = savedAssignment["teacher-comment"] ?? "";
    if (savedComment.trim()) {
      const commentField = createTeacherComment(
        savedComment,
        !isTeacher,
        assignmentNumber,
        () => {
          removeTeacherComment(commentField, assignmentNumber, sections);
        }
      );
      sections.append(commentField);
    } else if (isTeacher) {
      sections.append(createAddCommentButton(assignmentNumber, sections));
    }
  }
  card.append(heading, sections);
  assignmentList.insertBefore(card, addAssignmentButton);
  updateAssignmentNumbers();
}

function clearOutput(message = "Փոփոխություններ կան․ տետրակը պահպանելու համար ընտրիր «Պահպանել»։") {
  scheduleToolbarSync();
  showStatus(message);
}

function clearOutputWithUndo(message, undo) {
  scheduleToolbarSync();
  showStatus(message);
  pendingUndo = undo;
  statusUndoButton.hidden = false;
}

function collectBlocks(section) {
  return [...section.querySelector(".block-list").children].map(block => {
    const type = block.dataset.type;
    if (type === "text") {
      return { type, content: block.querySelector("textarea").value };
    }
    if (type === "image") {
      return { type, url: block.dataset.url };
    }
    const editor = block.querySelector(type === "plane" ? "math-plane" : "math-grid");
    const content = JSON.parse(editor.value);
    return { type, content };
  });
}

function collectAssignments() {
  return [...assignmentList.querySelectorAll(".assignment-card")].map(card => {
    const problemSection = card.querySelector('[data-section="problem"]');
    const solutionSection = card.querySelector('[data-section="solution"]');
    const teacherComment = card.querySelector(".teacher-comment textarea");
    const taskComponents = [
      ...card.querySelectorAll(".assignment-tasks .task-component"),
    ];
    const assignment = {
      problem: collectBlocks(problemSection),
      solution: solutionSection
        ? collectBlocks(solutionSection)
        : [],
      ...(teacherComment?.value.trim()
        ? { "teacher-comment": teacherComment.value }
        : {})
    };
    if (taskComponents.length > 0) {
      assignment.tasks = taskComponents.map(component => component.taskData);
      assignment["task-solutions"] = taskComponents.map(component => component.serialize());
    }
    return assignment;
  });
}

function createDocument() {
  return {
    title: form.elements.title.value,
    description: workbookDescriptionInput.value,
    teacher: userMode === USER_MODES.STUDENT ? workbookTeacher : { ...teacherDetails },
    ...(userMode === USER_MODES.STUDENT
      ? { student: { ...studentDetails } }
      : workbookStudent
        ? { student: { ...workbookStudent } }
        : {}),
    "created-at": workbookCreatedAt ?? getLocalDateString(),
    solved: userMode === USER_MODES.STUDENT || workbookSolved,
    assignments: collectAssignments(),
    ...(workbookRating === "" ? {} : { verified: { emoji: workbookRating } })
  };
}

function validateWorkbookDocument(documentData) {
  if (!documentData || typeof documentData !== "object" || Array.isArray(documentData)) {
    throw new Error("Տետրակի տվյալները սխալ ձևաչափ ունեն։");
  }
  if (documentData.formatVersion !== 2) {
    throw new Error("Տետրակի ZIP ձևաչափի տարբերակը չի աջակցվում։");
  }
  if (
    typeof documentData.title !== "string" ||
    typeof documentData.description !== "string" ||
    !(
      documentData.teacher &&
      typeof documentData.teacher === "object" &&
      typeof documentData.teacher.name === "string" &&
      typeof documentData.teacher.email === "string"
    ) ||
    (documentData.student !== undefined && (
      !documentData.student ||
      typeof documentData.student !== "object" ||
      typeof documentData.student.name !== "string" ||
      typeof documentData.student.email !== "string" ||
      (documentData.student.class !== undefined && typeof documentData.student.class !== "string")
    )) ||
    typeof documentData.solved !== "boolean" ||
    (documentData.verified !== undefined && (
      !documentData.verified ||
      typeof documentData.verified !== "object" ||
      Array.isArray(documentData.verified) ||
      !RATING_EMOJIS.includes(documentData.verified.emoji)
    )) ||
    typeof documentData["created-at"] !== "string"
  ) {
    throw new Error("Տետրակի հիմնական տվյալները սխալ ձևաչափ ունեն։");
  }
  if (!Array.isArray(documentData.assignments)) {
    throw new Error("Տետրակում առաջադրանքների ցուցակ չկա։");
  }
  for (const assignment of documentData.assignments) {
    if (
      !assignment ||
      typeof assignment !== "object" ||
      !Array.isArray(assignment.problem) ||
      !Array.isArray(assignment.solution) ||
      (assignment["teacher-comment"] !== undefined &&
        typeof assignment["teacher-comment"] !== "string")
    ) {
      throw new Error("Առաջադրանքի տվյալները սխալ ձևաչափ ունեն։");
    }
    if (
      assignment.tasks !== undefined &&
      !Array.isArray(assignment.tasks)
    ) {
      throw new Error("Առաջադրանքների ցուցակը սխալ ձևաչափ ունի։");
    }
    if (
      assignment["task-solutions"] !== undefined &&
      !Array.isArray(assignment["task-solutions"])
    ) {
      throw new Error("Առաջադրանքների պատասխանների ցուցակը սխալ ձևաչափ ունի։");
    }
    const tasks = assignment.tasks ?? [];
    const taskSolutions = assignment["task-solutions"] ?? [];
    if (
      tasks.length > MAX_TASKS_PER_ASSIGNMENT ||
      taskSolutions.length > MAX_TASKS_PER_ASSIGNMENT
    ) {
      throw new Error("Առաջադրանքների կամ պատասխանների քանակը սահմանից դուրս է։");
    }
    const tasksById = new Map();
    for (const task of tasks) {
      if (!task || typeof task !== "object" || Array.isArray(task)) {
        throw new Error("Առաջադրանքի տվյալները սխալ ձևաչափ ունեն։");
      }
      TaskRegistry.validateDefinition(task);
      if (tasksById.has(task.id)) {
        throw new Error("Առաջադրանքների նույնացուցիչները կրկնվում են։");
      }
      tasksById.set(task.id, task);
    }
    const answeredTaskIds = new Set();
    for (const solution of taskSolutions) {
      if (!solution || typeof solution !== "object" || Array.isArray(solution)) {
        throw new Error("Առաջադրանքի պատասխանը սխալ ձևաչափ ունի։");
      }
      const definition = tasksById.get(solution.taskId);
      if (!definition) {
        throw new Error("Պատասխանի համապատասխան առաջադրանքը չի գտնվել։");
      }
      if (answeredTaskIds.has(solution.taskId)) {
        throw new Error("Նույն առաջադրանքի համար մի քանի պատասխան կա։");
      }
      TaskRegistry.validateSolution(solution, definition);
      answeredTaskIds.add(solution.taskId);
    }
    for (const blocks of [assignment.problem, assignment.solution]) {
      for (const block of blocks) {
        if (!block || typeof block !== "object") {
          throw new Error("Բովանդակության բլոկի տվյալները սխալ ձևաչափ ունեն։");
        }
        if (block.type === "text" && typeof block.content === "string") continue;
        if (block.type === "image" && typeof block.url === "string" && block.url.startsWith("data:image/")) continue;
        if (block.type === "squared" && isValidSquaredContent(block.content)) continue;
        if (block.type === "plane" && isValidPlaneContent(block.content)) continue;
        throw new Error("Բովանդակության բլոկի տեսակը կամ տվյալները չեն աջակցվում։");
      }
    }
  }
}

function loadWorkbookDocument(documentData) {
  validateWorkbookDocument(documentData);
  clearPendingUndo();
  documentGeneration += 1;
  workbookOpen = true;
  form.elements.title.value = documentData.title;
  workbookDescriptionInput.value = documentData.description;
  workbookTeacher = documentData.teacher;
  workbookStudent = documentData.student ?? null;
  hasLoadedWorkbook = true;
  workbookSolved = documentData.solved;
  workbookVerified = documentData.verified !== undefined;
  workbookCreatedAt = documentData["created-at"];
  workbookRating = documentData.verified?.emoji ?? "";
  applyUserMode(documentData.assignments);
  assignmentList.querySelectorAll(".content-block-text textarea").forEach(textarea => {
    textarea.style.height = "auto";
    const styles = getComputedStyle(textarea);
    const borderHeight = parseFloat(styles.borderTopWidth) + parseFloat(styles.borderBottomWidth);
    textarea.style.height = `${textarea.scrollHeight + borderHeight}px`;
  });
  markWorkbookSaved();
  showStatus(
    workbookSolved && userMode === USER_MODES.TEACHER
      ? "Լուծված տետրակը բացվեց․ պայմաններն ու լուծումները միայն դիտման համար են, կարող ես ավելացնել մեկնաբանություններ և գնահատական։"
      : workbookSolved
        ? "Գրախոսված տետրակը բացվեց․ գնահատականն ու մեկնաբանությունները դիտման համար են։"
        : "Կիսատ տետրակը բացվեց։ Կարող ես շարունակել խմբագրումը։",
    "success"
  );
}

form.addEventListener("input", () => clearOutput());
form.addEventListener("change", () => clearOutput());

document.querySelector("#add-assignment").addEventListener("click", () => {
  if (userMode !== USER_MODES.TEACHER || workbookSolved) return;
  createAssignment();
  clearOutput();
});

form.addEventListener("submit", event => {
  event.preventDefault();
  saveWorkbook();
});

toolbarCreate.addEventListener("click", createWorkbook);
toolbarOpen.addEventListener("click", openWorkbook);
toolbarSave.addEventListener("click", () => saveWorkbook());
toolbarSaveAs.addEventListener("click", () => saveWorkbook({ saveAs: true }));
toolbarSettings.addEventListener("click", openSettings);
emptyOpenButton.addEventListener("click", openWorkbook);
emptyCreateButton.addEventListener("click", createWorkbook);

async function initializeApp() {
  try {
    const role = await window.__TAURI__.core.invoke("get_app_role");
    userMode = role === USER_MODES.TEACHER ? USER_MODES.TEACHER : USER_MODES.STUDENT;
  } catch (error) {
    console.error("Չհաջողվեց որոշել օգտվողի ռեժիմը։", error);
    userMode = USER_MODES.STUDENT;
    showStatus(
      "Չհաջողվեց որոշել օգտվողի ռեժիմը։ Ծրագիրը կաշխատի սովորողի ռեժիմով։",
      "error"
    );
  }

  applyUserMode();
  markWorkbookSaved();
  await syncNativeMenuMode();
  await Promise.all([
    listenForCreateMenu(),
    listenForSettingsMenu(),
    listenForCertificateImportMenu(),
    listenForAboutMenu(),
    listenForSaveMenu(),
    listenForSaveAsMenu(),
    listenForOpenMenu(),
    listenForExitMenu()
  ]);
  await listenForPendingWorkbookFiles();
  checkForUpdates();
}

initializeApp();
