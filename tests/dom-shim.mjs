class FakeEvent {
  constructor(type, init = {}) {
    this.type = type;
    this.bubbles = Boolean(init.bubbles);
    this.composed = Boolean(init.composed);
    this.cancelable = Boolean(init.cancelable);
    this.detail = init.detail;
    this.target = null;
    this.currentTarget = null;
    this.defaultPrevented = false;
    this._stopped = false;
  }

  preventDefault() {
    if (this.cancelable) this.defaultPrevented = true;
  }

  stopPropagation() {
    this._stopped = true;
  }
}

class FakeCustomEvent extends FakeEvent {
  constructor(type, init = {}) {
    super(type, init);
    this.detail = init.detail;
  }
}

class FakeEventTarget {
  constructor() {
    this._listeners = new Map();
  }

  addEventListener(type, listener, options = {}) {
    if (!this._listeners.has(type)) this._listeners.set(type, []);
    this._listeners.get(type).push({
      listener,
      once: Boolean(options?.once),
    });
  }

  removeEventListener(type, listener) {
    const list = this._listeners.get(type);
    if (!list) return;
    this._listeners.set(
      type,
      list.filter(entry => entry.listener !== listener),
    );
  }

  dispatchEvent(event) {
    if (!event.target) event.target = this;
    event.currentTarget = this;
    const list = [...(this._listeners.get(event.type) ?? [])];
    for (const entry of list) {
      if (entry.once) this.removeEventListener(event.type, entry.listener);
      entry.listener.call(this, event);
    }
    if (!event._stopped && event.bubbles) {
      if (this.parentNode) {
        this.parentNode.dispatchEvent(event);
      } else if (this.host && event.composed) {
        this.host.dispatchEvent(event);
      }
    }
    return !event.defaultPrevented;
  }
}

class FakeNode extends FakeEventTarget {
  constructor() {
    super();
    this.parentNode = null;
    this.children = [];
    this._text = "";
  }

  get isConnected() {
    let node = this;
    while (node.parentNode) node = node.parentNode;
    if (node === globalThis.document?.body || node === globalThis.document) {
      return true;
    }
    if (node.host) return node.host.isConnected;
    return false;
  }

  get nextSibling() {
    if (!this.parentNode) return null;
    const index = this.parentNode.children.indexOf(this);
    return index >= 0 ? this.parentNode.children[index + 1] ?? null : null;
  }

  get textContent() {
    return this._text + this.children.map(child => child.textContent).join("");
  }

  set textContent(value) {
    this._text = String(value ?? "");
    for (const child of this.children) child.parentNode = null;
    this.children = [];
  }

  append(...nodes) {
    for (const node of nodes) {
      if (node === null || node === undefined) continue;
      const child = typeof node === "string" ? new FakeTextNode(node) : node;
      if (child.parentNode) child.remove();
      child.parentNode = this;
      this.children.push(child);
      if (this.isConnected) connectTree(child);
    }
  }

  insertBefore(node, reference) {
    if (!reference) {
      this.append(node);
      return node;
    }
    if (node.parentNode) node.remove();
    const index = this.children.indexOf(reference);
    if (index < 0) {
      this.append(node);
      return node;
    }
    node.parentNode = this;
    this.children.splice(index, 0, node);
    if (this.isConnected) connectTree(node);
    return node;
  }

  replaceChildren(...nodes) {
    for (const child of this.children) child.parentNode = null;
    this.children = [];
    this._text = "";
    this.append(...nodes);
  }

  remove() {
    if (!this.parentNode) return;
    const index = this.parentNode.children.indexOf(this);
    if (index >= 0) this.parentNode.children.splice(index, 1);
    this.parentNode = null;
  }

  focus() {}
}

class FakeTextNode extends FakeNode {
  constructor(text) {
    super();
    this._text = text;
  }
}

function registeredTagFor(ctor) {
  for (const [tagName, registered] of customElementsMap.entries()) {
    if (registered === ctor) return tagName;
  }
  return null;
}

class FakeElement extends FakeNode {
  constructor(tagName = "div") {
    super();
    const registeredTag = registeredTagFor(new.target);
    const resolvedTag = registeredTag ?? String(tagName).toLowerCase();
    this.localName = resolvedTag;
    this.tagName = resolvedTag.toUpperCase();
    this.attributes = new Map();
    this.classList = createClassList(this);
    this.dataset = {};
    this.style = {};
    this.shadowRoot = null;
    this._formValue = undefined;
    this._validity = null;
    this.hidden = false;
  }

  get className() {
    return this.attributes.get("class") ?? "";
  }

  set className(value) {
    this.setAttribute("class", String(value ?? ""));
  }

  get id() {
    return this.attributes.get("id") ?? "";
  }

  set id(value) {
    this.setAttribute("id", String(value ?? ""));
  }

  setAttribute(name, value) {
    const key = String(name);
    const oldValue = this.attributes.has(key) ? this.attributes.get(key) : null;
    const nextValue = String(value);
    this.attributes.set(key, nextValue);
    if (oldValue === nextValue) return;
    const observed = this.constructor.observedAttributes;
    if (
      Array.isArray(observed) &&
      observed.includes(key) &&
      typeof this.attributeChangedCallback === "function"
    ) {
      this.attributeChangedCallback(key, oldValue, nextValue);
    }
  }

  getAttribute(name) {
    return this.attributes.has(String(name)) ? this.attributes.get(String(name)) : null;
  }

  hasAttribute(name) {
    return this.attributes.has(String(name));
  }

  removeAttribute(name) {
    const key = String(name);
    if (!this.attributes.has(key)) return;
    const oldValue = this.attributes.get(key);
    this.attributes.delete(key);
    const observed = this.constructor.observedAttributes;
    if (
      Array.isArray(observed) &&
      observed.includes(key) &&
      typeof this.attributeChangedCallback === "function"
    ) {
      this.attributeChangedCallback(key, oldValue, null);
    }
  }

  toggleAttribute(name, force) {
    const key = String(name);
    const shouldHave = force === undefined ? !this.hasAttribute(key) : Boolean(force);
    if (shouldHave) {
      if (!this.hasAttribute(key)) this.setAttribute(key, "");
      return true;
    }
    this.removeAttribute(key);
    return false;
  }

  attachInternals() {
    return {
      setFormValue: value => {
        this._formValue = value;
      },
      setValidity: validity => {
        this._validity = validity;
      },
    };
  }

  attachShadow() {
    const shadowRoot = new FakeShadowRoot(this);
    this.shadowRoot = shadowRoot;
    return shadowRoot;
  }
}

FakeElement.prototype.disabled = false;
FakeElement.prototype.checked = false;
FakeElement.prototype.value = "";
FakeElement.prototype.type = "";
FakeElement.prototype.name = "";
FakeElement.prototype.title = "";
FakeElement.prototype.placeholder = "";
FakeElement.prototype.autocomplete = "off";
FakeElement.prototype.spellcheck = false;
FakeElement.prototype.inputMode = "text";
FakeElement.prototype.readOnly = false;

class FakeShadowRoot extends FakeNode {
  constructor(host) {
    super();
    this.host = host;
    this.mode = "open";
  }
}

function createClassList(element) {
  const getTokens = () =>
    element.className.split(/\s+/).filter(Boolean);
  const setTokens = tokens => {
    element.setAttribute("class", tokens.join(" "));
  };
  return {
    add(...names) {
      const tokens = getTokens();
      for (const name of names) {
        if (!tokens.includes(name)) tokens.push(name);
      }
      setTokens(tokens);
    },
    remove(...names) {
      setTokens(getTokens().filter(token => !names.includes(token)));
    },
    toggle(name, force) {
      const has = getTokens().includes(name);
      const shouldHave = force === undefined ? !has : Boolean(force);
      if (shouldHave) this.add(name);
      else this.remove(name);
      return shouldHave;
    },
    contains(name) {
      return getTokens().includes(name);
    },
  };
}

function connectTree(node) {
  if (typeof node.connectedCallback === "function" && !node._wasConnected) {
    node._wasConnected = true;
    node.connectedCallback();
  }
  for (const child of [...node.children]) connectTree(child);
  if (node.shadowRoot) {
    for (const child of [...node.shadowRoot.children]) connectTree(child);
  }
}

class FakeDocument extends FakeEventTarget {
  constructor() {
    super();
    this.body = new FakeElement("body");
  }

  createElement(tagName) {
    const Ctor = customElementsMap.get(String(tagName).toLowerCase());
    if (Ctor) return new Ctor();
    return new FakeElement(tagName);
  }
}

const customElementsMap = new Map();

export const customElements = {
  define(tagName, Ctor) {
    customElementsMap.set(String(tagName).toLowerCase(), Ctor);
  },
  get(tagName) {
    return customElementsMap.get(String(tagName).toLowerCase()) ?? undefined;
  },
};

export function installDom() {
  const document = new FakeDocument();
  globalThis.document = document;
  globalThis.HTMLElement = FakeElement;
  globalThis.Event = FakeEvent;
  globalThis.CustomEvent = FakeCustomEvent;
  globalThis.customElements = customElements;
  return { document, customElements };
}

export function findAll(root, predicate, results = []) {
  for (const child of root.children) {
    if (predicate(child)) results.push(child);
    findAll(child, predicate, results);
    if (child.shadowRoot) findAll(child.shadowRoot, predicate, results);
  }
  return results;
}

export function triggerChange(input) {
  input.dispatchEvent(new FakeEvent("change", { bubbles: true, composed: true }));
}

export function triggerInput(input) {
  input.dispatchEvent(new FakeEvent("input", { bubbles: true, composed: true }));
}

export function triggerClick(button) {
  button.dispatchEvent(new FakeEvent("click", { bubbles: true, composed: true }));
}
