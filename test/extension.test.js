"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const catalog = require("../src/default-catalog.json");

function harness(installedCatalog = catalog) {
    const listeners = {};
    const messages = [];
    const inserted = [];
    let copied = "";
    let executable;
    let argumentsUsed = [];
    const warnings = [];
    const errors = [];
    const document = {
        languageId: "python",
        uri: { fsPath: "C:\\test\\a.py", toString: () => "file:///test/a.py" }
    };
    document.getText = () => document.text || "";
    const editor = { document, viewColumn: 1, insertSnippet: async (s) => { inserted.push(s.value); return true; } };
    const emitter = (name) => (fn) => { listeners[name] = fn; return { dispose() {} }; };
    class SnippetString {
        constructor() { this.value = ""; }
        appendText(text) { this.value += text; }
        appendPlaceholder(text, index) { this.value += `\${${index}:${text}}`; }
        appendTabstop(index) { this.value += `$${index}`; }
    }
    const output = { appendLine: (text) => errors.push(text), dispose() {} };
    const vscode = {
        Uri: {
            file: (fsPath) => ({ fsPath }),
            joinPath: (...parts) => ({ fsPath: parts.join("/"), toString: () => parts.join("/") })
        },
        SnippetString,
        commands: {
            registerCommand: (name, callback) => {
                listeners[`command:${name}`] = callback;
                return { dispose() {} };
            }
        },
        extensions: { getExtension: () => undefined },
        workspace: { getConfiguration: () => ({ get: () => "" }) },
        env: { clipboard: { writeText: async (text) => { copied = text; } } },
        window: {
            activeTextEditor: editor,
            visibleTextEditors: [editor],
            createOutputChannel: () => output,
            registerWebviewViewProvider: (id, provider) => { listeners.provider = provider; return { dispose() {} }; },
            onDidChangeActiveTextEditor: emitter("editor"),
            showTextDocument: async () => editor,
            showWarningMessage: (text) => { warnings.push(text); },
            showErrorMessage: (text) => { errors.push(text); },
            showInformationMessage: () => {}
        }
    };
    const mod = { exports: {} };
    const code = fs.readFileSync(path.join(__dirname, "..", "src", "extension.js"), "utf8");
    vm.runInNewContext(code, {
        module: mod,
        require: (name) => {
            if (name === "vscode") return vscode;
            if (name === "node:child_process") return {
                execFile: (selectedExecutable, args, options, callback) => {
                    executable = selectedExecutable;
                    argumentsUsed = args;
                    callback(null, JSON.stringify(installedCatalog), "");
                }
            };
            if (name === "./default-catalog.json") return catalog;
            if (name === "./catalog") return require("../src/catalog");
            throw new Error(`Unexpected dependency: ${name}`);
        },
        process
    });
    mod.exports.activate({ extensionUri: "extension", subscriptions: [] });
    const view = { onDidDispose: emitter("dispose"), webview: {
        asWebviewUri: (uri) => uri.toString(),
        cspSource: "vscode-resource:",
        postMessage: (message) => { messages.push(message); },
        onDidReceiveMessage: emitter("message")
    } };
    const result = {
        listeners,
        messages,
        inserted,
        warnings,
        errors,
        vscode,
        view,
        get copied() { return copied; },
        get executable() { return executable; },
        get arguments() { return argumentsUsed; }
    };
    return result;
}

test("serves the prebuilt catalog without a Python extension or interpreter", () => {
    const h = harness();
    h.listeners.provider.resolveWebviewView(h.view);
    h.listeners.message({ type: "ready" });
    assert.equal(h.messages.at(-1).type, "catalog");
    assert.equal(h.messages.at(-1).catalog, catalog);
    assert.equal(h.messages.at(-1).source, "bundled");
    assert.equal(h.messages.at(-1).catalog.symbols.length, 167);
    assert.equal(h.messages.at(-1).catalog.categories.length, 9);
});

test("inserts symbols, API calls, and values with optional imports", async () => {
    const h = harness();
    h.listeners.provider.resolveWebviewView(h.view);
    await h.listeners.provider.insert("symbol", undefined, "sigma", { format: "fstring" });
    await h.listeners.provider.insert("api", "plotting", "line_plot", {});
    await h.listeners.provider.insert("api", "constants", "c", { includeImport: true });
    assert.deepEqual(h.inserted, [
        "{symbols['sigma']}",
        "line_plot(${1:x}, ${2:y})$0",
        "from octopy import consts\nconsts.c"
    ]);

    await h.listeners.provider.insert("symbol", undefined, "sigma", { format: "literal" });
    await h.listeners.provider.insert("symbol", undefined, "sigma", {
        format: "expression",
        includeImport: true
    });
    await h.listeners.provider.insert("api", "plotting", "line_plot", {
        optionalNames: ["color"],
        includeImport: true
    });
    assert.equal(h.inserted[3], "σ");
    assert.equal(h.inserted[4], "from octopy import symbols\nsymbols['sigma']");
    assert.equal(
        h.inserted[5],
        "from octopy import line_plot\nline_plot(${1:x}, ${2:y}, color=${3:color})$0"
    );
    h.vscode.window.activeTextEditor.document.text = "from octopy import line_plot";
    await h.listeners.provider.insert("api", "plotting", "line_plot", { includeImport: true });
    assert.equal(h.inserted[6], "line_plot(${1:x}, ${2:y})$0");

    h.vscode.window.visibleTextEditors = [];
    await h.listeners.provider.insert("symbol", undefined, "sigma");
    assert.match(h.warnings[0], /Open a Python editor/);
});

test("rejects unknown catalog items", async () => {
    const h = harness();
    h.listeners.provider.resolveWebviewView(h.view);
    await h.listeners.provider.insert("api", "plotting", "unknown");
    assert.match(h.errors[0], /not in the active catalogue/);
    assert.deepEqual(h.inserted, []);
});

test("refreshes from the selected Python installation and can restore packaged data", async () => {
    const installed = JSON.parse(JSON.stringify(catalog));
    installed.version = "9.9.9";
    const h = harness(installed);
    h.listeners.provider.resolveWebviewView(h.view);
    await h.listeners["command:octopy.refreshCatalog"]();
    assert.equal(h.messages.at(-1).source, "installed");
    assert.equal(h.messages.at(-1).catalog.version, "9.9.9");
    assert.match(h.executable, /python/);
    assert.equal(h.arguments[1], "--installed");

    h.listeners["command:octopy.useBundledCatalog"]();
    assert.equal(h.messages.at(-1).source, "bundled");
    assert.equal(h.messages.at(-1).catalog.version, catalog.version);
});
