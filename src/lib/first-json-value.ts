/**
 * Parse the first complete JSON object or array in `text`, ignoring any prose before it
 * and anything after it (a second object, an explanation, a stray closing brace).
 * Throws a SyntaxError when no balanced value is found or the value itself is invalid.
 */
function parseFirstJsonValue(text: string): unknown {
    const start = text.search(/[{[]/);
    if (start === -1) throw new SyntaxError('No JSON object or array found in response');
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < text.length; i++) {
        const char = text[i];
        if (inString) {
            if (escaped) escaped = false;
            else if (char === '\\') escaped = true;
            else if (char === '"') inString = false;
        } else if (char === '"') {
            inString = true;
        } else if (char === '{' || char === '[') {
            depth++;
        } else if (char === '}' || char === ']') {
            depth--;
            if (depth === 0) return JSON.parse(text.slice(start, i + 1));
        }
    }
    throw new SyntaxError('Unterminated JSON value in response');
}

export = parseFirstJsonValue;
