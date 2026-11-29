"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

class Element {
    constructor() {
        this.children = [];
        this.listeners = {};
        this.value = "";
        this.textContent = "";
        this.checked = false;
        this.attributes = {};
        this.classList = { add: (name) => { this.className = name; } };
    }
    append(...children) { this.children.push(...children); }
    appendChild(child) { this.children.push(child); }
    prepend(child) { this.children.unshift(child); }
    replaceChildren(...children) { this.children = children; }
    addEventListener(type, callback) { this.listeners[type] = callback; }
    setAttribute(name, value) { this.attributes[name] = value; }
}

test("shows plotting first, previews parameters, and sends insertion options", () => {
    const ids = [
        "status", "api-search", "api-category", "add-import", "api-items", "refresh"
    ];
    const elements = Object.fromEntries(ids.map((id) => [id, new Element()]));
    const messages = [];
    let receive;
    const source = fs.readFileSync(path.join(__dirname, "..", "media", "sidebar.js"), "utf8");
    vm.runInNewContext(source, {
        acquireVsCodeApi: () => ({ postMessage: (message) => messages.push(message) }),
        document: {
            getElementById: (id) => elements[id],
            createElement: () => new Element(),
            createElementNS: () => new Element(),
            createTextNode: (text) => ({ textContent: text })
        },
        window: { addEventListener: (type, callback) => { receive = callback; } }
    });
    assert.equal(messages[0].type, "ready");
    receive({ data: { type: "catalog", source: "bundled", catalog: {
        version: "0.16.0",
        symbols: [],
        categories: [
            { id: "fitting", label: "Fitting", entries: [] },
            { id: "plotting", label: "Plotting", entries: [
                {
                    name: "line_plot",
                    kind: "callable",
                    signature: "(x, y, color=None)",
                    required: [{ name: "x" }, { name: "y" }],
                    optional: [{ name: "color", keywordOnly: false }],
                    importStatement: "from octopy import line_plot"
                }
            ] }
        ]
    } } });
    assert.equal(elements["api-category"].value, "plotting");
    assert.equal(elements["api-category"].children.length, 3);
    assert.equal(elements["api-items"].children.length, 1);
    const card = elements["api-items"].children[0];
    assert.equal(card.children[0].attributes.role, "img");
    assert.equal(card.children[1].children[0].children[0].textContent, "line_plot");
    assert.equal(card.children[1].children[1].children[1].children[0].textContent, "y");

    elements["api-search"].value = "missing";
    elements["api-search"].listeners.input();
    assert.equal(elements["api-items"].children[0].textContent, "No catalogue functions match.");

    elements["api-search"].value = "line";
    elements["api-search"].listeners.input();
    const refreshedCard = elements["api-items"].children[0];
    const optionalChip = refreshedCard.children[1].children[1].children[2];
    optionalChip.children[0].checked = true;
    optionalChip.children[0].listeners.change();
    elements["add-import"].checked = true;
    refreshedCard.children[1].children[0].listeners.click();
    const insertMessage = messages.at(-1);
    assert.equal(insertMessage.type, "insert");
    assert.equal(insertMessage.kind, "api");
    assert.equal(insertMessage.category, "plotting");
    assert.equal(insertMessage.name, "line_plot");
    assert.deepEqual(Array.from(insertMessage.optionalNames), ["color"]);
    assert.equal(insertMessage.includeImport, true);

    refreshedCard.children[1].children[2].listeners.click();
    const copyMessage = messages.at(-1);
    assert.equal(copyMessage.type, "copy-import");
    assert.equal(copyMessage.category, "plotting");
    assert.equal(copyMessage.name, "line_plot");
    elements.refresh.listeners.click();
    assert.equal(messages.at(-1).type, "refresh");
    assert.equal(elements.status.textContent, "Packaged OctoPy 0.16.0");
});
