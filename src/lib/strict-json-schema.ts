interface SchemaNode {
    type?: string | string[];
    format?: string;
    enum?: unknown[];
    default?: unknown;
    items?: SchemaNode;
    properties?: Record<string, SchemaNode>;
    required?: string[];
    additionalProperties?: boolean;
    [key: string]: unknown;
}

function strictNode(node: SchemaNode | undefined, path: string): SchemaNode {
    const types = [...new Set([node?.type ?? []].flat())];
    if (!node || !types.some(type => type !== 'null')) {
        throw new TypeError(`JSON Schema enforcement cannot infer a type for "${path || 'example'}". Use a non-empty example value, with nullable: true when null is allowed.`);
    }

    // `default` is not part of the strict subset, and the format "time" conflicts with HH:MM examples.
    const { default: _default, format, ...strict } = node;
    if (format && format !== 'time') strict.format = format;
    strict.type = types.length === 1 ? types[0] : types;

    if (strict.enum && types.includes('null') && !strict.enum.includes(null)) {
        strict.enum = [...strict.enum, null];
    }
    if (types.includes('array')) {
        strict.items = strictNode(node.items, `${path}[]`);
    }
    if (types.includes('object')) {
        const properties = Object.entries(node.properties ?? {});
        if (!properties.length) {
            throw new TypeError(`JSON Schema enforcement requires at least one property in "${path || 'example'}".`);
        }
        strict.properties = Object.fromEntries(properties.map(([key, value]) =>
            [key, strictNode(value, path ? `${path}.${key}` : key)]));
        strict.required = properties.map(([key]) => key);
        strict.additionalProperties = false;
    }
    return strict;
}

/**
 * Adapt a generated JSON Schema to the subset OpenAI enforces with `strict: true`: closed
 * objects whose properties are all required. Optional fields are already nullable.
 * Throws when the schema leaves a value undetermined.
 */
export function toStrictJsonSchema(schema: Record<string, unknown> | undefined): Record<string, unknown> {
    return strictNode(schema, '');
}
