import test from "node:test";
import assert from "node:assert/strict";
import {
  installDom,
  findAll,
  triggerChange,
  triggerInput,
  triggerClick,
} from "./dom-shim.mjs";

const { document } = installDom();

const { BaseTask } = await import("../src/components/base-task.js");
const { TaskRegistry } = await import("../src/components/task-registry.js");
const { TaskRenderer } = await import("../src/components/task-renderer.js");
const { ChoiceTask } = await import("../src/components/choice-task/choice-task.js");
const { TableTask } = await import("../src/components/table-task/table-task.js");
await import("../src/components/tasks/index.js");

function makeContainer() {
  const container = document.createElement("div");
  document.body.append(container);
  return container;
}

function allElements(root) {
  return findAll(root, () => true);
}

function findButton(task, text) {
  return findAll(
    task.shadowRoot,
    element => element.tagName === "BUTTON" && element.textContent === text,
  )[0];
}

test("BaseTask exposes the common API and requires concrete overrides", () => {
  assert.equal(BaseTask.formAssociated, true);
  assert.throws(
    () => BaseTask.prototype.renderContent.call({}),
    /renderContent/,
  );
  assert.throws(
    () => BaseTask.prototype.checkAnswer.call({}),
    /checkAnswer/,
  );

  class IncompleteTask extends BaseTask {
    static taskType = "incomplete";
  }
  assert.throws(
    () => TaskRegistry.register("incomplete", IncompleteTask),
    /renderContent/,
  );
  assert.throws(
    () => TaskRegistry.register("not-a-task", class NotATask {}),
    /ժառանգի BaseTask/,
  );
});

test("BaseTask supports task data, value, form state, check, reset and read-only", () => {
  const definition = ChoiceTask.createDefaultDefinition("task-base");
  const container = makeContainer();
  const task = TaskRenderer.render({ container, definition });
  assert.ok(task instanceof BaseTask);
  assert.equal(task.taskData.id, "task-base");
  assert.equal(task.value.type, "choice");
  assert.deepEqual(task.serialize(), {
    taskId: "task-base",
    type: "choice",
    selected: [],
  });
  assert.equal(task._formValue, JSON.stringify(task.serialize()));

  const inputEvents = [];
  task.addEventListener("input", event => inputEvents.push(event));
  task.value = { taskId: "task-base", type: "choice", selected: ["a"] };
  assert.deepEqual(task.value.selected, ["a"]);
  assert.equal(task._formValue, JSON.stringify(task.serialize()));

  const checkEvents = [];
  task.addEventListener("task-check", event => checkEvents.push(event.detail));
  const result = task.check();
  assert.equal(result.correct, true);
  assert.equal(result.complete, true);
  assert.equal(checkEvents.length, 1);
  const feedback = findAll(task.shadowRoot, element => element.className === "task-feedback")[0];
  assert.equal(feedback.hidden, false);
  assert.equal(feedback.textContent, "Ճիշտ է։");
  assert.equal(feedback.getAttribute("data-state"), "correct");

  task.reset();
  assert.deepEqual(task.value.selected, []);
  assert.equal(inputEvents.length, 1);
  const resetFeedback = findAll(
    task.shadowRoot,
    element => element.className === "task-feedback",
  )[0];
  assert.equal(resetFeedback.hidden, true);

  task.value = { taskId: "task-base", type: "choice", selected: ["b"] };
  task.formResetCallback();
  assert.deepEqual(task.value.selected, []);
  task.formStateRestoreCallback(
    JSON.stringify({ taskId: "task-base", type: "choice", selected: ["a"] }),
  );
  assert.deepEqual(task.value.selected, ["a"]);

  const inputs = findAll(task.shadowRoot, element => element.tagName === "INPUT");
  task.readOnly = true;
  const readOnlyInputs = findAll(task.shadowRoot, element => element.tagName === "INPUT");
  assert.ok(inputs.length > 0);
  assert.ok(readOnlyInputs.every(input => input.disabled));
  const resetButton = findButton(task, "Մաքրել");
  assert.equal(resetButton.hidden, true);
  assert.equal(resetButton.disabled, true);
});

test("TaskRegistry registers, finds, lists and safely handles unknown types", () => {
  assert.equal(TaskRegistry.has("choice"), true);
  assert.equal(TaskRegistry.has("table"), true);
  assert.equal(TaskRegistry.get("choice"), ChoiceTask);
  assert.equal(TaskRegistry.get("table"), TableTask);
  assert.equal(TaskRegistry.get("missing"), null);
  assert.equal(TaskRegistry.create("missing"), null);
  assert.ok(TaskRegistry.create("choice") instanceof ChoiceTask);
  const listedTypes = TaskRegistry.list().map(entry => entry.type);
  assert.ok(listedTypes.includes("choice"));
  assert.ok(listedTypes.includes("table"));

  assert.throws(() => TaskRegistry.register("choice", ChoiceTask), /արդեն գրանցված/);
  assert.throws(() => TaskRegistry.register("Choice", ChoiceTask), /անվանումը/);

  class MinimalTask extends BaseTask {
    renderContent() {}
    checkAnswer() {
      return { correct: true, complete: true, message: "ok" };
    }
  }
  TaskRegistry.register("minimal-test", MinimalTask);
  assert.equal(TaskRegistry.has("minimal-test"), true);
  assert.throws(
    () => TaskRegistry.register("minimal-test", MinimalTask),
    /արդեն գրանցված/,
  );
});

test("TaskRenderer creates components by registry and renders unknown types safely", () => {
  const container = makeContainer();
  const definition = TableTask.createDefaultDefinition("task-render");
  const task = TaskRenderer.render({
    container,
    definition,
    solution: { taskId: "task-render", type: "table", cells: { r0c1: "2" } },
  });
  assert.equal(task.tagName, "TASK-TABLE");
  assert.equal(task.classList.contains("task-component"), true);
  assert.equal(task.dataset.taskId, "task-render");
  assert.deepEqual(task.value.cells, { r0c1: "2" });

  const unknownContainer = makeContainer();
  const fallback = TaskRenderer.render({
    container: unknownContainer,
    definition: { id: "unknown-1", type: "essay" },
  });
  assert.equal(fallback.className, "task-unsupported");
  assert.match(fallback.textContent, /essay/);
  assert.match(fallback.textContent, /չի աջակցվում/);

  const missingContainer = makeContainer();
  const missing = TaskRenderer.render({ container: missingContainer, definition: null });
  assert.match(missing.textContent, /բացակայում են/);
});

test("ChoiceTask checks single-answer and multiple-answer selections", () => {
  const container = makeContainer();
  const single = TaskRenderer.render({
    container,
    definition: ChoiceTask.createDefaultDefinition("choice-single"),
  });
  const radios = findAll(single.shadowRoot, element => element.tagName === "INPUT");
  assert.equal(radios.length, 2);
  assert.equal(radios[0].type, "radio");

  radios[1].checked = true;
  triggerChange(radios[1]);
  assert.deepEqual(single.value.selected, ["b"]);
  let result = single.check();
  assert.equal(result.correct, false);
  assert.equal(result.complete, true);
  assert.equal(result.message, "Պատասխանը սխալ է։");

  radios[0].checked = true;
  triggerChange(radios[0]);
  const liveFeedback = findAll(
    single.shadowRoot,
    element => element.className === "task-feedback",
  )[0];
  assert.equal(liveFeedback.getAttribute("data-state"), "correct");
  assert.equal(liveFeedback.textContent, "Ճիշտ է։");
  result = single.check();
  assert.equal(result.correct, true);
  assert.equal(result.message, "Ճիշտ է։");

  const emptyContainer = makeContainer();
  const empty = TaskRenderer.render({
    container: emptyContainer,
    definition: ChoiceTask.createDefaultDefinition("choice-empty"),
  });
  result = empty.check();
  assert.equal(result.correct, false);
  assert.equal(result.complete, false);
  assert.equal(result.message, "Ընտրիր պատասխանը։");

  const multipleDefinition = {
    id: "choice-multi",
    type: "choice",
    prompt: "Ընտրիր բոլոր ճիշտները։",
    multiple: true,
    options: [
      { id: "a", text: "Ա" },
      { id: "b", text: "Բ" },
      { id: "c", text: "Գ" },
    ],
    correctAnswers: ["a", "c"],
  };
  const multiple = TaskRenderer.render({
    container: makeContainer(),
    definition: multipleDefinition,
  });
  const checkboxes = findAll(multiple.shadowRoot, element => element.tagName === "INPUT");
  assert.ok(checkboxes.every(input => input.type === "checkbox"));
  checkboxes[0].checked = true;
  triggerChange(checkboxes[0]);
  checkboxes[1].checked = true;
  triggerChange(checkboxes[1]);
  result = multiple.check();
  assert.equal(result.correct, false);
  assert.equal(result.complete, true);

  checkboxes[1].checked = false;
  triggerChange(checkboxes[1]);
  checkboxes[2].checked = true;
  triggerChange(checkboxes[2]);
  assert.deepEqual(multiple.value.selected, ["a", "c"]);
  result = multiple.check();
  assert.equal(result.correct, true);
});

test("ChoiceTask restores, serializes and resets answers", () => {
  const definition = ChoiceTask.createDefaultDefinition("choice-restore");
  const container = makeContainer();
  const task = TaskRenderer.render({
    container,
    definition,
    solution: { taskId: "choice-restore", type: "choice", selected: ["b"] },
  });
  const radios = findAll(task.shadowRoot, element => element.tagName === "INPUT");
  assert.equal(radios[0].checked, false);
  assert.equal(radios[1].checked, true);
  assert.deepEqual(task.serialize(), {
    taskId: "choice-restore",
    type: "choice",
    selected: ["b"],
  });

  task.value = { taskId: "choice-restore", type: "choice", selected: ["a"] };
  const restoredRadios = findAll(task.shadowRoot, element => element.tagName === "INPUT");
  assert.equal(restoredRadios[0].checked, true);
  task.reset();
  assert.deepEqual(task.value.selected, []);
});

test("ChoiceTask validates malformed definitions and solutions", () => {
  assert.throws(
    () => ChoiceTask.validateDefinition({
      ...ChoiceTask.createDefaultDefinition("bad-options"),
      options: [{ id: "a", text: "Միայն մեկը" }],
    }),
    /2–20/,
  );
  assert.throws(
    () => ChoiceTask.validateDefinition({
      ...ChoiceTask.createDefaultDefinition("bad-correct"),
      correctAnswers: ["missing"],
    }),
    /համապատասխանի/,
  );
  assert.throws(
    () => ChoiceTask.validateDefinition({
      ...ChoiceTask.createDefaultDefinition("bad-single"),
      multiple: false,
      correctAnswers: ["a", "b"],
    }),
    /մեկ տարբերակ/,
  );
  assert.throws(
    () => ChoiceTask.validateDefinition({
      ...ChoiceTask.createDefaultDefinition("bad-duplicates"),
      options: [
        { id: "a", text: "Ա" },
        { id: "a", text: "Բ" },
      ],
    }),
    /կրկնվում/,
  );
  assert.throws(
    () => TaskRegistry.validateDefinition({ id: "unknown-type", type: "essay" }),
    /չի աջակցվում/,
  );
  const definition = ChoiceTask.createDefaultDefinition("solution-check");
  assert.throws(
    () => ChoiceTask.validateSolution(
      { taskId: "solution-check", type: "choice", selected: ["missing"] },
      definition,
    ),
    /չի գտնվել/,
  );
  assert.throws(
    () => TaskRegistry.validateSolution(
      { taskId: "solution-check", type: "table", cells: {} },
      definition,
    ),
    /չի համապատասխանում/,
  );
});

test("ChoiceTask authoring edits prompt and options and emits input", () => {
  const container = makeContainer();
  const definition = ChoiceTask.createDefaultDefinition("choice-edit");
  const task = TaskRenderer.render({
    container,
    definition,
    authoring: true,
  });
  let events = 0;
  container.addEventListener("input", () => {
    events += 1;
  });
  const inputs = findAll(task.shadowRoot, element => element.tagName === "INPUT");
  const promptInput = inputs[0];
  promptInput.value = "Նոր հարցում";
  triggerInput(promptInput);
  assert.equal(task.taskData.prompt, "Նոր հարցում");
  const addOptionButton = findButton(task, "Ավելացնել տարբերակ");
  triggerClick(addOptionButton);
  assert.equal(task.taskData.options.length, 3);
  assert.ok(events >= 2);
  assert.equal(findButton(task, "Ստուգել").parentNode.hidden, true);
});

test("TableTask fills cells, checks full and partial answers, and handles numbers/text", () => {
  const definition = TableTask.createDefaultDefinition("table-main");
  const container = makeContainer();
  const task = TaskRenderer.render({ container, definition });
  let inputs = findAll(task.shadowRoot, element => element.tagName === "INPUT");
  assert.equal(inputs.length, 2);
  assert.equal(inputs[0].inputMode, "decimal");

  inputs[0].value = "2";
  triggerInput(inputs[0]);
  let result = task.check();
  assert.equal(result.correct, false);
  assert.equal(result.complete, false);
  assert.equal(result.details.emptyCells, 1);
  assert.match(result.message, /ամբողջությամբ լրացված չէ/);

  inputs[1].value = "5";
  triggerInput(inputs[1]);
  result = task.check();
  assert.equal(result.correct, false);
  assert.equal(result.complete, true);
  assert.equal(result.details.incorrectCells, 1);
  assert.match(result.message, /սխալ/);

  inputs[1].value = "4";
  triggerInput(inputs[1]);
  result = task.check();
  assert.equal(result.correct, true);
  assert.equal(result.complete, true);
  assert.deepEqual(task.value.cells, { r0c1: "2", r1c1: "4" });

  inputs[0].value = "2,0";
  triggerInput(inputs[0]);
  result = task.check();
  assert.equal(result.correct, true);

  task.reset();
  inputs = findAll(task.shadowRoot, element => element.tagName === "INPUT");
  assert.ok(inputs.every(input => input.value === ""));

  const textDefinition = {
    id: "table-text",
    type: "table",
    prompt: "Լրացրու աղյուսակը։",
    columns: ["Նկարագրություն", "Պատասխան"],
    rows: [
      [
        { editable: false, text: "Մայրաքաղաք" },
        { editable: false, text: "Երևան" },
      ],
      [
        { editable: false, text: "Գետ" },
        { editable: true, inputType: "text", answer: "Արաքս" },
      ],
    ],
    allowPartial: false,
  };
  const textTask = TaskRenderer.render({
    container: makeContainer(),
    definition: textDefinition,
  });
  const textInput = findAll(textTask.shadowRoot, element => element.tagName === "INPUT")[0];
  assert.equal(textInput.inputMode, "text");
  textInput.value = "  արաքս ";
  triggerInput(textInput);
  assert.equal(textTask.check().correct, true);
});

test("TableTask supports partial checking mode and distinguishes empty from wrong", () => {
  const definition = {
    ...TableTask.createDefaultDefinition("table-partial"),
    allowPartial: true,
  };
  const task = TaskRenderer.render({ container: makeContainer(), definition });
  const inputs = findAll(task.shadowRoot, element => element.tagName === "INPUT");
  inputs[0].value = "2";
  triggerInput(inputs[0]);
  let result = task.check();
  assert.equal(result.correct, true);
  assert.equal(result.complete, false);
  assert.match(result.message, /Դատարկ է մնացել 1 բջիջ/);

  inputs[1].value = "9";
  triggerInput(inputs[1]);
  result = task.check();
  assert.equal(result.correct, false);
  assert.equal(result.complete, true);

  inputs[1].value = "4";
  triggerInput(inputs[1]);
  result = task.check();
  assert.equal(result.correct, true);
  assert.equal(result.complete, true);
});

test("TableTask restores and serializes answers and honors read-only mode", () => {
  const definition = TableTask.createDefaultDefinition("table-restore");
  const task = TaskRenderer.render({
    container: makeContainer(),
    definition,
    solution: {
      taskId: "table-restore",
      type: "table",
      cells: { r0c1: "2", r1c1: "4", r9c9: "ignored" },
    },
  });
  assert.deepEqual(task.value.cells, { r0c1: "2", r1c1: "4" });
  let inputs = findAll(task.shadowRoot, element => element.tagName === "INPUT");
  assert.deepEqual(inputs.map(input => input.value), ["2", "4"]);
  assert.deepEqual(task.serialize(), {
    taskId: "table-restore",
    type: "table",
    cells: { r0c1: "2", r1c1: "4" },
  });

  task.readOnly = true;
  inputs = findAll(task.shadowRoot, element => element.tagName === "INPUT");
  assert.ok(inputs.every(input => input.readOnly));
  assert.ok(inputs.every(input => input.getAttribute("aria-readonly") === "true"));
  const resetButton = findButton(task, "Մաքրել");
  assert.equal(resetButton.hidden, true);
  assert.equal(findButton(task, "Ստուգել").disabled, false);
  assert.equal(task.check().correct, true);
});

test("TableTask validates malformed definitions and solutions", () => {
  const definition = TableTask.createDefaultDefinition("table-validate");
  assert.throws(
    () => TableTask.validateDefinition({
      ...definition,
      rows: [[{ editable: false, text: "Միայն մեկ բջիջ" }]],
    }),
    /սյուների քանակին/,
  );
  assert.throws(
    () => TableTask.validateDefinition({
      ...definition,
      rows: [[
        { editable: true, inputType: "text", answer: "" },
        { editable: false, text: "Բ" },
      ]],
    }),
    /ճիշտ պատասխանը/,
  );
  assert.throws(
    () => TableTask.validateDefinition({
      ...definition,
      rows: [[
        { editable: true, inputType: "number", answer: "ոչ թիվ" },
        { editable: false, text: "Բ" },
      ]],
    }),
    /թիվ/,
  );
  assert.throws(
    () => TableTask.validateDefinition({
      ...definition,
      rows: [[
        { editable: false, text: "Ա", answer: "x" },
        { editable: false, text: "Բ" },
      ]],
    }),
    /չպետք է պարունակի պատասխան/,
  );
  assert.throws(
    () => TableTask.validateDefinition({
      ...definition,
      rows: [[
        { editable: false, text: "Միայն չխմբագրվող" },
        { editable: false, text: "Երկրորդ" },
      ]],
    }),
    /խմբագրվող/,
  );
  assert.throws(
    () => TableTask.validateSolution(
      { taskId: "table-validate", type: "table", cells: { r0c0: "x" } },
      definition,
    ),
    /չնախատեսված բջիջ/,
  );
  assert.throws(
    () => TableTask.validateSolution(
      { taskId: "table-validate", type: "table", cells: { bad: "x" } },
      definition,
    ),
    /հասցեն/,
  );
});

test("TableTask authoring edits rows and columns", () => {
  const definition = TableTask.createDefaultDefinition("table-edit");
  const task = TaskRenderer.render({
    container: makeContainer(),
    definition,
    authoring: true,
  });
  triggerClick(findButton(task, "Ավելացնել տող"));
  assert.equal(task.taskData.rows.length, 3);
  assert.equal(task.taskData.rows[2].length, 2);
  triggerClick(findButton(task, "Ավելացնել սյուն"));
  assert.equal(task.taskData.columns.length, 3);
  assert.ok(task.taskData.rows.every(row => row.length === 3));
  triggerClick(findButton(task, "Հեռացնել վերջին սյունը"));
  assert.equal(task.taskData.columns.length, 2);
  triggerClick(findButton(task, "Հեռացնել վերջին տողը"));
  assert.equal(task.taskData.rows.length, 2);
});

test("Task JSON structures round-trip through serialization", () => {
  const choiceDefinition = ChoiceTask.createDefaultDefinition("round-choice");
  const tableDefinition = TableTask.createDefaultDefinition("round-table");
  const definitions = [choiceDefinition, tableDefinition];
  const solutions = [
    { taskId: "round-choice", type: "choice", selected: ["a"] },
    { taskId: "round-table", type: "table", cells: { r0c1: "2", r1c1: "4" } },
  ];
  const restoredDefinitions = JSON.parse(JSON.stringify(definitions));
  const restoredSolutions = JSON.parse(JSON.stringify(solutions));
  restoredDefinitions.forEach((definition, index) => {
    TaskRegistry.validateDefinition(definition);
    TaskRegistry.validateSolution(restoredSolutions[index], definition);
    const task = TaskRenderer.render({
      container: makeContainer(),
      definition,
      solution: restoredSolutions[index],
    });
    assert.deepEqual(task.serialize(), restoredSolutions[index]);
    if (definition.type === "choice") assert.equal(task.check().correct, true);
    else assert.equal(task.check().correct, true);
  });
  assert.ok(allElements(makeContainer()).length === 0);
});
