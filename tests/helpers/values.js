// Saved values look like <ALICE_ID>. Only upper-case names are placeholders, so text such as <entry title> is left alone.
//   <NAME>      the saved value
//   <NAME+1>    a saved number plus 1 (also <NAME-2>)
//   <NAME_UPPER> the saved id with its letters in capitals (section 42), made from <NAME>
const PLACEHOLDER = /<([A-Z][A-Z0-9_]*)(?:([+-])(\d+))?>/g
const WHOLE_PLACEHOLDER = /^<([A-Z][A-Z0-9_]*)(?:([+-])(\d+))?>$/

// {{repeat:a:61}} becomes 61 letters "a", for the "too long" cases.
const REPEAT = /\{\{repeat:(.):(\d+)\}\}/g

const lookup = (match, name, sign, amount, saved) => {
    let value

    if (name in saved) {
        value = saved[name]
    } else if (name.endsWith("_UPPER") && name.slice(0, -"_UPPER".length) in saved) {
        value = String(saved[name.slice(0, -"_UPPER".length)]).toUpperCase()
    } else {
        throw new Error(`${match} has no saved value yet`)
    }

    if (sign) {
        if (typeof value !== "number") throw new Error(`${match} needs a saved number, but ${name} is ${JSON.stringify(value)}`)
        value = sign === "+" ? value + Number(amount) : value - Number(amount)
    }
    return value
}

const resolveText = (text, saved) => {
    return text
        .replace(REPEAT, (_, char, count) => char.repeat(Number(count)))
        .replace(PLACEHOLDER, (match, name, sign, amount) => String(lookup(match, name, sign, amount, saved)))
}

// Fills placeholders in any value: strings, arrays and objects.
// A string that is only one placeholder keeps the type of the saved value, so a saved number stays a number.
const resolveValue = (value, saved) => {
    if (typeof value === "string") {
        const whole = value.match(WHOLE_PLACEHOLDER)
        if (whole) return lookup(value, whole[1], whole[2], whole[3], saved)
        return resolveText(value, saved)
    }
    if (Array.isArray(value)) return value.map(item => resolveValue(item, saved))
    if (value && typeof value === "object") {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, resolveValue(item, saved)]))
    }
    return value
}

// getPath(body, "data._id") reads one value from a dotted path. A number reads an array item: "data.0._id".
const getPath = (object, dottedPath) => {
    if (dottedPath === "" || dottedPath === undefined) return object
    return dottedPath.split(".").reduce((current, key) => (current == null ? undefined : current[key]), object)
}

module.exports = { resolveText, resolveValue, getPath, PLACEHOLDER, REPEAT }
