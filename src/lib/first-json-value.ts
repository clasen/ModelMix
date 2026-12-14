/**
 * Parse the first complete JSON object or array in `text`, ignoring any prose before it
 * and anything after it (a second object, an explanation, a stray closing brace).
 * Skip balanced non-JSON prose such as bracketed labels.
 */
function parseFirstJsonValue(text: string): unknown {
    let start = -1;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        if (depth === 0) {
            if (char !== '{' && char !== '[') continue;
            start = i;
            depth++;
        } else if (inString) {
            if (escaped) escaped = false;
            else if (char === '\\') escaped = true;
            else if (char === '"') inString = false;
        } else if (char === '"') {
            inString = true;
        } else if (char === '{' || char === '[') {
            depth++;
        } else if (char === '}' || char === ']') {
            depth--;
            if (depth === 0) {
                try {
                    return JSON.parse(text.slice(start, i + 1));
                } catch (error) {
                    if (!(error instanceof SyntaxError)) throw error;
                }
            }
        }
    }
    throw new SyntaxError(depth ? 'Unterminated JSON value in response' : 'No valid JSON object or array found in response');
}

export = parseFirstJsonValue;
