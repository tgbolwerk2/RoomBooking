export function removeFMTableNames(obj) {
    const newObj = {};
    for (const key in obj) {
        if (Object.hasOwn(obj, key)) {
            const originalKey = key;
            const value = obj[originalKey];
            const mappedKey = (typeof key === "string" && key.includes("::")
                ? key.slice(key.indexOf("::") + 2)
                : key);
            // Use a temporary index signature cast to assign without any
            newObj[mappedKey] = value;
        }
    }
    return newObj;
}
