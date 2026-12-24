import { BaseTask } from "./base-task.js";

const TASK_TYPE_PATTERN = /^[a-z][a-z0-9-]*$/;
const TASK_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Առաջադրանքների տիպերի գրանցամատյան։
 * Ամեն կոնկրետ տիպ գրանցում է իր մոդուլը՝ TaskRegistry.register(...) կանչով։
 */
export class TaskRegistry {
  static #types = new Map();

  static register(type, TaskClass) {
    if (typeof type !== "string" || !TASK_TYPE_PATTERN.test(type)) {
      throw new TypeError("Առաջադրանքի տիպի անվանումը սխալ ձևաչափ ունի։");
    }
    if (
      typeof TaskClass !== "function" ||
      TaskClass === BaseTask ||
      !(TaskClass.prototype instanceof BaseTask)
    ) {
      throw new TypeError(`«${type}» տիպը պետք է ժառանգի BaseTask-ը։`);
    }
    if (
      TaskClass.prototype.renderContent === BaseTask.prototype.renderContent ||
      TaskClass.prototype.checkAnswer === BaseTask.prototype.checkAnswer
    ) {
      throw new TypeError(
        `«${type}» տիպը պետք է իրականացնի renderContent()-ը և checkAnswer()-ը։`,
      );
    }
    if (TaskClass.taskType && TaskClass.taskType !== type) {
      throw new Error(`«${type}» տիպը չի համապատասխանում կոմպոնենտի taskType-ին։`);
    }
    if (this.#types.has(type)) {
      throw new Error(`«${type}» տիպի առաջադրանքն արդեն գրանցված է։`);
    }
    this.#types.set(type, TaskClass);
  }

  static has(type) {
    return this.#types.has(type);
  }

  static get(type) {
    return this.#types.get(type) ?? null;
  }

  static create(type) {
    const TaskClass = this.get(type);
    return TaskClass ? new TaskClass() : null;
  }

  static list() {
    return [...this.#types.entries()].map(([type, TaskClass]) => ({
      type,
      TaskClass,
      label: typeof TaskClass.taskLabel === "string" && TaskClass.taskLabel
        ? TaskClass.taskLabel
        : type,
      createDefault: typeof TaskClass.createDefaultDefinition === "function"
        ? id => TaskClass.createDefaultDefinition(id)
        : null,
    }));
  }

  static validateDefinition(definition) {
    if (!definition || typeof definition !== "object" || Array.isArray(definition)) {
      throw new Error("Առաջադրանքի տվյալները սխալ ձևաչափ ունեն։");
    }
    if (typeof definition.id !== "string" || !TASK_ID_PATTERN.test(definition.id)) {
      throw new Error("Առաջադրանքի նույնացուցիչը սխալ է։");
    }
    if (typeof definition.type !== "string" || !TASK_TYPE_PATTERN.test(definition.type)) {
      throw new Error("Առաջադրանքի տեսակը սխալ է։");
    }
    const TaskClass = this.get(definition.type);
    if (!TaskClass) {
      throw new Error(`«${definition.type}» տիպի առաջադրանքը չի աջակցվում։`);
    }
    if (typeof TaskClass.validateDefinition !== "function") {
      throw new Error(`«${definition.type}» տիպի տվյալների վավերացումը սահմանված չէ։`);
    }
    TaskClass.validateDefinition(definition);
  }

  static validateSolution(solution, definition) {
    if (!definition || typeof definition !== "object") {
      throw new Error("Առաջադրանքի սահմանումը բացակայում է։");
    }
    if (!solution || typeof solution !== "object" || Array.isArray(solution)) {
      throw new Error("Առաջադրանքի պատասխանը սխալ ձևաչափ ունի։");
    }
    if (solution.taskId !== definition.id) {
      throw new Error("Պատասխանի առաջադրանքի նույնացուցիչը չի համապատասխանում։");
    }
    if (solution.type !== definition.type) {
      throw new Error("Պատասխանի տեսակը չի համապատասխանում առաջադրանքի տեսակին։");
    }
    const TaskClass = this.get(definition.type);
    if (!TaskClass) {
      throw new Error(`«${definition.type}» տիպի առաջադրանքը չի աջակցվում։`);
    }
    if (typeof TaskClass.validateSolution !== "function") {
      throw new Error(`«${definition.type}» տիպի պատասխանի վավերացումը սահմանված չէ։`);
    }
    TaskClass.validateSolution(solution, definition);
  }
}

export { TASK_ID_PATTERN };
