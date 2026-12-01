"use strict";

const vscode = acquireVsCodeApi();
const status = document.getElementById("status");
const apiSearch = document.getElementById("api-search");
const apiCategory = document.getElementById("api-category");
const addImport = document.getElementById("add-import");
const apiItems = document.getElementById("api-items");
const refresh = document.getElementById("refresh");
const unitSymbols = {
    ampere: "A",
    becquerel: "Bq",
    candela: "cd",
    coulomb: "C",
    degree: "°",
    dimensionless: "1",
    farad: "F",
    gram: "g",
    gray: "Gy",
    henry: "H",
    hertz: "Hz",
    joule: "J",
    katal: "kat",
    kelvin: "K",
    kilogram: "kg",
    lumen: "lm",
    lux: "lx",
    meter: "m",
    metre: "m",
    mole: "mol",
    newton: "N",
    ohm: "Ω",
    pascal: "Pa",
    radian: "rad",
    second: "s",
    siemens: "S",
    sievert: "Sv",
    tesla: "T",
    volt: "V",
    watt: "W",
    weber: "Wb"
};
const constantSymbols = {
    alpha: "α",
    amu: "mᵤ",
    atm: "atm",
    bohr_radius: "a₀",
    c: "c",
    e: "e",
    eps0: "ε₀",
    ev: "eV",
    F: "F",
    g: "g",
    G: "G",
    h: "h",
    hbar: "ℏ",
    kb: "kB",
    me: "mₑ",
    mn: "mₙ",
    mp: "mₚ",
    mu0: "μ₀",
    muB: "μB",
    Na: "Nₐ",
    pi: "π",
    R: "R",
    rydberg: "R∞",
    sigma: "σ",
    zero_celsius: "0°C"
};
let catalog;

function renderApi() {
    apiItems.replaceChildren();
    const needle = apiSearch.value.trim().toLowerCase();
    const categories = catalog.categories.filter((category) =>
        !apiCategory.value || category.id === apiCategory.value
    );
    let count = 0;
    const showSymbols = !apiCategory.value || apiCategory.value === "symbols";
    const symbols = showSymbols ? (catalog.symbols || []).filter((entry) =>
        [entry.name, entry.value].filter(Boolean).join(" ").toLowerCase().includes(needle)
    ) : [];
    if (!apiCategory.value && symbols.length) {
        const heading = document.createElement("h2");
        heading.textContent = "Symbols";
        apiItems.appendChild(heading);
    }
    for (const symbol of symbols) {
        apiItems.appendChild(createSymbolItem(symbol));
        count += 1;
    }
    for (const category of categories) {
        const entries = category.entries.filter((entry) => {
            const parameters = [...(entry.required || []), ...(entry.optional || [])]
                .map((parameter) => parameter.name);
            return [entry.name, entry.signature, entry.description, entry.expression, ...parameters]
                .filter(Boolean)
                .join(" ")
                .toLowerCase()
                .includes(needle);
        });
        if (categories.length > 1 && entries.length) {
            const heading = document.createElement("h2");
            heading.textContent = category.label;
            apiItems.appendChild(heading);
        }
        for (const entry of entries) {
            apiItems.appendChild(createApiItem(category, entry));
            count += 1;
        }
    }
    if (!count) {
        const empty = document.createElement("p");
        empty.className = "empty";
        empty.textContent = "No catalogue items match.";
        apiItems.appendChild(empty);
    }
}

function createSymbolItem(symbol) {
    const card = document.createElement("article");
    card.className = "api-item symbol-item";

    const preview = document.createElement("div");
    preview.className = "symbol-preview";
    preview.textContent = symbol.value;
    card.appendChild(preview);

    const body = document.createElement("div");
    body.className = "api-body";
    const insert = document.createElement("button");
    insert.type = "button";
    insert.className = "insert-button";
    insert.title = `Insert ${symbol.name} at the cursor`;
    const name = document.createElement("strong");
    name.textContent = symbol.name;
    insert.appendChild(name);

    const format = document.createElement("select");
    format.className = "symbol-format";
    format.setAttribute("aria-label", `Insertion format for ${symbol.name}`);
    for (const [value, label] of [
        ["fstring", "F-string"],
        ["expression", "Expression"],
        ["literal", "Literal"]
    ]) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        format.appendChild(option);
    }
    format.value = "fstring";
    insert.addEventListener("click", () => vscode.postMessage({
        type: "insert",
        kind: "symbol",
        name: symbol.name,
        format: format.value,
        includeImport: addImport.checked
    }));
    body.appendChild(insert);
    body.appendChild(format);

    if (symbol.importStatement) {
        const copy = document.createElement("button");
        copy.type = "button";
        copy.className = "copy-import";
        copy.textContent = "Copy import";
        copy.title = symbol.importStatement;
        copy.addEventListener("click", () => vscode.postMessage({
            type: "copy-import",
            kind: "symbol",
            name: symbol.name
        }));
        body.appendChild(copy);
    }
    card.appendChild(body);
    return card;
}

function createApiItem(category, entry) {
    const card = document.createElement("article");
    card.className = "api-item";
    card.appendChild(createPreview(entry, category.id));

    const body = document.createElement("div");
    body.className = "api-body";
    const insert = document.createElement("button");
    insert.type = "button";
    insert.className = "insert-button";
    const name = document.createElement("strong");
    name.textContent = entry.name;
    insert.appendChild(name);
    insert.title = entry.kind === "callable"
        ? `Insert ${entry.name} at the cursor`
        : `Insert ${entry.expression}`;

    const selectedOptionalNames = [];
    insert.addEventListener("click", () => vscode.postMessage({
        type: "insert",
        kind: "api",
        category: category.id,
        name: entry.name,
        optionalNames: selectedOptionalNames,
        includeImport: addImport.checked
    }));
    body.appendChild(insert);

    const parameters = document.createElement("div");
    parameters.className = "parameters";
    const required = entry.required || [];
    const optional = entry.optional || [];
    if (required.length || optional.length) {
        for (const parameter of required) {
            parameters.appendChild(parameterChip(parameter.name, "required"));
        }
        for (const parameter of optional) {
            const chip = parameterChip(parameter.name, "optional");
            const checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.className = "parameter-toggle";
            checkbox.title = `Include ${parameter.name} in inserted call`;
            checkbox.setAttribute("aria-label", `Include optional parameter ${parameter.name}`);
            checkbox.addEventListener("change", () => {
                const index = selectedOptionalNames.indexOf(parameter.name);
                if (checkbox.checked && index < 0) {
                    selectedOptionalNames.push(parameter.name);
                } else if (!checkbox.checked && index >= 0) {
                    selectedOptionalNames.splice(index, 1);
                }
            });
            chip.prepend(checkbox);
            parameters.appendChild(chip);
        }
    } else if (entry.expression) {
        const value = parameterChip(entry.expression, "value");
        parameters.appendChild(value);
    }
    body.appendChild(parameters);

    if (entry.importStatement) {
        const copy = document.createElement("button");
        copy.type = "button";
        copy.className = "copy-import";
        copy.textContent = "Copy import";
        copy.title = entry.importStatement;
        copy.addEventListener("click", () => vscode.postMessage({
            type: "copy-import",
            category: category.id,
            name: entry.name
        }));
        body.appendChild(copy);
    }
    card.appendChild(body);
    return card;
}

function parameterChip(text, className) {
    const chip = document.createElement("span");
    chip.className = `parameter ${className}`;
    chip.appendChild(document.createTextNode(text));
    return chip;
}

function createPreview(entry, categoryId) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 64 40");
    svg.setAttribute("aria-label", `${entry.name} example`);
    svg.setAttribute("role", "img");
    svg.classList.add("plot-preview");
    const symbol = categoryId === "units"
        ? unitSymbols[entry.name]
        : categoryId === "constants"
            ? constantSymbols[entry.name]
            : undefined;
    if (symbol) {
        addSvg(svg, "text", {
            x: "32",
            y: "25",
            "text-anchor": "middle",
            class: "preview-symbol"
        }).textContent = symbol;
        return svg;
    }
    addSvg(svg, "path", { d: "M7 34H58M7 34V6", class: "axis" });

    const name = entry.name.toLowerCase();
    if (categoryId === "plotting" && name.includes("scatter")) {
        for (const [x, y] of [[12, 28], [20, 24], [25, 19], [34, 23], [42, 13], [51, 9]]) {
            addSvg(svg, "circle", { cx: x, cy: y, r: "2.2", class: "data" });
        }
        if (name.includes("fit")) {
            addSvg(svg, "path", { d: "M10 30L54 8", class: "line" });
        }
        if (name.includes("bands")) {
            addSvg(svg, "path", { d: "M10 25L54 5L54 13L10 33Z", class: "band" });
        }
        if (name.includes("residuals")) {
            addSvg(svg, "path", { d: "M7 24H58", class: "guide" });
        }
    } else if (categoryId === "plotting" && name.includes("errorbar")) {
        addSvg(svg, "path", { d: "M13 12V28M10 12H16M10 28H16M28 18V33M25 18H31M25 33H31M43 7V22M40 7H46M40 22H46", class: "line" });
        for (const [x, y] of [[13, 20], [28, 25], [43, 14]]) {
            addSvg(svg, "circle", { cx: x, cy: y, r: "2.2", class: "data" });
        }
    } else if (categoryId === "plotting" && name.includes("bode")) {
        addSvg(svg, "path", { d: "M8 12C22 12 24 18 33 29S49 32 57 32M8 28C22 28 27 17 37 15S49 11 57 10", class: "line" });
    } else if (categoryId === "plotting") {
        addSvg(svg, "path", { d: "M9 29L18 24L27 26L38 15L48 18L57 7", class: "line" });
    } else {
        addSvg(svg, "rect", { x: "22", y: "9", width: "20", height: "22", rx: "3", class: "block" });
        addSvg(svg, "path", { d: "M27 21H37M27 15H32M27 27H35", class: "line" });
    }
    return svg;
}

function addSvg(svg, tag, attributes) {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [name, value] of Object.entries(attributes)) {
        element.setAttribute(name, value);
    }
    svg.appendChild(element);
    return element;
}

function receiveCatalog(message) {
    catalog = message.catalog;
    apiCategory.replaceChildren();
    for (const category of catalog.categories) {
        const option = document.createElement("option");
        option.value = category.id;
        option.textContent = category.label;
        apiCategory.appendChild(option);
    }
    if ((catalog.symbols || []).length) {
        const symbols = document.createElement("option");
        symbols.value = "symbols";
        symbols.textContent = "Symbols";
        apiCategory.appendChild(symbols);
    }
    const all = document.createElement("option");
    all.value = "";
    all.textContent = "All collections";
    apiCategory.appendChild(all);
    const preferred = catalog.categories.find((category) => category.id === "plotting");
    apiCategory.value = preferred ? "plotting" : catalog.categories[0]?.id || "";
    status.textContent = message.source === "installed"
        ? `Installed OctoPy ${catalog.version}`
        : `Packaged OctoPy ${catalog.version}`;
    renderApi();
}

apiSearch.addEventListener("input", renderApi);
apiCategory.addEventListener("change", renderApi);
refresh.addEventListener("click", () => vscode.postMessage({ type: "refresh" }));
window.addEventListener("message", (event) => {
    const message = event.data;
    if (message.type === "catalog") {
        receiveCatalog(message);
    } else if (message.type === "status") {
        status.textContent = message.text;
    }
});
vscode.postMessage({ type: "ready" });
