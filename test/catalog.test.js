"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { functionSnippet } = require("../src/catalog");
const catalog = require("../src/default-catalog.json");

class Snippet {
    constructor() { this.parts = []; }
    appendText(text) { this.parts.push(["text", text]); }
    appendPlaceholder(text, index) { this.parts.push(["placeholder", text, index]); }
    appendTabstop(index) { this.parts.push(["tabstop", index]); }
}

test("function snippets include required positional and keyword-only arguments", () => {
    const snippet = functionSnippet({ SnippetString: Snippet }, {
        name: "plot",
        required: [
            { name: "x", keywordOnly: false },
            { name: "axes", keywordOnly: true }
        ]
    });
    assert.deepEqual(snippet.parts, [
        ["text", "plot("], ["placeholder", "x", 1], ["text", ", "],
        ["text", "axes="], ["placeholder", "axes", 2], ["text", ")"], ["tabstop", 0]
    ]);
});

test("function snippets support functions without required arguments", () => {
    const snippet = functionSnippet({ SnippetString: Snippet }, { name: "plot", required: [] });
    assert.deepEqual(snippet.parts, [["text", "plot("], ["text", ")"], ["tabstop", 0]]);
});

test("function snippets include selected optional arguments as keywords", () => {
    const snippet = functionSnippet({ SnippetString: Snippet }, {
        name: "plot",
        required: [{ name: "x", keywordOnly: false }],
        optional: [{ name: "color", keywordOnly: false }, { name: "ax", keywordOnly: true }]
    }, ["ax", "color"]);
    assert.deepEqual(snippet.parts, [
        ["text", "plot("], ["placeholder", "x", 1], ["text", ", "],
        ["text", "color="], ["placeholder", "color", 2], ["text", ", "],
        ["text", "ax="], ["placeholder", "ax", 3], ["text", ")"], ["tabstop", 0]
    ]);
});

test("bundled catalog matches the pinned OctoPy release and includes API categories", () => {
    assert.equal(catalog.version, "0.18.0");
    assert.equal(catalog.sourceCommit, "b993997c85093142412d7c8a5714a9b400c75b51");
    assert.equal(catalog.symbols.length, 167);
    assert.deepEqual(catalog.categories.map((category) => category.id), [
        "plotting", "fitting", "measurement", "electronics", "dimensions",
        "methods", "styling", "units", "constants"
    ]);
    assert.equal(catalog.symbols.find((item) => item.name === "sigma").value, "σ");
    assert.equal(catalog.symbols.find((item) => item.name === "cubed").value, "³");
    assert.equal(catalog.symbols.some((item) => item.name === "superscript_three_3"), false);
    assert.equal(catalog.symbols.find((item) => item.name === "plus_minus").value, "±");
    assert.equal(catalog.symbols.find((item) => item.name === "pm").value, "±");
    assert.deepEqual(
        catalog.symbols.filter((item) => item.name.startsWith("planet_")).map((item) => item.name),
        [
            "planet_sun", "planet_mercury", "planet_venus", "planet_earth", "planet_mars",
            "planet_jupiter", "planet_saturn", "planet_uranus", "planet_neptune", "planet_pluto"
        ]
    );
    assert.deepEqual(
        catalog.symbols.filter((item) => item.name.startsWith("greek_")).map((item) => item.name),
        [
            "greek_alpha", "greek_beta", "greek_gamma", "greek_delta", "greek_epsilon",
            "greek_zeta", "greek_eta", "greek_theta", "greek_iota", "greek_kappa",
            "greek_lambda", "greek_mu", "greek_nu", "greek_xi", "greek_omicron",
            "greek_pi", "greek_rho", "greek_sigma", "greek_tau", "greek_upsilon",
            "greek_phi", "greek_chi", "greek_psi", "greek_omega",
            "greek_capital_alpha", "greek_capital_beta", "greek_capital_gamma",
            "greek_capital_delta", "greek_capital_epsilon", "greek_capital_zeta",
            "greek_capital_eta", "greek_capital_theta", "greek_capital_iota",
            "greek_capital_kappa", "greek_capital_lambda", "greek_capital_mu",
            "greek_capital_nu", "greek_capital_xi", "greek_capital_omicron",
            "greek_capital_pi", "greek_capital_rho", "greek_capital_sigma",
            "greek_capital_tau", "greek_capital_upsilon", "greek_capital_phi",
            "greek_capital_chi", "greek_capital_psi", "greek_capital_omega",
            "greek_final_sigma"
        ]
    );
    assert.equal(catalog.symbols.find((item) => item.name === "planet_sun").value, "☉");

    const entry = (categoryId, name) =>
        catalog.categories.find((category) => category.id === categoryId)
            .entries.find((item) => item.name === name);
    assert.deepEqual(entry("plotting", "line_plot").required.map((item) => item.name), ["x", "y"]);
    assert.ok(entry("plotting", "line_plot").optional.some((item) => item.name === "color"));
    assert.equal(entry("measurement", "Measurement").kind, "callable");
    assert.equal(entry("units", "metre").expression, "metre");
    assert.equal(entry("constants", "c").expression, "consts.c");
    for (const name of ["contour_plot", "heatmap_plot", "histogram_plot", "polar_plot"]) {
        assert.equal(entry("plotting", name).kind, "callable");
    }
    for (const name of ["sin", "cos", "tan", "arcsin", "arccos", "arctan"]) {
        assert.equal(entry("measurement", name).kind, "callable");
    }
    assert.equal(entry("fitting", "PolynomialFit").kind, "callable");
    assert.equal(entry("styling", "quick_style").kind, "callable");
    assert.equal(entry("units", "degree").expression, "degree");
    assert.equal(entry("units", "radian").expression, "radian");
    for (const category of catalog.categories) {
        for (const item of category.entries) {
            assert.equal(typeof item.name, "string");
            assert.equal(typeof item.importStatement, "string");
            if (item.kind === "callable") {
                assert.equal(typeof item.signature, "string");
                assert.equal(typeof item.description, "string");
                assert.ok(Array.isArray(item.required));
                assert.ok(Array.isArray(item.optional));
                for (const parameter of [...item.required, ...item.optional]) {
                    assert.equal(typeof parameter.name, "string");
                    assert.equal(typeof parameter.keywordOnly, "boolean");
                }
            } else {
                assert.equal(typeof item.expression, "string");
            }
        }
    }

    const generator = fs.readFileSync(path.join(__dirname, "..", "src", "catalog.py"), "utf8");
    const readme = fs.readFileSync(path.join(__dirname, "..", "README.md"), "utf8");
    const notice = fs.readFileSync(path.join(__dirname, "..", "LICENSE.md"), "utf8");
    const workflow = fs.readFileSync(
        path.join(__dirname, "..", ".github", "workflows", "publish.yml"),
        "utf8"
    );
    assert.match(generator, new RegExp(`PINNED_VERSION = "${catalog.version}"`));
    assert.match(generator, new RegExp(`SOURCE_COMMIT = "${catalog.sourceCommit}"`));
    assert.match(readme, new RegExp(`catalog is generated from OctoPy ${catalog.version}`));
    assert.match(notice, new RegExp(`generated from OctoPy ${catalog.version}`));
    assert.match(workflow, new RegExp(`ref: ${catalog.sourceCommit}`));
});
