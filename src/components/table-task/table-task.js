import { BaseTask } from "../base-task.js";
import { TaskRegistry, TASK_ID_PATTERN } from "../task-registry.js";

const MAX_PROMPT_LENGTH = 1000;
const MAX_COLUMN_LENGTH = 200;
const MAX_CELL_LENGTH = 500;
const MAX_COLUMNS = 20;
const MAX_ROWS = 50;
const CELL_KEY_PATTERN = /^r([0-9]+)c([0-9]+)$/;
const NUMBER_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

const TABLE_STYLE = `
  .task-table-scroll {
    max-width: 100%;
    overflow-x: auto;
  }

  .task-table {
    width: 100%;
    min-width: max-content;
    border-collapse: collapse;
    font-size: 0.9rem;
  }

  .task-table th,
  .task-table td {
    min-width: 72px;
    padding: 6px 8px;
    border: 1px solid #cbd4e2;
    text-align: left;
    vertical-align: middle;
  }

  .task-table thead th {
    background: #f3f6fb;
    font-weight: 650;
  }

  .task-table tbody th {
    width: 1%;
    color: #657187;
    background: #f8fafd;
    font-weight: 600;
    white-space: nowrap;
  }

  .task-table input[type="text"] {
    box-sizing: border-box;
    width: 100%;
    min-width: 64px;
    padding: 5px 7px;
    border: 1px solid #cbd4e2;
    border-radius: 5px;
    color: inherit;
    background: #fff;
    font: 400 0.9rem/1.3 "Segoe UI", Arial, sans-serif;
  }

  .task-table input[type="text"]:disabled {
    border-color: transparent;
    color: #34425b;
    background: transparent;
    opacity: 1;
  }

  .table-author td,
  .table-author th {
    vertical-align: top;
  }

  .table-author .column-header-input {
    min-width: 120px;
    font-weight: 650;
  }

  .table-author-cell {
    display: grid;
    gap: 5px;
    min-width: 140px;
  }

  .table-author-cell .authoring-inline {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
  }

  .table-author-cell input[type="text"],
  .table-author-cell select {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    padding: 5px 7px;
    border: 1px solid #cbd4e2;
    border-radius: 5px;
    color: inherit;
    background: #fff;
    font: 400 0.85rem/1.3 "Segoe UI", Arial, sans-serif;
  }

  .table-author-cell select {
    width: auto;
    flex: 1 1 80px;
  }

  .authoring-checkbox {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: #34425b;
    font-size: 0.78rem;
    font-weight: 600;
    white-space: nowrap;
  }

  .authoring-checkbox input {
    width: auto;
    margin: 0;
    accent-color: #3159c9;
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

  .task-field input[type="text"] {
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

  .authoring-toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .authoring-toolbar button {
    min-height: 26px;
    padding: 3px 8px;
    border: 1px solid #cbd4e2;
    border-radius: 6px;
    color: #34425b;
    background: #fff;
    font: 600 0.8rem/1.2 "Segoe UI", Arial, sans-serif;
    cursor: pointer;
  }

  .authoring-toolbar button:hover:not(:disabled) {
    border-color: #3159c9;
    background: #f1f5ff;
  }

  .authoring-toolbar button:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
`;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function cellKey(row, column) {
  return `r${row}c${column}`;
}

function parseNumber(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const normalized = String(value).trim().replace(/,/g, ".");
  if (!normalized || !NUMBER_PATTERN.test(normalized)) return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function normalizeText(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

function hasEditableCell(rows) {
  return (
    Array.isArray(rows) &&
    rows.some(
      row => Array.isArray(row) && row.some(cell => Boolean(cell?.editable)),
    )
  );
}

export class TableTask extends BaseTask {
  static taskType = "table";

  static taskLabel = "Աղյուսակի առաջադրանք";

  static createDefaultDefinition(id) {
    return {
      id,
      type: "table",
      prompt: "Լրացրու աղյուսակը։",
      columns: ["Օրինակ", "Պատասխան"],
      rows: [
        [
          { editable: false, text: "1 + 1" },
          { editable: true, inputType: "number", answer: "2" },
        ],
        [
          { editable: false, text: "2 + 2" },
          { editable: true, inputType: "number", answer: "4" },
        ],
      ],
      allowPartial: false,
    };
  }

  static validateDefinition(definition) {
    if (definition.type !== "table") {
      throw new Error("Առաջադրանքի տեսակը պետք է լինի table։");
    }
    if (typeof definition.id !== "string" || !TASK_ID_PATTERN.test(definition.id)) {
      throw new Error("Աղյուսակի առաջադրանքի նույնացուցիչը սխալ է։");
    }
    if (typeof definition.prompt !== "string" || definition.prompt.length > MAX_PROMPT_LENGTH) {
      throw new Error("Աղյուսակի առաջադրանքի հարցումը սխալ է։");
    }
    if (typeof definition.allowPartial !== "boolean") {
      throw new Error("Աղյուսակի allowPartial դաշտը պետք է լինի boolean։");
    }
    if (
      !Array.isArray(definition.columns) ||
      definition.columns.length < 1 ||
      definition.columns.length > MAX_COLUMNS
    ) {
      throw new Error(`Աղյուսակը պետք է ունենա 1–${MAX_COLUMNS} սյուն։`);
    }
    for (const column of definition.columns) {
      if (typeof column !== "string" || column.length > MAX_COLUMN_LENGTH) {
        throw new Error("Աղյուսակի սյան վերնագիրը սխալ է։");
      }
    }
    if (
      !Array.isArray(definition.rows) ||
      definition.rows.length < 1 ||
      definition.rows.length > MAX_ROWS
    ) {
      throw new Error(`Աղյուսակը պետք է ունենա 1–${MAX_ROWS} տող։`);
    }

    let editableCells = 0;
    definition.rows.forEach((row, rowIndex) => {
      if (!Array.isArray(row) || row.length !== definition.columns.length) {
        throw new Error(
          `Աղյուսակի ${rowIndex + 1}-ին տողի բջիջների քանակը չի համապատասխանում սյուների քանակին։`,
        );
      }
      row.forEach((cell, columnIndex) => {
        if (!isPlainObject(cell) || typeof cell.editable !== "boolean") {
          throw new Error(
            `Աղյուսակի ${rowIndex + 1}-ին տողի ${columnIndex + 1}-ին բջիջը սխալ ձևաչափ ունի։`,
          );
        }
        if (cell.editable) {
          editableCells += 1;
          if (cell.text !== undefined) {
            throw new Error("Խմբագրվող բջիջը չպետք է պարունակի text դաշտ։");
          }
          if (!["text", "number"].includes(cell.inputType)) {
            throw new Error("Խմբագրվող բջիջի inputType-ը պետք է լինի text կամ number։");
          }
          if (
            typeof cell.answer !== "string" ||
            !cell.answer.trim() ||
            cell.answer.length > MAX_CELL_LENGTH
          ) {
            throw new Error("Խմբագրվող բջիջի ճիշտ պատասխանը սխալ է։");
          }
          if (cell.inputType === "number" && parseNumber(cell.answer) === null) {
            throw new Error("Թվային բջիջի ճիշտ պատասխանը պետք է լինի թիվ։");
          }
        } else {
          if (cell.inputType !== undefined || cell.answer !== undefined) {
            throw new Error("Չխմբագրվող բջիջը չպետք է պարունակի պատասխան։");
          }
          if (typeof cell.text !== "string" || cell.text.length > MAX_CELL_LENGTH) {
            throw new Error("Չխմբագրվող բջիջի տեքստը սխալ է։");
          }
        }
      });
    });
    if (editableCells === 0) {
      throw new Error("Աղյուսակը պետք է ունենա առնվազն մեկ խմբագրվող բջիջ։");
    }
  }

  static validateSolution(solution, definition) {
    if (solution.type !== "table") {
      throw new Error("Պատասխանի տեսակը պետք է լինի table։");
    }
    if (!isPlainObject(solution.cells)) {
      throw new Error("Աղյուսակի պատասխանը սխալ ձևաչափ ունի։");
    }
    const keys = Object.keys(solution.cells);
    if (keys.length > MAX_ROWS * MAX_COLUMNS) {
      throw new Error("Աղյուսակի պատասխանի բջիջների քանակը սխալ է։");
    }
    for (const key of keys) {
      const match = CELL_KEY_PATTERN.exec(key);
      if (!match) {
        throw new Error("Աղյուսակի պատասխանի բջիջի հասցեն սխալ է։");
      }
      const row = Number(match[1]);
      const column = Number(match[2]);
      const cell = definition.rows?.[row]?.[column];
      if (!cell || !cell.editable) {
        throw new Error("Աղյուսակի պատասխանը պարունակում է չնախատեսված բջիջ։");
      }
      const value = solution.cells[key];
      if (typeof value !== "string" || value.length > MAX_CELL_LENGTH) {
        throw new Error("Աղյուսակի բջիջի պատասխանը սխալ է։");
      }
    }
  }

  createEmptySolution() {
    return {
      ...super.createEmptySolution(),
      cells: {},
    };
  }

  normalizeSolution(value) {
    const base = super.normalizeSolution(value);
    const source = isPlainObject(base.cells) ? base.cells : {};
    const normalized = {};
    const rows = this.taskData?.rows ?? [];
    for (let row = 0; row < rows.length; row += 1) {
      const columns = rows[row] ?? [];
      for (let column = 0; column < columns.length; column += 1) {
        if (!columns[column]?.editable) continue;
        const key = cellKey(row, column);
        const cellValue = source[key];
        if (typeof cellValue === "string" && cellValue !== "") {
          normalized[key] = cellValue;
        }
      }
    }
    return { ...base, cells: normalized };
  }

  renderContent(container, { taskData, value, readOnly, authoring }) {
    if (!taskData) return;
    const style = document.createElement("style");
    style.textContent = TABLE_STYLE;
    container.append(style);
    if (authoring) {
      this.#renderAuthoring(container, taskData);
    } else {
      this.#renderAnswering(container, taskData, value, readOnly);
    }
  }

  checkAnswer(value, taskData) {
    const cells = isPlainObject(value?.cells) ? value.cells : {};
    let total = 0;
    let filled = 0;
    let correctCells = 0;
    let incorrectCells = 0;
    let emptyCells = 0;

    taskData.rows.forEach((row, rowIndex) => {
      row.forEach((cell, columnIndex) => {
        if (!cell.editable) return;
        total += 1;
        const key = cellKey(rowIndex, columnIndex);
        const raw = cells[key];
        const answer = typeof raw === "string" ? raw.trim() : "";
        if (!answer) {
          emptyCells += 1;
          return;
        }
        filled += 1;
        const expected = cell.answer ?? "";
        const isCorrect = cell.inputType === "number"
          ? parseNumber(answer) !== null && parseNumber(answer) === parseNumber(expected)
          : normalizeText(answer) === normalizeText(expected);
        if (isCorrect) correctCells += 1;
        else incorrectCells += 1;
      });
    });

    const details = {
      total,
      filled,
      correctCells,
      incorrectCells,
      emptyCells,
    };

    if (filled === 0) {
      return {
        correct: false,
        complete: false,
        message: "Լրացրու աղյուսակի բջիջները։",
        details,
      };
    }

    if (taskData.allowPartial) {
      if (incorrectCells > 0) {
        return {
          correct: false,
          complete: emptyCells === 0,
          message: `Սխալ լրացված բջիջներ կան։ Ճիշտ են ${correctCells}-ը ${filled}-ից։`,
          details,
        };
      }
      return {
        correct: true,
        complete: emptyCells === 0,
        message: emptyCells === 0
          ? "Աղյուսակը ճիշտ է լրացված։"
          : `Նշված բջիջները ճիշտ են։ Դատարկ է մնացել ${emptyCells} բջիջ։`,
        details,
      };
    }

    if (emptyCells > 0) {
      const wrongNote = incorrectCells > 0
        ? ` Սխալ է ${incorrectCells} բջիջ։`
        : "";
      return {
        correct: false,
        complete: false,
        message: `Աղյուսակը ամբողջությամբ լրացված չէ։ Դատարկ է ${emptyCells} բջիջ։${wrongNote}`,
        details,
      };
    }
    if (incorrectCells > 0) {
      return {
        correct: false,
        complete: true,
        message: `Աղյուսակը լրացված է, բայց ${incorrectCells} բջիջ սխալ է։`,
        details,
      };
    }
    return {
      correct: true,
      complete: true,
      message: "Աղյուսակը ճիշտ է լրացված։",
      details,
    };
  }

  #renderAnswering(container, taskData, value, readOnly) {
    const scroll = document.createElement("div");
    scroll.className = "task-table-scroll";

    const table = document.createElement("table");
    table.className = "task-table";
    if (readOnly) table.setAttribute("aria-readonly", "true");

    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    const corner = document.createElement("th");
    corner.setAttribute("scope", "col");
    corner.setAttribute("aria-label", "Տող");
    headRow.append(corner);
    taskData.columns.forEach((column, index) => {
      const th = document.createElement("th");
      th.setAttribute("scope", "col");
      th.textContent = column || `Սյուն ${index + 1}`;
      headRow.append(th);
    });
    thead.append(headRow);
    table.append(thead);

    const tbody = document.createElement("tbody");
    const cells = isPlainObject(value?.cells) ? value.cells : {};

    taskData.rows.forEach((row, rowIndex) => {
      const tr = document.createElement("tr");
      const rowHeader = document.createElement("th");
      rowHeader.setAttribute("scope", "row");
      rowHeader.textContent = String(rowIndex + 1);
      tr.append(rowHeader);

      row.forEach((cell, columnIndex) => {
        const td = document.createElement("td");
        if (!cell.editable) {
          td.textContent = cell.text ?? "";
        } else {
          const key = cellKey(rowIndex, columnIndex);
          const input = document.createElement("input");
          input.type = "text";
          input.autocomplete = "off";
          input.spellcheck = false;
          input.inputMode = cell.inputType === "number" ? "decimal" : "text";
          input.value = cells[key] ?? "";
          input.readOnly = Boolean(readOnly);
          if (readOnly) input.setAttribute("aria-readonly", "true");
          const columnTitle = taskData.columns[columnIndex]?.trim();
          input.setAttribute(
            "aria-label",
            `Տող ${rowIndex + 1}, սյուն ${columnIndex + 1}${columnTitle ? `՝ ${columnTitle}` : ""}`,
          );
          input.addEventListener("input", () => {
            const nextCells = { ...(this.value?.cells ?? {}) };
            if (input.value === "") delete nextCells[key];
            else nextCells[key] = input.value;
            this.setAnswer({
              taskId: taskData.id,
              type: "table",
              cells: nextCells,
            });
          });
          td.append(input);
        }
        tr.append(td);
      });
      tbody.append(tr);
    });

    table.append(tbody);
    scroll.append(table);
    container.append(scroll);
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

    const partialLabel = document.createElement("label");
    partialLabel.className = "authoring-checkbox";
    const partialInput = document.createElement("input");
    partialInput.type = "checkbox";
    partialInput.checked = Boolean(taskData.allowPartial);
    partialInput.addEventListener("change", () => {
      this.updateTaskData({ ...this.taskData, allowPartial: partialInput.checked });
    });
    const partialText = document.createElement("span");
    partialText.textContent = "Թույլատրել մասնակի լրացում";
    partialLabel.append(partialInput, partialText);
    editor.append(partialLabel);

    const scroll = document.createElement("div");
    scroll.className = "task-table-scroll";
    const table = document.createElement("table");
    table.className = "task-table table-author";

    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    const corner = document.createElement("th");
    corner.setAttribute("scope", "col");
    corner.textContent = "Տող";
    headRow.append(corner);

    taskData.columns.forEach((column, columnIndex) => {
      const th = document.createElement("th");
      th.setAttribute("scope", "col");
      const input = document.createElement("input");
      input.type = "text";
      input.className = "column-header-input";
      input.value = column;
      input.setAttribute("aria-label", `Սյուն ${columnIndex + 1}-ի վերնագիր`);
      input.addEventListener("input", () => {
        const columns = this.taskData.columns.map((item, index) =>
          index === columnIndex ? input.value : item,
        );
        this.updateTaskData({ ...this.taskData, columns });
      });
      th.append(input);
      headRow.append(th);
    });
    thead.append(headRow);
    table.append(thead);

    const tbody = document.createElement("tbody");
    taskData.rows.forEach((row, rowIndex) => {
      const tr = document.createElement("tr");
      const rowHeader = document.createElement("th");
      rowHeader.setAttribute("scope", "row");
      rowHeader.textContent = String(rowIndex + 1);
      tr.append(rowHeader);

      row.forEach((cell, columnIndex) => {
        const td = document.createElement("td");
        const cellEditor = document.createElement("div");
        cellEditor.className = "table-author-cell";

        const editableLabel = document.createElement("label");
        editableLabel.className = "authoring-checkbox";
        const editableInput = document.createElement("input");
        editableInput.type = "checkbox";
        editableInput.checked = cell.editable;
        editableInput.addEventListener("change", () => {
          if (cell.editable && !editableInput.checked) {
            const hasOtherEditable = this.taskData.rows.some((row, rowPosition) =>
              row.some(
                (item, columnPosition) =>
                  item.editable &&
                  !(rowPosition === rowIndex && columnPosition === columnIndex),
              ),
            );
            if (!hasOtherEditable) {
              editableInput.checked = true;
              return;
            }
          }
          this.#updateCell(rowIndex, columnIndex, () => {
            if (editableInput.checked) {
              return {
                editable: true,
                inputType: "text",
                answer: cell.text ?? "",
              };
            }
            return {
              editable: false,
              text: cell.answer ?? "",
            };
          });
          this.render();
        });
        const editableText = document.createElement("span");
        editableText.textContent = "Խմբագրելի";
        editableLabel.append(editableInput, editableText);
        cellEditor.append(editableLabel);

        if (cell.editable) {
          const inline = document.createElement("div");
          inline.className = "authoring-inline";

          const typeSelect = document.createElement("select");
          typeSelect.setAttribute(
            "aria-label",
            `Տող ${rowIndex + 1}, սյուն ${columnIndex + 1}՝ պատասխանի տեսակ`,
          );
          for (const [value, label] of [["text", "Տեքստ"], ["number", "Թիվ"]]) {
            const optionElement = document.createElement("option");
            optionElement.value = value;
            optionElement.textContent = label;
            typeSelect.append(optionElement);
          }
          typeSelect.value = cell.inputType;
          typeSelect.addEventListener("change", () => {
            this.#updateCell(rowIndex, columnIndex, current => ({
              ...current,
              inputType: typeSelect.value,
            }));
          });

          const answerInput = document.createElement("input");
          answerInput.type = "text";
          answerInput.value = cell.answer ?? "";
          answerInput.placeholder = "Ճիշտ պատասխան";
          if (cell.inputType === "number") answerInput.inputMode = "decimal";
          answerInput.setAttribute(
            "aria-label",
            `Տող ${rowIndex + 1}, սյուն ${columnIndex + 1}՝ ճիշտ պատասխան`,
          );
          answerInput.addEventListener("input", () => {
            this.#updateCell(rowIndex, columnIndex, current => ({
              ...current,
              answer: answerInput.value,
            }));
          });

          inline.append(typeSelect, answerInput);
          cellEditor.append(inline);
        } else {
          const textInput = document.createElement("input");
          textInput.type = "text";
          textInput.value = cell.text ?? "";
          textInput.placeholder = "Չխմբագրվող տեքստ";
          textInput.setAttribute(
            "aria-label",
            `Տող ${rowIndex + 1}, սյուն ${columnIndex + 1}՝ տեքստ`,
          );
          textInput.addEventListener("input", () => {
            this.#updateCell(rowIndex, columnIndex, () => ({
              editable: false,
              text: textInput.value,
            }));
          });
          cellEditor.append(textInput);
        }

        td.append(cellEditor);
        tr.append(td);
      });

      tbody.append(tr);
    });
    table.append(tbody);
    scroll.append(table);
    editor.append(scroll);

    const toolbar = document.createElement("div");
    toolbar.className = "authoring-toolbar";
    const addRowButton = document.createElement("button");
    addRowButton.type = "button";
    addRowButton.textContent = "Ավելացնել տող";
    addRowButton.disabled = taskData.rows.length >= MAX_ROWS;
    addRowButton.addEventListener("click", () => {
      const rows = [
        ...this.taskData.rows,
        this.taskData.columns.map(() => ({ editable: false, text: "" })),
      ];
      this.updateTaskData({ ...this.taskData, rows });
      this.render();
    });

    const removeRowButton = document.createElement("button");
    removeRowButton.type = "button";
    removeRowButton.textContent = "Հեռացնել վերջին տողը";
    removeRowButton.disabled =
      taskData.rows.length <= 1 || !hasEditableCell(taskData.rows.slice(0, -1));
    removeRowButton.addEventListener("click", () => {
      const rows = this.taskData.rows.slice(0, -1);
      if (!hasEditableCell(rows)) return;
      this.updateTaskData({ ...this.taskData, rows });
      this.render();
    });

    const addColumnButton = document.createElement("button");
    addColumnButton.type = "button";
    addColumnButton.textContent = "Ավելացնել սյուն";
    addColumnButton.disabled = taskData.columns.length >= MAX_COLUMNS;
    addColumnButton.addEventListener("click", () => {
      const columns = [
        ...this.taskData.columns,
        `Սյուն ${this.taskData.columns.length + 1}`,
      ];
      const rows = this.taskData.rows.map(row => [...row, { editable: false, text: "" }]);
      this.updateTaskData({ ...this.taskData, columns, rows });
      this.render();
    });

    const removeColumnButton = document.createElement("button");
    removeColumnButton.type = "button";
    removeColumnButton.textContent = "Հեռացնել վերջին սյունը";
    removeColumnButton.disabled =
      taskData.columns.length <= 1 ||
      !hasEditableCell(taskData.rows.map(row => row.slice(0, -1)));
    removeColumnButton.addEventListener("click", () => {
      const columns = this.taskData.columns.slice(0, -1);
      const rows = this.taskData.rows.map(row => row.slice(0, -1));
      if (!hasEditableCell(rows)) return;
      this.updateTaskData({ ...this.taskData, columns, rows });
      this.render();
    });

    toolbar.append(addRowButton, removeRowButton, addColumnButton, removeColumnButton);
    editor.append(toolbar);

    container.append(editor);
  }

  #updateCell(rowIndex, columnIndex, updater) {
    const rows = this.taskData.rows.map((row, currentRow) =>
      currentRow === rowIndex
        ? row.map((cell, currentColumn) =>
            currentColumn === columnIndex ? updater(cell) : cell,
          )
        : row,
    );
    this.updateTaskData({ ...this.taskData, rows });
  }
}

TaskRegistry.register("table", TableTask);

if (typeof customElements !== "undefined" && !customElements.get("task-table")) {
  customElements.define("task-table", TableTask);
}
