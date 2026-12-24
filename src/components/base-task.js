let taskInstanceCounter = 0;

const BASE_STYLE = `
  :host {
    display: block;
    min-width: 0;
    color: #202b3c;
    font-family: "Segoe UI", Arial, sans-serif;
  }

  .task {
    display: grid;
    gap: 10px;
    min-width: 0;
    padding: 10px;
    border: 1px solid #e3e8f1;
    border-radius: 8px;
    background: #fff;
  }

  .task[data-result="correct"] {
    border-color: #cfe6d8;
  }

  .task[data-result="incorrect"] {
    border-color: #f0cbd0;
  }

  .task[data-result="incomplete"] {
    border-color: #f0d9ae;
  }

  .task-prompt {
    margin: 0;
    font-weight: 650;
    line-height: 1.5;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .task-content {
    min-width: 0;
    font-weight: 400;
  }

  .task-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .task-actions button {
    min-height: 30px;
    padding: 5px 12px;
    border: 1px solid #cbd4e2;
    border-radius: 6px;
    color: #34425b;
    background: #fff;
    font: 650 0.85rem/1.2 "Segoe UI", Arial, sans-serif;
    cursor: pointer;
  }

  .task-actions button.primary {
    border-color: #3159c9;
    color: #fff;
    background: #3159c9;
  }

  .task-actions button:hover:not(:disabled) {
    border-color: #3159c9;
    background: #f1f5ff;
  }

  .task-actions button.primary:hover:not(:disabled) {
    background: #2346a8;
  }

  .task-actions button:focus-visible,
  .task-content :focus-visible {
    outline: 3px solid rgb(49 89 201 / 22%);
    outline-offset: 1px;
  }

  .task-feedback {
    margin: 0;
    padding: 7px 9px;
    border: 1px solid transparent;
    border-radius: 6px;
    font-size: 0.85rem;
    line-height: 1.45;
  }

  .task-feedback[data-state="correct"] {
    border-color: #cfe6d8;
    color: #24744d;
    background: #f0f8f3;
  }

  .task-feedback[data-state="incorrect"] {
    border-color: #f0cbd0;
    color: #a3313a;
    background: #fff7f8;
  }

  .task-feedback[data-state="incomplete"] {
    border-color: #f0d9ae;
    color: #7a4a00;
    background: #fff8eb;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
    border: 0;
  }
`;

/**
 * Բոլոր ինտերակտիվ առաջադրանքների ընդհանուր բազային վեբ կոմպոնենտը։
 * Ժառանգները պարտավոր են իրականացնել renderContent() և checkAnswer() մեթոդները։
 */
export class BaseTask extends HTMLElement {
  static formAssociated = true;

  static observedAttributes = ["readonly"];

  static taskType = "";

  static taskLabel = "Առաջադրանք";

  #internals;

  #taskData = null;

  #value = null;

  #result = null;

  #authoring = false;

  #formDisabled = false;

  #uid = ++taskInstanceCounter;

  #section = null;

  #content = null;

  #actions = null;

  #checkButton = null;

  #resetButton = null;

  #feedback = null;

  constructor() {
    super();
    this.#internals = this.attachInternals();
    this.attachShadow({ mode: "open" });
  }

  get taskData() {
    return this.#taskData;
  }

  set taskData(value) {
    this.#taskData = value && typeof value === "object" ? value : null;
    this.#value = this.createEmptySolution();
    this.#result = null;
    this.#syncFormValue();
    if (this.isConnected) this.render();
  }

  get value() {
    return this.#value ?? this.createEmptySolution();
  }

  set value(value) {
    this.#value = this.normalizeSolution(value);
    this.#result = null;
    this.#syncFormValue();
    if (this.isConnected) this.render();
  }

  get readOnly() {
    return this.hasAttribute("readonly");
  }

  set readOnly(value) {
    this.toggleAttribute("readonly", Boolean(value));
  }

  get authoring() {
    return this.#authoring;
  }

  set authoring(value) {
    const next = Boolean(value);
    if (this.#authoring === next) return;
    this.#authoring = next;
    if (this.isConnected) this.render();
  }

  get result() {
    return this.#result;
  }

  connectedCallback() {
    this.render();
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (name !== "readonly" || oldValue === newValue) return;
    if (this.isConnected) this.render();
  }

  formResetCallback() {
    this.reset({ emit: false });
  }

  formDisabledCallback(disabled) {
    this.#formDisabled = Boolean(disabled);
    if (this.isConnected) this.render();
  }

  formStateRestoreCallback(state) {
    if (typeof state !== "string") return;
    try {
      this.value = JSON.parse(state);
    } catch (error) {
      console.error("Առաջադրանքի պատասխանը չհաջողվեց վերականգնել։", error);
    }
  }

  /**
   * Ընդհանուր արտաքին կառուցվածքի և ոճերի ստեղծում։
   */
  render() {
    const root = this.shadowRoot;
    if (!root) return;
    root.replaceChildren();

    const style = document.createElement("style");
    style.textContent = BASE_STYLE;
    root.append(style);

    const section = document.createElement("section");
    section.className = "task";
    section.setAttribute("role", "group");

    const prompt = document.createElement("p");
    prompt.className = "task-prompt";
    prompt.id = `task-prompt-${this.#uid}`;
    prompt.textContent = this.#taskData?.prompt ?? "";
    const hasPrompt = !this.#authoring && prompt.textContent.trim().length > 0;
    prompt.hidden = !hasPrompt;
    if (hasPrompt) {
      section.setAttribute("aria-labelledby", prompt.id);
    } else {
      section.setAttribute("aria-label", this.constructor.taskLabel || "Առաջադրանք");
    }

    const content = document.createElement("div");
    content.className = "task-content";

    const actions = document.createElement("div");
    actions.className = "task-actions";
    actions.hidden = this.#authoring;

    const checkButton = document.createElement("button");
    checkButton.type = "button";
    checkButton.className = "primary";
    checkButton.textContent = "Ստուգել";
    checkButton.addEventListener("click", () => this.check());

    const resetButton = document.createElement("button");
    resetButton.type = "button";
    resetButton.textContent = "Մաքրել";
    resetButton.hidden = this.readOnly;
    resetButton.disabled = this.readOnly || this.#formDisabled;
    resetButton.addEventListener("click", () => this.reset());

    actions.append(checkButton, resetButton);

    const feedback = document.createElement("p");
    feedback.className = "task-feedback";
    feedback.setAttribute("role", "status");
    feedback.setAttribute("aria-live", "polite");
    feedback.setAttribute("aria-atomic", "true");
    feedback.hidden = true;

    section.append(prompt, content, actions, feedback);
    root.append(section);

    this.#section = section;
    this.#content = content;
    this.#actions = actions;
    this.#checkButton = checkButton;
    this.#resetButton = resetButton;
    this.#feedback = feedback;

    if (section.setAttribute) {
      section.setAttribute("aria-readonly", String(this.readOnly && !this.#authoring));
    }
    if (this.#authoring) {
      section.setAttribute("data-authoring", "true");
    }
    if (this.#formDisabled) {
      checkButton.disabled = true;
    }

    this.renderContent(content, {
      taskData: this.#taskData,
      value: this.value,
      readOnly: this.readOnly || this.#formDisabled,
      authoring: this.#authoring,
    });

    this.#renderResult();
  }

  /**
   * Ժառանգ դասը պարտավոր է իրականացնել առաջադրանքի բովանդակության կառուցումը։
   */
  renderContent(_container, _context) {
    throw new Error("renderContent()-ը պետք է իրականացվի ժառանգ դասում։");
  }

  /**
   * Ժառանգ դասը պարտավոր է իրականացնել պատասխանի ստուգումը։
   */
  checkAnswer(_value, _taskData) {
    throw new Error("checkAnswer()-ը պետք է իրականացվի ժառանգ դասում։");
  }

  /**
   * Պատասխանի ստուգում և արդյունքի ցուցադրում։
   */
  check() {
    if (!this.#taskData) return null;
    let result;
    try {
      result = this.checkAnswer(this.value, this.#taskData);
    } catch (error) {
      console.error("Առաջադրանքի ստուգումը ձախողվեց։", error);
      result = {
        correct: false,
        complete: false,
        message: "Չհաջողվեց ստուգել պատասխանը։",
      };
    }
    if (!result || typeof result !== "object") {
      result = {
        correct: false,
        complete: false,
        message: "Չհաջողվեց ստուգել պատասխանը։",
      };
    }
    this.#result = result;
    this.#renderResult();
    this.dispatchEvent(
      new CustomEvent("task-check", {
        bubbles: true,
        composed: true,
        detail: { result, value: this.serialize() },
      }),
    );
    return result;
  }

  /**
   * Սովորողի պատասխանի մաքրում։
   */
  reset({ emit = true } = {}) {
    this.#value = this.createEmptySolution();
    this.#result = null;
    this.#syncFormValue();
    if (this.isConnected) this.render();
    if (emit) {
      this.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    }
  }

  /**
   * Պատասխանի պահպանման համար նախատեսված տվյալները։
   */
  serialize() {
    return JSON.parse(JSON.stringify(this.value));
  }

  /**
   * Բաղադրիչի ներսից պատասխանի թարմացում՝ առանց բովանդակությունը վերակառուցելու։
   */
  setAnswer(value, { emit = true } = {}) {
    const shouldRecheck =
      this.#result !== null && !this.#authoring && Boolean(this.#taskData);
    this.#value = this.normalizeSolution(value);
    this.#result = null;
    this.#syncFormValue();
    this.#renderResult();
    if (emit) {
      this.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    }
    if (shouldRecheck) {
      this.check();
    }
  }

  /**
   * Խմբագրման ռեժիմում առաջադրանքի նկարագրության թարմացում։
   */
  updateTaskData(nextData) {
    this.#taskData = nextData;
    if (this.#value && this.#value.taskId === "") {
      this.#value = this.createEmptySolution();
    }
    this.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  }

  /**
   * Ժառանգ դասը կարող է վերափոխել դատարկ պատասխանի կառուցվածքը։
   */
  createEmptySolution() {
    return {
      taskId: this.#taskData?.id ?? "",
      type: this.#taskData?.type ?? "",
    };
  }

  /**
   * Ժառանգ դասը կարող է վավերացնել և մաքրել վերականգնվող պատասխանը։
   */
  normalizeSolution(value) {
    const empty = this.createEmptySolution();
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return empty;
    }
    return {
      ...empty,
      ...value,
      taskId: empty.taskId,
      type: empty.type,
    };
  }

  #syncFormValue() {
    if (!this.#taskData || !this.#internals?.setFormValue) return;
    try {
      this.#internals.setFormValue(JSON.stringify(this.value));
    } catch (error) {
      console.error("Առաջադրանքի form արժեքը չհաջողվեց թարմացնել։", error);
    }
  }

  #renderResult() {
    if (!this.#section || !this.#feedback) return;
    if (!this.#result || this.#authoring) {
      this.#feedback.textContent = "";
      this.#feedback.hidden = true;
      this.#feedback.removeAttribute("data-state");
      this.#section.removeAttribute("data-result");
      return;
    }

    const state = this.#result.correct
      ? "correct"
      : this.#result.complete === false
        ? "incomplete"
        : "incorrect";
    const message = this.#result.message ?? "";
    this.#feedback.textContent = message;
    this.#feedback.hidden = !message;
    this.#feedback.setAttribute("data-state", state);
    this.#section.setAttribute("data-result", state);
  }
}
