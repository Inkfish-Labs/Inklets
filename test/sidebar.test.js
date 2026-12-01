"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const bundledCatalog = require("../src/default-catalog.json");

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
        version: "0.18.0",
        symbols: [
            {
                name: "sigma",
                value: "σ",
                importStatement: "from octopy import symbols"
            }
        ],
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
    assert.equal(elements["api-category"].children.length, 4);
    assert.equal(elements["api-items"].children.length, 1);
    const card = elements["api-items"].children[0];
    assert.equal(card.children[0].attributes.role, "img");
    assert.equal(card.children[1].children[0].children[0].textContent, "line_plot");
    assert.equal(card.children[1].children[1].children[1].children[0].textContent, "y");

    elements["api-search"].value = "missing";
    elements["api-search"].listeners.input();
    assert.equal(elements["api-items"].children[0].textContent, "No catalogue items match.");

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

    elements["api-search"].value = "";
    elements["api-category"].value = "symbols";
    elements["api-category"].listeners.change();
    const symbolCard = elements["api-items"].children[0];
    assert.equal(symbolCard.children[0].textContent, "σ");
    symbolCard.children[1].children[1].value = "literal";
    symbolCard.children[1].children[0].listeners.click();
    const symbolMessage = messages.at(-1);
    assert.equal(symbolMessage.kind, "symbol");
    assert.equal(symbolMessage.name, "sigma");
    assert.equal(symbolMessage.format, "literal");

    elements.refresh.listeners.click();
    assert.equal(messages.at(-1).type, "refresh");
    assert.equal(elements.status.textContent, "Packaged OctoPy 0.18.0");
});

test("shows conventional symbols for every bundled unit and constant preview", () => {
    const ids = [
        "status", "api-search", "api-category", "add-import", "api-items", "refresh"
    ];
    const elements = Object.fromEntries(ids.map((id) => [id, new Element()]));
    let receive;
    const source = fs.readFileSync(path.join(__dirname, "..", "media", "sidebar.js"), "utf8");
    vm.runInNewContext(source, {
        acquireVsCodeApi: () => ({ postMessage: () => {} }),
        document: {
            getElementById: (id) => elements[id],
            createElement: () => new Element(),
            createElementNS: () => new Element(),
            createTextNode: (text) => ({ textContent: text })
        },
        window: { addEventListener: (type, callback) => { receive = callback; } }
    });
    receive({ data: { type: "catalog", source: "bundled", catalog: bundledCatalog } });

    elements["api-category"].value = "units";
    elements["api-category"].listeners.change();
    const unitEntries = bundledCatalog.categories.find((category) => category.id === "units").entries;
    assert.equal(elements["api-items"].children.length, unitEntries.length);
    assert.equal(elements["api-items"].children[17].children[0].children[0].textContent, "m");
    assert.equal(elements["api-items"].children[21].children[0].children[0].textContent, "Ω");

    elements["api-category"].value = "constants";
    elements["api-category"].listeners.change();
    const constantEntries = bundledCatalog.categories
        .find((category) => category.id === "constants").entries;
    assert.equal(elements["api-items"].children.length, constantEntries.length);
    const hbarIndex = constantEntries.findIndex((entry) => entry.name === "hbar");
    assert.equal(elements["api-items"].children[hbarIndex].children[0].children[0].textContent, "ℏ");
});
