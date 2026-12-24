import { BaseTask } from "../base-task.js";
import { TaskRegistry, TASK_ID_PATTERN } from "../task-registry.js";

const MAX_PROMPT_LENGTH = 1000;
const MAX_OPTION_TEXT_LENGTH = 500;
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 20;

const CHOICE_STYLE = `
  .choice-options {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    border: 0;
    min-width: 0;
  }

  .choice-option {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 8px 10px;
    border: 1px solid #cbd4e2;
    border-radius: 6px;
    background: #fff;
    font-weight: 400;
    line-height: 1.4;
    cursor: pointer;
    overflow-wrap: anywhere;
  }

  .choice-option:hover {
    border-color: #3159c9;
    background: #f7f9ff;
  }

  .choice-option.is-readonly {
    cursor: default;
    background: #f6f8fc;
  }

  .choice-option.is-readonly:hover {
    border-color: #cbd4e2;
  }

  .choice-option input {
    flex: none;
    width: auto;
    margin: 3px 0 0;
    accent-color: #3159c9;
  }

  .choice-option input:checked + .choice-option-text {
    font-weight: 650;
  }

  .authoring-editor {
    display: grid;
    gap: 10px;
    min-width: 0;
  }

  .task-field {
    display: grid;
    gap: 4px;
    min-width: 0;
    font-size: 0.85rem;
    font-weight: 650;
  }

  .task-field input[type="text"],
  .task-field select,
  .option-text-input {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    padding: 6px 8px;
    border: 1px solid #cbd4e2;
    border-radius: 6px;
    color: inherit;
    background: #fff;
    font: 400 0.9rem/1.3 "Segoe UI", Arial, sans-serif;
  }

  .authoring-options {
    display: grid;
    gap: 6px;
  }

  .authoring-option {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .authoring-option .option-text-input {
    flex: 1 1 auto;
  }

  .correct-toggle {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 4px;
    color: #34425b;
    font-size: 0.8rem;
    font-weight: 600;
    white-space: nowrap;
  }

  .correct-toggle input {
    width: auto;
    margin: 0;
    accent-color: #3159c9;
  }

  .authoring-toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .authoring-toolbar button,
  .authoring-option button {
    min-height: 26px;
    padding: 3px 8px;
    border: 1px solid #cbd4e2;
    border-radius: 6px;
    color: #34425b;
    background: #fff;
    font: 600 0.8rem/1.2 "Segoe UI", Arial, sans-serif;
    cursor: pointer;
  }

  .authoring-toolbar button:hover:not(:disabled),
  .authoring-option button:hover:not(:disabled) {
    border-color: #3159c9;
    background: #f1f5ff;
  }

  .authoring-toolbar button:disabled,
  .authoring-option button:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
`;

export class ChoiceTask extends BaseTask {
  static taskType = "choice";

  static taskLabel = "Ընտրության առաջադրանք";

  static createDefaultDefinition(id) {
    return {
      id,
      type: "choice",
      prompt: "Ընտրիր ճիշտ պատասխանը։",
      multiple: false,
      options: [
        { id: "a", text: "Պատասխան 1" },
        { id: "b", text: "Պատասխան 2" },
      ],
      correctAnswers: ["a"],
    };
  }

  static validateDefinition(definition) {
    if (definition.type !== "choice") {
      throw new Error("Առաջադրանքի տեսակը պետք է լինի choice։");
    }
    if (typeof definition.id !== "string" || !TASK_ID_PATTERN.test(definition.id)) {
      throw new Error("Ընտրության առաջադրանքի նույնացուցիչը սխալ է։");
    }
    if (typeof definition.prompt !== "string" || definition.prompt.length > MAX_PROMPT_LENGTH) {
      throw new Error("Ընտրության առաջադրանքի հարցումը սխալ է։");
    }
    if (typeof definition.multiple !== "boolean") {
      throw new Error("Ընտրության առաջադրանքի multiple դաշտը պետք է լինի boolean։");
    }
    if (
      !Array.isArray(definition.options) ||
      definition.options.length < MIN_OPTIONS ||
      definition.options.length > MAX_OPTIONS
    ) {
      throw new Error(
        `Ընտրության առաջադրանքը պետք է ունենա ${MIN_OPTIONS}–${MAX_OPTIONS} տարբերակ։`,
      );
    }

    const optionIds = new Set();
    for (const option of definition.options) {
      if (!option || typeof option !== "object" || Array.isArray(option)) {
        throw new Error("Ընտրության տարբերակը սխալ ձևաչափ ունի։");
      }
      if (typeof option.id !== "string" || !TASK_ID_PATTERN.test(option.id)) {
        throw new Error("Ընտրության տարբերակի նույնացուցիչը սխալ է։");
      }
      if (optionIds.has(option.id)) {
        throw new Error("Ընտրության տարբերակների նույնացուցիչները կրկնվում են։");
      }
      if (typeof option.text !== "string" || option.text.length > MAX_OPTION_TEXT_LENGTH) {
        throw new Error("Ընտրության տարբերակի տեքստը սխալ է։");
      }
      optionIds.add(option.id);
    }

    if (
      !Array.isArray(definition.correctAnswers) ||
      definition.correctAnswers.length < 1 ||
      definition.correctAnswers.length > MAX_OPTIONS
    ) {
      throw new Error("Ճիշտ պատասխանների ցանկը սխալ է։");
    }
    const correct = new Set();
    for (const answer of definition.correctAnswers) {
      if (typeof answer !== "string" || !optionIds.has(answer)) {
        throw new Error("Ճիշտ պատասխանը պետք է համապատասխանի տարբերակի նույնացուցիչին։");
      }
      if (correct.has(answer)) {
        throw new Error("Ճիշտ պատասխանները կրկնվում են։");
      }
      correct.add(answer);
    }
    if (!definition.multiple && definition.correctAnswers.length !== 1) {
      throw new Error("Մեկ ճիշտ պատասխանի դեպքում պետք է նշվի ճիշտ մեկ տարբերակ։");
    }
  }

  static validateSolution(solution, definition) {
    if (solution.type !== "choice") {
      throw new Error("Պատասխանի տեսակը պետք է լինի choice։");
    }
    if (!Array.isArray(solution.selected)) {
      throw new Error("Ընտրության պատասխանը սխալ ձևաչափ ունի։");
    }
    const optionIds = new Set(definition.options.map(option => option.id));
    if (solution.selected.length > definition.options.length) {
      throw new Error("Ընտրված պատասխանների քանակը սխալ է։");
    }
    const selected = new Set();
    for (const answer of solution.selected) {
      if (typeof answer !== "string" || !optionIds.has(answer)) {
        throw new Error("Ընտրված տարբերակը չի գտնվել առաջադրանքի մեջ։");
      }
      if (selected.has(answer)) {
        throw new Error("Ընտրված տարբերակները կրկնվում են։");
      }
      selected.add(answer);
    }
    if (!definition.multiple && solution.selected.length > 1) {
      throw new Error("Մեկ ճիշտ պատասխանի դեպքում կարելի է ընտրել միայն մեկ տարբերակ։");
    }
  }

  createEmptySolution() {
    return {
      ...super.createEmptySolution(),
      selected: [],
    };
  }

  normalizeSolution(value) {
    const base = super.normalizeSolution(value);
    const optionIds = Array.isArray(this.taskData?.options)
      ? this.taskData.options.map(option => option.id)
      : [];
    const allowed = new Set(optionIds);
    const raw = Array.isArray(base.selected) ? base.selected : [];
    const chosen = new Set(raw.filter(item => typeof item === "string" && allowed.has(item)));
    const selected = optionIds.filter(id => chosen.has(id));
    if (!this.taskData?.multiple && selected.length > 1) {
      selected.splice(1);
    }
    return { ...base, selected };
  }

  renderContent(container, { taskData, value, readOnly, authoring }) {
    if (!taskData) return;
    const style = document.createElement("style");
    style.textContent = CHOICE_STYLE;
    container.append(style);
    if (authoring) {
      this.#renderAuthoring(container, taskData);
    } else {
      this.#renderAnswering(container, taskData, value, readOnly);
    }
  }

  checkAnswer(value, taskData) {
    const selected = Array.isArray(value?.selected) ? value.selected : [];
    if (selected.length === 0) {
      return {
        correct: false,
        complete: false,
        message: "Ընտրիր պատասխանը։",
      };
    }
    if (!taskData.multiple && selected.length !== 1) {
      return {
        correct: false,
        complete: false,
        message: "Ընտրիր միայն մեկ պատասխան։",
      };
    }

    const correct = new Set(taskData.correctAnswers);
    const isCorrect =
      selected.length === correct.size && selected.every(answer => correct.has(answer));
    return {
      correct: isCorrect,
      complete: true,
      message: isCorrect ? "Ճիշտ է։" : "Պատասխանը սխալ է։",
    };
  }

  #renderAnswering(container, taskData, value, readOnly) {
    const fieldset = document.createElement("fieldset");
    fieldset.className = "choice-options";
    if (readOnly) fieldset.setAttribute("aria-readonly", "true");

    const legend = document.createElement("legend");
    legend.className = "visually-hidden";
    legend.textContent = taskData.prompt?.trim() || "Ընտրիր պատասխանը";
    fieldset.append(legend);

    const selected = new Set(Array.isArray(value?.selected) ? value.selected : []);
    const inputName = `choice-${taskData.id}-${Math.random().toString(36).slice(2)}`;

    for (const option of taskData.options) {
      const label = document.createElement("label");
      label.className = "choice-option";
      if (readOnly) label.classList.add("is-readonly");

      const input = document.createElement("input");
      input.type = taskData.multiple ? "checkbox" : "radio";
      input.name = inputName;
      input.value = option.id;
      input.checked = selected.has(option.id);
      input.disabled = Boolean(readOnly);
      input.addEventListener("change", () => {
        const current = new Set(this.value?.selected ?? []);
        if (taskData.multiple) {
          if (input.checked) current.add(option.id);
          else current.delete(option.id);
        } else {
          current.clear();
          current.add(option.id);
        }
        this.setAnswer({
          taskId: taskData.id,
          type: "choice",
          selected: [...current],
        });
      });

      const text = document.createElement("span");
      text.className = "choice-option-text";
      text.textContent = option.text || "…";

      label.append(input, text);
      fieldset.append(label);
    }

    container.append(fieldset);
  }

  #renderAuthoring(container, taskData) {
    const editor = document.createElement("div");
    editor.className = "authoring-editor";

    const promptField = document.createElement("label");
    promptField.className = "task-field";
    const promptLabel = document.createElement("span");
    promptLabel.textContent = "Հարցում";
    const promptInput = document.createElement("input");
    promptInput.type = "text";
    promptInput.value = taskData.prompt ?? "";
    promptInput.addEventListener("input", () => {
      this.updateTaskData({ ...this.taskData, prompt: promptInput.value });
    });
    promptField.append(promptLabel, promptInput);
    editor.append(promptField);

    const multipleLabel = document.createElement("label");
    multipleLabel.className = "correct-toggle";
    const multipleInput = document.createElement("input");
    multipleInput.type = "checkbox";
    multipleInput.checked = Boolean(taskData.multiple);
    multipleInput.addEventListener("change", () => {
      const correctAnswers = multipleInput.checked
        ? [...this.taskData.correctAnswers]
        : this.taskData.correctAnswers.slice(0, 1);
      this.updateTaskData({
        ...this.taskData,
        multiple: multipleInput.checked,
        correctAnswers,
      });
      this.render();
    });
    const multipleText = document.createElement("span");
    multipleText.textContent = "Մի քանի ճիշտ պատասխան";
    multipleLabel.append(multipleInput, multipleText);
    editor.append(multipleLabel);

    const optionsList = document.createElement("div");
    optionsList.className = "authoring-options";
    const correctSet = new Set(taskData.correctAnswers ?? []);
    const correctGroupName = `choice-correct-${taskData.id}-${Math.random().toString(36).slice(2)}`;

    taskData.options.forEach((option, index) => {
      const row = document.createElement("div");
      row.className = "authoring-option";

      const textInput = document.createElement("input");
      textInput.type = "text";
      textInput.className = "option-text-input";
      textInput.value = option.text ?? "";
      textInput.setAttribute("aria-label", `Տարբերակ ${index + 1}`);
      textInput.addEventListener("input", () => {
        const options = this.taskData.options.map(item =>
          item.id === option.id ? { ...item, text: textInput.value } : item,
        );
        this.updateTaskData({ ...this.taskData, options });
      });
      row.append(textInput);

      const correctLabel = document.createElement("label");
      correctLabel.className = "correct-toggle";
      const correctInput = document.createElement("input");
      correctInput.type = taskData.multiple ? "checkbox" : "radio";
      correctInput.name = correctGroupName;
      correctInput.value = option.id;
      correctInput.checked = correctSet.has(option.id);
      correctInput.setAttribute("aria-label", `Տարբերակ ${index + 1}-ը ճիշտ է`);
      correctInput.addEventListener("change", () => {
        if (!this.taskData.multiple && !correctInput.checked) return;
        let correctAnswers;
        if (this.taskData.multiple) {
          const next = new Set(this.taskData.correctAnswers);
          if (correctInput.checked) next.add(option.id);
          else next.delete(option.id);
          correctAnswers = this.taskData.options
            .map(item => item.id)
            .filter(id => next.has(id));
        } else {
          correctAnswers = [option.id];
        }
        this.updateTaskData({ ...this.taskData, correctAnswers });
      });
      const correctText = document.createElement("span");
      correctText.textContent = "Ճիշտ";
      correctLabel.append(correctInput, correctText);
      row.append(correctLabel);

      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.textContent = "×";
      removeButton.disabled = taskData.options.length <= MIN_OPTIONS;
      removeButton.setAttribute("aria-label", `Հեռացնել ${index + 1}-ին տարբերակը`);
      removeButton.title = "Հեռացնել տարբերակը";
      removeButton.addEventListener("click", () => {
        const options = this.taskData.options.filter(item => item.id !== option.id);
        const allowed = new Set(options.map(item => item.id));
        let correctAnswers = this.taskData.correctAnswers.filter(id => allowed.has(id));
        if (correctAnswers.length === 0 && options.length > 0) {
          correctAnswers = [options[0].id];
        }
        this.updateTaskData({ ...this.taskData, options, correctAnswers });
        this.render();
      });
      row.append(removeButton);

      optionsList.append(row);
    });
    editor.append(optionsList);

    const toolbar = document.createElement("div");
    toolbar.className = "authoring-toolbar";
    const addButton = document.createElement("button");
    addButton.type = "button";
    addButton.textContent = "Ավելացնել տարբերակ";
    addButton.disabled = taskData.options.length >= MAX_OPTIONS;
    addButton.addEventListener("click", () => {
      const used = new Set(this.taskData.options.map(option => option.id));
      let number = 1;
      while (used.has(`o${number}`)) number += 1;
      const options = [...this.taskData.options, { id: `o${number}`, text: "" }];
      this.updateTaskData({ ...this.taskData, options });
      this.render();
    });
    toolbar.append(addButton);
    editor.append(toolbar);

    container.append(editor);
  }
}

TaskRegistry.register("choice", ChoiceTask);

if (typeof customElements !== "undefined" && !customElements.get("task-choice")) {
  customElements.define("task-choice", ChoiceTask);
}
