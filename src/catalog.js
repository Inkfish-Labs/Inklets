"use strict";

function functionSnippet(vscode, item, optionalNames = [], importStatement) {
    const snippet = new vscode.SnippetString();
    if (importStatement) {
        snippet.appendText(`${importStatement}\n`);
    }
    snippet.appendText(`${item.name}(`);
    let index = 0;
    const argumentsToInsert = [
        ...item.required.map((parameter) => ({ ...parameter, optional: false })),
        ...(item.optional || [])
            .filter((parameter) => optionalNames.includes(parameter.name))
            .map((parameter) => ({ ...parameter, optional: true }))
    ];
    argumentsToInsert.forEach((parameter) => {
        if (index > 0) {
            snippet.appendText(", ");
        }
        if (parameter.keywordOnly || parameter.optional) {
            snippet.appendText(`${parameter.name}=`);
        }
        snippet.appendPlaceholder(parameter.name, ++index);
    });
    snippet.appendText(")");
    snippet.appendTabstop(0);
    return snippet;
}

module.exports = { functionSnippet };
