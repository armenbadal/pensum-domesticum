import { TaskRegistry } from "./task-registry.js";

/**
 * Առաջադրանքի սահմանման հիման վրա գրանցամատյանից վերցնում է համապատասխան
 * կոմպոնենտը՝ առանց տիպի վրա if/switch ճյուղավորումների։
 */
export class TaskRenderer {
  static render({
    container,
    definition,
    solution = null,
    readOnly = false,
    authoring = false,
  }) {
    if (!definition || typeof definition !== "object") {
      const error = document.createElement("p");
      error.className = "task-unsupported";
      error.setAttribute("role", "note");
      error.textContent = "Առաջադրանքի տվյալները բացակայում են։";
      container.append(error);
      return error;
    }

    const TaskClass = TaskRegistry.get(definition.type);
    if (!TaskClass) {
      const fallback = document.createElement("p");
      fallback.className = "task-unsupported";
      fallback.setAttribute("role", "note");
      const type = typeof definition.type === "string" && definition.type
        ? definition.type
        : "անհայտ";
      fallback.textContent = `«${type}» տեսակի առաջադրանքը չի աջակցվում։`;
      container.append(fallback);
      return fallback;
    }

    const task = new TaskClass();
    task.classList.add("task-component");
    task.dataset.taskId = definition.id ?? "";
    task.taskData = definition;
    task.readOnly = Boolean(readOnly);
    task.authoring = Boolean(authoring);
    if (solution) task.value = solution;
    container.append(task);
    return task;
  }
}
