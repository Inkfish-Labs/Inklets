"use strict";

const vscode = require("vscode");
const childProcess = require("node:child_process");
const bundledCatalog = require("./default-catalog.json");
const { functionSnippet } = require("./catalog");

function activate(context) {
    const output = vscode.window.createOutputChannel("OctoPy");
    const provider = new CatalogProvider(context.extensionUri, output);
    context.subscriptions.push(
        output,
        provider,
        vscode.window.registerWebviewViewProvider("octopy.catalog", provider),
        vscode.window.onDidChangeActiveTextEditor((editor) => provider.editorChanged(editor)),
        vscode.commands.registerCommand("octopy.refreshCatalog", () => provider.refresh()),
        vscode.commands.registerCommand("octopy.useBundledCatalog", () => provider.useBundledCatalog())
    );
    provider.editorChanged(vscode.window.activeTextEditor);
}

class CatalogProvider {
    constructor(extensionUri, output) {
        this.extensionUri = extensionUri;
        this.output = output;
        this.lastEditor = undefined;
        this.disposables = [];
        this.catalog = bundledCatalog;
        this.catalogSource = "bundled";
        this.refreshing = false;
    }

    resolveWebviewView(view) {
        this.view = view;
        this.disposables.push(view.onDidDispose(() => {
            if (this.view === view) {
                this.view = undefined;
                this.clearViewSubscriptions();
            }
        }));
        view.webview.options = {
            enableScripts: true,
            localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, "media")]
        };
        view.webview.html = this.html(view.webview);
        this.disposables.push(view.webview.onDidReceiveMessage((message) => {
            if (message.type === "ready") {
                this.sendCatalog();
            } else if (message.type === "insert") {
                void this.insert(message.kind, message.category, message.name, message);
            } else if (message.type === "refresh") {
                void this.refresh();
            } else if (message.type === "copy-import") {
                void this.copyImport(message.category, message.name, message.kind);
            }
        }));
    }

    editorChanged(editor) {
        if (!editor || editor.document.languageId !== "python") {
            return;
        }
        this.lastEditor = editor;
    }

    async insert(kind, categoryId, name, options = {}) {
        const editor = this.lastEditor;
        if (!editor || !vscode.window.visibleTextEditors.includes(editor) ||
            editor.document.languageId !== "python") {
            void vscode.window.showWarningMessage("Open a Python editor before inserting an OctoPy snippet.");
            return;
        }
        let item;
        if (kind === "symbol") {
            item = (this.catalog.symbols || []).find((entry) => entry.name === name);
        } else if (kind === "api") {
            const category = this.catalog.categories.find((entry) => entry.id === categoryId);
            item = category && category.entries.find((entry) => entry.name === name);
        }
        if (!item) {
            void vscode.window.showErrorMessage("That OctoPy item is not in the active catalogue.");
            return;
        }
        const importStatement = options.includeImport === true && item.importStatement &&
            (kind !== "symbol" || options.format !== "literal")
            ? item.importStatement
            : undefined;
        const importToAdd = importStatement &&
            !editor.document.getText().split(/\r?\n/).some((line) => line.trim() === importStatement)
            ? importStatement
            : undefined;
        let snippet;
        if (kind === "symbol") {
            snippet = new vscode.SnippetString();
            if (importToAdd) {
                snippet.appendText(`${importToAdd}\n`);
            }
            const key = name.replace(/\\/g, "\\\\").replace(/'/g, "\\'")
                .replace(/\r/g, "\\r").replace(/\n/g, "\\n");
            if (options.format === "literal") {
                snippet.appendText(item.value);
            } else if (options.format === "expression") {
                snippet.appendText(`symbols['${key}']`);
            } else if (options.format === "fstring" || options.format === undefined) {
                snippet.appendText(`{symbols['${key}']}`);
            } else {
                void vscode.window.showErrorMessage("That symbol insertion format is not supported.");
                return;
            }
        } else if (item.kind === "callable") {
            const optionalNames = Array.isArray(options.optionalNames)
                ? options.optionalNames.filter((value) => typeof value === "string")
                : [];
            snippet = functionSnippet(vscode, item, optionalNames, importToAdd);
        } else {
            snippet = new vscode.SnippetString();
            if (importToAdd) {
                snippet.appendText(`${importToAdd}\n`);
            }
            snippet.appendText(item.expression);
        }
        try {
            const target = await vscode.window.showTextDocument(editor.document, editor.viewColumn);
            const inserted = await target.insertSnippet(snippet);
            if (!inserted) {
                throw new Error("The editor could not insert the snippet.");
            }
        } catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            this.output.appendLine(detail);
            void vscode.window.showErrorMessage(`OctoPy: ${detail}`);
        }
    }

    async refresh() {
        if (this.refreshing) {
            return;
        }
        this.refreshing = true;
        this.sendStatus("Inspecting the current Python installation…");
        try {
            const pythonCommand = await this.pythonCommand();
            const script = vscode.Uri.joinPath(this.extensionUri, "src", "catalog.py").fsPath;
            const output = await runPython(pythonCommand, script);
            const installedCatalog = JSON.parse(output);
            validateCatalog(installedCatalog);
            this.catalog = installedCatalog;
            this.catalogSource = "installed";
            this.sendCatalog();
            void vscode.window.showInformationMessage(
                `OctoPy catalogue refreshed from the current installation (${installedCatalog.version}).`
            );
        } catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            this.output.appendLine(`Catalogue refresh failed: ${detail}`);
            this.sendStatus(`Could not refresh from Python: ${detail}`);
            void vscode.window.showErrorMessage(
                "OctoPy catalogue refresh failed. The packaged catalogue is still available."
            );
        } finally {
            this.refreshing = false;
        }
    }

    useBundledCatalog() {
        this.catalog = bundledCatalog;
        this.catalogSource = "bundled";
        this.sendCatalog();
        void vscode.window.showInformationMessage("Using the packaged OctoPy catalogue.");
    }

    async pythonCommand() {
        const pythonExtension = vscode.extensions.getExtension("ms-python.python");
        const environments = pythonExtension && pythonExtension.exports &&
            pythonExtension.exports.environments;
        if (environments && typeof environments.getActiveEnvironmentPath === "function") {
            const selected = await environments.getActiveEnvironmentPath();
            if (selected && selected.path) {
                return [selected.path];
            }
        }
        const settings = pythonExtension && pythonExtension.exports &&
            pythonExtension.exports.settings;
        if (settings && typeof settings.getExecutionDetails === "function") {
            const details = await settings.getExecutionDetails(vscode.Uri.file(
                this.lastEditor ? this.lastEditor.document.uri.fsPath : ""
            ));
            if (details && details.execCommand && details.execCommand.length) {
                return details.execCommand;
            }
        }
        const configured = vscode.workspace.getConfiguration("python").get("defaultInterpreterPath");
        if (typeof configured === "string" && configured && !configured.startsWith("${")) {
            return [configured];
        }
        return [process.platform === "win32" ? "python" : "python3"];
    }

    async copyImport(categoryId, name, kind) {
        let item;
        if (kind === "symbol") {
            item = (this.catalog.symbols || []).find((entry) => entry.name === name);
        } else {
            const category = this.catalog.categories.find((entry) => entry.id === categoryId);
            item = category && category.entries.find((entry) => entry.name === name);
        }
        if (!item || !item.importStatement) {
            void vscode.window.showErrorMessage("This item does not provide an import statement.");
            return;
        }
        await vscode.env.clipboard.writeText(item.importStatement);
        void vscode.window.showInformationMessage(`Copied: ${item.importStatement}`);
    }

    sendCatalog() {
        if (this.view) {
            void this.view.webview.postMessage({
                type: "catalog",
                catalog: this.catalog,
                source: this.catalogSource
            });
        }
    }

    sendStatus(text) {
        if (this.view) {
            void this.view.webview.postMessage({ type: "status", text });
        }
    }

    html(webview) {
        const css = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, "media", "sidebar.css"));
        const script = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, "media", "sidebar.js"));
        return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src ${webview.cspSource};">
<link rel="stylesheet" href="${css}"></head>
<body>
<header class="catalog-header">
<p id="status" role="status">Loading packaged catalogue…</p>
<button id="refresh" class="icon-button" type="button" title="Refresh from the current Python installation" aria-label="Refresh from current Python installation">↻</button>
</header>
<input id="api-search" type="search" placeholder="Search functions and parameters" autocomplete="off">
<div class="controls">
<label for="api-category">Collection</label>
<select id="api-category"><option value="plotting">Plotting</option></select>
</div>
<label class="import-option"><input id="add-import" type="checkbox"> Add import before insertion</label>
<div id="api-items" class="list" aria-live="polite"></div>
<script src="${script}"></script></body></html>`;
    }

    dispose() {
        this.clearViewSubscriptions();
    }

    clearViewSubscriptions() {
        this.disposables.forEach((disposable) => disposable.dispose());
        this.disposables = [];
    }
}

function runPython(command, script) {
    return new Promise((resolve, reject) => {
        const [executable, ...prefixArguments] = command;
        childProcess.execFile(
            executable,
            [...prefixArguments, script, "--installed"],
            { windowsHide: true, maxBuffer: 5 * 1024 * 1024, timeout: 30000 },
            (error, stdout, stderr) => {
                if (error) {
                    reject(new Error((stderr || error.message).trim()));
                    return;
                }
                resolve(stdout);
            }
        );
    });
}

function validateCatalog(value) {
    if (!value || typeof value.version !== "string" || !Array.isArray(value.symbols) ||
        !Array.isArray(value.categories)) {
        throw new Error("The Python script did not return a valid OctoPy catalogue.");
    }
    for (const category of value.categories) {
        if (!category || typeof category.id !== "string" || !Array.isArray(category.entries)) {
            throw new Error("The installed catalogue contains an invalid category.");
        }
    }
}

module.exports = { activate };
