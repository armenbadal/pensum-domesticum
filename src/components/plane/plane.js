const GRID_SPAN = 20;
const DEFAULT_ORIGIN = 10;
const MAX_POINTS = 100;
const MAX_SEGMENTS = 200;
const VIEW_SIZE = 600;
const PADDING = 40;
const PLOT_SIZE = VIEW_SIZE - PADDING * 2;
const SVG_NS = "http://www.w3.org/2000/svg";
const LABEL_PATTERN = /^[A-Z](?:[1-9][0-9]?)?$/;

function createSvgElement(tag, attributes = {}) {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, String(value));
  }
  return element;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function xToView(x, originX) {
  return PADDING + ((x + originX) / GRID_SPAN) * PLOT_SIZE;
}

function yToView(y, originY) {
  return PADDING + ((GRID_SPAN - originY - y) / GRID_SPAN) * PLOT_SIZE;
}

class MathPlane extends HTMLElement {
  static formAssociated = true;

  static observedAttributes = ["required", "disabled", "aria-label"];

  #internals;
  #points = [];
  #segments = [];
  #selection = null;
  #tool = "select";
  #pendingStart = null;
  #pointerCoord = null;
  #drag = null;
  #originDrag = null;
  #formDisabled = false;
  #value = "";
  #origin = { x: DEFAULT_ORIGIN, y: DEFAULT_ORIGIN };
  #svg;
  #controls;
  #segmentsLayer;
  #originLayer;
  #previewLayer;
  #pointsLayer;
  #message;
  #toolButtons = [];
  #deleteButton;

  constructor() {
    super();
    this.#internals = this.attachInternals();

    const root = this.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>
        :host {
          display: block;
          width: 120mm;
          max-width: 100%;
          color: #202124;
          font-family: system-ui, sans-serif;
        }

        .plane-svg {
          box-sizing: border-box;
          display: block;
          width: 100%;
          height: auto;
          aspect-ratio: 1;
          border: 1px solid #c5cbd3;
          border-radius: 6px;
          background: white;
          touch-action: none;
        }

        .plane-svg:focus-visible {
          outline: 2px solid #1769aa;
          outline-offset: 2px;
        }

        .origin-layer {
          pointer-events: none;
        }

        .origin-handle {
          pointer-events: all;
          cursor: grab;
        }

        .origin-handle.dragging {
          cursor: grabbing;
        }

        .origin-handle-hit {
          fill: transparent;
          pointer-events: all;
        }

        .origin-handle-ring {
          fill: white;
          stroke: #3159c9;
          stroke-width: 2;
          pointer-events: none;
        }

        .origin-handle-dot {
          fill: #3159c9;
          pointer-events: none;
        }

        .origin-handle.dragging .origin-handle-ring {
          fill: #e8efff;
        }

        .plane-svg:not([data-tool="select"]) .origin-handle {
          pointer-events: none;
          cursor: default;
        }

        .plane-svg.is-disabled .origin-handle {
          display: none;
        }

        .plane-background {
          fill: white;
        }

        .grid-layer,
        .axes-layer,
        .preview-layer {
          pointer-events: none;
        }

        .grid-line {
          stroke: #dbe2ea;
          stroke-width: 1;
        }

        .axis-line {
          stroke: #3b4758;
          stroke-width: 1.5;
        }

        .axis-arrow {
          fill: #3b4758;
        }

        .tick-mark {
          stroke: #3b4758;
          stroke-width: 1;
        }

        .tick-label {
          fill: #5a667a;
          font: 10px system-ui, sans-serif;
          user-select: none;
        }

        .axis-label {
          fill: #3b4758;
          font: italic 15px Georgia, serif;
          user-select: none;
        }

        .segment-line {
          stroke: #3159c9;
          stroke-width: 2.5;
          stroke-linecap: round;
          pointer-events: none;
        }

        .segment-hit {
          stroke: transparent;
          stroke-width: 16;
          pointer-events: stroke;
        }

        .segment.selected .segment-line {
          stroke: #c2410c;
          stroke-width: 3.5;
        }

        .segment-preview {
          stroke: #3159c9;
          stroke-width: 2;
          stroke-dasharray: 6 5;
          stroke-linecap: round;
          opacity: 0.75;
        }

        .point-hit {
          fill: transparent;
          pointer-events: all;
        }

        .point-dot {
          fill: #1769aa;
          stroke: white;
          stroke-width: 1.5;
          pointer-events: none;
        }

        .point.selected .point-dot {
          fill: #c2410c;
        }

        .point.pending .point-dot {
          fill: #3159c9;
          stroke: #f59e0b;
          stroke-width: 3;
        }

        .point-label {
          fill: #202124;
          font: 600 11px system-ui, sans-serif;
          pointer-events: none;
          user-select: none;
        }

        .point.selected .point-label {
          fill: #c2410c;
        }

        .plane-svg[data-tool="select"] .point-hit {
          cursor: move;
        }

        .plane-svg[data-tool="select"] .segment-hit {
          cursor: pointer;
        }

        .plane-svg[data-tool="point"] .point-hit,
        .plane-svg[data-tool="point"] {
          cursor: crosshair;
        }

        .plane-svg[data-tool="segment"],
        .plane-svg[data-tool="segment"] .point-hit {
          cursor: crosshair;
        }

        .plane-svg.is-disabled .point-hit,
        .plane-svg.is-disabled .segment-hit {
          cursor: default;
        }

        .plane-controls {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 4px;
          margin: 6px 0 0;
        }

        .plane-controls[hidden],
        :host([disabled]) .plane-controls {
          display: none;
        }

        .plane-controls button {
          box-sizing: border-box;
          display: inline-grid;
          width: 24px;
          min-height: 24px;
          height: 24px;
          padding: 2px;
          border: 1px solid #c5cbd3;
          border-radius: 4px;
          color: #3159c9;
          background: white;
          cursor: pointer;
          place-items: center;
        }

        .plane-controls button svg {
          width: 18px;
          height: 18px;
          fill: none;
          stroke: currentColor;
          stroke-linecap: round;
          stroke-linejoin: round;
          stroke-width: 2;
        }

        .plane-controls button:hover:not(:disabled) {
          border-color: #3159c9;
          background: #f1f5ff;
        }

        .plane-controls button:disabled {
          cursor: not-allowed;
          opacity: 0.55;
        }

        .plane-controls button.active {
          border-color: #3159c9;
          color: white;
          background: #3159c9;
        }

        .plane-controls button.active:hover:not(:disabled) {
          border-color: #3159c9;
          color: white;
          background: #3159c9;
        }

        .plane-controls button:focus-visible {
          outline: 3px solid rgb(49 89 201 / 22%);
          outline-offset: 1px;
        }

        .plane-controls .delete-button {
          border-color: #f0cbd0;
          color: #a3313a;
          background: #fff7f8;
        }

        .plane-controls .delete-button:hover:not(:disabled) {
          border-color: #c94b55;
          background: #ffedef;
        }

        .message {
          min-height: 1.5em;
          margin: 4px 0 0;
          color: #b3261e;
          font: 0.875rem/1.5 system-ui, sans-serif;
        }

        .message.info {
          color: #3159c9;
        }

        .message:empty {
          display: none;
        }
      </style>
      <svg class="plane-svg" viewBox="0 0 ${VIEW_SIZE} ${VIEW_SIZE}" role="group" aria-label="Կոորդինատական հարթություն" tabindex="0">
        <rect class="plane-background" x="0" y="0" width="${VIEW_SIZE}" height="${VIEW_SIZE}"></rect>
        <g class="grid-layer"></g>
        <g class="axes-layer"></g>
        <g class="segments-layer"></g>
        <g class="origin-layer"></g>
        <g class="preview-layer"></g>
        <g class="points-layer"></g>
      </svg>
      <div class="plane-controls" role="toolbar" aria-label="Հարթության գործիքներ">
        <button class="tool-button" type="button" data-tool="select" aria-label="Ընտրել" title="Ընտրել" aria-pressed="true">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z"></path>
          </svg>
        </button>
        <button class="tool-button" type="button" data-tool="point" aria-label="Կետ" title="Կետ" aria-pressed="false">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="12" cy="12" r="8"></circle>
            <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"></circle>
          </svg>
        </button>
        <button class="tool-button" type="button" data-tool="segment" aria-label="Հատված" title="Հատված" aria-pressed="false">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="5" cy="19" r="2"></circle>
            <circle cx="19" cy="5" r="2"></circle>
            <path d="m6.4 17.6 11.2-11.2"></path>
          </svg>
        </button>
        <button class="delete-button" type="button" aria-label="Ջնջել ընտրվածը" title="Ջնջել ընտրվածը" disabled>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M3 6h18"></path>
            <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path>
            <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path>
            <path d="M10 11v6M14 11v6"></path>
          </svg>
        </button>
      </div>
      <p class="message" aria-live="polite"></p>
    `;

    this.#svg = root.querySelector(".plane-svg");
    this.#controls = root.querySelector(".plane-controls");
    this.#segmentsLayer = root.querySelector(".segments-layer");
    this.#originLayer = root.querySelector(".origin-layer");
    this.#previewLayer = root.querySelector(".preview-layer");
    this.#pointsLayer = root.querySelector(".points-layer");
    this.#message = root.querySelector(".message");
    this.#toolButtons = [...root.querySelectorAll(".tool-button")];
    this.#deleteButton = root.querySelector(".delete-button");

    this.#buildGridAndAxes();
    this.#bindEvents();
    this.#syncAriaLabel();
    this.#svg.dataset.tool = this.#tool;
    this.#refresh();
    this.#updateFormValue();
  }

  get value() {
    return this.#value;
  }

  set value(value) {
    const state = typeof value === "string" ? value : JSON.stringify(value);
    this.#restoreFormState(state);
  }

  #getBounds() {
    return {
      minX: -this.#origin.x,
      maxX: GRID_SPAN - this.#origin.x,
      minY: -this.#origin.y,
      maxY: GRID_SPAN - this.#origin.y,
    };
  }

  #getOriginRange() {
    let minX = 0;
    let maxX = GRID_SPAN;
    let minY = 0;
    let maxY = GRID_SPAN;
    for (const point of this.#points) {
      minX = Math.max(minX, -point.x);
      maxX = Math.min(maxX, GRID_SPAN - point.x);
      minY = Math.max(minY, -point.y);
      maxY = Math.min(maxY, GRID_SPAN - point.y);
    }
    return { minX, maxX, minY, maxY };
  }

  #findOutsidePoint(origin) {
    const minX = -origin.x;
    const maxX = GRID_SPAN - origin.x;
    const minY = -origin.y;
    const maxY = GRID_SPAN - origin.y;
    return this.#points.find(point => (
      point.x < minX
      || point.x > maxX
      || point.y < minY
      || point.y > maxY
    )) ?? null;
  }

  #buildGridAndAxes() {
    const gridLayer = this.#svg.querySelector(".grid-layer");
    const axesLayer = this.#svg.querySelector(".axes-layer");
    const { minX, maxX, minY, maxY } = this.#getBounds();
    const plotStart = PADDING;
    const plotEnd = PADDING + PLOT_SIZE;

    const gridFragment = document.createDocumentFragment();
    for (let value = minX; value <= maxX; value += 1) {
      if (value === 0) continue;
      const x = xToView(value, this.#origin.x);
      gridFragment.append(createSvgElement("line", {
        class: "grid-line",
        x1: x,
        y1: plotStart,
        x2: x,
        y2: plotEnd,
      }));
    }
    for (let value = minY; value <= maxY; value += 1) {
      if (value === 0) continue;
      const y = yToView(value, this.#origin.y);
      gridFragment.append(createSvgElement("line", {
        class: "grid-line",
        x1: plotStart,
        y1: y,
        x2: plotEnd,
        y2: y,
      }));
    }
    gridLayer.replaceChildren(gridFragment);

    const originX = xToView(0, this.#origin.x);
    const originY = yToView(0, this.#origin.y);
    const axisFragment = document.createDocumentFragment();
    axisFragment.append(
      createSvgElement("line", {
        class: "axis-line",
        x1: plotStart,
        y1: originY,
        x2: plotEnd - 2,
        y2: originY,
      }),
      createSvgElement("polygon", {
        class: "axis-arrow",
        points: `${plotEnd + 10},${originY} ${plotEnd - 4},${originY - 5} ${plotEnd - 4},${originY + 5}`,
      }),
      createSvgElement("line", {
        class: "axis-line",
        x1: originX,
        y1: plotEnd,
        x2: originX,
        y2: plotStart + 2,
      }),
      createSvgElement("polygon", {
        class: "axis-arrow",
        points: `${originX},${plotStart - 10} ${originX - 5},${plotStart + 4} ${originX + 5},${plotStart + 4}`,
      }),
    );

    for (let value = minX; value <= maxX; value += 1) {
      if (value === 0) continue;
      const x = xToView(value, this.#origin.x);
      axisFragment.append(createSvgElement("line", {
        class: "tick-mark",
        x1: x,
        y1: originY - 3,
        x2: x,
        y2: originY + 3,
      }));
      const xLabel = createSvgElement("text", {
        class: "tick-label",
        x,
        y: originY + 16,
        "text-anchor": "middle",
      });
      xLabel.textContent = String(value);
      axisFragment.append(xLabel);
    }

    for (let value = minY; value <= maxY; value += 1) {
      if (value === 0) continue;
      const y = yToView(value, this.#origin.y);
      axisFragment.append(createSvgElement("line", {
        class: "tick-mark",
        x1: originX - 3,
        y1: y,
        x2: originX + 3,
        y2: y,
      }));
      const yLabel = createSvgElement("text", {
        class: "tick-label",
        x: originX - 8,
        y: y + 4,
        "text-anchor": "end",
      });
      yLabel.textContent = String(value);
      axisFragment.append(yLabel);
    }

    const originLabel = createSvgElement("text", {
      class: "tick-label",
      x: originX - 8,
      y: originY + 16,
      "text-anchor": "end",
    });
    originLabel.textContent = "0";
    const xAxisLabel = createSvgElement("text", {
      class: "axis-label",
      x: plotEnd + 16,
      y: originY - 10,
      "text-anchor": "middle",
    });
    xAxisLabel.textContent = "x";
    const yAxisLabel = createSvgElement("text", {
      class: "axis-label",
      x: originX + 12,
      y: plotStart - 8,
      "text-anchor": "start",
    });
    yAxisLabel.textContent = "y";
    axisFragment.append(originLabel, xAxisLabel, yAxisLabel);
    axesLayer.replaceChildren(axisFragment);

    const originHandle = createSvgElement("g", {
      class: "origin-handle",
      "data-origin-handle": "",
    });
    if (this.#originDrag) originHandle.classList.add("dragging");
    const originTitle = createSvgElement("title");
    originTitle.textContent = "Քաշիր՝ սկզբնակետը տեղափոխելու համար";
    originHandle.append(
      originTitle,
      createSvgElement("circle", {
        class: "origin-handle-hit",
        cx: originX,
        cy: originY,
        r: 16,
      }),
      createSvgElement("circle", {
        class: "origin-handle-ring",
        cx: originX,
        cy: originY,
        r: 7,
      }),
      createSvgElement("circle", {
        class: "origin-handle-dot",
        cx: originX,
        cy: originY,
        r: 2.5,
      }),
    );
    this.#originLayer.replaceChildren(originHandle);
  }

  #bindEvents() {
    this.#svg.addEventListener("pointerdown", (event) => this.#handlePointerDown(event));
    this.#svg.addEventListener("pointermove", (event) => this.#handlePointerMove(event));
    this.#svg.addEventListener("pointerup", (event) => this.#handlePointerUp(event));
    this.#svg.addEventListener("pointercancel", (event) => this.#handlePointerUp(event));
    this.#svg.addEventListener("pointerleave", () => this.#handlePointerLeave());
    this.#svg.addEventListener("keydown", (event) => this.#handleKeydown(event));
    for (const button of this.#toolButtons) {
      button.addEventListener("click", () => this.#setTool(button.dataset.tool));
    }
    this.#deleteButton.addEventListener("click", () => this.#deleteSelection());
  }

  #syncAriaLabel() {
    const label = this.getAttribute("aria-label");
    if (label) {
      this.#svg.setAttribute("aria-label", label);
    }
  }

  #isInteractive() {
    return !this.hasAttribute("disabled") && !this.#formDisabled;
  }

  #viewPointFromEvent(event) {
    const ctm = this.#svg.getScreenCTM();
    if (!ctm) return null;
    const point = this.#svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    return point.matrixTransform(ctm.inverse());
  }

  #coordinateFromEvent(event) {
    const viewPoint = this.#viewPointFromEvent(event);
    if (
      !viewPoint
      || viewPoint.x < 0
      || viewPoint.x > VIEW_SIZE
      || viewPoint.y < 0
      || viewPoint.y > VIEW_SIZE
    ) {
      return null;
    }

    const { minX, maxX, minY, maxY } = this.#getBounds();
    const x = Math.round(minX + ((viewPoint.x - PADDING) / PLOT_SIZE) * GRID_SPAN);
    const y = Math.round(maxY - ((viewPoint.y - PADDING) / PLOT_SIZE) * GRID_SPAN);
    return {
      x: clamp(x, minX, maxX),
      y: clamp(y, minY, maxY),
    };
  }

  #originFromEvent(event) {
    const viewPoint = this.#viewPointFromEvent(event);
    if (!viewPoint) return null;
    const x = Math.round(((viewPoint.x - PADDING) / PLOT_SIZE) * GRID_SPAN);
    const y = Math.round(((PLOT_SIZE - (viewPoint.y - PADDING)) / PLOT_SIZE) * GRID_SPAN);
    return {
      x: clamp(x, 0, GRID_SPAN),
      y: clamp(y, 0, GRID_SPAN),
    };
  }

  #getPoint(label) {
    return this.#points.find(point => point.label === label) ?? null;
  }

  #findPointAt(x, y) {
    return this.#points.find(point => point.x === x && point.y === y) ?? null;
  }

  #nextLabel() {
    for (let round = 0; ; round += 1) {
      for (let code = 65; code <= 90; code += 1) {
        const label = String.fromCharCode(code) + (round === 0 ? "" : String(round));
        if (!this.#points.some(point => point.label === label)) return label;
      }
    }
  }

  #sameSegment(first, second) {
    return (
      (first.from === second.from && first.to === second.to)
      || (first.from === second.to && first.to === second.from)
    );
  }

  #addPointAt(x, y) {
    const existing = this.#findPointAt(x, y);
    if (existing) {
      this.#showMessage(`${existing.label} կետն արդեն նշված է (${existing.x}; ${existing.y})։`);
      return;
    }
    if (this.#points.length >= MAX_POINTS) {
      this.#showMessage(`Հնարավոր է նշել առավելագույնը ${MAX_POINTS} կետ։`);
      return;
    }

    const point = { label: this.#nextLabel(), x, y };
    this.#points.push(point);
    this.#selection = { kind: "point", label: point.label };
    this.#clearMessage();
    this.#refresh();
    this.#commitValue();
  }

  #handlePointerDown(event) {
    if (!this.#isInteractive() || event.button !== 0) return;
    this.#svg.focus({ preventScroll: true });

    const pointGroup = event.target.closest?.("[data-point]") ?? null;
    const segmentGroup = event.target.closest?.("[data-segment]") ?? null;
    const originHandle = event.target.closest?.("[data-origin-handle]") ?? null;

    if (originHandle && this.#tool === "select") {
      this.#originDrag = {
        pointerId: event.pointerId,
        startOrigin: { ...this.#origin },
        moved: false,
      };
      this.#drag = null;
      this.#pendingStart = null;
      this.#pointerCoord = null;
      try {
        this.#svg.setPointerCapture(event.pointerId);
      } catch (error) {
        console.debug("Չհաջողվեց գրավել pointer-ը։", error);
      }
      originHandle.classList.add("dragging");
      this.#clearMessage();
      event.preventDefault();
      return;
    }

    if (this.#tool === "select") {
      if (pointGroup) {
        const label = pointGroup.dataset.point;
        const point = this.#getPoint(label);
        if (!point) return;
        this.#selection = { kind: "point", label };
        this.#drag = {
          label,
          pointerId: event.pointerId,
          startX: point.x,
          startY: point.y,
          moved: false,
        };
        try {
          this.#svg.setPointerCapture(event.pointerId);
        } catch (error) {
          console.debug("Չհաջողվեց գրավել pointer-ը։", error);
        }
        this.#refresh();
        event.preventDefault();
        return;
      }
      if (segmentGroup) {
        const index = Number(segmentGroup.dataset.segment);
        if (index >= 0 && index < this.#segments.length) {
          this.#selection = { kind: "segment", index };
          this.#refresh();
          event.preventDefault();
        }
        return;
      }
      if (this.#selection) {
        this.#selection = null;
        this.#refresh();
      }
      this.#clearMessage();
      return;
    }

    if (this.#tool === "point") {
      if (pointGroup) {
        const point = this.#getPoint(pointGroup.dataset.point);
        if (point) {
          this.#showMessage(`${point.label} կետն արդեն նշված է (${point.x}; ${point.y})։`);
        }
        return;
      }
      const coordinate = this.#coordinateFromEvent(event);
      if (!coordinate) return;
      this.#addPointAt(coordinate.x, coordinate.y);
      return;
    }

    if (this.#tool === "segment") {
      this.#handleSegmentPointer(pointGroup, event);
    }
  }

  #handleSegmentPointer(pointGroup, event) {
    let point = null;
    let changed = false;

    if (pointGroup) {
      point = this.#getPoint(pointGroup.dataset.point);
      if (!point) return;
    } else {
      const coordinate = this.#coordinateFromEvent(event);
      if (!coordinate) return;
      point = this.#findPointAt(coordinate.x, coordinate.y);
      if (!point) {
        if (this.#points.length >= MAX_POINTS) {
          this.#showMessage(`Հնարավոր է նշել առավելագույնը ${MAX_POINTS} կետ։`);
          return;
        }
        point = { label: this.#nextLabel(), x: coordinate.x, y: coordinate.y };
        this.#points.push(point);
        changed = true;
      }
    }

    if (!this.#pendingStart) {
      this.#pendingStart = point.label;
      this.#pointerCoord = null;
      this.#selection = null;
      this.#showMessage(
        `${point.label}(${point.x}; ${point.y})՝ ընտրիր հատվածի երկրորդ ծայրակետը։`,
        true,
      );
      this.#refresh();
      if (changed) this.#commitValue();
      return;
    }

    if (point.label === this.#pendingStart) {
      this.#showMessage("Հատվածի ծայրակետերը պետք է տարբեր լինեն։");
      return;
    }

    if (this.#segments.some(segment => this.#sameSegment(segment, {
      from: this.#pendingStart,
      to: point.label,
    }))) {
      this.#pendingStart = null;
      this.#pointerCoord = null;
      this.#showMessage("Այդ հատվածն արդեն գծված է։");
      this.#refresh();
      if (changed) this.#commitValue();
      return;
    }

    this.#segments.push({ from: this.#pendingStart, to: point.label });
    this.#pendingStart = null;
    this.#pointerCoord = null;
    this.#clearMessage();
    this.#refresh();
    this.#commitValue();
  }

  #handlePointerMove(event) {
    if (!this.#isInteractive()) return;

    if (this.#originDrag) {
      if (this.#originDrag.pointerId !== event.pointerId) return;
      const rawOrigin = this.#originFromEvent(event);
      if (!rawOrigin) return;
      const range = this.#getOriginRange();
      const nextOrigin = {
        x: clamp(rawOrigin.x, range.minX, range.maxX),
        y: clamp(rawOrigin.y, range.minY, range.maxY),
      };
      if (nextOrigin.x !== rawOrigin.x || nextOrigin.y !== rawOrigin.y) {
        const outside = this.#findOutsidePoint(rawOrigin);
        this.#showMessage(
          outside
            ? `${outside.label} կետը (${outside.x}; ${outside.y}) դուրս կմնա տեսանելի տիրույթից։`
            : "Սկզբնակետը չի կարող տեղափոխվել այդ դիրք։",
        );
      } else {
        this.#clearMessage();
      }
      if (nextOrigin.x === this.#origin.x && nextOrigin.y === this.#origin.y) return;
      this.#origin = nextOrigin;
      this.#originDrag.moved = true;
      this.#buildGridAndAxes();
      this.#refresh();
      return;
    }

    if (this.#drag) {
      if (this.#drag.pointerId !== event.pointerId) return;
      const coordinate = this.#coordinateFromEvent(event);
      if (!coordinate) return;
      const point = this.#getPoint(this.#drag.label);
      if (!point) return;
      if (coordinate.x === point.x && coordinate.y === point.y) return;
      const occupied = this.#findPointAt(coordinate.x, coordinate.y);
      if (occupied && occupied.label !== point.label) {
        this.#showMessage(`Այդ կոորդինատում արդեն կա ${occupied.label} կետը։`);
        return;
      }
      point.x = coordinate.x;
      point.y = coordinate.y;
      this.#drag.moved = true;
      this.#clearMessage();
      this.#refresh();
      return;
    }

    if (this.#tool === "segment" && this.#pendingStart) {
      const coordinate = this.#coordinateFromEvent(event);
      if (!coordinate) return;
      this.#pointerCoord = coordinate;
      this.#renderPreview();
    }
  }

  #handlePointerUp(event) {
    if (this.#originDrag && this.#originDrag.pointerId === event.pointerId) {
      const originDrag = this.#originDrag;
      this.#originDrag = null;
      if (this.#svg.hasPointerCapture?.(event.pointerId)) {
        this.#svg.releasePointerCapture(event.pointerId);
      }
      if (event.type === "pointercancel") {
        this.#origin = originDrag.startOrigin;
        this.#buildGridAndAxes();
        this.#refresh();
        this.#clearMessage();
        return;
      }
      const changed = (
        this.#origin.x !== originDrag.startOrigin.x
        || this.#origin.y !== originDrag.startOrigin.y
      );
      this.#buildGridAndAxes();
      this.#refresh();
      if (changed) {
        this.#commitValue();
      }
      return;
    }

    if (!this.#drag || this.#drag.pointerId !== event.pointerId) return;
    const drag = this.#drag;
    this.#drag = null;
    if (this.#svg.hasPointerCapture?.(event.pointerId)) {
      this.#svg.releasePointerCapture(event.pointerId);
    }

    if (event.type === "pointercancel") {
      if (drag.moved) {
        const point = this.#getPoint(drag.label);
        if (point) {
          point.x = drag.startX;
          point.y = drag.startY;
        }
        this.#refresh();
      }
      return;
    }

    if (drag.moved) {
      this.#commitValue();
    }
  }

  #handlePointerLeave() {
    if (this.#originDrag || this.#drag || !this.#pendingStart) return;
    this.#pointerCoord = null;
    this.#renderPreview();
  }

  #handleKeydown(event) {
    if (!this.#isInteractive()) return;

    if (event.key === "Delete" || event.key === "Backspace") {
      if (this.#selection) {
        event.preventDefault();
        this.#deleteSelection();
      }
      return;
    }

    if (event.key === "Escape") {
      if (this.#originDrag) {
        const { pointerId, startOrigin } = this.#originDrag;
        this.#originDrag = null;
        if (this.#svg.hasPointerCapture?.(pointerId)) {
          this.#svg.releasePointerCapture(pointerId);
        }
        this.#origin = startOrigin;
        this.#buildGridAndAxes();
        this.#refresh();
        this.#clearMessage();
        event.preventDefault();
        return;
      }
      if (this.#pendingStart || this.#pointerCoord || this.#selection) {
        this.#pendingStart = null;
        this.#pointerCoord = null;
        this.#selection = null;
        this.#clearMessage();
        this.#refresh();
        event.preventDefault();
      }
      return;
    }

    const arrowMoves = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, 1],
      ArrowDown: [0, -1],
    };
    if (this.#selection?.kind !== "point" || !Object.hasOwn(arrowMoves, event.key)) return;

    event.preventDefault();
    const point = this.#getPoint(this.#selection.label);
    if (!point) return;
    const [dx, dy] = arrowMoves[event.key];
    const { minX, maxX, minY, maxY } = this.#getBounds();
    const nextX = clamp(point.x + dx, minX, maxX);
    const nextY = clamp(point.y + dy, minY, maxY);
    if (nextX === point.x && nextY === point.y) return;
    const occupied = this.#findPointAt(nextX, nextY);
    if (occupied && occupied.label !== point.label) {
      this.#showMessage(`Այդ կոորդինատում արդեն կա ${occupied.label} կետը։`);
      return;
    }
    point.x = nextX;
    point.y = nextY;
    this.#clearMessage();
    this.#refresh();
    this.#commitValue();
  }

  #setTool(tool) {
    if (!this.#isInteractive() || !["select", "point", "segment"].includes(tool)) return;
    if (this.#tool === tool) return;
    this.#tool = tool;
    this.#pendingStart = null;
    this.#pointerCoord = null;
    this.#drag = null;
    this.#originDrag = null;
    this.#svg.dataset.tool = tool;
    this.#clearMessage();
    this.#refresh();
  }

  #deleteSelection() {
    if (!this.#isInteractive() || !this.#selection) return;
    if (this.#selection.kind === "point") {
      const label = this.#selection.label;
      this.#points = this.#points.filter(point => point.label !== label);
      this.#segments = this.#segments.filter(
        segment => segment.from !== label && segment.to !== label,
      );
      if (this.#pendingStart === label) {
        this.#pendingStart = null;
        this.#pointerCoord = null;
      }
    } else if (this.#selection.kind === "segment") {
      const index = this.#selection.index;
      if (index >= 0 && index < this.#segments.length) {
        const [removed] = this.#segments.splice(index, 1);
        const orphanLabels = new Set([removed.from, removed.to]);
        for (const segment of this.#segments) {
          orphanLabels.delete(segment.from);
          orphanLabels.delete(segment.to);
        }
        if (orphanLabels.size > 0) {
          this.#points = this.#points.filter(point => !orphanLabels.has(point.label));
          if (orphanLabels.has(this.#pendingStart)) {
            this.#pendingStart = null;
            this.#pointerCoord = null;
          }
        }
      }
    }
    this.#selection = null;
    this.#clearMessage();
    this.#refresh();
    this.#commitValue();
  }

  #renderDynamic() {
    this.#segmentsLayer.replaceChildren();
    this.#pointsLayer.replaceChildren();

    const segmentFragment = document.createDocumentFragment();
    this.#segments.forEach((segment, index) => {
      const from = this.#getPoint(segment.from);
      const to = this.#getPoint(segment.to);
      if (!from || !to) return;
      const x1 = xToView(from.x, this.#origin.x);
      const y1 = yToView(from.y, this.#origin.y);
      const x2 = xToView(to.x, this.#origin.x);
      const y2 = yToView(to.y, this.#origin.y);
      const group = createSvgElement("g", { class: "segment", "data-segment": index });
      if (this.#selection?.kind === "segment" && this.#selection.index === index) {
        group.classList.add("selected");
      }
      const title = createSvgElement("title");
      title.textContent = `${from.label}(${from.x}; ${from.y}) — ${to.label}(${to.x}; ${to.y})`;
      group.append(
        title,
        createSvgElement("line", { class: "segment-line", x1, y1, x2, y2 }),
        createSvgElement("line", { class: "segment-hit", x1, y1, x2, y2 }),
      );
      segmentFragment.append(group);
    });
    this.#segmentsLayer.append(segmentFragment);

    const pointFragment = document.createDocumentFragment();
    for (const point of this.#points) {
      const cx = xToView(point.x, this.#origin.x);
      const cy = yToView(point.y, this.#origin.y);
      const group = createSvgElement("g", { class: "point", "data-point": point.label });
      if (this.#selection?.kind === "point" && this.#selection.label === point.label) {
        group.classList.add("selected");
      }
      if (this.#pendingStart === point.label) {
        group.classList.add("pending");
      }
      const title = createSvgElement("title");
      title.textContent = `${point.label}(${point.x}; ${point.y})`;
      const label = createSvgElement("text", {
        class: "point-label",
        x: cx + 8,
        y: cy - 8,
      });
      label.textContent = point.label;
      group.append(
        title,
        createSvgElement("circle", { class: "point-hit", cx, cy, r: 12 }),
        createSvgElement("circle", { class: "point-dot", cx, cy, r: 4.5 }),
        label,
      );
      pointFragment.append(group);
    }
    this.#pointsLayer.append(pointFragment);
  }

  #renderPreview() {
    this.#previewLayer.replaceChildren();
    if (
      !this.#pendingStart
      || !this.#pointerCoord
      || this.#tool !== "segment"
      || !this.#isInteractive()
    ) {
      return;
    }
    const start = this.#getPoint(this.#pendingStart);
    if (!start) return;
    this.#previewLayer.append(createSvgElement("line", {
      class: "segment-preview",
      x1: xToView(start.x, this.#origin.x),
      y1: yToView(start.y, this.#origin.y),
      x2: xToView(this.#pointerCoord.x, this.#origin.x),
      y2: yToView(this.#pointerCoord.y, this.#origin.y),
    }));
  }

  #updateControls() {
    const disabled = !this.#isInteractive();
    this.#controls.hidden = disabled;
    this.#svg.classList.toggle("is-disabled", disabled);
    this.#svg.setAttribute("aria-disabled", String(disabled));
    for (const button of this.#toolButtons) {
      button.disabled = disabled;
      const active = button.dataset.tool === this.#tool;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }
    this.#deleteButton.disabled = disabled || !this.#selection;
  }

  #refresh() {
    this.#renderDynamic();
    this.#renderPreview();
    this.#updateControls();
  }

  #showMessage(message, info = false) {
    this.#message.textContent = message;
    this.#message.classList.toggle("info", info);
  }

  #clearMessage() {
    this.#message.textContent = "";
    this.#message.classList.remove("info");
  }

  #updateFormValue() {
    const value = JSON.stringify({
      version: 2,
      origin: { x: this.#origin.x, y: this.#origin.y },
      points: this.#points.map(({ label, x, y }) => ({ label, x, y })),
      segments: this.#segments.map(({ from, to }) => ({ from, to })),
    });
    this.#value = value;
    this.#internals.setFormValue(value, value);
  }

  #commitValue() {
    this.#updateFormValue();
    this.#updateValidity();
    this.dispatchEvent(new Event("input", { bubbles: true }));
  }

  #updateValidity() {
    if (this.hasAttribute("required") && this.#points.length === 0) {
      this.#internals.setValidity(
        { valueMissing: true },
        "Նշիր առնվազն մեկ կետ։",
        this,
      );
      return;
    }
    this.#internals.setValidity({});
  }

  #restoreFormState(state) {
    let restored;
    try {
      restored = JSON.parse(state);
    } catch (error) {
      console.error("Չհաջողվեց վերականգնել math-plane-ի form տվյալները։", error);
      return;
    }

    if (
      !restored
      || typeof restored !== "object"
      || Array.isArray(restored)
      || restored.version !== 2
      || !restored.origin
      || typeof restored.origin !== "object"
      || Array.isArray(restored.origin)
      || !Number.isInteger(restored.origin.x)
      || restored.origin.x < 0
      || restored.origin.x > GRID_SPAN
      || !Number.isInteger(restored.origin.y)
      || restored.origin.y < 0
      || restored.origin.y > GRID_SPAN
      || !Array.isArray(restored.points)
      || restored.points.length > MAX_POINTS
      || !Array.isArray(restored.segments)
      || restored.segments.length > MAX_SEGMENTS
    ) {
      console.error("math-plane-ի form տվյալների ձևաչափը վավեր չէ։");
      return;
    }

    const origin = { x: restored.origin.x, y: restored.origin.y };
    const minX = -origin.x;
    const maxX = GRID_SPAN - origin.x;
    const minY = -origin.y;
    const maxY = GRID_SPAN - origin.y;
    const restoredPoints = [];
    const labels = new Set();
    const coordinates = new Set();
    for (const point of restored.points) {
      if (!point || typeof point !== "object" || Array.isArray(point)) {
        console.error("math-plane-ի form տվյալների կետերը վավեր չեն։");
        return;
      }
      const { label, x, y } = point;
      if (
        typeof label !== "string"
        || !LABEL_PATTERN.test(label)
        || labels.has(label)
        || !Number.isInteger(x)
        || !Number.isInteger(y)
        || x < minX
        || x > maxX
        || y < minY
        || y > maxY
      ) {
        console.error("math-plane-ի form տվյալների կետերը վավեր չեն։");
        return;
      }
      const coordinateKey = `${x}:${y}`;
      if (coordinates.has(coordinateKey)) {
        console.error("math-plane-ի form տվյալներում կրկնվող կետ կա։");
        return;
      }
      labels.add(label);
      coordinates.add(coordinateKey);
      restoredPoints.push({ label, x, y });
    }

    const restoredSegments = [];
    const segmentKeys = new Set();
    for (const segment of restored.segments) {
      if (!segment || typeof segment !== "object" || Array.isArray(segment)) {
        console.error("math-plane-ի form տվյալների հատվածները վավեր չեն։");
        return;
      }
      const { from, to } = segment;
      if (
        typeof from !== "string"
        || typeof to !== "string"
        || !labels.has(from)
        || !labels.has(to)
        || from === to
      ) {
        console.error("math-plane-ի form տվյալների հատվածները վավեր չեն։");
        return;
      }
      const segmentKey = from < to ? `${from}|${to}` : `${to}|${from}`;
      if (segmentKeys.has(segmentKey)) {
        console.error("math-plane-ի form տվյալներում կրկնվող հատված կա։");
        return;
      }
      segmentKeys.add(segmentKey);
      restoredSegments.push({ from, to });
    }

    this.#origin = origin;
    this.#points = restoredPoints;
    this.#segments = restoredSegments;
    this.#selection = null;
    this.#pendingStart = null;
    this.#pointerCoord = null;
    this.#drag = null;
    this.#originDrag = null;
    this.#buildGridAndAxes();
    this.#clearMessage();
    this.#refresh();
    this.#updateFormValue();
    this.#updateValidity();
  }

  connectedCallback() {
    this.#syncAriaLabel();
    this.#updateValidity();
  }

  attributeChangedCallback(name) {
    if (name === "aria-label") {
      this.#syncAriaLabel();
      return;
    }
    if (!this.#isInteractive()) {
      this.#drag = null;
      this.#originDrag = null;
      this.#pendingStart = null;
      this.#pointerCoord = null;
    }
    this.#refresh();
    this.#updateValidity();
  }

  formResetCallback() {
    this.#points = [];
    this.#segments = [];
    this.#selection = null;
    this.#pendingStart = null;
    this.#pointerCoord = null;
    this.#drag = null;
    this.#originDrag = null;
    this.#tool = "select";
    this.#svg.dataset.tool = this.#tool;
    this.#clearMessage();
    this.#refresh();
    this.#updateFormValue();
    this.#updateValidity();
  }

  formDisabledCallback(disabled) {
    this.#formDisabled = disabled;
    if (disabled) {
      this.#drag = null;
      this.#originDrag = null;
      this.#pendingStart = null;
      this.#pointerCoord = null;
    }
    this.#refresh();
  }

  formStateRestoreCallback(state) {
    if (typeof state === "string") {
      this.#restoreFormState(state);
    }
  }
}

if (!customElements.get("math-plane")) {
  customElements.define("math-plane", MathPlane);
}
